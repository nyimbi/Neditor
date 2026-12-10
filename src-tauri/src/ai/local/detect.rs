use std::time::Duration;

use futures_util::future::join_all;
use serde::Serialize;
use serde_json::Value;

use super::{
    locality::{is_loopback, RuntimeKind},
    registry::normalize_base,
};

const STANDARD_PORTS: [u16; 5] = [11434, 8000, 8080, 8888, 1234];
const PROBE_TIMEOUT: Duration = Duration::from_millis(500);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RuntimeInfo {
    pub id: String,
    pub kind: RuntimeKind,
    pub base: String,
    pub version: Option<String>,
    /// Detection found the runtime; the persisted enable switch (frontend
    /// state) decides whether it may receive keys or requests beyond
    /// detection. Detected loopback runtimes start enabled.
    pub enabled: bool,
}

async fn get_json(client: &reqwest::Client, url: String) -> Option<Value> {
    let response = client.get(&url).timeout(PROBE_TIMEOUT).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    response.json().await.ok()
}

fn info(base: &str, kind: RuntimeKind, version: Option<String>) -> RuntimeInfo {
    RuntimeInfo {
        id: base.to_string(),
        kind,
        base: base.to_string(),
        version,
        enabled: true,
    }
}

/// Fingerprint one base URL in the L08 table order. Sends no key and no
/// Authorization header; each request times out after 500 ms.
async fn detect_one(base: &str) -> Option<RuntimeInfo> {
    let client = crate::ai::http::client();
    if let Some(value) = get_json(&client, format!("{base}/api/version")).await {
        if let Some(version) = value.get("version").and_then(Value::as_str) {
            return Some(info(base, RuntimeKind::Ollama, Some(version.to_string())));
        }
    }
    if let Some(value) = get_json(&client, format!("{base}/health")).await {
        if value.get("service").and_then(Value::as_str) == Some("strata") {
            return Some(info(base, RuntimeKind::Strata, None));
        }
    }
    if let Some(value) = get_json(&client, format!("{base}/api/health")).await {
        if value.get("service").and_then(Value::as_str) == Some("Unsloth UI Backend") {
            return Some(info(base, RuntimeKind::Unsloth, None));
        }
    }
    if let Some(value) = get_json(&client, format!("{base}/v1/models")).await {
        let entries = value
            .get("data")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        if entries.is_empty() {
            return None;
        }
        let owned = |name: &str| {
            entries
                .iter()
                .any(|entry| entry.get("owned_by").and_then(Value::as_str) == Some(name))
        };
        let kind = if owned("omlx") {
            RuntimeKind::Omlx
        } else if owned("llamacpp") {
            RuntimeKind::LlamaCpp
        } else if owned("vllm") {
            RuntimeKind::Vllm
        } else {
            RuntimeKind::Generic
        };
        return Some(info(base, kind, None));
    }
    None
}

fn egress_allows(base: &str, workspace_root: Option<&str>, app: &tauri::AppHandle) -> bool {
    let Ok(url) = reqwest::Url::parse(base) else {
        return false;
    };
    if is_loopback(&url) {
        return true;
    }
    if url.scheme() != "https" {
        return false;
    }
    let stored = crate::ai::policy::app_policy(app);
    let workspace = crate::ai::policy::workspace_policy(&stored, workspace_root);
    workspace.remote_allowed && !workspace.local_only
}

/// Detect runtimes on the standard loopback ports plus each user URL, in
/// parallel. Non-loopback user URLs follow the same egress gate as AI runs.
#[tauri::command]
pub(crate) async fn ai_detect_runtimes(
    user_urls: Vec<String>,
    workspace_root: Option<String>,
    state: tauri::State<'_, crate::ai::gateway::AiState>,
    app: tauri::AppHandle,
) -> Result<Vec<RuntimeInfo>, crate::ipc_error::IpcError> {
    let mut bases: Vec<String> = STANDARD_PORTS
        .iter()
        .map(|port| format!("http://127.0.0.1:{port}"))
        .collect();
    for raw in &user_urls {
        if let Ok(normalized) = normalize_base(Some(raw)) {
            if !bases.contains(&normalized) {
                bases.push(normalized);
            }
        }
    }
    let allowed: Vec<String> = bases
        .into_iter()
        .filter(|base| egress_allows(base, workspace_root.as_deref(), &app))
        .collect();
    let detected = join_all(allowed.iter().map(|base| detect_one(base))).await;
    let detected: Vec<RuntimeInfo> = detected.into_iter().flatten().collect();
    if let Ok(mut kinds) = state.detected.lock() {
        for info in &detected {
            kinds.insert(info.base.trim_end_matches('/').to_string(), info.kind);
        }
    }
    Ok(detected)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::fake_runtime::serve;

    #[tokio::test]
    async fn each_fingerprint_fixture_is_classified_without_a_key() {
        let cases: [(&str, RuntimeKind); 7] = [
            ("ollama", RuntimeKind::Ollama),
            ("strata", RuntimeKind::Strata),
            ("unsloth", RuntimeKind::Unsloth),
            ("omlx", RuntimeKind::Omlx),
            ("llamacpp", RuntimeKind::LlamaCpp),
            ("vllm", RuntimeKind::Vllm),
            ("lmstudio", RuntimeKind::Generic),
        ];
        for (kind_dir, expected) in cases {
            let fake = serve(&format!("tests/fixtures/runtimes/{kind_dir}/handwritten"));
            let detected = detect_one(&fake.base).await.expect("detected");
            assert_eq!(detected.kind, expected, "{kind_dir}");
            assert_eq!(detected.base, fake.base);
            for request in fake.requests() {
                assert!(
                    !request
                        .headers
                        .iter()
                        .any(|(name, _)| name.eq_ignore_ascii_case("authorization")),
                    "detection must not send a key: {:?}",
                    request.headers
                );
            }
        }
    }

    #[tokio::test]
    async fn ollama_version_is_reported() {
        let fake = serve("tests/fixtures/runtimes/ollama/handwritten");
        let detected = detect_one(&fake.base).await.expect("detected");
        assert_eq!(detected.version.as_deref(), Some("0.9.0-handwritten"));
    }

    #[tokio::test]
    async fn an_empty_port_detects_nothing() {
        assert!(detect_one("http://127.0.0.1:9").await.is_none());
    }
}
