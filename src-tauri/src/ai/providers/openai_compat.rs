use serde_json::{json, Value};

use crate::{
    ai::{
        sse::{Frame, Framing},
        types::{ApiKey, GenerateRequest, StopKind, StreamEvent, Turn, UserBlock},
    },
    ipc_error::IpcError,
};

use super::{image_inputs, require_vision, ProviderAdapter};

fn bad_response(message: impl Into<String>) -> IpcError {
    IpcError::new("ai.badResponse", message)
}

#[derive(Default)]
struct PendingToolCall {
    id: String,
    name: String,
    arguments: String,
}

pub(crate) struct OpenAiCompatAdapter {
    done: bool,
    finish_reason: Option<String>,
    tool_calls: Vec<PendingToolCall>,
    vision: Option<bool>,
}

fn user_content(request: &GenerateRequest) -> Vec<Value> {
    let mut images = Vec::new();
    let mut text = Vec::new();
    for block in &request.user {
        match block {
            UserBlock::Text { text: value } => text.push(json!({ "type": "text", "text": value })),
            UserBlock::Source {
                id,
                title,
                text: value,
            } => text.push(json!({
                "type": "text",
                "text": format!("[source {id}] {title}\n{value}"),
            })),
            UserBlock::Image {
                media_type,
                data_base64,
            } => images.push(json!({
                "type": "image_url",
                "image_url": { "url": format!("data:{media_type};base64,{data_base64}") },
            })),
        }
    }
    images.into_iter().chain(text).collect()
}

fn history_messages(history: &[Turn]) -> Vec<Value> {
    history
        .iter()
        .map(|turn| match turn {
            Turn::Assistant { text, tool_calls } => {
                let calls = tool_calls
                    .iter()
                    .map(|call| {
                        json!({
                            "id": call.id,
                            "type": "function",
                            "function": { "name": call.name, "arguments": call.input.to_string() },
                        })
                    })
                    .collect::<Vec<_>>();
                json!({ "role": "assistant", "content": text, "tool_calls": calls })
            }
            Turn::ToolResult {
                id,
                content,
                is_error,
            } => json!({
                "role": "tool",
                "tool_call_id": id,
                "content": if *is_error { format!("Error: {content}") } else { content.clone() },
            }),
        })
        .collect()
}

/// The chat-completions body, split out so tests can compare it directly.
pub(crate) fn request_body(request: &GenerateRequest) -> Value {
    let mut messages = vec![json!({ "role": "system", "content": request.system })];
    messages.extend(history_messages(&request.history));
    messages.push(json!({ "role": "user", "content": user_content(request) }));
    let mut body = json!({
        "model": request.model,
        "messages": messages,
        "max_tokens": request.max_output_tokens,
        "stream": true,
        "stream_options": { "include_usage": true },
    });
    if let Some(temperature) = request.temperature {
        body["temperature"] = json!(temperature);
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

fn stop_kind(reason: Option<&str>) -> StopKind {
    match reason {
        Some("length") => StopKind::MaxTokens,
        Some("tool_calls") => StopKind::ToolUse,
        Some("content_filter") => StopKind::Refusal,
        _ => StopKind::End,
    }
}

impl OpenAiCompatAdapter {
    pub(crate) fn new() -> Self {
        Self {
            done: false,
            finish_reason: None,
            tool_calls: Vec::new(),
            vision: None,
        }
    }

    fn take_tool_calls(&mut self) -> Result<Vec<StreamEvent>, IpcError> {
        let mut events = Vec::new();
        for pending in std::mem::take(&mut self.tool_calls) {
            if pending.name.is_empty() {
                continue;
            }
            let input: Value = serde_json::from_str(if pending.arguments.is_empty() {
                "{}"
            } else {
                &pending.arguments
            })
            .map_err(|_| bad_response("A tool call carried invalid JSON arguments."))?;
            events.push(StreamEvent::ToolCall {
                id: pending.id,
                name: pending.name,
                input,
            });
        }
        Ok(events)
    }
}

impl ProviderAdapter for OpenAiCompatAdapter {
    fn framing(&self) -> Framing {
        Framing::Sse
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
        let url = base.join("/v1/chat/completions").map_err(|error| {
            IpcError::new("ai.request", format!("Invalid provider endpoint: {error}"))
        })?;
        let mut builder = client.post(url).json(&request_body(request));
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
        if data == "[DONE]" {
            let mut events = self.take_tool_calls()?;
            events.push(StreamEvent::Done {
                stop: stop_kind(self.finish_reason.as_deref()),
            });
            self.done = true;
            return Ok(events);
        }
        let value: Value = serde_json::from_str(data)
            .map_err(|_| bad_response("The provider stream frame is not JSON."))?;
        let mut events = Vec::new();
        if let Some(usage) = value.get("usage").filter(|usage| !usage.is_null()) {
            events.push(StreamEvent::Usage {
                input_tokens: usage
                    .get("prompt_tokens")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
                output_tokens: usage
                    .get("completion_tokens")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
                cache_read_tokens: usage
                    .pointer("/prompt_tokens_details/cached_tokens")
                    .and_then(Value::as_u64)
                    .unwrap_or(0),
            });
        }
        let Some(choice) = value.get("choices").and_then(|choices| choices.get(0)) else {
            return Ok(events);
        };
        let Some(delta) = choice.get("delta") else {
            return Err(bad_response("The provider stream choice has no delta."));
        };
        if let Some(content) = delta.get("content").and_then(Value::as_str) {
            if !content.is_empty() {
                events.push(StreamEvent::Text {
                    delta: content.to_string(),
                });
            }
        }
        if let Some(calls) = delta.get("tool_calls").and_then(Value::as_array) {
            for call in calls {
                let index = call.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
                while self.tool_calls.len() <= index {
                    self.tool_calls.push(PendingToolCall::default());
                }
                let pending = &mut self.tool_calls[index];
                if let Some(id) = call.get("id").and_then(Value::as_str) {
                    pending.id = id.to_string();
                }
                if let Some(name) = call.pointer("/function/name").and_then(Value::as_str) {
                    pending.name = name.to_string();
                }
                if let Some(arguments) = call.pointer("/function/arguments").and_then(Value::as_str)
                {
                    pending.arguments.push_str(arguments);
                }
            }
        }
        if let Some(reason) = choice.get("finish_reason").and_then(Value::as_str) {
            self.finish_reason = Some(reason.to_string());
            events.extend(self.take_tool_calls()?);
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
        types::{Effort, ProviderKind, ToolSpec},
    };

    const FIXTURE: &str = include_str!("../../../../tests/fixtures/providers/openai_compat.sse");

    fn sample_request() -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::OpenAiCompatible,
            endpoint: Some("http://127.0.0.1:1234".to_string()),
            workspace_root: None,
            model: "local-model".to_string(),
            system: "You are a test.".to_string(),
            user: vec![
                UserBlock::Image {
                    media_type: "image/png".to_string(),
                    data_base64: "AAAA".to_string(),
                },
                UserBlock::Text {
                    text: "Hello".to_string(),
                },
                UserBlock::Source {
                    id: "src-1".to_string(),
                    title: "Doc".to_string(),
                    text: "Body".to_string(),
                },
            ],
            history: vec![
                Turn::Assistant {
                    text: "Earlier".to_string(),
                    tool_calls: vec![crate::ai::types::ToolCallRecord {
                        id: "call-0".to_string(),
                        name: "lookup".to_string(),
                        input: json!({ "q": "x" }),
                    }],
                },
                Turn::ToolResult {
                    id: "call-0".to_string(),
                    content: "result".to_string(),
                    is_error: false,
                },
            ],
            max_output_tokens: 512,
            context_tokens: Some(8192),
            effort: Effort::Medium,
            temperature: Some(0.2),
            raw: false,
            json_schema: None,
            tools: vec![ToolSpec {
                name: "lookup".to_string(),
                description: "Look up".to_string(),
                input_schema: json!({ "type": "object" }),
            }],
            timeout_idle_secs: 60,
            role: None,
        }
    }

    fn replay(text: &str) -> (Vec<StreamEvent>, Result<Vec<StreamEvent>, IpcError>) {
        let mut decoder = Decoder::new(Framing::Sse);
        let frames = decoder.push(text.as_bytes()).expect("frames");
        let mut adapter = OpenAiCompatAdapter::new();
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
        assert!(events.contains(&StreamEvent::Text {
            delta: "Hel".to_string()
        }));
        assert!(events.contains(&StreamEvent::Text {
            delta: "lo".to_string()
        }));
        assert!(events.contains(&StreamEvent::ToolCall {
            id: "call-1".to_string(),
            name: "lookup".to_string(),
            input: json!({ "q": "x" }),
        }));
        assert!(events.contains(&StreamEvent::Usage {
            input_tokens: 10,
            output_tokens: 5,
            cache_read_tokens: 0
        }));
        assert_eq!(
            events.last(),
            Some(&StreamEvent::Done {
                stop: StopKind::ToolUse
            })
        );
    }

    #[test]
    fn the_request_body_is_exact() {
        let body = request_body(&sample_request());
        assert_eq!(
            body,
            json!({
                "model": "local-model",
                "messages": [
                    { "role": "system", "content": "You are a test." },
                    { "role": "assistant", "content": "Earlier", "tool_calls": [
                        { "id": "call-0", "type": "function", "function": { "name": "lookup", "arguments": "{\"q\":\"x\"}" } }
                    ] },
                    { "role": "tool", "tool_call_id": "call-0", "content": "result" },
                    { "role": "user", "content": [
                        { "type": "image_url", "image_url": { "url": "data:image/png;base64,AAAA" } },
                        { "type": "text", "text": "Hello" },
                        { "type": "text", "text": "[source src-1] Doc\nBody" }
                    ] }
                ],
                "max_tokens": 512,
                "stream": true,
                "stream_options": { "include_usage": true },
                "temperature": 0.2f32 as f64,
                "tools": [
                    { "type": "function", "function": { "name": "lookup", "description": "Look up", "parameters": { "type": "object" } } }
                ]
            })
        );
    }

    #[test]
    fn an_unknown_shape_is_a_bad_response() {
        let mut adapter = OpenAiCompatAdapter::new();
        let error = adapter
            .parse(&Frame {
                event: None,
                data: "{\"choices\":[{\"index\":0}]}".to_string(),
            })
            .expect_err("no delta");
        assert_eq!(error.code, "ai.badResponse");
        let mut adapter = OpenAiCompatAdapter::new();
        let error = adapter
            .parse(&Frame {
                event: None,
                data: "not json".to_string(),
            })
            .expect_err("not json");
        assert_eq!(error.code, "ai.badResponse");
    }

    #[test]
    fn a_truncated_stream_fails_in_finish() {
        let (events, finished) =
            replay("data: {\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}\n\n");
        assert_eq!(
            events,
            vec![StreamEvent::Text {
                delta: "Hi".to_string()
            }]
        );
        assert_eq!(finished.expect_err("no done event").code, "ai.badResponse");
    }
}
