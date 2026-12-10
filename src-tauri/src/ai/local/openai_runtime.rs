use std::{collections::HashMap, sync::Mutex, time::Duration};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::Value;

use super::{
    health::Health,
    locality::{is_loopback, RuntimeKind},
    registry::{Capability, LocalModel, LocalModelHealth},
    runtime::{unsupported, Features, LocalRuntime, Runtime},
};
use crate::{
    ai::{
        errors,
        providers::{openai_compat::OpenAiCompatAdapter, ProviderAdapter},
        types::{GenerateRequest, ProviderKind, Role},
    },
    ipc_error::IpcError,
};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const PROBE_TIMEOUT: Duration = Duration::from_secs(120);
const SQUARE_PNG: &[u8] = include_bytes!("../../../resources/probe/square-8.png");
const RED_CIRCLE_PNG: &[u8] = include_bytes!("../../../resources/probe/red-circle-64.png");

/// `LocalRuntime` for the OpenAI-compatible server family: llama.cpp, vLLM,
/// LM Studio, and anything else speaking `/v1` (Generic). Only standard
/// OpenAI fields are ever sent; capability beyond the table is probed, never
/// assumed from a model name.
pub(crate) struct OpenAiRuntime {
    pub(crate) runtime: Runtime,
    json_schema_cache: Mutex<HashMap<String, bool>>,
}

impl OpenAiRuntime {
    pub(crate) fn new(kind: RuntimeKind, base: reqwest::Url) -> Self {
        let features = match kind {
            RuntimeKind::LlamaCpp => Features {
                chat: true,
                completion: true,
                embed: true,
                rerank: true,
                image_gen: false,
                vision: false,
                json_schema: false,
                load_control: false,
            },
            _ => Features {
                chat: true,
                completion: true,
                embed: true,
                rerank: false,
                image_gen: false,
                vision: false,
                json_schema: false,
                load_control: false,
            },
        };
        OpenAiRuntime {
            runtime: Runtime {
                id: base.to_string(),
                kind,
                base,
                version: None,
                features,
            },
            json_schema_cache: Mutex::new(HashMap::new()),
        }
    }

    fn base_string(&self) -> String {
        self.runtime
            .base
            .to_string()
            .trim_end_matches('/')
            .to_string()
    }

    pub(crate) async fn get_json(&self, path: &str) -> Result<Value, IpcError> {
        self.request_json(path, None, REQUEST_TIMEOUT).await
    }

    pub(crate) async fn request_json(
        &self,
        path: &str,
        body: Option<Value>,
        timeout: Duration,
    ) -> Result<Value, IpcError> {
        let url = self.runtime.base.join(path).map_err(|error| {
            IpcError::new("ai.request", format!("Invalid runtime endpoint: {error}"))
        })?;
        let builder = match body {
            Some(body) => crate::ai::http::client().post(url).json(&body),
            None => crate::ai::http::client().get(url),
        };
        let response = builder
            .timeout(timeout)
            .send()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        let status = response.status().as_u16();
        let text = response
            .text()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        if !(200..300).contains(&status) {
            return Err(errors::classify(status, &text));
        }
        serde_json::from_str(&text)
            .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))
    }

    /// Probe (once per model, then cached) whether the server honours a
    /// two-field JSON schema via `response_format`. Without support, callers
    /// validate client-side as in L04.2.
    pub(crate) async fn supports_json_schema(&self, model: &str) -> bool {
        if let Ok(cache) = self.json_schema_cache.lock() {
            if let Some(cached) = cache.get(model) {
                return *cached;
            }
        }
        let schema = serde_json::json!({
            "type": "object",
            "strict": true,
            "properties": {
                "name": { "type": "string" },
                "value": { "type": "string" }
            },
            "required": ["name", "value"],
            "additionalProperties": false
        });
        let body = serde_json::json!({
            "model": model,
            "messages": [{ "role": "user", "content": "Reply with a JSON object with fields name and value." }],
            "max_tokens": 32,
            "stream": false,
            "response_format": {
                "type": "json_schema",
                "json_schema": { "name": "probe", "schema": schema, "strict": true }
            }
        });
        let supported = match self
            .request_json("/v1/chat/completions", Some(body), PROBE_TIMEOUT)
            .await
        {
            Ok(value) => {
                let content = value
                    .get("choices")
                    .and_then(Value::as_array)
                    .and_then(|choices| choices.first())
                    .and_then(|choice| choice.get("message"))
                    .and_then(|message| message.get("content"))
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                serde_json::from_str::<Value>(content)
                    .map(|parsed| {
                        parsed.get("name").and_then(Value::as_str).is_some()
                            && parsed.get("value").and_then(Value::as_str).is_some()
                    })
                    .unwrap_or(false)
            }
            Err(_) => false,
        };
        if let Ok(mut cache) = self.json_schema_cache.lock() {
            cache.insert(model.to_string(), supported);
        }
        supported
    }

    async fn chat_probe(
        &self,
        model: &str,
        content: Value,
        max_tokens: u32,
        temperature: Option<f32>,
    ) -> Result<String, String> {
        let mut body = serde_json::json!({
            "model": model,
            "messages": [{ "role": "user", "content": content }],
            "stream": false,
            "max_tokens": max_tokens,
        });
        if let Some(temperature) = temperature {
            body["temperature"] = serde_json::json!(temperature);
        }
        let value = self
            .request_json("/v1/chat/completions", Some(body), PROBE_TIMEOUT)
            .await
            .map_err(|error| error.message)?;
        Ok(value
            .get("choices")
            .and_then(Value::as_array)
            .and_then(|choices| choices.first())
            .and_then(|choice| choice.get("message"))
            .and_then(|message| message.get("content"))
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string())
    }
}

#[async_trait::async_trait]
impl LocalRuntime for OpenAiRuntime {
    fn info(&self) -> &Runtime {
        &self.runtime
    }

    async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
        let value = self.get_json("/v1/models").await?;
        let entries = value.get("data").and_then(Value::as_array).ok_or_else(|| {
            IpcError::new("ai.badResponse", "Model list response had no data array.")
        })?;
        let context_length = if self.runtime.kind == RuntimeKind::LlamaCpp {
            self.get_json("/props").await.ok().and_then(|props| {
                props
                    .get("default_generation_settings")
                    .and_then(|settings| settings.get("n_ctx"))
                    .and_then(Value::as_u64)
            })
        } else {
            None
        };
        let remote_host = if is_loopback(&self.runtime.base) {
            None
        } else {
            self.runtime.base.host_str().map(str::to_string)
        };
        let mut models: Vec<LocalModel> = entries
            .iter()
            .filter_map(|entry| {
                let name = entry.get("id").and_then(Value::as_str)?.trim();
                if name.is_empty() {
                    return None;
                }
                Some(LocalModel {
                    runtime_id: self.base_string(),
                    name: name.to_string(),
                    digest: String::new(),
                    size_bytes: 0,
                    capabilities: vec![Capability::Completion],
                    context_length,
                    embedding_length: None,
                    remote_host: remote_host.clone(),
                    loaded: false,
                    vram_bytes: 0,
                    health: LocalModelHealth::Untested,
                })
            })
            .collect();
        models.sort_by(|left, right| left.name.cmp(&right.name));
        Ok(models)
    }

    async fn probe(&self, model: &str, role: Role) -> Health {
        let result: Result<Option<String>, String> = match role {
            Role::Writing | Role::Fast | Role::Ghost | Role::Agent => {
                match self
                    .chat_probe(model, serde_json::json!("Reply OK."), 1, None)
                    .await
                {
                    Ok(content) if !content.trim().is_empty() => Ok(None),
                    Ok(_) => Err("completion probe returned an empty response".to_string()),
                    Err(message) => Err(message),
                }
            }
            Role::Vision => {
                let content = serde_json::json!([
                    { "type": "text", "text": "Describe this image in one word." },
                    { "type": "image_url", "image_url": { "url": format!("data:image/png;base64,{}", STANDARD.encode(SQUARE_PNG)) } }
                ]);
                match self.chat_probe(model, content, 16, None).await {
                    Ok(content) if !content.trim().is_empty() => Ok(Some(content)),
                    Ok(_) => Err("vision probe returned an empty response".to_string()),
                    Err(message) => Err(message),
                }
            }
            Role::Embedding => match self.embed(model, &[serde_json::json!("probe")], None).await {
                Ok(_) => Ok(None),
                Err(error) => Err(error.message),
            },
            Role::AssetEmbedding => {
                let input = serde_json::json!([
                    { "type": "text", "text": "probe" },
                    { "type": "image_url", "image_url": { "url": format!("data:image/png;base64,{}", STANDARD.encode(SQUARE_PNG)) } }
                ]);
                match self.embed(model, &[input], None).await {
                    Ok(_) => Ok(None),
                    Err(error) => Err(error.message),
                }
            }
            Role::Tracer => {
                let content = serde_json::json!([
                    { "type": "text", "text": " SVG:" },
                    { "type": "image_url", "image_url": { "url": format!("data:image/png;base64,{}", STANDARD.encode(RED_CIRCLE_PNG)) } }
                ]);
                match self.chat_probe(model, content, 2000, Some(0.0)).await {
                    Ok(content) if !content.trim().is_empty() => Ok(Some(content)),
                    Ok(_) => Err("tracer probe returned an empty response".to_string()),
                    Err(message) => Err(message),
                }
            }
        };
        match result {
            Ok(output) => Health {
                ok: true,
                error: None,
                output,
            },
            Err(message) => Health {
                ok: false,
                error: Some(message),
                output: None,
            },
        }
    }

    fn adapter(&self, _role: Role) -> Box<dyn ProviderAdapter> {
        Box::new(OpenAiCompatAdapter::new())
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
        let value = self
            .request_json("/v1/embeddings", Some(body), PROBE_TIMEOUT)
            .await?;
        let mut entries = value
            .get("data")
            .and_then(Value::as_array)
            .ok_or_else(|| {
                IpcError::new("ai.badResponse", "Embedding response had no data array.")
            })?
            .clone();
        entries.sort_by_key(|entry| entry.get("index").and_then(Value::as_u64).unwrap_or(0));
        if entries.len() != inputs.len() {
            return Err(IpcError::new(
                "ai.badResponse",
                "Embedding response count did not match the input count.",
            ));
        }
        let mut vectors = Vec::with_capacity(entries.len());
        for entry in &entries {
            let Some(values) = entry.get("embedding").and_then(Value::as_array) else {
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
        model: &str,
        query: &str,
        documents: &[String],
    ) -> Result<Vec<f32>, IpcError> {
        if self.runtime.kind != RuntimeKind::LlamaCpp {
            return Err(unsupported("rerank"));
        }
        let body = serde_json::json!({
            "model": model,
            "query": query,
            "documents": documents,
            "top_n": documents.len(),
        });
        let value = self
            .request_json("/reranking", Some(body), PROBE_TIMEOUT)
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

    async fn unload(&self, _model: &str) -> Result<(), IpcError> {
        Err(unsupported("load control"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        ai::{
            gateway::{run, EgressPolicy},
            types::{Effort, GenerateRequest, StreamEvent, UserBlock},
        },
        tests::fake_runtime::serve,
    };
    use tokio_util::sync::CancellationToken;

    #[tokio::test]
    async fn list_against_the_vllm_fixture() {
        let fake = serve("tests/fixtures/runtimes/vllm/handwritten");
        let runtime = OpenAiRuntime::new(
            RuntimeKind::Vllm,
            reqwest::Url::parse(&fake.base).expect("url"),
        );
        let models = runtime.models().await.expect("models");
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].name, "test-model");
        assert_eq!(models[0].runtime_id, fake.base);
        assert_eq!(models[0].capabilities, vec![Capability::Completion]);
    }

    #[tokio::test]
    async fn stream_against_the_fixture_sends_only_standard_fields() {
        let fake = serve("tests/fixtures/runtimes/vllm/handwritten");
        let request = GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::OpenAiCompatible,
            endpoint: Some(fake.base.clone()),
            workspace_root: None,
            model: "test-model".to_string(),
            system: "You are a test.".to_string(),
            user: vec![UserBlock::Text {
                text: "Hello".to_string(),
            }],
            history: vec![],
            max_output_tokens: 16,
            context_tokens: None,
            effort: Effort::Low,
            temperature: None,
            raw: false,
            json_schema: None,
            tools: vec![],
            timeout_idle_secs: 5,
            role: None,
        };
        let mut events = Vec::new();
        run(
            request,
            None,
            |event| events.push(event),
            CancellationToken::new(),
            EgressPolicy {
                remote_allowed: true,
                local_only: false,
                user_trusts_url: false,
                runtime_kind: Some(RuntimeKind::Vllm),
            },
        )
        .await
        .expect("stream");
        assert!(events.contains(&StreamEvent::Text {
            delta: "Hi".to_string()
        }));
        let recorded = fake
            .requests()
            .into_iter()
            .find(|request| request.path == "/v1/chat/completions")
            .expect("chat request recorded");
        let body: Value = serde_json::from_str(&recorded.body).expect("body json");
        for forbidden in ["keep_alive", "think", "options", "raw", "num_ctx"] {
            assert!(
                body.get(forbidden).is_none(),
                "non-standard field {forbidden} sent"
            );
        }
    }

    #[tokio::test]
    async fn error_and_unauthorized_fixtures_surface() {
        let fake = serve("tests/fixtures/runtimes/vllm/handwritten");
        let runtime = OpenAiRuntime::new(
            RuntimeKind::Vllm,
            reqwest::Url::parse(&fake.base).expect("url"),
        );
        // No /v1/embeddings route in the fixture: an error, not empty success.
        let error = runtime
            .embed("test-model", &[serde_json::json!("probe")], None)
            .await
            .expect_err("embed error");
        assert_eq!(error.code, "ai.model");

        let unauthorized = crate::ai::http::client()
            .get(format!("{}/v1/unauthorized", fake.base))
            .send()
            .await
            .expect("request");
        assert_eq!(unauthorized.status().as_u16(), 401);
    }

    #[tokio::test]
    async fn rerank_is_llamacpp_only() {
        let fake = serve("tests/fixtures/runtimes/vllm/handwritten");
        let vllm = OpenAiRuntime::new(
            RuntimeKind::Vllm,
            reqwest::Url::parse(&fake.base).expect("url"),
        );
        let error = vllm
            .rerank("test-model", "query", &["doc".to_string()])
            .await
            .expect_err("rerank unsupported");
        assert_eq!(error.code, "ai.unsupported");
    }
}
