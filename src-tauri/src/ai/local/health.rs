use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::Duration,
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::registry::{enforce_registry_egress, normalize_base};

const SQUARE_PNG: &[u8] = include_bytes!("../../../resources/probe/square-8.png");
const RED_CIRCLE_PNG: &[u8] = include_bytes!("../../../resources/probe/red-circle-64.png");
const PROBE_TIMEOUT: Duration = Duration::from_secs(120);
const DIGEST_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Role {
    Writing,
    Fast,
    Ghost,
    Agent,
    Vision,
    Embedding,
    AssetEmbedding,
    Tracer,
}

impl Role {
    fn must_be_local(self) -> bool {
        matches!(self, Role::Ghost | Role::Embedding | Role::AssetEmbedding)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Health {
    pub ok: bool,
    pub error: Option<String>,
    pub output: Option<String>,
}

impl Health {
    fn success(output: Option<String>) -> Self {
        Health {
            ok: true,
            error: None,
            output,
        }
    }

    fn failure(message: impl Into<String>) -> Self {
        Health {
            ok: false,
            error: Some(message.into()),
            output: None,
        }
    }
}

fn health_cache() -> &'static Mutex<HashMap<String, Health>> {
    static CACHE: OnceLock<Mutex<HashMap<String, Health>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cache_key(base: &str, model: &str, digest: &str, role: Role) -> String {
    format!("{base}|{model}|{digest}|{role:?}")
}

fn server_error_message(status: u16, body: &str) -> String {
    let trimmed = body.trim();
    if let Ok(parsed) = serde_json::from_str::<Value>(trimmed) {
        if let Some(message) = parsed.get("error").and_then(Value::as_str) {
            if !message.trim().is_empty() {
                return message.to_string();
            }
        }
    }
    if !trimmed.is_empty() {
        return trimmed.chars().take(1000).collect();
    }
    format!("HTTP {status}")
}

async fn post_json(
    client: &reqwest::Client,
    url: String,
    body: Value,
    timeout: Duration,
) -> Result<Value, String> {
    let response = client
        .post(&url)
        .timeout(timeout)
        .json(&body)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status().as_u16();
    let text = response.text().await.map_err(|error| error.to_string())?;
    if !(200..300).contains(&status) {
        return Err(server_error_message(status, &text));
    }
    serde_json::from_str(&text).map_err(|error| error.to_string())
}

async fn fetch_digest(client: &reqwest::Client, base: &str, model: &str) -> String {
    let Ok(response) = client
        .get(format!("{base}/api/tags"))
        .timeout(DIGEST_TIMEOUT)
        .send()
        .await
    else {
        return String::new();
    };
    if !response.status().is_success() {
        return String::new();
    }
    let Ok(tags) = response.json::<Value>().await else {
        return String::new();
    };
    tags.get("models")
        .and_then(Value::as_array)
        .and_then(|models| {
            models.iter().find(|entry| {
                entry.get("name").and_then(Value::as_str) == Some(model)
                    || entry.get("model").and_then(Value::as_str) == Some(model)
            })
        })
        .and_then(|entry| entry.get("digest"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

fn embedding_is_finite(vector: &[f64]) -> bool {
    !vector.is_empty() && vector.iter().all(|value| value.is_finite())
}

fn validate_embedding_response(value: &Value) -> Result<(), String> {
    let vector = value
        .get("embeddings")
        .and_then(Value::as_array)
        .and_then(|embeddings| embeddings.first())
        .and_then(Value::as_array)
        .or_else(|| value.get("embedding").and_then(Value::as_array))
        .ok_or_else(|| "embedding response had no vector".to_string())?;
    let numbers: Option<Vec<f64>> = vector
        .iter()
        .map(|item| item.as_f64())
        .collect::<Option<Vec<_>>>();
    let Some(numbers) = numbers else {
        return Err("embedding vector contains a non-numeric value".to_string());
    };
    if !embedding_is_finite(&numbers) {
        return Err("embedding vector contains a non-finite value".to_string());
    }
    Ok(())
}

fn chat_content(value: &Value) -> String {
    value
        .get("message")
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim()
        .to_string()
}

async fn run_probe(client: &reqwest::Client, base: &str, model: &str, role: Role) -> Health {
    let result: Result<Option<String>, String> = match role {
        Role::Writing | Role::Fast | Role::Ghost | Role::Agent => {
            let body = serde_json::json!({
                "model": model,
                "messages": [{ "role": "user", "content": "Reply OK." }],
                "stream": false,
                "options": { "num_predict": 1 }
            });
            match post_json(client, format!("{base}/api/chat"), body, PROBE_TIMEOUT).await {
                Ok(value) => {
                    let content = chat_content(&value);
                    if content.is_empty() {
                        Err("completion probe returned an empty response".to_string())
                    } else {
                        Ok(None)
                    }
                }
                Err(message) => Err(message),
            }
        }
        Role::Vision => {
            let body = serde_json::json!({
                "model": model,
                "messages": [{
                    "role": "user",
                    "content": "Describe this image in one word.",
                    "images": [STANDARD.encode(SQUARE_PNG)]
                }],
                "stream": false,
                "options": { "num_predict": 16 }
            });
            match post_json(client, format!("{base}/api/chat"), body, PROBE_TIMEOUT).await {
                Ok(value) => {
                    let content = chat_content(&value);
                    if content.is_empty() {
                        Err("vision probe returned an empty response".to_string())
                    } else {
                        Ok(Some(content))
                    }
                }
                Err(message) => Err(message),
            }
        }
        Role::Embedding | Role::AssetEmbedding => {
            let mut body = serde_json::json!({ "model": model, "input": "probe" });
            if role == Role::AssetEmbedding {
                body["images"] = serde_json::json!([STANDARD.encode(SQUARE_PNG)]);
            }
            match post_json(client, format!("{base}/api/embed"), body, PROBE_TIMEOUT).await {
                Ok(value) => validate_embedding_response(&value).map(|_| None),
                Err(message) => Err(message),
            }
        }
        Role::Tracer => {
            let body = serde_json::json!({
                "model": model,
                "prompt": " SVG:",
                "raw": true,
                "stream": false,
                "images": [STANDARD.encode(RED_CIRCLE_PNG)],
                "options": { "temperature": 0, "num_predict": 2000 }
            });
            match post_json(client, format!("{base}/api/generate"), body, PROBE_TIMEOUT).await {
                Ok(value) => {
                    let content = value
                        .get("response")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string();
                    if content.trim().is_empty() {
                        Err("tracer probe returned an empty response".to_string())
                    } else {
                        Ok(Some(content))
                    }
                }
                Err(message) => Err(message),
            }
        }
    };
    match result {
        Ok(output) => Health::success(output),
        Err(message) => Health::failure(message),
    }
}

async fn probe_model(base: &str, model: &str, role: Role) -> Health {
    let client = crate::ai::http::client();
    let digest = fetch_digest(&client, base, model).await;
    let key = cache_key(base, model, &digest, role);
    if let Ok(cache) = health_cache().lock() {
        if let Some(cached) = cache.get(&key) {
            return cached.clone();
        }
    }
    let health = run_probe(&client, base, model, role).await;
    if health.ok {
        if let Ok(mut cache) = health_cache().lock() {
            cache.insert(key, health.clone());
        }
    }
    health
}

/// Probe one model for one role. Never fails at the IPC layer: egress
/// refusals and server load errors both come back as `Health { ok: false }`
/// with the server's own message preserved.
#[tauri::command]
pub(crate) async fn ai_probe_model(
    endpoint: Option<String>,
    model: String,
    role: Role,
    workspace_root: Option<String>,
    app: tauri::AppHandle,
) -> Health {
    let base = match normalize_base(endpoint.as_deref()) {
        Ok(base) => base,
        Err(error) => return Health::failure(error.message),
    };
    if let Err(error) = enforce_registry_egress(&base, workspace_root.as_deref(), &app) {
        return Health::failure(error.message);
    }
    if role.must_be_local() {
        let stored = crate::ai::policy::app_policy(&app);
        let workspace = crate::ai::policy::workspace_policy(&stored, workspace_root.as_deref());
        if workspace.local_only {
            let url = match reqwest::Url::parse(&base) {
                Ok(url) => url,
                Err(error) => return Health::failure(error.to_string()),
            };
            let facts = super::client::ollama_facts(&url, &model).await;
            if facts.remote_host.is_some() || facts.remote_model.is_some() {
                return Health::failure(crate::ai::policy::local_only_error().message);
            }
        }
    }
    probe_model(&base, &model, role).await
}

/// Total physical memory in bytes, for the local-model size warning.
#[tauri::command]
pub(crate) fn ai_system_memory() -> u64 {
    let system = sysinfo::System::new_with_specifics(
        sysinfo::RefreshKind::new().with_memory(sysinfo::MemoryRefreshKind::everything()),
    );
    system.total_memory()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::Read,
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
    };
    use tiny_http::{Header, Response, Server};

    struct ProbeServer {
        base: String,
        chat: Arc<AtomicUsize>,
        embed: Arc<AtomicUsize>,
        generate_body: Arc<Mutex<String>>,
    }

    fn start_server(chat_body: &'static str, chat_status: u16) -> ProbeServer {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let base = format!("http://{}", server.server_addr());
        let chat = Arc::new(AtomicUsize::new(0));
        let embed = Arc::new(AtomicUsize::new(0));
        let generate_body = Arc::new(Mutex::new(String::new()));
        let counters = (chat.clone(), embed.clone(), generate_body.clone());
        std::thread::spawn(move || {
            let (chat_counter, embed_counter, body_sink) = counters;
            for mut request in server.incoming_requests() {
                let header = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                    .expect("header");
                let path = request.url().to_string();
                let (status, body) = if path.starts_with("/api/tags") {
                    (
                        200,
                        "{\"models\":[{\"name\":\"probe-model\",\"digest\":\"digest-1\"}]}"
                            .to_string(),
                    )
                } else if path.starts_with("/api/chat") {
                    chat_counter.fetch_add(1, Ordering::SeqCst);
                    (chat_status, chat_body.to_string())
                } else if path.starts_with("/api/embed") {
                    embed_counter.fetch_add(1, Ordering::SeqCst);
                    (200, "{\"embeddings\":[[0.1,0.2,0.3]]}".to_string())
                } else if path.starts_with("/api/generate") {
                    let mut text = String::new();
                    let _ = request.as_reader().read_to_string(&mut text);
                    *body_sink.lock().expect("body") = text;
                    (
                        200,
                        "{\"response\":\"<svg><circle r=\\\"28\\\"/></svg>\"}".to_string(),
                    )
                } else {
                    (200, "{}".to_string())
                };
                let _ = request.respond(
                    Response::from_string(body)
                        .with_status_code(status)
                        .with_header(header),
                );
            }
        });
        ProbeServer {
            base,
            chat,
            embed,
            generate_body,
        }
    }

    #[test]
    fn role_wire_names_are_camel_case() {
        assert_eq!(
            serde_json::to_value(Role::AssetEmbedding).expect("role"),
            serde_json::json!("assetEmbedding")
        );
        assert_eq!(
            serde_json::to_value(Role::Tracer).expect("role"),
            serde_json::json!("tracer")
        );
    }

    #[test]
    fn system_memory_is_reported() {
        assert!(super::ai_system_memory() > 0);
    }

    #[tokio::test]
    async fn load_error_surfaces_verbatim() {
        let server = start_server(
            "{\"error\":\"wrong number of tensors; expected 316, got 314\"}",
            500,
        );
        let client = crate::ai::http::client();
        let health = run_probe(&client, &server.base, "probe-model", Role::Writing).await;
        assert!(!health.ok);
        assert_eq!(
            health.error.as_deref(),
            Some("wrong number of tensors; expected 316, got 314")
        );
    }

    #[test]
    fn nan_vector_fails() {
        assert!(!embedding_is_finite(&[0.1, f64::NAN]));
        assert!(!embedding_is_finite(&[f64::INFINITY]));
        assert!(embedding_is_finite(&[0.1, -0.2]));
        let bad = serde_json::json!({ "embeddings": [[0.1, null]] });
        assert!(validate_embedding_response(&bad).is_err());
    }

    #[tokio::test]
    async fn cache_hit_sends_no_second_probe() {
        let server = start_server("{\"message\":{\"content\":\"OK\"}}", 200);
        let first = probe_model(&server.base, "probe-model", Role::Fast).await;
        assert!(first.ok, "first probe: {:?}", first.error);
        let second = probe_model(&server.base, "probe-model", Role::Fast).await;
        assert!(second.ok);
        assert_eq!(server.chat.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn embedding_and_tracer_probes_succeed() {
        let server = start_server("{\"message\":{\"content\":\"OK\"}}", 200);
        let client = crate::ai::http::client();
        let embedding = run_probe(&client, &server.base, "probe-model", Role::Embedding).await;
        assert!(embedding.ok, "embedding probe: {:?}", embedding.error);
        assert_eq!(server.embed.load(Ordering::SeqCst), 1);

        let tracer = run_probe(&client, &server.base, "probe-model", Role::Tracer).await;
        assert!(tracer.ok, "tracer probe: {:?}", tracer.error);
        assert_eq!(
            tracer.output.as_deref(),
            Some("<svg><circle r=\"28\"/></svg>")
        );
        let body = server.generate_body.lock().expect("body").clone();
        assert!(body.contains("\"prompt\":\" SVG:\""), "body: {body}");
        assert!(body.contains("\"raw\":true"), "body: {body}");
    }
}
