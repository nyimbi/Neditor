use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ProviderKind {
    Anthropic,
    #[serde(rename = "openai")]
    OpenAi,
    #[serde(rename = "openaiCompatible")]
    OpenAiCompatible,
    Gemini,
    Ollama,
}

/// The named model role a request is serving, when the caller has one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Writing,
    Fast,
    Ghost,
    Agent,
    Vision,
    Embedding,
    AssetEmbedding,
    Tracer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Effort {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GenerateRequest {
    pub run_id: String,
    pub provider: ProviderKind,
    pub endpoint: Option<String>,
    pub workspace_root: Option<String>,
    pub model: String,
    pub system: String,
    pub user: Vec<UserBlock>,
    pub history: Vec<Turn>,
    pub max_output_tokens: u32,
    pub context_tokens: Option<u32>,
    pub effort: Effort,
    pub temperature: Option<f32>,
    pub raw: bool,
    pub json_schema: Option<serde_json::Value>,
    pub tools: Vec<ToolSpec>,
    pub timeout_idle_secs: u32,
    pub role: Option<Role>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UserBlock {
    Text {
        text: String,
    },
    Source {
        id: String,
        title: String,
        text: String,
    },
    Image {
        media_type: String,
        data_base64: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Turn {
    Assistant {
        text: String,
        tool_calls: Vec<ToolCallRecord>,
    },
    ToolResult {
        id: String,
        content: String,
        is_error: bool,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolSpec {
    pub name: String,
    pub description: String,
    pub input_schema: serde_json::Value,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolCallRecord {
    pub id: String,
    pub name: String,
    pub input: serde_json::Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum StreamEvent {
    Started {
        model: String,
    },
    Text {
        delta: String,
    },
    Citation {
        source_id: String,
        cited_text: String,
    },
    ToolCall {
        id: String,
        name: String,
        input: serde_json::Value,
    },
    Usage {
        input_tokens: u64,
        output_tokens: u64,
        cache_read_tokens: u64,
    },
    Notice {
        code: String,
    },
    Done {
        stop: StopKind,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StopKind {
    End,
    MaxTokens,
    Refusal,
    ToolUse,
}

/// An API key that never serialises and never prints its value.
#[derive(Clone)]
pub struct ApiKey(String);

impl ApiKey {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    pub(crate) fn expose(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Debug for ApiKey {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("ApiKey(***)")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = include_str!("../../../tests/fixtures/ipc/ai.json");

    #[test]
    fn the_fixture_deserialises_and_the_events_round_trip() {
        let value: serde_json::Value = serde_json::from_str(FIXTURE).expect("fixture json");
        let request: GenerateRequest =
            serde_json::from_value(value["request"].clone()).expect("request");
        assert_eq!(request.run_id, "run-1");
        assert_eq!(request.provider, ProviderKind::OpenAiCompatible);
        assert_eq!(request.user.len(), 3);
        assert_eq!(request.history.len(), 2);
        assert_eq!(request.tools.len(), 1);
        let events: Vec<StreamEvent> =
            serde_json::from_value(value["events"].clone()).expect("events");
        assert_eq!(events.len(), 7);
        assert_eq!(
            serde_json::to_value(&events).expect("serialise"),
            value["events"]
        );
    }

    #[test]
    fn an_unknown_request_field_is_rejected() {
        let mut value: serde_json::Value = serde_json::from_str(FIXTURE).expect("fixture json");
        value["request"]["surprise"] = serde_json::json!(true);
        assert!(serde_json::from_value::<GenerateRequest>(value["request"].clone()).is_err());
    }

    #[test]
    fn api_key_debug_is_masked() {
        assert_eq!(format!("{:?}", ApiKey::new("secret-value")), "ApiKey(***)");
    }
}
