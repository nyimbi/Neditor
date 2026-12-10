use serde_json::Value;

use super::{
    health::Health,
    locality::{is_loopback, RuntimeKind},
    openai_runtime::OpenAiRuntime,
    registry::{Capability, LocalModel, LocalModelHealth},
    runtime::{Features, LocalRuntime, Runtime},
};
use crate::{
    ai::{providers::ProviderAdapter, types::Role},
    ipc_error::IpcError,
};

/// `LocalRuntime` for Unsloth Studio: OpenAI-compatible chat and embeddings,
/// model entries carrying `loaded`, and image generation at
/// `/v1/images/generations` (consumed by L11.2). A studio API key is required
/// by the server (401 surfaces as `ai.auth`); the routing fields
/// `provider_id`, `provider_type`, and `enable_tools` are never sent.
pub(crate) struct UnslothRuntime {
    inner: OpenAiRuntime,
}

impl UnslothRuntime {
    pub(crate) fn new(base: reqwest::Url) -> Self {
        let mut inner = OpenAiRuntime::new(RuntimeKind::Unsloth, base);
        inner.runtime.features = Features {
            chat: true,
            completion: true,
            embed: true,
            rerank: false,
            image_gen: true,
            vision: false,
            json_schema: false,
            load_control: false,
        };
        UnslothRuntime { inner }
    }
}

#[async_trait::async_trait]
impl LocalRuntime for UnslothRuntime {
    fn info(&self) -> &Runtime {
        self.inner.info()
    }

    async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
        let value = self.inner.get_json("/v1/models").await?;
        let entries = value.get("data").and_then(Value::as_array).ok_or_else(|| {
            IpcError::new("ai.badResponse", "Model list response had no data array.")
        })?;
        let remote_host = if is_loopback(&self.inner.runtime.base) {
            None
        } else {
            self.inner.runtime.base.host_str().map(str::to_string)
        };
        let runtime_id = self
            .inner
            .runtime
            .base
            .to_string()
            .trim_end_matches('/')
            .to_string();
        let mut models: Vec<LocalModel> = entries
            .iter()
            .filter_map(|entry| {
                let name = entry.get("id").and_then(Value::as_str)?.trim();
                if name.is_empty() {
                    return None;
                }
                Some(LocalModel {
                    runtime_id: runtime_id.clone(),
                    name: name.to_string(),
                    digest: String::new(),
                    size_bytes: 0,
                    capabilities: vec![Capability::Completion],
                    context_length: None,
                    embedding_length: None,
                    remote_host: remote_host.clone(),
                    loaded: entry
                        .get("loaded")
                        .and_then(Value::as_bool)
                        .unwrap_or(false),
                    vram_bytes: 0,
                    health: LocalModelHealth::Untested,
                })
            })
            .collect();
        models.sort_by(|left, right| left.name.cmp(&right.name));
        Ok(models)
    }

    async fn probe(&self, model: &str, role: Role) -> Health {
        self.inner.probe(model, role).await
    }

    fn adapter(&self, role: Role) -> Box<dyn ProviderAdapter> {
        self.inner.adapter(role)
    }

    async fn embed(
        &self,
        model: &str,
        inputs: &[Value],
        dimensions: Option<u32>,
    ) -> Result<Vec<Vec<f32>>, IpcError> {
        self.inner.embed(model, inputs, dimensions).await
    }

    async fn rerank(
        &self,
        model: &str,
        query: &str,
        documents: &[String],
    ) -> Result<Vec<f32>, IpcError> {
        self.inner.rerank(model, query, documents).await
    }

    async fn unload(&self, model: &str) -> Result<(), IpcError> {
        self.inner.unload(model).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::fake_runtime::serve;
    use tiny_http::{Header, Response, Server};

    #[tokio::test]
    async fn models_carry_the_loaded_flag() {
        let fake = serve("tests/fixtures/runtimes/unsloth/handwritten");
        let runtime = UnslothRuntime::new(reqwest::Url::parse(&fake.base).expect("url"));
        assert!(runtime.info().features.image_gen);
        let models = runtime.models().await.expect("models");
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].name, "test-model");
        assert!(models[0].loaded);
    }

    #[tokio::test]
    async fn recorded_bodies_contain_no_forbidden_fields() {
        let fake = serve("tests/fixtures/runtimes/unsloth/handwritten");
        let runtime = UnslothRuntime::new(reqwest::Url::parse(&fake.base).expect("url"));
        // The probe body is built by the shared OpenAI-compatible path.
        let _ = runtime.probe("test-model", Role::Writing).await;
        for request in fake.requests() {
            for forbidden in ["provider_id", "provider_type", "enable_tools"] {
                assert!(
                    !request.body.contains(forbidden),
                    "forbidden field {forbidden} in body: {}",
                    request.body
                );
            }
        }
    }

    #[tokio::test]
    async fn unauthorized_is_ai_auth() {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let base = reqwest::Url::parse(&format!("http://{}", server.server_addr())).expect("url");
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let header = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                    .expect("header");
                let _ = request.respond(
                    Response::from_string("{\"error\":\"invalid key\"}")
                        .with_status_code(401)
                        .with_header(header),
                );
            }
        });
        let runtime = UnslothRuntime::new(base);
        let error = runtime.models().await.expect_err("401");
        assert_eq!(error.code, "ai.auth");
    }
}
