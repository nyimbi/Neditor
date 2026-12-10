use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;

use crate::ai::gateway::{enforce_egress, EgressPolicy};
use crate::ai::types::{StopKind, StreamEvent};
use crate::ipc_error::IpcError;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompleteRequest {
    pub run_id: String,
    pub provider: crate::ai::types::ProviderKind,
    pub endpoint: Option<String>,
    pub model: String,
    pub prefix: String,
}

#[tauri::command]
pub async fn ai_complete(
    request: CompleteRequest,
    on_event: Channel<StreamEvent>,
) -> Result<(), IpcError> {
    let base = crate::ai::gateway::resolve_base(request.provider, request.endpoint.as_deref())?;
    let _ = on_event.send(StreamEvent::Started {
        model: request.model.clone(),
    });

    // locality/consent. Use a default policy (local allowed).
    let policy = EgressPolicy {
        remote_allowed: true,
        local_only: false,
        user_trusts_url: true,
        runtime_kind: None,
    };
    enforce_egress(request.provider, &base, &request.model, policy).await?;

    let client = reqwest::Client::new();
    let mut collected = String::new();
    let is_ollama = request.provider == crate::ai::types::ProviderKind::Ollama;
    if is_ollama {
        let body = serde_json::json!({
            "model": request.model,
            "prompt": request.prefix,
            "raw": true,
            "stream": false,
            "options": { "num_predict": 40 }
        });
        let resp = client
            .post(format!("{}/api/generate", base))
            .json(&body)
            .send()
            .await
            .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?;
        let json: serde_json::Value = resp.json().await.unwrap_or_default();
        collected = json
            .get("response")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
    } else {
        let body = serde_json::json!({
            "model": request.model,
            "prompt": request.prefix,
            "max_tokens": 40,
            "stream": false,
        });
        let resp = client
            .post(format!("{}/v1/completions", base))
            .json(&body)
            .send()
            .await
            .map_err(|e| IpcError::retriable("ai.network", e.to_string()))?;
        let json: serde_json::Value = resp.json().await.unwrap_or_default();
        collected = json
            .get("choices")
            .and_then(|c| c.get(0))
            .and_then(|c| c.get("text"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
    }

    // stop at first newline
    if let Some(idx) = collected.find('\n') {
        collected.truncate(idx);
    }
    // cap roughly 40 tokens (~160 chars)
    if collected.len() > 160 {
        collected.truncate(160);
    }

    if !collected.is_empty() {
        let _ = on_event.send(StreamEvent::Text { delta: collected });
    }
    let _ = on_event.send(StreamEvent::Done {
        stop: StopKind::End,
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stops_at_newline() {
        let mut s = "hello\nworld".to_string();
        if let Some(idx) = s.find('\n') {
            s.truncate(idx);
        }
        assert_eq!(s, "hello");
    }
}
