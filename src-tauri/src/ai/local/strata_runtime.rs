use serde_json::Value;

use super::{
    health::Health,
    locality::RuntimeKind,
    openai_runtime::OpenAiRuntime,
    registry::LocalModel,
    runtime::{unsupported, Features, LocalRuntime, Runtime},
};
use crate::{
    ai::{
        providers::{openai_compat::OpenAiCompatAdapter, ProviderAdapter},
        sse::{Frame, Framing},
        types::{ApiKey, GenerateRequest, Role, StreamEvent},
    },
    ipc_error::IpcError,
};

/// OpenAI-compatible adapter that adds `response_format` JSON schema when the
/// request carries one, as Strata expects. Everything else delegates to the
/// shared adapter's parsing.
struct StrataAdapter {
    inner: OpenAiCompatAdapter,
}

impl ProviderAdapter for StrataAdapter {
    fn framing(&self) -> Framing {
        self.inner.framing()
    }

    fn build(
        &self,
        client: &reqwest::Client,
        base: &reqwest::Url,
        request: &GenerateRequest,
        key: Option<&ApiKey>,
    ) -> Result<reqwest::RequestBuilder, IpcError> {
        let url = base.join("/v1/chat/completions").map_err(|error| {
            IpcError::new("ai.request", format!("Invalid runtime endpoint: {error}"))
        })?;
        let mut body = crate::ai::providers::openai_compat::request_body(request);
        if let Some(schema) = &request.json_schema {
            body["response_format"] = serde_json::json!({
                "type": "json_schema",
                "json_schema": { "name": "strata", "schema": schema, "strict": true }
            });
        }
        let mut builder = client.post(url).json(&body);
        if let Some(key) = key {
            builder = builder.bearer_auth(key.expose());
        }
        Ok(builder)
    }

    fn parse(&mut self, frame: &Frame) -> Result<Vec<StreamEvent>, IpcError> {
        self.inner.parse(frame)
    }

    fn finish(&mut self) -> Result<Vec<StreamEvent>, IpcError> {
        self.inner.finish()
    }
}

/// `LocalRuntime` for Strata: OpenAI-compatible chat over a single model
/// (the request's model name is ignored by the server), `response_format`
/// JSON schema support, and no embeddings. The `strata_mcp` surface is
/// never called or sent.
pub(crate) struct StrataRuntime {
    inner: OpenAiRuntime,
}

impl StrataRuntime {
    pub(crate) fn new(base: reqwest::Url) -> Self {
        let mut inner = OpenAiRuntime::new(RuntimeKind::Strata, base);
        inner.runtime.features = Features {
            chat: true,
            completion: true,
            embed: false,
            rerank: false,
            image_gen: false,
            vision: false,
            json_schema: true,
            load_control: false,
        };
        StrataRuntime { inner }
    }
}

#[async_trait::async_trait]
impl LocalRuntime for StrataRuntime {
    fn info(&self) -> &Runtime {
        self.inner.info()
    }

    async fn models(&self) -> Result<Vec<LocalModel>, IpcError> {
        let mut models = self.inner.models().await?;
        // Strata serves one model regardless of the requested name.
        models.truncate(1);
        Ok(models)
    }

    async fn probe(&self, model: &str, role: Role) -> Health {
        self.inner.probe(model, role).await
    }

    fn adapter(&self, _role: Role) -> Box<dyn ProviderAdapter> {
        Box::new(StrataAdapter {
            inner: OpenAiCompatAdapter::new(),
        })
    }

    async fn embed(
        &self,
        _model: &str,
        _inputs: &[Value],
        _dimensions: Option<u32>,
    ) -> Result<Vec<Vec<f32>>, IpcError> {
        Err(unsupported("embeddings"))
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
    use crate::{
        ai::types::{Effort, ProviderKind, UserBlock},
        tests::fake_runtime::serve,
    };
    use tiny_http::{Header, Response, Server};

    fn schema_request() -> GenerateRequest {
        GenerateRequest {
            run_id: "run-1".to_string(),
            provider: ProviderKind::OpenAiCompatible,
            endpoint: None,
            workspace_root: None,
            model: "ignored-name".to_string(),
            system: "You are a test.".to_string(),
            user: vec![UserBlock::Text {
                text: "Reply with JSON.".to_string(),
            }],
            history: vec![],
            max_output_tokens: 32,
            context_tokens: None,
            effort: Effort::Low,
            temperature: None,
            raw: false,
            json_schema: Some(serde_json::json!({
                "type": "object",
                "properties": { "name": { "type": "string" } },
                "required": ["name"]
            })),
            tools: vec![],
            timeout_idle_secs: 5,
            role: None,
        }
    }

    #[tokio::test]
    async fn recorded_body_adds_response_format_without_forbidden_fields() {
        let fake = serve("tests/fixtures/runtimes/strata/handwritten");
        let runtime = StrataRuntime::new(reqwest::Url::parse(&fake.base).expect("url"));
        assert!(runtime.info().features.json_schema);
        assert!(!runtime.info().features.embed);
        let base = reqwest::Url::parse(&fake.base).expect("url");
        let mut adapter = runtime.adapter(Role::Writing);
        let client = crate::ai::http::client();
        let response = adapter
            .build(&client, &base, &schema_request(), None)
            .expect("build")
            .send()
            .await
            .expect("send");
        assert_eq!(response.status().as_u16(), 200);
        let recorded = fake
            .requests()
            .into_iter()
            .find(|request| request.path == "/v1/chat/completions")
            .expect("chat request recorded");
        assert!(
            !recorded.body.contains("strata_mcp"),
            "forbidden field in body: {}",
            recorded.body
        );
        let body: Value = serde_json::from_str(&recorded.body).expect("body json");
        assert_eq!(
            body["response_format"]["type"],
            serde_json::json!("json_schema")
        );
        assert_eq!(
            body["response_format"]["json_schema"]["schema"]["required"],
            serde_json::json!(["name"])
        );
    }

    #[tokio::test]
    async fn embeddings_are_unsupported() {
        let runtime =
            StrataRuntime::new(reqwest::Url::parse("http://127.0.0.1:8000").expect("url"));
        let error = runtime
            .embed("any", &[serde_json::json!("probe")], None)
            .await
            .expect_err("embed unsupported");
        assert_eq!(error.code, "ai.unsupported");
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
        let runtime = StrataRuntime::new(base);
        let error = runtime.models().await.expect_err("401");
        assert_eq!(error.code, "ai.auth");
    }
}
