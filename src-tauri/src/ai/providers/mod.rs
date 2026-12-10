use crate::{
    ai::{
        sse::{Frame, Framing},
        types::{ApiKey, GenerateRequest, ProviderKind, StreamEvent},
    },
    ipc_error::IpcError,
};

pub(crate) mod anthropic;
pub(crate) mod gemini;
pub(crate) mod ollama;
pub(crate) mod openai;
pub(crate) mod openai_compat;

pub(crate) trait ProviderAdapter: Send {
    /// Record whether the target model lists a thinking capability, for
    /// adapters that can disable thinking per role. Default: ignored.
    fn note_model_thinking(&mut self, _supports_thinking: bool) {}
    fn framing(&self) -> Framing;
    fn build(
        &self,
        client: &reqwest::Client,
        base: &reqwest::Url,
        request: &GenerateRequest,
        key: Option<&ApiKey>,
    ) -> Result<reqwest::RequestBuilder, IpcError>;
    fn parse(&mut self, frame: &Frame) -> Result<Vec<StreamEvent>, IpcError>;
    /// The body ended. `ai.badResponse` unless a Done event was produced.
    fn finish(&mut self) -> Result<Vec<StreamEvent>, IpcError>;
}

pub(crate) fn adapter_for(kind: ProviderKind) -> Result<Box<dyn ProviderAdapter>, IpcError> {
    match kind {
        ProviderKind::Anthropic => Ok(Box::new(anthropic::AnthropicAdapter::new())),
        ProviderKind::OpenAi => Ok(Box::new(openai::OpenAiAdapter::new())),
        ProviderKind::OpenAiCompatible => Ok(Box::new(openai_compat::OpenAiCompatAdapter::new())),
        ProviderKind::Gemini => Ok(Box::new(gemini::GeminiAdapter::new())),
        ProviderKind::Ollama => Ok(Box::new(ollama::OllamaAdapter::new())),
        other => Err(IpcError::new(
            "ai.request",
            format!("No provider adapter is available for {other:?} yet."),
        )),
    }
}

pub(crate) fn default_base(kind: ProviderKind) -> Option<&'static str> {
    match kind {
        ProviderKind::Anthropic => Some("https://api.anthropic.com"),
        ProviderKind::OpenAi => Some("https://api.openai.com"),
        ProviderKind::OpenAiCompatible => None,
        ProviderKind::Gemini => Some("https://generativelanguage.googleapis.com"),
        ProviderKind::Ollama => Some("http://127.0.0.1:11434"),
    }
}
