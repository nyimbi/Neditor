use std::{collections::HashMap, time::Duration};

use futures_util::future::join_all;
use serde::{ser::SerializeMap, Serialize, Serializer};
use serde_json::Value;

use crate::{ipc_error::IpcError, net_guard};

const DEFAULT_BASE: &str = "http://127.0.0.1:11434";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Capability {
    Completion,
    Vision,
    Embedding,
    Tools,
    Thinking,
    Insert,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum LocalModelHealth {
    Untested,
    Ok,
    Error(String),
}

impl Serialize for LocalModelHealth {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            LocalModelHealth::Untested => serializer.serialize_str("untested"),
            LocalModelHealth::Ok => serializer.serialize_str("ok"),
            LocalModelHealth::Error(message) => {
                let mut map = serializer.serialize_map(Some(1))?;
                map.serialize_entry("error", message)?;
                map.end()
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalModel {
    pub runtime_id: String,
    pub name: String,
    pub digest: String,
    pub size_bytes: u64,
    pub capabilities: Vec<Capability>,
    pub context_length: Option<u64>,
    pub embedding_length: Option<u64>,
    pub remote_host: Option<String>,
    pub loaded: bool,
    pub vram_bytes: u64,
    pub health: LocalModelHealth,
}

fn bad_response(message: impl Into<String>) -> IpcError {
    IpcError::new("ai.badResponse", message)
}

fn capability_from_str(value: &str) -> Option<Capability> {
    match value.trim().to_ascii_lowercase().as_str() {
        "completion" => Some(Capability::Completion),
        "vision" => Some(Capability::Vision),
        "embedding" => Some(Capability::Embedding),
        "tools" => Some(Capability::Tools),
        "thinking" => Some(Capability::Thinking),
        "insert" => Some(Capability::Insert),
        _ => None,
    }
}

fn explicit_capabilities(sources: &[Option<&Value>]) -> Vec<Capability> {
    let mut present = Vec::new();
    for source in sources.iter().flatten() {
        if let Some(values) = source.as_array() {
            for value in values {
                if let Some(capability) = value.as_str().and_then(capability_from_str) {
                    if !present.contains(&capability) {
                        present.push(capability);
                    }
                }
            }
        }
    }
    // Canonical order keeps the registry stable regardless of server order.
    [
        Capability::Completion,
        Capability::Vision,
        Capability::Embedding,
        Capability::Tools,
        Capability::Thinking,
        Capability::Insert,
    ]
    .into_iter()
    .filter(|capability| present.contains(capability))
    .collect()
}

fn suffixed_length(model_info: Option<&Value>, suffix: &str) -> Option<u64> {
    let object = model_info?.as_object()?;
    let dotted = format!(".{suffix}");
    for (key, value) in object {
        if key == suffix || key.ends_with(&dotted) {
            if let Some(number) = value.as_u64() {
                return Some(number);
            }
            if let Some(number) = value.as_f64() {
                return Some(number as u64);
            }
        }
    }
    None
}

fn string_field(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter()
        .filter_map(|key| value.get(*key).and_then(Value::as_str))
        .map(str::trim)
        .find(|text| !text.is_empty())
        .map(str::to_string)
}

fn model_names(tags: &Value) -> Result<Vec<String>, IpcError> {
    let models = tags
        .get("models")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            bad_response("Ollama model list response did not include a models array.")
        })?;
    let mut names = Vec::new();
    for entry in models {
        if let Some(name) = string_field(entry, &["name", "model"]) {
            if !names.contains(&name) {
                names.push(name);
            }
        }
    }
    Ok(names)
}

fn loaded_models(ps: &Value) -> HashMap<String, u64> {
    let mut loaded = HashMap::new();
    if let Some(models) = ps.get("models").and_then(Value::as_array) {
        for entry in models {
            if let Some(name) = string_field(entry, &["name", "model"]) {
                let vram = entry.get("size_vram").and_then(Value::as_u64).unwrap_or(0);
                loaded.insert(name, vram);
            }
        }
    }
    loaded
}

/// Join the three Ollama responses into registry rows. Pure so the fixture in
/// `tests/fixtures/ipc/local-models.json` is the join contract.
pub(crate) fn join_local_models(
    base: &str,
    tags: &Value,
    shows: &HashMap<String, Result<Value, String>>,
    ps: &Value,
) -> Result<Vec<LocalModel>, IpcError> {
    let models = tags
        .get("models")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            bad_response("Ollama model list response did not include a models array.")
        })?;
    let loaded = loaded_models(ps);
    let mut rows = Vec::new();
    for entry in models {
        let Some(name) = string_field(entry, &["name", "model"]) else {
            continue;
        };
        let show = shows.get(&name);
        let (health, context_length, embedding_length, remote_host, capabilities) = match show {
            Some(Ok(show)) => {
                let model_info = show.get("model_info").or_else(|| entry.get("model_info"));
                let mut caps =
                    explicit_capabilities(&[show.get("capabilities"), entry.get("capabilities")]);
                if caps.is_empty() {
                    caps.push(Capability::Completion);
                }
                (
                    LocalModelHealth::Untested,
                    suffixed_length(model_info, "context_length"),
                    suffixed_length(model_info, "embedding_length"),
                    string_field(entry, &["remote_host"])
                        .or_else(|| string_field(show, &["remote_host"])),
                    caps,
                )
            }
            Some(Err(message)) => {
                let model_info = entry.get("model_info");
                let mut caps = explicit_capabilities(&[entry.get("capabilities")]);
                if caps.is_empty() {
                    caps.push(Capability::Completion);
                }
                (
                    LocalModelHealth::Error(message.clone()),
                    suffixed_length(model_info, "context_length"),
                    suffixed_length(model_info, "embedding_length"),
                    string_field(entry, &["remote_host"]),
                    caps,
                )
            }
            None => (
                LocalModelHealth::Untested,
                suffixed_length(entry.get("model_info"), "context_length"),
                suffixed_length(entry.get("model_info"), "embedding_length"),
                string_field(entry, &["remote_host"]),
                {
                    let mut caps = explicit_capabilities(&[entry.get("capabilities")]);
                    if caps.is_empty() {
                        caps.push(Capability::Completion);
                    }
                    caps
                },
            ),
        };
        let vram_bytes = loaded.get(&name).copied().unwrap_or(0);
        let is_loaded = loaded.contains_key(&name);
        rows.push(LocalModel {
            runtime_id: base.to_string(),
            name,
            digest: string_field(entry, &["digest"]).unwrap_or_default(),
            size_bytes: entry.get("size").and_then(Value::as_u64).unwrap_or(0),
            capabilities,
            context_length,
            embedding_length,
            remote_host,
            loaded: is_loaded,
            vram_bytes,
            health,
        });
    }
    rows.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(rows)
}

pub(crate) fn normalize_base(endpoint: Option<&str>) -> Result<String, IpcError> {
    let raw = endpoint
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(DEFAULT_BASE);
    let normalized = net_guard::validate_http_url(raw, "Ollama endpoint")
        .map_err(|message| IpcError::new("ai.request", message))?;
    let url = reqwest::Url::parse(&normalized).map_err(|error| {
        IpcError::new("ai.request", format!("Ollama endpoint is invalid: {error}"))
    })?;
    if url.username() != "" || url.password().is_some() {
        return Err(IpcError::new(
            "ai.request",
            "Ollama endpoint must not contain credentials.",
        ));
    }
    let mut path = url.path().trim_end_matches('/').to_string();
    for suffix in [
        "/api/chat",
        "/api/generate",
        "/api/embed",
        "/api/embeddings",
        "/api/tags",
        "/api/ps",
        "/api/show",
    ] {
        if let Some(prefix) = path.to_ascii_lowercase().strip_suffix(suffix) {
            path = path[..prefix.len()].to_string();
            break;
        }
    }
    if path.ends_with("/api") {
        path.truncate(path.len() - "/api".len());
    }
    let host = url.host_str().unwrap_or_default();
    let host_display = if host.contains(':') {
        format!("[{host}]")
    } else {
        host.to_string()
    };
    let origin = format!("{}://{}", url.scheme(), host_display);
    let authority = match url.port() {
        Some(port) => format!("{origin}:{port}"),
        None => origin,
    };
    Ok(format!("{authority}{path}"))
}

pub(crate) fn enforce_registry_egress(
    base: &str,
    workspace_root: Option<&str>,
    app: &tauri::AppHandle,
) -> Result<(), IpcError> {
    let url = reqwest::Url::parse(base).map_err(|error| {
        IpcError::new("ai.request", format!("Ollama endpoint is invalid: {error}"))
    })?;
    if crate::ai::local::locality::is_loopback(&url) {
        return Ok(());
    }
    if url.scheme() != "https" {
        return Err(IpcError::new(
            "ai.request",
            "Remote Ollama endpoints must use https.",
        ));
    }
    let stored = crate::ai::policy::app_policy(app);
    let workspace = crate::ai::policy::workspace_policy(&stored, workspace_root);
    if workspace.local_only {
        return Err(crate::ai::policy::local_only_error());
    }
    if !workspace.remote_allowed {
        return Err(IpcError::new(
            "ai.remoteBlocked",
            "Remote AI is not enabled for this workspace.",
        ));
    }
    Ok(())
}

async fn fetch_json(
    client: &reqwest::Client,
    url: String,
    body: Option<Value>,
) -> Result<Value, String> {
    let builder = match body {
        Some(body) => client.post(&url).json(&body),
        None => client.get(&url),
    };
    let response = builder
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    response.json().await.map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn ai_local_models(
    endpoint: Option<String>,
    workspace_root: Option<String>,
    app: tauri::AppHandle,
) -> Result<Vec<LocalModel>, IpcError> {
    let base = normalize_base(endpoint.as_deref())?;
    enforce_registry_egress(&base, workspace_root.as_deref(), &app)?;
    let client = crate::ai::http::client();
    list_local_models(&base, &client).await
}

/// Fetch tags/show/ps from one Ollama server and join them. Shared by the
/// IPC command and the `LocalRuntime` wrapper; egress stays with callers.
pub(crate) async fn list_local_models(
    base: &str,
    client: &reqwest::Client,
) -> Result<Vec<LocalModel>, IpcError> {
    let tags = fetch_json(client, format!("{base}/api/tags"), None)
        .await
        .map_err(|message| IpcError::retriable("ai.network", message))?;
    let names = model_names(&tags)?;
    let show_futures = names.iter().map(|name| {
        let client = client.clone();
        let name = name.clone();
        let base = base.clone();
        async move {
            let result = fetch_json(
                &client,
                format!("{base}/api/show"),
                Some(serde_json::json!({ "model": name })),
            )
            .await;
            (name, result)
        }
    });
    let shows: HashMap<String, Result<Value, String>> =
        join_all(show_futures).await.into_iter().collect();
    let ps = fetch_json(&client, format!("{base}/api/ps"), None)
        .await
        .unwrap_or_else(|_| serde_json::json!({ "models": [] }));
    join_local_models(&base, &tags, &shows, &ps)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn three_responses_join_into_the_fixture() {
        let tags: Value = serde_json::json!({
            "models": [
                {
                    "name": "llama3.1:8b",
                    "digest": "sha256:aaa",
                    "size": 4661224676u64,
                    "capabilities": ["tools", "completion", "thinking"]
                },
                {
                    "name": "embeddinggemma:270m",
                    "digest": "sha256:bbb",
                    "size": 304000000u64,
                    "capabilities": ["embedding"]
                },
                {
                    "name": "gpt-oss:120b-cloud",
                    "digest": "sha256:ccc",
                    "size": 0u64,
                    "remote_host": "ollama.com",
                    "capabilities": ["vision", "completion"]
                }
            ]
        });
        let mut shows: HashMap<String, Result<Value, String>> = HashMap::new();
        shows.insert(
            "llama3.1:8b".to_string(),
            Ok(serde_json::json!({
                "model_info": {
                    "llama.context_length": 131072,
                    "llama.embedding_length": 4096
                }
            })),
        );
        shows.insert(
            "embeddinggemma:270m".to_string(),
            Ok(serde_json::json!({
                "model_info": { "embedding.context_length": 8192, "embedding.embedding_length": 768 }
            })),
        );
        shows.insert(
            "gpt-oss:120b-cloud".to_string(),
            Err("HTTP 404: model not found".to_string()),
        );
        let ps: Value = serde_json::json!({
            "models": [{ "name": "llama3.1:8b", "size_vram": 5200000000u64 }]
        });

        let rows = join_local_models(DEFAULT_BASE, &tags, &shows, &ps).expect("join");
        let fixture: Value = serde_json::from_str(include_str!(
            "../../../../tests/fixtures/ipc/local-models.json"
        ))
        .expect("fixture");
        assert_eq!(serde_json::to_value(&rows).expect("serialize"), fixture);
    }

    #[test]
    fn base_normalization_strips_known_suffixes_and_keeps_prefixes() {
        assert_eq!(
            normalize_base(Some("http://127.0.0.1:11434/api/chat")).expect("base"),
            "http://127.0.0.1:11434"
        );
        assert_eq!(
            normalize_base(Some("https://ollama.example/team/api/tags?x=1")).expect("base"),
            "https://ollama.example/team"
        );
        assert_eq!(normalize_base(None).expect("base"), DEFAULT_BASE);
    }
}
