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

pub(crate) struct OpenAiAdapter {
    done: bool,
    vision: Option<bool>,
}

/// The Responses API body, split out so tests can compare it directly.
pub(crate) fn request_body(request: &GenerateRequest) -> Value {
    let mut input: Vec<Value> = Vec::new();
    for turn in &request.history {
        match turn {
            Turn::Assistant { text, tool_calls } => {
                input.push(json!({ "role": "assistant", "content": [{ "type": "output_text", "text": text }] }));
                for call in tool_calls {
                    input.push(json!({
                        "type": "function_call",
                        "call_id": call.id,
                        "name": call.name,
                        "arguments": call.input.to_string(),
                    }));
                }
            }
            Turn::ToolResult { id, content, .. } => input.push(json!({
                "type": "function_call_output",
                "call_id": id,
                "output": content,
            })),
        }
    }
    let mut content = Vec::new();
    for block in &request.user {
        match block {
            UserBlock::Text { text } => content.push(json!({ "type": "input_text", "text": text })),
            UserBlock::Source { id, title, text } => content.push(json!({
                "type": "input_text",
                "text": format!("[source {id}] {title}\n{text}"),
            })),
            UserBlock::Image {
                media_type,
                data_base64,
            } => content.push(json!({
                "type": "input_image",
                "image_url": format!("data:{media_type};base64,{data_base64}"),
            })),
        }
    }
    input.push(json!({ "role": "user", "content": content }));
    let mut body = json!({
        "model": request.model,
        "instructions": request.system,
        "input": input,
        "max_output_tokens": request.max_output_tokens,
        "stream": true,
        "store": false,
    });
    if let Some(schema) = &request.json_schema {
        body["text"] =
            json!({ "format": { "type": "json_schema", "name": "output", "schema": schema } });
    }
    if !request.tools.is_empty() {
        body["tools"] = json!(request
            .tools
            .iter()
            .map(|tool| json!({
                "type": "function",
                "name": tool.name,
                "description": tool.description,
                "parameters": tool.input_schema,
            }))
            .collect::<Vec<_>>());
    }
    body
}

impl OpenAiAdapter {
    pub(crate) fn new() -> Self {
        Self {
            done: false,
            vision: None,
        }
    }
}

impl ProviderAdapter for OpenAiAdapter {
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
        let url = base.join("/v1/responses").map_err(|error| {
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
        let value: Value = serde_json::from_str(data)
            .map_err(|_| bad_response("The provider stream frame is not JSON."))?;
        let kind = value
            .get("type")
            .and_then(Value::as_str)
            .ok_or_else(|| bad_response("The provider stream frame has no type."))?;
        let mut events = Vec::new();
        match kind {
            "response.output_text.delta" => {
                if let Some(delta) = value.get("delta").and_then(Value::as_str) {
                    if !delta.is_empty() {
                        events.push(StreamEvent::Text {
                            delta: delta.to_string(),
                        });
                    }
                }
            }
            "response.output_item.done" => {
                let item = value.get("item").cloned().unwrap_or(Value::Null);
                if item.get("type").and_then(Value::as_str) == Some("function_call") {
                    let input = item
                        .get("arguments")
                        .and_then(Value::as_str)
                        .map(|arguments| serde_json::from_str(arguments).unwrap_or(Value::Null))
                        .unwrap_or(Value::Null);
                    events.push(StreamEvent::ToolCall {
                        id: item
                            .get("call_id")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        name: item
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        input,
                    });
                }
            }
            "response.completed" => {
                events.push(StreamEvent::Done {
                    stop: StopKind::End,
                });
                self.done = true;
            }
            "response.incomplete" => {
                events.push(StreamEvent::Done {
                    stop: StopKind::MaxTokens,
                });
                self.done = true;
            }
            "response.failed" => {
                let message = value
                    .pointer("/response/error/message")
                    .and_then(Value::as_str)
                    .unwrap_or("The provider reported a failure.");
                return Err(IpcError::retriable("ai.provider", message));
            }
            _ => {}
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

    const FIXTURE: &str = include_str!("../../../../tests/fixtures/providers/openai.sse");

    fn sample_request() -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::OpenAi,
            endpoint: None,
            workspace_root: None,
            model: "gpt-test".to_string(),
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
        let mut adapter = OpenAiAdapter::new();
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
                "model": "gpt-test",
                "instructions": "You are a test.",
                "input": [
                    { "type": "function_call_output", "call_id": "call-0", "output": "result" },
                    { "role": "user", "content": [
                        { "type": "input_text", "text": "Hello" },
                        { "type": "input_text", "text": "[source src-1] Doc\nBody" },
                        { "type": "input_image", "image_url": "data:image/png;base64,AAAA" }
                    ] }
                ],
                "max_output_tokens": 512,
                "stream": true,
                "store": false,
                "tools": [
                    { "type": "function", "name": "lookup", "description": "Look up", "parameters": { "type": "object" } }
                ]
            })
        );
    }

    #[test]
    fn a_schema_sets_the_text_format() {
        let mut request = sample_request();
        request.json_schema = Some(json!({ "type": "object" }));
        let body = request_body(&request);
        assert_eq!(
            body["text"],
            json!({ "format": { "type": "json_schema", "name": "output", "schema": { "type": "object" } } })
        );
    }

    #[test]
    fn an_unknown_shape_is_a_bad_response() {
        let mut adapter = OpenAiAdapter::new();
        let error = adapter
            .parse(&Frame {
                event: None,
                data: "{\"delta\":\"x\"}".to_string(),
            })
            .expect_err("no type");
        assert_eq!(error.code, "ai.badResponse");
    }

    #[test]
    fn an_incomplete_response_is_max_tokens() {
        let (events, finished) = replay("data: {\"type\":\"response.incomplete\"}\n\n");
        assert!(finished.is_ok());
        assert_eq!(
            events,
            vec![StreamEvent::Done {
                stop: StopKind::MaxTokens
            }]
        );
    }
}
