use serde_json::{json, Value};

use crate::{
    ai::{
        http::estimate_tokens,
        local::request::{is_context_truncated, keep_alive_for, session_context_size},
        sse::{Frame, Framing},
        types::{ApiKey, GenerateRequest, Role, StopKind, StreamEvent, Turn, UserBlock},
    },
    ipc_error::IpcError,
};

use super::{image_inputs, require_vision, ProviderAdapter};

const CONTEXT_BUCKETS: [u32; 6] = [4096, 8192, 16384, 32768, 65536, 131072];
const THINK_OPEN: &str = "<think";
const THINK_CLOSE: &str = "</think>";

fn bad_response(message: impl Into<String>) -> IpcError {
    IpcError::new("ai.badResponse", message)
}

/// Smallest supported context size that holds `needed`, capped by the model's
/// known context length.
pub(crate) fn num_ctx_bucket(needed: u32, context_length: Option<u32>) -> u32 {
    let bucket = CONTEXT_BUCKETS
        .iter()
        .copied()
        .find(|size| *size >= needed)
        .unwrap_or(CONTEXT_BUCKETS[CONTEXT_BUCKETS.len() - 1]);
    match context_length {
        Some(limit) => bucket.min(limit),
        None => bucket,
    }
}

fn user_text(request: &GenerateRequest) -> String {
    request
        .user
        .iter()
        .map(|block| match block {
            UserBlock::Text { text } => text.clone(),
            UserBlock::Source { id, title, text } => format!("[source {id}] {title}\n{text}"),
            UserBlock::Image { .. } => String::new(),
        })
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn user_images(request: &GenerateRequest) -> Vec<String> {
    request
        .user
        .iter()
        .filter_map(|block| match block {
            UserBlock::Image { data_base64, .. } => Some(data_base64.clone()),
            _ => None,
        })
        .collect()
}

pub(crate) fn estimated_input_tokens(request: &GenerateRequest) -> u32 {
    estimate_tokens(&request.system)
        + request
            .user
            .iter()
            .map(|block| match block {
                UserBlock::Text { text } => estimate_tokens(text),
                UserBlock::Source { id, title, text } => {
                    estimate_tokens(id) + estimate_tokens(title) + estimate_tokens(text)
                }
                UserBlock::Image { data_base64, .. } => estimate_tokens(data_base64),
            })
            .sum::<u32>()
}

fn options(request: &GenerateRequest) -> Value {
    let estimated_input = estimated_input_tokens(request);
    let num_ctx = request.context_tokens.unwrap_or_else(|| {
        num_ctx_bucket(
            estimated_input.saturating_add(request.max_output_tokens),
            None,
        )
    });
    let mut options = json!({ "num_ctx": num_ctx, "num_predict": request.max_output_tokens });
    if let Some(temperature) = request.temperature {
        options["temperature"] = json!(temperature);
    }
    options
}

/// The /api/chat body, split out so tests can compare it directly.
pub(crate) fn request_body(request: &GenerateRequest) -> Value {
    let mut messages = vec![json!({ "role": "system", "content": request.system })];
    for turn in &request.history {
        match turn {
            Turn::Assistant { text, .. } => {
                messages.push(json!({ "role": "assistant", "content": text }))
            }
            Turn::ToolResult { content, .. } => {
                messages.push(json!({ "role": "tool", "content": content }))
            }
        }
    }
    let mut user = json!({ "role": "user", "content": user_text(request) });
    let images = user_images(request);
    if !images.is_empty() {
        user["images"] = json!(images);
    }
    messages.push(user);
    let mut body = json!({
        "model": request.model,
        "messages": messages,
        "stream": true,
        "keep_alive": keep_alive_for(request.role),
        "options": options(request),
    });
    if let Some(schema) = &request.json_schema {
        body["format"] = schema.clone();
    }
    if !request.tools.is_empty() {
        body["tools"] = json!(request
            .tools
            .iter()
            .map(|tool| json!({
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.input_schema,
                },
            }))
            .collect::<Vec<_>>());
    }
    body
}

pub(crate) struct OllamaAdapter {
    done: bool,
    in_think: bool,
    pending: String,
    model_thinking: bool,
    vision: Option<bool>,
    estimated_input: std::cell::Cell<u32>,
}

fn longest_suffix_prefix(text: &str, tag: &str) -> usize {
    let max = tag.len().min(text.len()).min(tag.len() - 1);
    for length in (0..=max).rev() {
        if text.ends_with(&tag[..length]) {
            return length;
        }
    }
    0
}

impl OllamaAdapter {
    pub(crate) fn new() -> Self {
        Self {
            done: false,
            in_think: false,
            pending: String::new(),
            model_thinking: false,
            estimated_input: std::cell::Cell::new(0),
            vision: None,
        }
    }

    /// Drops `<think>...</think>` spans, remembering state across chunks.
    fn filter_think(&mut self, chunk: &str) -> String {
        self.pending.push_str(chunk);
        let mut output = String::new();
        loop {
            let tag = if self.in_think {
                THINK_CLOSE
            } else {
                THINK_OPEN
            };
            if let Some(index) = self.pending.find(tag) {
                if !self.in_think {
                    output.push_str(&self.pending[..index]);
                }
                self.pending.drain(..index + tag.len());
                self.in_think = !self.in_think;
            } else {
                let keep = longest_suffix_prefix(&self.pending, tag);
                let flush = self.pending.len() - keep;
                if !self.in_think {
                    output.push_str(&self.pending[..flush]);
                }
                self.pending.drain(..flush);
                break;
            }
        }
        output
    }
}

impl ProviderAdapter for OllamaAdapter {
    fn note_model_thinking(&mut self, supports_thinking: bool) {
        self.model_thinking = supports_thinking;
    }

    fn framing(&self) -> Framing {
        Framing::Ndjson
    }

    fn note_model_vision(&mut self, supports_vision: Option<bool>) {
        self.vision = supports_vision;
    }

    fn build(
        &self,
        client: &reqwest::Client,
        base: &reqwest::Url,
        request: &GenerateRequest,
        key: Option<&ApiKey>,
    ) -> Result<reqwest::RequestBuilder, IpcError> {
        require_vision(request, self.vision)?;
        image_inputs(request)?;
        let url = base
            .join(if request.raw {
                "/api/generate"
            } else {
                "/api/chat"
            })
            .map_err(|error| {
                IpcError::new("ai.request", format!("Invalid provider endpoint: {error}"))
            })?;
        self.estimated_input.set(estimated_input_tokens(request));
        let mut body = if request.raw {
            let mut body = json!({
                "model": request.model,
                "prompt": user_text(request),
                "raw": true,
                "stream": true,
                "keep_alive": keep_alive_for(request.role),
                "options": options(request),
            });
            let images = user_images(request);
            if !images.is_empty() {
                body["images"] = json!(images);
            }
            if let Some(schema) = &request.json_schema {
                body["format"] = schema.clone();
            }
            body
        } else {
            request_body(request)
        };
        let needed = body["options"]["num_ctx"].as_u64().unwrap_or(0) as u32;
        let session_num_ctx = session_context_size(base.as_str(), request.role, needed, None);
        body["options"]["num_ctx"] = json!(session_num_ctx);
        if self.model_thinking && matches!(request.role, Some(Role::Writing) | Some(Role::Ghost)) {
            body["think"] = json!(false);
        }
        let mut builder = client.post(url).json(&body);
        if let Some(key) = key {
            builder = builder.bearer_auth(key.expose());
        }
        Ok(builder)
    }

    fn parse(&mut self, frame: &Frame) -> Result<Vec<StreamEvent>, IpcError> {
        let data = frame.data.trim();
        if data.is_empty() {
            return Ok(Vec::new());
        }
        let value: Value = serde_json::from_str(data)
            .map_err(|_| bad_response("The provider stream frame is not JSON."))?;
        if let Some(error) = value.get("error").and_then(Value::as_str) {
            return Err(IpcError::retriable("ai.provider", error));
        }
        let mut events = Vec::new();
        let message = value.get("message");
        if let Some(content) = message
            .and_then(|message| message.get("content"))
            .and_then(Value::as_str)
            .or_else(|| value.get("response").and_then(Value::as_str))
        {
            let filtered = self.filter_think(content);
            if !filtered.is_empty() {
                events.push(StreamEvent::Text { delta: filtered });
            }
        }
        if let Some(calls) = message
            .and_then(|message| message.get("tool_calls"))
            .and_then(Value::as_array)
        {
            for call in calls {
                let function = call.get("function").cloned().unwrap_or(Value::Null);
                let name = function
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                events.push(StreamEvent::ToolCall {
                    id: call
                        .get("id")
                        .and_then(Value::as_str)
                        .unwrap_or(&name)
                        .to_string(),
                    name,
                    input: function
                        .get("arguments")
                        .cloned()
                        .unwrap_or_else(|| json!({})),
                });
            }
        }
        if value.get("done").and_then(Value::as_bool).unwrap_or(false) {
            if !self.in_think && !self.pending.is_empty() {
                events.push(StreamEvent::Text {
                    delta: std::mem::take(&mut self.pending),
                });
            }
            if let Some(prompt_eval_count) = value.get("prompt_eval_count").and_then(Value::as_u64)
            {
                if is_context_truncated(prompt_eval_count as u32, self.estimated_input.get()) {
                    events.push(StreamEvent::Notice {
                        code: "context.truncated".to_string(),
                    });
                }
            }
            let stop = match value.get("done_reason").and_then(Value::as_str) {
                Some("length") => StopKind::MaxTokens,
                _ => StopKind::End,
            };
            events.push(StreamEvent::Done { stop });
            self.done = true;
        }
        Ok(events)
    }

    fn finish(&mut self) -> Result<Vec<StreamEvent>, IpcError> {
        if self.done {
            return Ok(Vec::new());
        }
        Err(bad_response(
            "The provider stream ended before a done event.",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::{
        sse::Decoder,
        types::{Effort, ProviderKind},
    };

    const FIXTURE: &str = include_str!("../../../../tests/fixtures/providers/ollama.ndjson");

    fn sample_request() -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::Ollama,
            endpoint: Some("http://127.0.0.1:11434".to_string()),
            workspace_root: None,
            model: "llama-test".to_string(),
            system: "You are a test.".to_string(),
            user: vec![
                UserBlock::Text {
                    text: "Hello".to_string(),
                },
                UserBlock::Image {
                    media_type: "image/png".to_string(),
                    data_base64: "AAAA".to_string(),
                },
            ],
            history: vec![Turn::ToolResult {
                id: "call-0".to_string(),
                content: "result".to_string(),
                is_error: false,
            }],
            max_output_tokens: 512,
            context_tokens: Some(8192),
            effort: Effort::Low,
            temperature: Some(0.2),
            raw: false,
            json_schema: None,
            tools: vec![],
            timeout_idle_secs: 60,
            role: None,
        }
    }

    fn replay(text: &str) -> (Vec<StreamEvent>, Result<Vec<StreamEvent>, IpcError>) {
        let mut decoder = Decoder::new(Framing::Ndjson);
        let frames = decoder.push(text.as_bytes()).expect("frames");
        let mut adapter = OllamaAdapter::new();
        let mut events = Vec::new();
        for frame in frames {
            events.extend(adapter.parse(&frame).expect("parse"));
        }
        let finished = adapter.finish();
        (events, finished)
    }

    #[test]
    fn the_fixture_replays_into_events() {
        let (events, finished) = replay(FIXTURE);
        assert!(finished.is_ok());
        assert_eq!(
            events,
            vec![
                StreamEvent::Text {
                    delta: "Hel".to_string()
                },
                StreamEvent::Text {
                    delta: "lo".to_string()
                },
                StreamEvent::ToolCall {
                    id: "lookup".to_string(),
                    name: "lookup".to_string(),
                    input: json!({ "q": "x" })
                },
                StreamEvent::Done {
                    stop: StopKind::End
                },
            ]
        );
    }

    #[test]
    fn a_think_tag_split_across_three_frames_is_removed() {
        let mut adapter = OllamaAdapter::new();
        let mut events = Vec::new();
        for chunk in ["a<thi", "nk>b</thi", "nk>c"] {
            let frame = Frame {
                event: None,
                data: json!({ "message": { "content": chunk }, "done": false }).to_string(),
            };
            events.extend(adapter.parse(&frame).expect("parse"));
        }
        let text = events
            .into_iter()
            .map(|event| match event {
                StreamEvent::Text { delta } => delta,
                _ => String::new(),
            })
            .collect::<String>();
        assert_eq!(text, "ac");
    }

    #[test]
    fn context_bucket_edges() {
        assert_eq!(num_ctx_bucket(1, None), 4096);
        assert_eq!(num_ctx_bucket(4096, None), 4096);
        assert_eq!(num_ctx_bucket(4097, None), 8192);
        assert_eq!(num_ctx_bucket(200_000, None), 131072);
        assert_eq!(num_ctx_bucket(9000, Some(8192)), 8192);
        assert_eq!(num_ctx_bucket(100, Some(2048)), 2048);
    }

    #[test]
    fn the_request_body_is_exact() {
        let body = request_body(&sample_request());
        assert_eq!(body["model"], json!("llama-test"));
        assert_eq!(
            body["options"],
            json!({ "num_ctx": 8192, "num_predict": 512, "temperature": 0.2f32 as f64 })
        );
        assert_eq!(body["keep_alive"], json!("5m"));
        assert_eq!(
            body["messages"],
            json!([
                { "role": "system", "content": "You are a test." },
                { "role": "tool", "content": "result" },
                { "role": "user", "content": "Hello", "images": ["AAAA"] }
            ])
        );
    }
}
