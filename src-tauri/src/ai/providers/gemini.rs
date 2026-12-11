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

pub(crate) struct GeminiAdapter {
    done: bool,
    vision: Option<bool>,
}

/// The generateContent body, split out so tests can compare it directly.
pub(crate) fn request_body(request: &GenerateRequest) -> Value {
    let mut parts = Vec::new();
    for block in &request.user {
        match block {
            UserBlock::Text { text } => parts.push(json!({ "text": text })),
            UserBlock::Source { id, title, text } => parts.push(json!({
                "text": format!("[source {id}] {title}\n{text}"),
            })),
            UserBlock::Image {
                media_type,
                data_base64,
            } => parts.push(json!({
                "inlineData": { "mimeType": media_type, "data": data_base64 },
            })),
        }
    }
    let mut contents = Vec::new();
    for turn in &request.history {
        match turn {
            Turn::Assistant { text, .. } => {
                contents.push(json!({ "role": "model", "parts": [{ "text": text }] }))
            }
            Turn::ToolResult { content, .. } => {
                contents.push(json!({ "role": "user", "parts": [{ "text": content }] }))
            }
        }
    }
    contents.push(json!({ "role": "user", "parts": parts }));
    let mut generation = json!({ "maxOutputTokens": request.max_output_tokens });
    if let Some(schema) = &request.json_schema {
        generation["responseMimeType"] = json!("application/json");
        generation["responseSchema"] = schema.clone();
    }
    json!({
        "systemInstruction": { "parts": [{ "text": request.system }] },
        "contents": contents,
        "generationConfig": generation,
    })
}

fn stop_kind(reason: &str) -> StopKind {
    match reason {
        "MAX_TOKENS" => StopKind::MaxTokens,
        "SAFETY" | "RECITATION" | "BLOCKLIST" | "PROHIBITED_CONTENT" => StopKind::Refusal,
        _ => StopKind::End,
    }
}

impl GeminiAdapter {
    pub(crate) fn new() -> Self {
        Self {
            done: false,
            vision: None,
        }
    }
}

impl ProviderAdapter for GeminiAdapter {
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
        let path = format!(
            "/v1beta/models/{}:streamGenerateContent?alt=sse",
            request.model
        );
        let url = base.join(&path).map_err(|error| {
            IpcError::new("ai.request", format!("Invalid provider endpoint: {error}"))
        })?;
        let mut builder = client.post(url).json(&request_body(request));
        if let Some(key) = key {
            builder = builder.header("x-goog-api-key", key.expose());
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
        if let Some(error) = value.get("error") {
            let message = error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("The provider reported an error.");
            return Err(IpcError::retriable("ai.provider", message));
        }
        let candidates = value
            .get("candidates")
            .and_then(Value::as_array)
            .ok_or_else(|| bad_response("The provider stream frame has no candidates."))?;
        let mut events = Vec::new();
        if let Some(candidate) = candidates.first() {
            if let Some(parts) = candidate
                .pointer("/content/parts")
                .and_then(Value::as_array)
            {
                for part in parts {
                    if let Some(text) = part.get("text").and_then(Value::as_str) {
                        if !text.is_empty() {
                            events.push(StreamEvent::Text {
                                delta: text.to_string(),
                            });
                        }
                    }
                    if let Some(call) = part.get("functionCall") {
                        let name = call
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
                            input: call.get("args").cloned().unwrap_or_else(|| json!({})),
                        });
                    }
                }
            }
            if let Some(reason) = candidate.get("finishReason").and_then(Value::as_str) {
                events.push(StreamEvent::Done {
                    stop: stop_kind(reason),
                });
                self.done = true;
            }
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

    const FIXTURE: &str = include_str!("../../../../tests/fixtures/providers/gemini.sse");

    fn sample_request() -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::Gemini,
            endpoint: None,
            workspace_root: None,
            model: "gemini-test".to_string(),
            system: "You are a test.".to_string(),
            user: vec![
                UserBlock::Text {
                    text: "Hello".to_string(),
                },
                UserBlock::Source {
                    id: "src-1".to_string(),
                    title: "Doc".to_string(),
                    text: "Body".to_string(),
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
            context_tokens: None,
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
        let mut decoder = Decoder::new(Framing::Sse);
        let frames = decoder.push(text.as_bytes()).expect("frames");
        let mut adapter = GeminiAdapter::new();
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
                    id: "call-1".to_string(),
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
    fn the_request_body_is_exact() {
        let body = request_body(&sample_request());
        assert_eq!(
            body,
            json!({
                "systemInstruction": { "parts": [{ "text": "You are a test." }] },
                "contents": [
                    { "role": "user", "parts": [{ "text": "result" }] },
                    { "role": "user", "parts": [
                        { "text": "Hello" },
                        { "text": "[source src-1] Doc\nBody" },
                        { "inlineData": { "mimeType": "image/png", "data": "AAAA" } }
                    ] }
                ],
                "generationConfig": { "maxOutputTokens": 512 }
            })
        );
    }

    #[test]
    fn a_schema_sets_the_response_schema() {
        let mut request = sample_request();
        request.json_schema = Some(json!({ "type": "object" }));
        let body = request_body(&request);
        assert_eq!(
            body["generationConfig"]["responseMimeType"],
            json!("application/json")
        );
        assert_eq!(
            body["generationConfig"]["responseSchema"],
            json!({ "type": "object" })
        );
    }

    #[test]
    fn an_unknown_shape_is_a_bad_response() {
        let mut adapter = GeminiAdapter::new();
        let error = adapter
            .parse(&Frame {
                event: None,
                data: "{\"usageMetadata\":{}}".to_string(),
            })
            .expect_err("no candidates");
        assert_eq!(error.code, "ai.badResponse");
    }

    #[test]
    fn a_max_tokens_finish_is_max_tokens() {
        let (events, finished) = replay("data: {\"candidates\":[{\"content\":{\"parts\":[]},\"finishReason\":\"MAX_TOKENS\"}]}\n\n");
        assert!(finished.is_ok());
        assert_eq!(
            events,
            vec![StreamEvent::Done {
                stop: StopKind::MaxTokens
            }]
        );
    }
}
