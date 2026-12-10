use serde_json::Value;

use super::{health::Health, locality::RuntimeKind, registry::LocalModel};
use crate::{ai::providers::ProviderAdapter, ai::types::Role, ipc_error::IpcError};

/// A detected local runtime: what it is, where it lives, what it reported,
/// and which feature families it offers at the server level. Per-model
/// capabilities still come from the registry and probes, never from names.
#[derive(Debug, Clone)]
pub(crate) struct Runtime {
    pub id: String,
    pub kind: RuntimeKind,
    pub base: reqwest::Url,
    pub version: Option<String>,
    pub features: Features,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct Features {
    pub chat: bool,
    pub completion: bool,
    pub embed: bool,
    pub rerank: bool,
    pub image_gen: bool,
    pub vision: bool,
    pub json_schema: bool,
    pub load_control: bool,
}

/// The error for a method whose feature the runtime does not offer.
pub(crate) fn unsupported(feature: &str) -> IpcError {
    IpcError::new(
        "ai.unsupported",
        format!("This runtime does not support {feature}."),
    )
}

#[async_trait::async_trait]
pub(crate) trait LocalRuntime: Send + Sync {
    fn info(&self) -> &Runtime;
    async fn models(&self) -> Result<Vec<LocalModel>, IpcError>;
    async fn probe(&self, model: &str, role: Role) -> Health;
    fn adapter(&self, role: Role) -> Box<dyn ProviderAdapter>;
    async fn embed(
        &self,
        model: &str,
        inputs: &[Value],
        dimensions: Option<u32>,
    ) -> Result<Vec<Vec<f32>>, IpcError>;
    async fn rerank(
        &self,
        model: &str,
        query: &str,
        documents: &[String],
    ) -> Result<Vec<f32>, IpcError>;
    async fn unload(&self, model: &str) -> Result<(), IpcError>;
}
