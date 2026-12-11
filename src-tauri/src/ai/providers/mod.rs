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

/// Decoded image limit for one request block.
pub(crate) const MAX_IMAGE_BYTES: usize = 5 * 1024 * 1024;

/// Validate image blocks: PNG or JPEG, at most 5 MB decoded.
pub(crate) fn image_inputs(request: &GenerateRequest) -> Result<Vec<(&str, &str)>, IpcError> {
    use base64::Engine;
    let mut out = Vec::new();
    for block in &request.user {
        if let crate::ai::types::UserBlock::Image {
            media_type,
            data_base64,
        } = block
        {
            if !matches!(media_type.as_str(), "image/png" | "image/jpeg") {
                return Err(IpcError::new(
                    "ai.request",
                    "Only PNG and JPEG images are supported.",
                ));
            }
            let decoded = base64::engine::general_purpose::STANDARD
                .decode(data_base64)
                .map_err(|_| IpcError::new("ai.request", "Image data is not valid base64."))?;
            if decoded.len() > MAX_IMAGE_BYTES {
                return Err(IpcError::new("ai.request", "Image exceeds the 5 MB limit."));
            }
            out.push((media_type.as_str(), data_base64.as_str()));
        }
    }
    Ok(out)
}

/// Refuse an image request when the model is known not to accept images.
pub(crate) fn require_vision(
    request: &GenerateRequest,
    known: Option<bool>,
) -> Result<(), IpcError> {
    let has_image = request
        .user
        .iter()
        .any(|block| matches!(block, crate::ai::types::UserBlock::Image { .. }));
    if has_image && known == Some(false) {
        return Err(IpcError::new(
            "ai.request",
            "This model does not accept image input.",
        ));
    }
    Ok(())
}

pub(crate) trait ProviderAdapter: Send {
    /// Record whether the target model lists a thinking capability, for
    /// adapters that can disable thinking per role. Default: ignored.
    fn note_model_thinking(&mut self, _supports_thinking: bool) {}
    /// Record whether the target model accepts images. `None` is unknown.
    fn note_model_vision(&mut self, _supports_vision: Option<bool>) {}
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
