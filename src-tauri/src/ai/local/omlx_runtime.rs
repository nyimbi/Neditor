use std::time::Duration;

use serde_json::Value;

use super::{
    health::Health,
    locality::{classify_locality, is_loopback, ModelFacts, RuntimeKind},
    openai_runtime::OpenAiRuntime,
    registry::{Capability, LocalModel, LocalModelHealth},
    runtime::{Features, LocalRuntime, Runtime},
};
use crate::{
    ai::{providers::ProviderAdapter, types::Role},
    ipc_error::IpcError,
};

const FACTS_TIMEOUT: Duration = Duration::from_secs(5);

fn cluster_host(entry: &Value) -> Option<String> {
    let cluster = entry.get("cluster")?;
    if let Some(host) = cluster.as_str() {
        if !host.is_empty() {
            return Some(host.to_string());
        }
        return None;
    }
    ["host", "hostname", "node", "address"]
        .iter()
        .filter_map(|key| cluster.get(*key).and_then(Value::as_str))
        .find(|host| !host.is_empty())
        .map(str::to_string)
}

/// Locality facts from one `/v1/models/status` entry: a model is distributed
/// (remote) when the status says so or carries a cluster.
pub(crate) fn model_facts_from_status(entry: &Value) -> ModelFacts {
    let distributed = entry
        .get("distributed")
        .and_then(Value::as_bool)
        .unwrap_or(false)
        || entry
            .get("cluster")
            .is_some_and(|cluster| !cluster.is_null());
    ModelFacts {
        shown: true,
        remote_host: cluster_host(entry),
        remote_model: None,
        distributed,
        thinking: false,
        tools: false,
        vision: true,
    }
}

/// Facts for one oMLX model from `/v1/models/status`. Any error gives
/// `shown: false`, mirroring the Ollama facts contract.
pub(crate) async fn omlx_facts(base: &reqwest::Url, model: &str) -> ModelFacts {
    let Ok(url) = base.join("/v1/models/status") else {
        return ModelFacts::default();
    };
    let Ok(response) = crate::ai::http::client()
        .get(url)
        .timeout(FACTS_TIMEOUT)
        .send()
        .await
    else {
        return ModelFacts::default();
    };
    if !response.status().is_success() {
        return ModelFacts::default();
    }
    let Ok(value) = response.json::<Value>().await else {
        return ModelFacts::default();
    };
    let Some(entries) = value.as_array() else {
        return ModelFacts::default();
    };
    entries
        .iter()
        .find(|entry| entry.get("id").and_then(Value::as_str) == Some(model))
        .map(model_facts_from_status)
        .unwrap_or_default()
}

fn capabilities_for_status(entry: &Value, plain: &[Capability]) -> Vec<Capability> {
    if let Some(values) = entry.get("capabilities").and_then(Value::as_array) {
        let mut present: Vec<Capability> = Vec::new();
        for value in values {
            let capability = match value.as_str() {
                Some("completion") => Some(Capability::Completion),
                Some("vision") => Some(Capability::Vision),
                Some("embedding") => Some(Capability::Embedding),
                Some("tools") => Some(Capability::Tools),
                Some("thinking") => Some(Capability::Thinking),
                Some("insert") => Some(Capability::Insert),
                _ => None,
            };
            if let Some(capability) = capability {
                if !present.contains(&capability) {
                    present.push(capability);
                }
            }
        }
        if !present.is_empty() {
            return present;
        }
    }
    match entry.get("model_type").and_then(Value::as_str) {
        Some("vlm") => vec![Capability::Completion, Capability::Vision],
        _ => plain.to_vec(),
    }
}

/// `LocalRuntime` for oMLX servers: OpenAI-compatible chat/embeddings plus
/// the `/v1/models/status` join, `/v1/rerank`, and per-model load/unload.
/// The `/v1/web/*` and `/v1/mcp/*` surfaces are never called.
pub(crate) struct OmlxRuntime {
    inner: OpenAiRuntime,
}

impl OmlxRuntime {
    pub(crate) fn new(base: reqwest::Url) -> Self {
        let mut inner = OpenAiRuntime::new(RuntimeKind::Omlx, base);
        inner.runtime.features = Features {
            chat: true,
            completion: true,
            embed: true,
            rerank: true,
            image_gen: false,
            vision: true,
            json_schema: false,
            load_control: true,
        };
        OmlxRuntime { inner }
    }

    /// Load one model on the server.
    pub(crate) async fn load(&self, model: &str) -> Result<(), IpcError> {
        self.inner
            .request_json(
                "/v1/models/load",
                Some(serde_json::json!({ "model": model })),
                Duration::from_secs(120),
            )
            .await?;
        Ok(())
    }

    async fn status_entries(&self) -> Vec<Value> {
        self.inner
            .get_json("/v1/models/status")
            .await
            .ok()
            .and_then(|value| value.as_array().cloned())
            .unwrap_or_default()
    }
}

#[async_trait::async_trait]
impl LocalRuntime for OmlxRuntime {
    fn info(&self) -> &Runtime {
        self.inner.info()
    }

    async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
        let plain = self.inner.models().await?;
        let statuses = self.status_entries().await;
        if statuses.is_empty() {
            return Ok(plain);
        }
        let by_id: std::collections::HashMap<String, Value> = statuses
            .iter()
            .filter_map(|entry| {
                entry
                    .get("id")
                    .and_then(Value::as_str)
                    .map(|id| (id.to_string(), entry.clone()))
            })
            .collect();
        let mut models: Vec<LocalModel> = plain
            .into_iter()
            .map(|mut model| {
                if let Some(status) = by_id.get(&model.name) {
                    let facts = model_facts_from_status(status);
                    model.capabilities = capabilities_for_status(status, &model.capabilities);
                    model.size_bytes = status
                        .get("estimated_size")
                        .and_then(Value::as_u64)
                        .unwrap_or(model.size_bytes);
                    model.context_length = status
                        .get("max_context_window")
                        .and_then(Value::as_u64)
                        .or(model.context_length);
                    model.embedding_length = status
                        .get("embedding_length")
                        .and_then(Value::as_u64)
                        .or(model.embedding_length);
                    model.loaded = status
                        .get("loaded")
                        .and_then(Value::as_bool)
                        .unwrap_or(model.loaded);
                    if facts.distributed {
                        model.remote_host = facts
                            .remote_host
                            .or_else(|| Some("distributed".to_string()));
                    }
                }
                model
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
        let body = serde_json::json!({
            "model": model,
            "query": query,
            "documents": documents,
            "top_n": documents.len(),
        });
        let value = self
            .inner
            .request_json("/v1/rerank", Some(body), Duration::from_secs(120))
            .await?;
        let results = value
            .get("results")
            .and_then(Value::as_array)
            .ok_or_else(|| {
                IpcError::new("ai.badResponse", "Rerank response had no results array.")
            })?;
        let mut scores = vec![0.0f32; documents.len()];
        for result in results {
            let index = result.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
            let score = result
                .get("relevance_score")
                .and_then(Value::as_f64)
                .unwrap_or(0.0) as f32;
            if index < scores.len() {
                scores[index] = score;
            }
        }
        Ok(scores)
    }

    async fn unload(&self, model: &str) -> Result<(), IpcError> {
        self.inner
            .request_json(
                "/v1/models/unload",
                Some(serde_json::json!({ "model": model })),
                Duration::from_secs(30),
            )
            .await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::fake_runtime::serve;

    #[tokio::test]
    async fn status_mapping_joins_models_and_marks_distributed_remote() {
        let fake = serve("tests/fixtures/runtimes/omlx/handwritten");
        let runtime = OmlxRuntime::new(reqwest::Url::parse(&fake.base).expect("url"));
        let models = runtime.models().await.expect("models");
        assert_eq!(models.len(), 2);
        let local = models
            .iter()
            .find(|model| model.name == "test-model")
            .expect("local");
        assert_eq!(local.context_length, Some(131072));
        assert_eq!(local.size_bytes, 4661224676);
        assert!(local.loaded);
        assert_eq!(local.remote_host, None);
        assert_eq!(local.capabilities, vec![Capability::Completion]);

        let cluster = models
            .iter()
            .find(|model| model.name == "cluster-model")
            .expect("cluster");
        assert_eq!(
            cluster.capabilities,
            vec![Capability::Completion, Capability::Vision]
        );
        assert_eq!(cluster.remote_host.as_deref(), Some("node-2.local"));
        assert!(!cluster.loaded);

        let status_entry = serde_json::json!({
            "id": "cluster-model", "model_type": "vlm", "distributed": true,
            "cluster": { "host": "node-2.local" }
        });
        let facts = model_facts_from_status(&status_entry);
        assert!(facts.distributed);
        let url = reqwest::Url::parse("http://127.0.0.1:8000").expect("url");
        assert!(matches!(
            classify_locality(&url, RuntimeKind::Omlx, &facts, false),
            crate::ai::local::locality::Locality::Remote { .. }
        ));
        let local_facts = model_facts_from_status(&serde_json::json!({ "id": "m" }));
        assert!(!local_facts.distributed);
        assert!(is_loopback(&url));
    }

    #[tokio::test]
    async fn rerank_order_is_restored_to_input_order() {
        let fake = serve("tests/fixtures/runtimes/omlx/handwritten");
        let runtime = OmlxRuntime::new(reqwest::Url::parse(&fake.base).expect("url"));
        let scores = runtime
            .rerank(
                "test-model",
                "query",
                &["a".to_string(), "b".to_string(), "c".to_string()],
            )
            .await
            .expect("rerank");
        assert_eq!(scores.len(), 3);
        assert!((scores[0] - 0.9f32).abs() < 1e-6);
        assert!((scores[1] - 0.5f32).abs() < 1e-6);
        assert!((scores[2] - 0.1f32).abs() < 1e-6);
    }

    #[tokio::test]
    async fn forbidden_paths_are_never_requested() {
        let fake = serve("tests/fixtures/runtimes/omlx/handwritten");
        let runtime = OmlxRuntime::new(reqwest::Url::parse(&fake.base).expect("url"));
        let _ = runtime.models().await.expect("models");
        let _ = runtime
            .rerank("test-model", "q", &["d".to_string()])
            .await
            .expect("rerank");
        runtime.load("test-model").await.expect("load");
        runtime.unload("test-model").await.expect("unload");
        for request in fake.requests() {
            assert!(
                !request.path.starts_with("/v1/web/") && !request.path.starts_with("/v1/mcp/"),
                "forbidden path requested: {}",
                request.path
            );
        }
        assert!(fake
            .requests()
            .iter()
            .any(|request| request.path == "/v1/rerank"));
        assert!(fake
            .requests()
            .iter()
            .any(|request| request.path == "/v1/models/unload"));
    }

    #[test]
    fn features_offer_rerank_and_load_control() {
        let runtime = OmlxRuntime::new(reqwest::Url::parse("http://127.0.0.1:8000").expect("url"));
        assert_eq!(runtime.info().kind, RuntimeKind::Omlx);
        assert!(runtime.info().features.rerank);
        assert!(runtime.info().features.load_control);
        assert!(runtime.info().features.embed);
    }

    #[test]
    fn health_defaults_are_untested_in_the_join() {
        let health = LocalModelHealth::Untested;
        assert_eq!(
            serde_json::to_value(&health).expect("health"),
            serde_json::json!("untested")
        );
    }
}
