use std::{collections::HashMap, net::IpAddr, sync::Mutex, time::Duration};

use futures_util::StreamExt;
use tauri::ipc::Channel;
use tokio_util::sync::CancellationToken;

use crate::{
    ai::{
        errors, http,
        providers::adapter_for,
        sse::Decoder,
        types::{ApiKey, GenerateRequest, ProviderKind, StreamEvent},
    },
    ipc_error::IpcError,
};

/// Active runs by id. A duplicate id is rejected; the entry is removed on every
/// exit path by the guard in `ai_generate`.
#[derive(Default)]
pub(crate) struct AiState {
    pub(crate) runs: Mutex<HashMap<String, CancellationToken>>,
}

struct RunGuard<'a> {
    runs: &'a Mutex<HashMap<String, CancellationToken>>,
    run_id: String,
}

impl Drop for RunGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut runs) = self.runs.lock() {
            runs.remove(&self.run_id);
        }
    }
}

pub(crate) struct RunHandle<'a> {
    token: CancellationToken,
    _guard: RunGuard<'a>,
}

impl RunHandle<'_> {
    pub(crate) fn token(&self) -> CancellationToken {
        self.token.clone()
    }
}

/// Reserve a run id in the table. Dropping the handle removes the entry.
pub(crate) fn begin_run<'a>(
    runs: &'a Mutex<HashMap<String, CancellationToken>>,
    run_id: &str,
) -> Result<RunHandle<'a>, IpcError> {
    let token = CancellationToken::new();
    {
        let mut table = runs
            .lock()
            .map_err(|_| IpcError::new("ai.request", "The run table is unavailable."))?;
        if table.contains_key(run_id) {
            return Err(IpcError::new(
                "ai.request",
                "A run with this id is already active.",
            ));
        }
        table.insert(run_id.to_string(), token.clone());
    }
    Ok(RunHandle {
        token,
        _guard: RunGuard {
            runs,
            run_id: run_id.to_string(),
        },
    })
}

fn cancelled() -> IpcError {
    IpcError::new("ai.cancelled", "The run was cancelled.")
}

fn base_url(request: &GenerateRequest) -> Result<reqwest::Url, IpcError> {
    let raw = match &request.endpoint {
        Some(endpoint) if !endpoint.trim().is_empty() => endpoint.clone(),
        _ => crate::ai::providers::default_base(request.provider)
            .ok_or_else(|| IpcError::new("ai.request", "This provider needs an endpoint."))?
            .to_string(),
    };
    reqwest::Url::parse(&raw)
        .map_err(|error| IpcError::new("ai.request", format!("Invalid provider endpoint: {error}")))
}

fn is_loopback(base: &reqwest::Url) -> bool {
    match base.host_str() {
        Some("localhost") => true,
        Some(host) => host
            .trim_start_matches('[')
            .trim_end_matches(']')
            .parse::<IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false),
        None => false,
    }
}

/// Egress is closed until R04.3: only local runtimes on a loopback host.
pub(crate) fn egress_allowed(provider: ProviderKind, base: &reqwest::Url) -> Result<(), IpcError> {
    let local_provider = matches!(
        provider,
        ProviderKind::Ollama | ProviderKind::OpenAiCompatible
    );
    if local_provider && is_loopback(base) {
        return Ok(());
    }
    Err(IpcError::new(
        "ai.remoteBlocked",
        "Remote AI is not enabled. Use a local provider on this machine.",
    ))
}

pub(crate) async fn run(
    request: GenerateRequest,
    key: Option<ApiKey>,
    mut sink: impl FnMut(StreamEvent),
    token: CancellationToken,
) -> Result<(), IpcError> {
    let base = base_url(&request)?;
    egress_allowed(request.provider, &base)?;
    let mut adapter = adapter_for(request.provider)?;
    let client = http::client();
    let pending = adapter
        .build(&client, &base, &request, key.as_ref())?
        .send();
    let response = tokio::select! {
        _ = token.cancelled() => return Err(cancelled()),
        response = pending => response.map_err(|error| IpcError::retriable("ai.network", error.to_string()))?,
    };
    if !response.status().is_success() {
        let status = response.status().as_u16();
        let body = response.text().await.unwrap_or_default();
        return Err(errors::classify_with_key(status, &body, key.as_ref()));
    }
    let idle = Duration::from_secs(u64::from(request.timeout_idle_secs));
    let mut decoder = Decoder::new(adapter.framing());
    let mut stream = response.bytes_stream();
    loop {
        let chunk = tokio::select! {
            _ = token.cancelled() => return Err(cancelled()),
            _ = tokio::time::sleep(idle) => return Err(IpcError::retriable("ai.timeout", "The provider stopped sending data.")),
            chunk = stream.next() => chunk,
        };
        let Some(chunk) = chunk else { break };
        let bytes = chunk.map_err(|error| IpcError::retriable("ai.network", error.to_string()))?;
        for frame in decoder.push(&bytes)? {
            for event in adapter.parse(&frame)? {
                sink(event);
            }
        }
    }
    for frame in decoder.end()? {
        for event in adapter.parse(&frame)? {
            sink(event);
        }
    }
    for event in adapter.finish()? {
        sink(event);
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn ai_generate(
    request: GenerateRequest,
    on_event: Channel<StreamEvent>,
    state: tauri::State<'_, AiState>,
) -> Result<(), IpcError> {
    let run_id = request.run_id.clone();
    let handle = begin_run(&state.runs, &run_id)?;
    run(
        request,
        None,
        |event| {
            let _ = on_event.send(event);
        },
        handle.token(),
    )
    .await
}

#[tauri::command]
pub(crate) fn ai_cancel(run_id: String, state: tauri::State<'_, AiState>) {
    if let Ok(runs) = state.runs.lock() {
        if let Some(token) = runs.get(&run_id) {
            token.cancel();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loopback_hosts_are_allowed_for_local_providers() {
        for endpoint in [
            "http://127.0.0.1:11434",
            "http://localhost:1234",
            "http://[::1]:8080",
        ] {
            let base = reqwest::Url::parse(endpoint).expect("url");
            egress_allowed(ProviderKind::Ollama, &base).expect("loopback is local");
            egress_allowed(ProviderKind::OpenAiCompatible, &base).expect("loopback is local");
        }
    }

    #[test]
    fn remote_hosts_and_remote_providers_are_blocked() {
        let remote = reqwest::Url::parse("https://api.example.com").expect("url");
        assert_eq!(
            egress_allowed(ProviderKind::OpenAiCompatible, &remote)
                .expect_err("remote")
                .code,
            "ai.remoteBlocked"
        );
        let local = reqwest::Url::parse("http://127.0.0.1:11434").expect("url");
        assert_eq!(
            egress_allowed(ProviderKind::Anthropic, &local)
                .expect_err("remote provider")
                .code,
            "ai.remoteBlocked"
        );
    }
}
