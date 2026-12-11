use serde_json::{json, Value};

use crate::{
    ai::{
        sse::{Frame, Framing},
        types::{ApiKey, Effort, GenerateRequest, StopKind, StreamEvent, Turn, UserBlock},
    },
    ipc_error::IpcError,
};

use super::{image_inputs, require_vision, ProviderAdapter};

const ANTHROPIC_VERSION: &str = "2026-10-21";

fn bad_response(message: impl Into<String>) -> IpcError {
    IpcError::new("ai.badResponse", message)
}

fn effort_name(effort: Effort) -> &'static str {
    match effort {
        Effort::Low => "low",
        Effort::Medium => "medium",
        Effort::High => "high",
    }
}

fn strip_source_prefix(source: &str) -> &str {
    source.strip_prefix("ne:").unwrap_or(source)
}

#[derive(Default)]
struct PendingToolCall {
    id: String,
    name: String,
    arguments: String,
}

pub(crate) struct AnthropicAdapter {
    done: bool,
    stop_reason: Option<String>,
    tool_calls: Vec<PendingToolCall>,
    vision: Option<bool>,
}

fn history_messages(history: &[Turn]) -> Vec<Value> {
    let mut messages = Vec::new();
    for turn in history {
        match turn {
            Turn::Assistant { text, tool_calls } => {
                let mut content = vec![json!({ "type": "text", "text": text })];
                for call in tool_calls {
                    content.push(json!({
                        "type": "tool_use",
                        "id": call.id,
                        "name": call.name,
                        "input": call.input,
                    }));
                }
                messages.push(json!({ "role": "assistant", "content": content }));
            }
            Turn::ToolResult {
                id,
                content,
                is_error,
            } => {
                messages.push(json!({
                    "role": "user",
                    "content": [{
                        "type": "tool_result",
                        "tool_use_id": id,
                        "content": content,
                        "is_error": is_error,
                    }],
                }));
            }
        }
    }
    messages
}

/// The Anthropic Messages body, split out so tests can compare it directly.
pub(crate) fn request_body(request: &GenerateRequest) -> Value {
    let citations = request.json_schema.is_none();
    let mut content = Vec::new();
    for block in &request.user {
        match block {
            UserBlock::Source { id, title, text } if citations => content.push(json!({
                "type": "search_result",
                "source": format!("ne:{id}"),
                "title": title,
                "content": [{ "type": "text", "text": text }],
                "citations": { "enabled": true },
            })),
            UserBlock::Source { id, title, text } => content.push(json!({
                "type": "text",
                "text": format!("[source {id}] {title}\n{text}"),
            })),
            UserBlock::Text { text } => content.push(json!({ "type": "text", "text": text })),
            UserBlock::Image {
                media_type,
                data_base64,
            } => content.push(json!({
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": media_type,
                    "data": data_base64,
                },
            })),
        }
    }
    let mut messages = history_messages(&request.history);
    messages.push(json!({ "role": "user", "content": content }));
    let mut body = json!({
        "model": request.model,
        "max_tokens": request.max_output_tokens,
        "stream": true,
        "system": [{ "type": "text", "text": request.system, "cache_control": { "type": "ephemeral" } }],
        "output_config": { "effort": effort_name(request.effort) },
        "messages": messages,
    });
    if let Some(schema) = &request.json_schema {
        body["output_config"]["format"] = json!({ "type": "json_schema", "schema": schema });
    }
    if !request.tools.is_empty() {
        body["tools"] = json!(request
            .tools
            .iter()
            .map(|tool| json!({
                "name": tool.name,
                "description": tool.description,
                "input_schema": tool.input_schema,
            }))
            .collect::<Vec<_>>());
    }
    body
}

fn stop_kind(reason: Option<&str>) -> StopKind {
    match reason {
        Some("max_tokens") => StopKind::MaxTokens,
        Some("tool_use") => StopKind::ToolUse,
        Some("refusal") => StopKind::Refusal,
        _ => StopKind::End,
    }
}

impl AnthropicAdapter {
    pub(crate) fn new() -> Self {
        Self {
            done: false,
            stop_reason: None,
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
            .map_err(|_| bad_response("A tool call carried invalid JSON input."))?;
            events.push(StreamEvent::ToolCall {
                id: pending.id,
                name: pending.name,
                input,
            });
        }
        Ok(events)
    }
}

impl ProviderAdapter for AnthropicAdapter {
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
        let url = base.join("/v1/messages").map_err(|error| {
            IpcError::new("ai.request", format!("Invalid provider endpoint: {error}"))
        })?;
        let mut builder = client
            .post(url)
            .header("anthropic-version", ANTHROPIC_VERSION)
            .json(&request_body(request));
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
            .or(frame.event.as_deref())
            .unwrap_or("");
        let mut events = Vec::new();
        match kind {
            "error" => {
                let message = value
                    .pointer("/error/message")
                    .and_then(Value::as_str)
                    .unwrap_or("The provider reported an error.");
                return Err(IpcError::retriable("ai.provider", message));
            }
            "content_block_start" => {
                let Some(block) = value.get("content_block") else {
                    return Err(bad_response(
                        "The provider block start has no content block.",
                    ));
                };
                if block.get("type").and_then(Value::as_str) == Some("tool_use") {
                    self.tool_calls.push(PendingToolCall {
                        id: block
                            .get("id")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        name: block
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        arguments: String::new(),
                    });
                }
            }
            "content_block_delta" => {
                let Some(delta) = value.get("delta") else {
                    return Err(bad_response("The provider block delta is missing."));
                };
                match delta.get("type").and_then(Value::as_str) {
                    Some("text_delta") => {
                        if let Some(text) = delta.get("text").and_then(Value::as_str) {
                            if !text.is_empty() {
                                events.push(StreamEvent::Text {
                                    delta: text.to_string(),
                                });
                            }
                        }
                    }
                    Some("citations_delta") => {
                        if let Some(citation) = delta.get("citation") {
                            let source = citation
                                .get("source")
                                .and_then(Value::as_str)
                                .or_else(|| {
                                    citation
                                        .pointer("/search_result_location/source")
                                        .and_then(Value::as_str)
                                })
                                .unwrap_or("");
                            events.push(StreamEvent::Citation {
                                source_id: strip_source_prefix(source).to_string(),
                                cited_text: citation
                                    .get("cited_text")
                                    .and_then(Value::as_str)
                                    .unwrap_or("")
                                    .to_string(),
                            });
                        }
                    }
                    Some("input_json_delta") => {
                        if let Some(partial) = delta.get("partial_json").and_then(Value::as_str) {
                            if let Some(pending) = self.tool_calls.last_mut() {
                                pending.arguments.push_str(partial);
                            }
                        }
                    }
                    _ => {}
                }
            }
            "message_delta" => {
                if let Some(reason) = value.pointer("/delta/stop_reason").and_then(Value::as_str) {
                    self.stop_reason = Some(reason.to_string());
                }
            }
            "message_stop" => {
                events.extend(self.take_tool_calls()?);
                events.push(StreamEvent::Done {
                    stop: stop_kind(self.stop_reason.as_deref()),
                });
                self.done = true;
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
        types::{ProviderKind, ToolCallRecord, ToolSpec},
    };

    const FIXTURE: &str = include_str!("../../../../tests/fixtures/providers/anthropic.sse");

    fn sample_request() -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::Anthropic,
            endpoint: None,
            workspace_root: None,
            model: "claude-test".to_string(),
            system: "You are a test.".to_string(),
            user: vec![
                UserBlock::Source {
                    id: "src-1".to_string(),
                    title: "Doc".to_string(),
                    text: "Body".to_string(),
                },
                UserBlock::Text {
                    text: "Hello".to_string(),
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
        let mut adapter = AnthropicAdapter::new();
        let mut events = Vec::new();
        for frame in frames {
            events.extend(adapter.parse(&frame).expect("parse"));
        }
        let finished = adapter.finish();
        (events, finished)
    }

    #[test]
    fn the_fixture_replays_with_citations_and_tool_use() {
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
                StreamEvent::Citation {
                    source_id: "src-1".to_string(),
                    cited_text: "Body".to_string()
                },
                StreamEvent::ToolCall {
                    id: "tool-1".to_string(),
                    name: "lookup".to_string(),
                    input: json!({ "q": "x" })
                },
                StreamEvent::Done {
                    stop: StopKind::ToolUse
                },
            ]
        );
    }

    #[test]
    fn the_request_body_is_exact_and_has_no_sampling_keys() {
        let body = request_body(&sample_request());
        assert!(body.get("temperature").is_none());
        assert!(body.get("top_p").is_none());
        assert!(body.get("top_k").is_none());
        assert_eq!(body["model"], json!("claude-test"));
        assert_eq!(body["max_tokens"], json!(512));
        assert_eq!(body["output_config"], json!({ "effort": "low" }));
        assert_eq!(
            body["system"],
            json!([{ "type": "text", "text": "You are a test.", "cache_control": { "type": "ephemeral" } }])
        );
        assert_eq!(
            body["messages"],
            json!([
                { "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "call-0", "content": "result", "is_error": false }] },
                { "role": "user", "content": [
                    { "type": "search_result", "source": "ne:src-1", "title": "Doc", "content": [{ "type": "text", "text": "Body" }], "citations": { "enabled": true } },
                    { "type": "text", "text": "Hello" }
                ] }
            ])
        );
        assert_eq!(
            body["tools"],
            json!([{ "name": "lookup", "description": "Look up", "input_schema": { "type": "object" } }])
        );
    }

    #[test]
    fn a_schema_request_carries_no_citations() {
        let mut request = sample_request();
        request.json_schema = Some(json!({ "type": "object" }));
        let body = request_body(&request);
        assert_eq!(
            body["output_config"]["format"],
            json!({ "type": "json_schema", "schema": { "type": "object" } })
        );
        let text = body.to_string();
        assert!(!text.contains("search_result"));
        assert!(!text.contains("citations"));
        assert!(text.contains("[source src-1] Doc\\nBody"));
    }

    #[test]
    fn a_refusal_is_a_refusal_stop() {
        let stream = concat!(
            "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"partial\"}}\n\n",
            "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"refusal\"}}\n\n",
            "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n",
        );
        let (events, finished) = replay(stream);
        assert!(finished.is_ok());
        assert_eq!(
            events.last(),
            Some(&StreamEvent::Done {
                stop: StopKind::Refusal
            })
        );
    }

    #[test]
    fn a_truncated_stream_fails_in_finish() {
        let (_, finished) = replay("event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"Hi\"}}\n\n");
        assert_eq!(
            finished.expect_err("no message stop").code,
            "ai.badResponse"
        );
    }

    #[test]
    fn an_unknown_shape_is_a_bad_response() {
        let mut adapter = AnthropicAdapter::new();
        let error = adapter
            .parse(&Frame {
                event: None,
                data: "{\"type\":\"content_block_delta\"}".to_string(),
            })
            .expect_err("no delta");
        assert_eq!(error.code, "ai.badResponse");
    }

    #[test]
    fn tool_call_records_are_available_for_history() {
        let turn = Turn::Assistant {
            text: "Earlier".to_string(),
            tool_calls: vec![ToolCallRecord {
                id: "call-0".to_string(),
                name: "lookup".to_string(),
                input: json!({ "q": "x" }),
            }],
        };
        assert_eq!(
            history_messages(&[turn])[0]["content"][1],
            json!({ "type": "tool_use", "id": "call-0", "name": "lookup", "input": { "q": "x" } })
        );
    }
}
