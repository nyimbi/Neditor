use std::{path::PathBuf, time::Duration};

use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use super::registry::{enforce_registry_egress, normalize_base};
use crate::{
    ai::{
        gateway::begin_run,
        sse::{Decoder, Framing},
    },
    ipc_error::IpcError,
};

const DISK_HEADROOM_BYTES: u64 = 2_000_000_000;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PullEvent {
    pub status: String,
    pub total: Option<u64>,
    pub completed: Option<u64>,
}

fn cancelled() -> IpcError {
    IpcError::new("ai.cancelled", "The pull was cancelled.")
}

/// Free space on the volume holding `OLLAMA_MODELS` (default `~/.ollama`).
fn free_space_for_models() -> Option<u64> {
    let dir = std::env::var_os("OLLAMA_MODELS")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| dirs::home_dir().map(|home| home.join(".ollama")))?;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    disks
        .iter()
        .filter(|disk| dir.starts_with(disk.mount_point()))
        .max_by_key(|disk| disk.mount_point().components().count())
        .map(|disk| disk.available_space())
}

fn parse_pull_event(frame_data: &str) -> Option<PullEvent> {
    let value: Value = serde_json::from_str(frame_data.trim()).ok()?;
    Some(PullEvent {
        status: value
            .get("status")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        total: value.get("total").and_then(Value::as_u64),
        completed: value.get("completed").and_then(Value::as_u64),
    })
}

async fn pull_model_at(
    base: &str,
    model: &str,
    token: &CancellationToken,
    free_space: Option<u64>,
    mut sink: impl FnMut(PullEvent),
) -> Result<(), IpcError> {
    let client = crate::ai::http::client();
    let url = format!("{base}/api/pull");
    let pending = tokio::select! {
        _ = token.cancelled() => return Err(cancelled()),
        response = client
            .post(&url)
            .timeout(REQUEST_TIMEOUT)
            .json(&serde_json::json!({ "model": model, "stream": true }))
            .send() => response,
    };
    let response = pending
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?
        .error_for_status()
        .map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
    let mut decoder = Decoder::new(Framing::Ndjson);
    let mut stream = response.bytes_stream();
    let mut disk_checked = free_space.is_none();
    loop {
        let chunk = tokio::select! {
            _ = token.cancelled() => return Err(cancelled()),
            chunk = stream.next() => chunk,
        };
        let Some(chunk) = chunk else { break };
        let bytes = chunk.map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        for frame in decoder.push(&bytes)? {
            let Some(event) = parse_pull_event(&frame.data) else {
                continue;
            };
            if !disk_checked {
                if let Some(total) = event.total {
                    disk_checked = true;
                    if let Some(available) = free_space {
                        if available <= total.saturating_add(DISK_HEADROOM_BYTES) {
                            return Err(IpcError::new(
                                "ai.disk",
                                format!(
                                    "Not enough free space to pull {model}: {available} bytes available, {} required.",
                                    total.saturating_add(DISK_HEADROOM_BYTES)
                                ),
                            ));
                        }
                    }
                }
            }
            sink(event);
        }
    }
    for frame in decoder.end()? {
        if let Some(event) = parse_pull_event(&frame.data) {
            sink(event);
        }
    }
    Ok(())
}

/// Pull a model over HTTP, streaming progress. Cancel through `ai_cancel`
/// with the same `run_id`. Loopback pulls are refused with `ai.disk` when
/// the volume holding the models cannot fit the first reported total plus
/// 2 GB of headroom; non-loopback servers skip the check and say so.
#[tauri::command]
pub(crate) async fn ai_pull_model(
    endpoint: Option<String>,
    model: String,
    run_id: String,
    on_event: tauri::ipc::Channel<PullEvent>,
    workspace_root: Option<String>,
    state: tauri::State<'_, crate::ai::gateway::AiState>,
    app: tauri::AppHandle,
) -> Result<(), IpcError> {
    let base = normalize_base(endpoint.as_deref())?;
    enforce_registry_egress(&base, workspace_root.as_deref(), &app)?;
    let handle = begin_run(&state.runs, &run_id)?;
    let url = reqwest::Url::parse(&base)
        .map_err(|error| IpcError::new("ai.request", error.to_string()))?;
    let free_space = if super::locality::is_loopback(&url) {
        free_space_for_models()
    } else {
        None
    };
    if free_space.is_none() && !super::locality::is_loopback(&url) {
        let _ = on_event.send(PullEvent {
            status: "disk check skipped for non-loopback server".to_string(),
            total: None,
            completed: None,
        });
    }
    pull_model_at(&base, &model, &handle.token(), free_space, |event| {
        let _ = on_event.send(event);
    })
    .await
}

/// Delete one model over HTTP.
#[tauri::command]
pub(crate) async fn ai_delete_model(
    endpoint: Option<String>,
    model: String,
    workspace_root: Option<String>,
    app: tauri::AppHandle,
) -> Result<(), IpcError> {
    let base = normalize_base(endpoint.as_deref())?;
    enforce_registry_egress(&base, workspace_root.as_deref(), &app)?;
    let url = format!("{base}/api/delete");
    let response = crate::ai::http::client()
        .delete(&url)
        .timeout(REQUEST_TIMEOUT)
        .json(&serde_json::json!({ "model": model, "name": model }))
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
    Ok(())
}

/// One entry of the shipped recommended-model list. Only licences that
/// allow commercial use are listed; entries are re-verified each release
/// (see `checkedOn`).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RecommendedModel {
    pub name: String,
    pub role: crate::ai::types::Role,
    pub size_bytes: u64,
    pub licence: String,
    pub checked_on: String,
}

const RECOMMENDED_MODELS: &[u8] = include_bytes!("../../../resources/recommended-models.json");

/// The shipped recommended-model list. Listing never downloads anything;
/// a pull starts only from an explicit UI action.
#[tauri::command]
pub(crate) fn ai_recommended_models() -> Result<Vec<RecommendedModel>, IpcError> {
    serde_json::from_slice(RECOMMENDED_MODELS)
        .map_err(|error| IpcError::new("ai.badResponse", error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[tokio::test]
    async fn progress_is_parsed() {
        let pull_fake = serve_pull_fake();
        let events: Arc<Mutex<Vec<PullEvent>>> = Arc::new(Mutex::new(Vec::new()));
        let sink_events = events.clone();
        pull_model_at(
            &pull_fake,
            "llama-test",
            &CancellationToken::new(),
            Some(u64::MAX),
            |event| sink_events.lock().expect("events").push(event),
        )
        .await
        .expect("pull");
        let events = events.lock().expect("events");
        assert_eq!(events.len(), 3);
        assert_eq!(events[0].status, "pulling manifest");
        assert_eq!(events[1].total, Some(1000));
        assert_eq!(events[1].completed, Some(500));
        assert_eq!(events[2].status, "success");
        assert_eq!(events[2].completed, Some(1000));
    }

    #[tokio::test]
    async fn low_space_is_refused_with_ai_disk() {
        let base = serve_pull_fake();
        let error = pull_model_at(
            &base,
            "llama-test",
            &CancellationToken::new(),
            Some(1_000),
            |_| {},
        )
        .await
        .expect_err("low space");
        assert_eq!(error.code, "ai.disk");
    }

    #[tokio::test]
    async fn cancel_closes_the_connection() {
        let base = serve_stalling_pull_fake();
        let token = CancellationToken::new();
        let canceller = token.clone();
        let result = pull_model_at(&base, "llama-test", &token, None, move |event| {
            if event.status == "downloading" {
                canceller.cancel();
            }
        })
        .await;
        assert_eq!(result.expect_err("cancelled").code, "ai.cancelled");
    }

    #[test]
    fn recommended_models_file_parses_with_valid_roles_and_dates() {
        let entries = ai_recommended_models().expect("recommended models parse");
        assert!(!entries.is_empty());
        for entry in &entries {
            // Role deserialisation already restricts to the Role enum; assert
            // the wire names round-trip to the known set.
            let role = serde_json::to_value(entry.role).expect("role serialises");
            assert!(
                [
                    "writing",
                    "fast",
                    "ghost",
                    "agent",
                    "vision",
                    "embedding",
                    "assetEmbedding",
                    "tracer"
                ]
                .contains(&role.as_str().unwrap_or_default()),
                "unknown role {role}"
            );
            assert!(
                chrono::NaiveDate::parse_from_str(&entry.checked_on, "%Y-%m-%d").is_ok(),
                "checkedOn not an ISO date: {}",
                entry.checked_on
            );
            assert!(!entry.licence.trim().is_empty());
            assert!(entry.size_bytes > 0);
            assert!(!entry.name.trim().is_empty());
        }
    }

    fn serve_pull_fake() -> String {
        use tiny_http::{Header, Response, Server};
        let server = Server::http("127.0.0.1:0").expect("pull server");
        let base = format!("http://{}", server.server_addr());
        std::thread::spawn(move || {
            for request in server.incoming_requests() {
                let header = Header::from_bytes(&b"Content-Type"[..], &b"application/x-ndjson"[..])
                    .expect("header");
                let body = "{\"status\":\"pulling manifest\"}\n{\"status\":\"downloading\",\"total\":1000,\"completed\":500}\n{\"status\":\"success\",\"total\":1000,\"completed\":1000}\n";
                let _ = request.respond(Response::from_string(body).with_header(header));
            }
        });
        base
    }

    fn serve_stalling_pull_fake() -> String {
        use std::io::{BufRead, BufReader, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
        let base = format!("http://{}", listener.local_addr().expect("addr"));
        std::thread::spawn(move || {
            for connection in listener.incoming() {
                let Ok(mut stream) = connection else { continue };
                std::thread::spawn(move || {
                    let mut reader = BufReader::new(stream.try_clone().expect("clone"));
                    let mut line = String::new();
                    loop {
                        line.clear();
                        if reader.read_line(&mut line).unwrap_or(0) == 0
                            || line == "\r\n"
                            || line == "\n"
                        {
                            break;
                        }
                    }
                    let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nTransfer-Encoding: chunked\r\n\r\n");
                    let first = "{\"status\":\"downloading\",\"total\":1000,\"completed\":1}\n";
                    let _ =
                        stream.write_all(format!("{:x}\r\n{first}\r\n", first.len()).as_bytes());
                    let _ = stream.flush();
                    std::thread::sleep(Duration::from_secs(5));
                });
            }
        });
        base
    }
}
