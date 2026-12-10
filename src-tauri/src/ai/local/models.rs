use serde_json::Value;

use crate::{ai::types::ProviderKind, ipc_error::IpcError};

/// List model ids from a provider endpoint. Uses the same egress gate as a
/// run; the caller passes the workspace policy through `enforce_egress`.
pub(crate) async fn list_models(
    provider: ProviderKind,
    endpoint: Option<&str>,
    workspace_root: Option<&str>,
    app: Option<&tauri::AppHandle>,
) -> Result<Vec<String>, IpcError> {
    let base = match endpoint {
        Some(value) if !value.trim().is_empty() => value.trim().to_string(),
        _ => crate::ai::providers::default_base(provider)
            .ok_or_else(|| IpcError::new("ai.request", "This provider needs an endpoint."))?
            .to_string(),
    };
    let url = reqwest::Url::parse(&base).map_err(|error| {
        IpcError::new("ai.request", format!("Invalid provider endpoint: {error}"))
    })?;
    if crate::ai::local::locality::is_loopback(&url) {
        // loopback needs no consent
    } else {
        if url.scheme() != "https" {
            return Err(IpcError::new(
                "ai.request",
                "Remote model endpoints must use https.",
            ));
        }
        let (remote_allowed, local_only) = match app {
            Some(app) => {
                let stored = crate::ai::policy::app_policy(app);
                let workspace = crate::ai::policy::workspace_policy(&stored, workspace_root);
                (workspace.remote_allowed, workspace.local_only)
            }
            None => (true, false),
        };
        if local_only {
            return Err(crate::ai::policy::local_only_error());
        }
        if !remote_allowed {
            return Err(IpcError::new(
                "ai.remoteBlocked",
                "Remote AI is not enabled for this workspace.",
            ));
        }
    }
    let client = crate::ai::http::client();
    match provider {
        ProviderKind::Anthropic => list_anthropic(&client, &base).await,
        ProviderKind::OpenAi | ProviderKind::OpenAiCompatible => list_openai(&client, &base).await,
        ProviderKind::Gemini => list_gemini(&client, &base).await,
        ProviderKind::Ollama => list_ollama(&client, &base).await,
    }
}

async fn list_openai(client: &reqwest::Client, base: &str) -> Result<Vec<String>, IpcError> {
    let url = format!("{}/v1/models", base.trim_end_matches('/'));
    let response = client
        .get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .send()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    let status = response.status().as_u16();
    let text = response
        .text()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    if !(200..300).contains(&status) {
        return Err(crate::ai::errors::classify(status, &text));
    }
    let value: Value = serde_json::from_str(&text)
        .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))?;
    let mut ids = Vec::new();
    if let Some(entries) = value.get("data").and_then(Value::as_array) {
        for entry in entries {
            if let Some(id) = entry.get("id").and_then(Value::as_str) {
                if !ids.contains(&id.to_string()) {
                    ids.push(id.to_string());
                }
            }
        }
    }
    Ok(ids)
}

async fn list_anthropic(client: &reqwest::Client, base: &str) -> Result<Vec<String>, IpcError> {
    let url = format!("{}/v1/models", base.trim_end_matches('/'));
    let response = client
        .get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .send()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    let status = response.status().as_u16();
    let text = response
        .text()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    if !(200..300).contains(&status) {
        return Err(crate::ai::errors::classify(status, &text));
    }
    let value: Value = serde_json::from_str(&text)
        .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))?;
    let mut ids = Vec::new();
    if let Some(entries) = value.get("data").and_then(Value::as_array) {
        for entry in entries {
            if let Some(id) = entry.get("id").and_then(Value::as_str) {
                if !ids.contains(&id.to_string()) {
                    ids.push(id.to_string());
                }
            }
        }
    }
    Ok(ids)
}

async fn list_gemini(client: &reqwest::Client, base: &str) -> Result<Vec<String>, IpcError> {
    let url = format!("{}/v1beta/models", base.trim_end_matches('/'));
    let response = client
        .get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .send()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    let status = response.status().as_u16();
    let text = response
        .text()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    if !(200..300).contains(&status) {
        return Err(crate::ai::errors::classify(status, &text));
    }
    let value: Value = serde_json::from_str(&text)
        .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))?;
    let mut ids = Vec::new();
    if let Some(entries) = value.get("models").and_then(Value::as_array) {
        for entry in entries {
            if let Some(name) = entry.get("name").and_then(Value::as_str) {
                let id = name.strip_prefix("models/").unwrap_or(name).to_string();
                if !ids.contains(&id) {
                    ids.push(id);
                }
            }
        }
    }
    Ok(ids)
}

async fn list_ollama(client: &reqwest::Client, base: &str) -> Result<Vec<String>, IpcError> {
    let url = format!("{}/api/tags", base.trim_end_matches('/'));
    let response = client
        .get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .send()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    let status = response.status().as_u16();
    let text = response
        .text()
        .await
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    if !(200..300).contains(&status) {
        return Err(crate::ai::errors::classify(status, &text));
    }
    let value: Value = serde_json::from_str(&text)
        .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))?;
    let mut ids = Vec::new();
    if let Some(entries) = value.get("models").and_then(Value::as_array) {
        for entry in entries {
            if let Some(name) = entry.get("name").and_then(Value::as_str) {
                if !ids.contains(&name.to_string()) {
                    ids.push(name.to_string());
                }
            }
        }
    }
    Ok(ids)
}

#[tauri::command]
pub(crate) async fn ai_list_models(
    provider: ProviderKind,
    endpoint: Option<String>,
    workspace_root: Option<String>,
    app: tauri::AppHandle,
) -> Result<Vec<String>, IpcError> {
    list_models(
        provider,
        endpoint.as_deref(),
        workspace_root.as_deref(),
        Some(&app),
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn anthropic_and_openai_endpoints_list_ids() {
        let server = tiny_http::Server::http("127.0.0.1:0").expect("server");
        let base = format!("http://{}", server.server_addr());
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let header =
                    tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                        .expect("header");
                let body = if request.url().starts_with("/v1/models") {
                    "{\"data\":[{\"id\":\"model-a\"},{\"id\":\"model-b\"}]}"
                } else {
                    "{}"
                };
                let _ = request.respond(tiny_http::Response::from_string(body).with_header(header));
            }
        });
        let models = list_models(
            ProviderKind::OpenAiCompatible,
            Some(base.as_str()),
            None,
            None,
        )
        .await
        .expect("models");
        assert_eq!(models, vec!["model-a".to_string(), "model-b".to_string()]);
    }

    #[tokio::test]
    async fn gemini_lists_model_names_without_the_models_prefix() {
        let server = tiny_http::Server::http("127.0.0.1:0").expect("server");
        let base = format!("http://{}", server.server_addr());
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let header =
                    tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                        .expect("header");
                let body = "{\"models\":[{\"name\":\"models/gemini-2.0-flash\"},{\"name\":\"models/text-embedding-004\"}]}";
                let _ = request.respond(tiny_http::Response::from_string(body).with_header(header));
            }
        });
        let models = list_models(ProviderKind::Gemini, Some(base.as_str()), None, None)
            .await
            .expect("models");
        assert_eq!(
            models,
            vec![
                "gemini-2.0-flash".to_string(),
                "text-embedding-004".to_string()
            ]
        );
    }
}
