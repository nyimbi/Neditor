use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::Duration,
};

use serde_json::Value;

use super::registry::{enforce_registry_egress, normalize_base};
use crate::{ai::providers::ollama::num_ctx_bucket, ai::types::Role, ipc_error::IpcError};

/// Default per-request input budget cap for local models.
pub(crate) const DEFAULT_USER_CAP: u32 = 16_384;

/// Input-token budget for one local request:
/// `min(context_length, user_cap) - max_output - 1000`, saturating at 0 so a
/// small context can never underflow.
pub(crate) fn local_budget(context_length: u32, user_cap: u32, max_output: u32) -> u32 {
    context_length
        .min(user_cap)
        .saturating_sub(max_output)
        .saturating_sub(1000)
}

/// Ollama keep-alive per role. Writing and agent keep the model hot for the
/// next interactive turn; embedding batch work releases it quickly so the
/// next batch (or a user model) can load.
pub(crate) fn keep_alive_for(role: Option<Role>) -> &'static str {
    match role {
        Some(Role::Writing) | Some(Role::Agent) => "10m",
        Some(Role::Embedding) | Some(Role::AssetEmbedding) => "30s",
        _ => "5m",
    }
}

/// The provider evaluated far fewer prompt tokens than estimated, which means
/// the context was truncated upstream of the model.
pub(crate) fn is_context_truncated(prompt_eval_count: u32, estimated_tokens: u32) -> bool {
    estimated_tokens > 0 && (prompt_eval_count as f64) < 0.7 * f64::from(estimated_tokens)
}

/// Session-scoped context sizes keyed by (host, role). A size only ever
/// grows within the session: shrinking `num_ctx` reloads the model, and a
/// later larger request must not be squeezed by an earlier small one.
#[derive(Default)]
pub(crate) struct ContextSizes {
    sizes: Mutex<HashMap<(String, Option<Role>), u32>>,
}

impl ContextSizes {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn grow(
        &self,
        host: &str,
        role: Option<Role>,
        needed: u32,
        context_length: Option<u32>,
    ) -> u32 {
        let bucket = num_ctx_bucket(needed, context_length);
        let mut sizes = self.sizes.lock().expect("context size table");
        let entry = sizes.entry((host.to_string(), role)).or_insert(0);
        *entry = (*entry).max(bucket);
        *entry
    }
}

fn session_sizes() -> &'static ContextSizes {
    static SIZES: OnceLock<ContextSizes> = OnceLock::new();
    SIZES.get_or_init(ContextSizes::new)
}

/// The session context size for one (host, role), growing-only.
pub(crate) fn session_context_size(
    host: &str,
    role: Option<Role>,
    needed: u32,
    context_length: Option<u32>,
) -> u32 {
    session_sizes().grow(host, role, needed, context_length)
}

/// Unload every loaded model on one Ollama server by sending `keep_alive: 0`
/// for each model reported by `/api/ps`.
#[tauri::command]
pub(crate) async fn ai_unload_all(
    endpoint: Option<String>,
    workspace_root: Option<String>,
    app: tauri::AppHandle,
) -> Result<Vec<String>, IpcError> {
    let base = normalize_base(endpoint.as_deref())?;
    enforce_registry_egress(&base, workspace_root.as_deref(), &app)?;
    let client = crate::ai::http::client();
    unload_all_at(&base, &client).await
}

async fn unload_all_at(base: &str, client: &reqwest::Client) -> Result<Vec<String>, IpcError> {
    let ps_url = format!("{base}/api/ps");
    let ps: Value = client
        .get(&ps_url)
        .timeout(Duration::from_secs(5))
        .send()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
        .error_for_status()
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
        .json()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    let names: Vec<String> = ps
        .get("models")
        .and_then(Value::as_array)
        .map(|models| {
            models
                .iter()
                .filter_map(|entry| {
                    entry
                        .get("name")
                        .or_else(|| entry.get("model"))
                        .and_then(Value::as_str)
                        .map(str::to_string)
                })
                .collect()
        })
        .unwrap_or_default();
    let mut unloaded = Vec::new();
    for name in &names {
        let body = serde_json::json!({ "model": name, "prompt": "", "keep_alive": 0 });
        client
            .post(format!("{base}/api/generate"))
            .timeout(Duration::from_secs(30))
            .json(&body)
            .send()
            .await
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
            .error_for_status()
            .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        unloaded.push(name.clone());
    }
    Ok(unloaded)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };
    use tiny_http::{Header, Response, Server};

    #[test]
    fn context_only_grows_within_a_session() {
        let sizes = ContextSizes::new();
        assert_eq!(sizes.grow("host-a", Some(Role::Writing), 1000, None), 4096);
        assert_eq!(sizes.grow("host-a", Some(Role::Writing), 100, None), 4096);
        assert_eq!(sizes.grow("host-a", Some(Role::Writing), 9000, None), 16384);
        assert_eq!(sizes.grow("host-a", Some(Role::Writing), 100, None), 16384);
        // A different role or host gets its own size.
        assert_eq!(sizes.grow("host-a", Some(Role::Fast), 100, None), 4096);
        assert_eq!(sizes.grow("host-b", Some(Role::Writing), 100, None), 4096);
        // The model context length still caps growth.
        assert_eq!(
            sizes.grow("host-a", Some(Role::Agent), 9000, Some(8192)),
            8192
        );
    }

    #[test]
    fn keep_alive_is_per_role() {
        assert_eq!(keep_alive_for(Some(Role::Writing)), "10m");
        assert_eq!(keep_alive_for(Some(Role::Agent)), "10m");
        assert_eq!(keep_alive_for(Some(Role::Embedding)), "30s");
        assert_eq!(keep_alive_for(Some(Role::AssetEmbedding)), "30s");
        assert_eq!(keep_alive_for(Some(Role::Ghost)), "5m");
        assert_eq!(keep_alive_for(Some(Role::Vision)), "5m");
        assert_eq!(keep_alive_for(Some(Role::Fast)), "5m");
        assert_eq!(keep_alive_for(Some(Role::Tracer)), "5m");
        assert_eq!(keep_alive_for(None), "5m");
    }

    #[test]
    fn notice_threshold_is_seventy_percent() {
        assert!(is_context_truncated(69, 100));
        assert!(!is_context_truncated(70, 100));
        assert!(!is_context_truncated(100, 100));
        assert!(!is_context_truncated(0, 0));
        assert!(is_context_truncated(0, 100));
    }

    #[test]
    fn local_budget_saturates() {
        assert_eq!(
            local_budget(131072, DEFAULT_USER_CAP, 512),
            16384 - 512 - 1000
        );
        assert_eq!(local_budget(4096, DEFAULT_USER_CAP, 512), 4096 - 512 - 1000);
        assert_eq!(local_budget(2048, DEFAULT_USER_CAP, 4096), 0);
    }

    #[tokio::test]
    async fn unload_all_sends_keep_alive_zero_for_each_loaded_model() {
        let server = Server::http("127.0.0.1:0").expect("test server");
        let base = format!("http://{}", server.server_addr());
        let generate_calls = Arc::new(AtomicUsize::new(0));
        let counter = generate_calls.clone();
        std::thread::spawn(move || {
            for mut request in server.incoming_requests() {
                let header = Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                    .expect("header");
                if request.url().starts_with("/api/ps") {
                    let _ = request.respond(
                        Response::from_string(
                            "{\"models\":[{\"name\":\"llama-a\"},{\"name\":\"llama-b\"}]}",
                        )
                        .with_header(header),
                    );
                } else if request.url().starts_with("/api/generate") {
                    use std::io::Read;
                    let mut text = String::new();
                    let _ = request.as_reader().read_to_string(&mut text);
                    assert!(text.contains("\"keep_alive\":0"), "body: {text}");
                    counter.fetch_add(1, Ordering::SeqCst);
                    let _ = request.respond(Response::from_string("{}").with_header(header));
                } else {
                    let _ = request.respond(Response::from_string("{}").with_header(header));
                }
            }
        });
        let client = crate::ai::http::client();
        let unloaded = unload_all_at(&base, &client).await.expect("unload all");
        assert_eq!(unloaded, vec!["llama-a".to_string(), "llama-b".to_string()]);
        assert_eq!(generate_calls.load(Ordering::SeqCst), 2);
    }
}
