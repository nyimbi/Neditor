use std::time::Duration;

use serde_json::Value;

use super::{
    health::{probe_model, Health},
    locality::RuntimeKind,
    registry::{list_local_models, LocalModel},
    runtime::{unsupported, Features, LocalRuntime, Runtime},
};
use crate::{
    ai::{providers::ollama::OllamaAdapter, providers::ProviderAdapter, types::Role},
    ipc_error::IpcError,
};

const VERSION_TIMEOUT: Duration = Duration::from_millis(500);
const EMBED_TIMEOUT: Duration = Duration::from_secs(120);

/// `LocalRuntime` over a plain Ollama server, delegating to the registry
/// listing (L02.1), the health probes (L02.2), and the Ollama provider
/// adapter (R02.4).
pub(crate) struct OllamaRuntime {
    runtime: Runtime,
}

impl OllamaRuntime {
    pub(crate) fn new(base: reqwest::Url) -> Self {
        let id = base.to_string();
        OllamaRuntime {
            runtime: Runtime {
                id,
                kind: RuntimeKind::Ollama,
                base,
                version: None,
                features: Features {
                    chat: true,
                    completion: true,
                    embed: true,
                    rerank: false,
                    image_gen: false,
                    vision: true,
                    json_schema: true,
                    load_control: true,
                },
            },
        }
    }

    /// Connect and read the server version from `GET /api/version`. Detection
    /// requests carry no key.
    pub(crate) async fn connect(base: reqwest::Url) -> Result<Self, IpcError> {
        let mut runtime = OllamaRuntime::new(base);
        let version = crate::ai::http::client()
            .get(runtime.runtime.base.join("/api/version").map_err(|error| {
                IpcError::new("ai.request", format!("Invalid Ollama endpoint: {error}"))
            })?)
            .timeout(VERSION_TIMEOUT)
            .send()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
            .error_for_status()
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
            .json::<Value>()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
            .get("version")
            .and_then(Value::as_str)
            .map(str::to_string);
        runtime.runtime.version = version;
        Ok(runtime)
    }

    fn base_string(&self) -> String {
        self.runtime
            .base
            .to_string()
            .trim_end_matches('/')
            .to_string()
    }
}

#[async_trait::async_trait]
impl LocalRuntime for OllamaRuntime {
    fn info(&self) -> &Runtime {
        &self.runtime
    }

    async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
        let client = crate::ai::http::client();
        list_local_models(&self.base_string(), &client).await
    }

    async fn probe(&self, model: &str, role: Role) -> Health {
        probe_model(&self.base_string(), model, role).await
    }

    fn adapter(&self, _role: Role) -> Box<dyn ProviderAdapter> {
        Box::new(OllamaAdapter::new())
    }

    async fn embed(
        &self,
        model: &str,
        inputs: &[Value],
        dimensions: Option<u32>,
    ) -> Result<Vec<Vec<f32>>, IpcError> {
        let mut body = serde_json::json!({ "model": model, "input": inputs });
        if let Some(dimensions) = dimensions {
            body["dimensions"] = serde_json::json!(dimensions);
        }
        let url = self.runtime.base.join("/api/embed").map_err(|error| {
            IpcError::new("ai.request", format!("Invalid Ollama endpoint: {error}"))
        })?;
        let response = crate::ai::http::client()
            .post(url)
            .timeout(EMBED_TIMEOUT)
            .json(&body)
            .send()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        let status = response.status().as_u16();
        let text = response
            .text()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        if !(200..300).contains(&status) {
            let message = serde_json::from_str::<Value>(&text)
                .ok()
                .and_then(|value| {
                    value
                        .get("error")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                })
                .unwrap_or_else(|| text.trim().to_string());
            return Err(IpcError::new("ai.request", message));
        }
        let value: Value = serde_json::from_str(&text)
            .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))?;
        let embeddings = value
            .get("embeddings")
            .and_then(Value::as_array)
            .ok_or_else(|| {
                IpcError::new(
                    "ai.badResponse",
                    "Embedding response had no embeddings array.",
                )
            })?;
        if embeddings.len() != inputs.len() {
            return Err(IpcError::new(
                "ai.badResponse",
                "Embedding response count did not match the input count.",
            ));
        }
        let mut vectors = Vec::with_capacity(embeddings.len());
        for embedding in embeddings {
            let Some(values) = embedding.as_array() else {
                return Err(IpcError::new(
                    "ai.badResponse",
                    "Embedding response contained a non-vector entry.",
                ));
            };
            let mut vector = Vec::with_capacity(values.len());
            for item in values {
                let Some(number) = item.as_f64() else {
                    return Err(IpcError::new(
                        "ai.badResponse",
                        "Embedding vector contained a non-numeric value.",
                    ));
                };
                if !number.is_finite() {
                    return Err(IpcError::new(
                        "ai.badResponse",
                        "Embedding vector contained a non-finite value.",
                    ));
                }
                vector.push(number as f32);
            }
            vectors.push(vector);
        }
        Ok(vectors)
    }

    async fn rerank(
        &self,
        _model: &str,
        _query: &str,
        _documents: &[String],
    ) -> Result<Vec<f32>, IpcError> {
        Err(unsupported("rerank"))
    }

    async fn unload(&self, model: &str) -> Result<(), IpcError> {
        let url = self.runtime.base.join("/api/generate").map_err(|error| {
            IpcError::new("ai.request", format!("Invalid Ollama endpoint: {error}"))
        })?;
        crate::ai::http::client()
            .post(url)
            .timeout(Duration::from_secs(30))
            .json(&serde_json::json!({ "model": model, "prompt": "", "keep_alive": 0 }))
            .send()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
            .error_for_status()
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tiny_http::{Header, Response, Server};

    fn start_fake() -> reqwest::Url {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let address =
            reqwest::Url::parse(&format!("http://{}", server.server_addr())).expect("url");
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let header = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                    .expect("header");
                let body = match request.url() {
                    url if url.starts_with("/api/version") => "{\"version\":\"0.9.0\"}",
                    url if url.starts_with("/api/tags") => {
                        "{\"models\":[{\"name\":\"llama-test\",\"digest\":\"sha256:x\",\"size\":100,\"capabilities\":[\"completion\"]}]}"
                    }
                    url if url.starts_with("/api/show") => {
                        "{\"model_info\":{\"llama.context_length\":8192},\"capabilities\":[\"completion\",\"tools\"]}"
                    }
                    url if url.starts_with("/api/ps") => "{\"models\":[]}",
                    url if url.starts_with("/api/embed") => {
                        "{\"embeddings\":[[0.1,0.2],[0.3,0.4]]}"
                    }
                    url if url.starts_with("/api/chat") => {
                        "{\"message\":{\"content\":\"OK\"}}"
                    }
                    _ => "{}",
                };
                let _ = request.respond(Response::from_string(body).with_header(header));
            }
        });
        address
    }

    #[tokio::test]
    async fn models_and_embed_against_a_fake() {
        let runtime = OllamaRuntime::connect(start_fake()).await.expect("connect");
        assert_eq!(runtime.info().kind, RuntimeKind::Ollama);
        assert_eq!(runtime.info().version.as_deref(), Some("0.9.0"));
        assert!(runtime.info().features.embed);
        assert!(!runtime.info().features.rerank);

        let models = runtime.models().await.expect("models");
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].name, "llama-test");
        assert_eq!(models[0].context_length, Some(8192));

        let vectors = runtime
            .embed(
                "llama-test",
                &[serde_json::json!("a"), serde_json::json!("b")],
                None,
            )
            .await
            .expect("embed");
        assert_eq!(vectors, vec![vec![0.1f32, 0.2], vec![0.3, 0.4]]);

        let health = runtime.probe("llama-test", Role::Writing).await;
        assert!(health.ok, "probe: {:?}", health.error);
    }

    #[tokio::test]
    async fn rerank_is_unsupported() {
        let runtime = OllamaRuntime::new(start_fake());
        let error = runtime
            .rerank("llama-test", "query", &["doc".to_string()])
            .await
            .expect_err("rerank unsupported");
        assert_eq!(error.code, "ai.unsupported");
    }
}
