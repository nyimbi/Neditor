use std::{collections::HashMap, net::IpAddr, sync::Mutex, time::Duration};

use futures_util::StreamExt;
use tauri::ipc::Channel;
use tokio_util::sync::CancellationToken;

use crate::{
    ai::{
        errors, http, keys,
        local::jobs::{HostQueue, Priority},
        providers::adapter_for,
        sse::Decoder,
        types::{ApiKey, GenerateRequest, ProviderKind, Role, StreamEvent},
    },
    ipc_error::IpcError,
};

/// Active runs by id. A duplicate id is rejected; the entry is removed on every
/// exit path by the guard in `ai_generate`.
#[derive(Default)]
pub(crate) struct AiState {
    pub(crate) runs: Mutex<HashMap<String, CancellationToken>>,
    pub(crate) keys: Mutex<HashMap<String, String>>,
    pub(crate) queue: HostQueue,
    /// Detected runtime kind by normalized base URL, from detection.
    pub(crate) detected: Mutex<HashMap<String, crate::ai::local::locality::RuntimeKind>>,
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
    resolve_base(request.provider, request.endpoint.as_deref())
}

pub(crate) fn resolve_base(
    provider: ProviderKind,
    endpoint: Option<&str>,
) -> Result<reqwest::Url, IpcError> {
    let raw = match endpoint {
        Some(endpoint) if !endpoint.trim().is_empty() => endpoint.to_string(),
        _ => crate::ai::providers::default_base(provider)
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
fn remote_blocked() -> IpcError {
    IpcError::new(
        "ai.remoteBlocked",
        "Remote AI is not enabled. Use a local provider on this machine.",
    )
}

/// What the policy file says about this run's workspace and endpoint.
#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct EgressPolicy {
    pub remote_allowed: bool,
    pub local_only: bool,
    pub user_trusts_url: bool,
    /// Detected runtime kind for an OpenAI-compatible endpoint, when known.
    pub runtime_kind: Option<crate::ai::local::locality::RuntimeKind>,
}

/// Decide whether a request may leave. Runs before any socket to the target;
/// the loopback `/api/show` lookup for Ollama facts is the one exception.
pub(crate) async fn enforce_egress(
    provider: ProviderKind,
    base: &reqwest::Url,
    model: &str,
    policy: EgressPolicy,
) -> Result<(), IpcError> {
    if !is_loopback(base) {
        crate::net_guard::validate_http_url(base.as_str(), "AI endpoint")
            .map_err(|message| IpcError::new("ai.request", message))?;
        if base.scheme() != "https" {
            return Err(IpcError::new(
                "ai.request",
                "Remote AI endpoints must use https.",
            ));
        }
    }
    let remote_only = matches!(
        provider,
        ProviderKind::Anthropic | ProviderKind::OpenAi | ProviderKind::Gemini
    );
    if remote_only {
        crate::ai::policy::require_network(
            &crate::ai::policy::WorkspacePolicy {
                remote_allowed: policy.remote_allowed,
                local_only: policy.local_only,
                trusted_local_urls: Vec::new(),
            },
            &crate::ai::local::locality::Locality::Remote {
                host: base.host_str().unwrap_or("").to_string(),
            },
        )?;
        return if policy.remote_allowed {
            Ok(())
        } else {
            Err(remote_blocked())
        };
    }
    let kind = match provider {
        ProviderKind::Ollama => crate::ai::local::locality::RuntimeKind::Ollama,
        _ => policy
            .runtime_kind
            .unwrap_or(crate::ai::local::locality::RuntimeKind::Generic),
    };
    let facts = if kind == crate::ai::local::locality::RuntimeKind::Ollama && is_loopback(base) {
        crate::ai::local::client::ollama_facts(base, model).await
    } else if kind == crate::ai::local::locality::RuntimeKind::Omlx && is_loopback(base) {
        crate::ai::local::omlx_runtime::omlx_facts(base, model).await
    } else {
        crate::ai::local::locality::ModelFacts::default()
    };
    let locality =
        crate::ai::local::locality::classify_locality(base, kind, &facts, policy.user_trusts_url);
    crate::ai::policy::require_network(
        &crate::ai::policy::WorkspacePolicy {
            remote_allowed: policy.remote_allowed,
            local_only: policy.local_only,
            trusted_local_urls: Vec::new(),
        },
        &locality,
    )?;
    match locality {
        crate::ai::local::locality::Locality::Local => Ok(()),
        crate::ai::local::locality::Locality::Remote { .. } if policy.remote_allowed => Ok(()),
        crate::ai::local::locality::Locality::Remote { .. } => Err(remote_blocked()),
    }
}

const MAX_RETRIES: u32 = 2;

fn retry_delay(attempt: u32, retry_after: Option<u64>) -> Duration {
    let backoff_ms = (1000u64 << attempt.min(3)).min(8000);
    let jitter_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| u64::from(elapsed.subsec_nanos()) % 250)
        .unwrap_or(0);
    let backoff = Duration::from_millis(backoff_ms + jitter_ms);
    match retry_after {
        Some(seconds) => backoff.max(Duration::from_secs(seconds.min(60))),
        None => backoff,
    }
}

pub(crate) async fn run(
    request: GenerateRequest,
    key: Option<ApiKey>,
    mut sink: impl FnMut(StreamEvent),
    token: CancellationToken,
    policy: EgressPolicy,
) -> Result<(), IpcError> {
    let base = base_url(&request)?;
    enforce_egress(request.provider, &base, &request.model, policy).await?;
    if request.provider == ProviderKind::Ollama && !request.tools.is_empty() {
        let facts = crate::ai::local::client::ollama_facts(&base, &request.model).await;
        if !facts.tools {
            return Err(IpcError::new(
                "ai.request",
                format!("Model {} does not support tools.", request.model),
            ));
        }
    }
    let mut attempt = 0u32;
    loop {
        let mut sent_output = false;
        let mut retry_after = None;
        let outcome = attempt_once(
            &request,
            key.as_ref(),
            &base,
            &mut sink,
            &mut sent_output,
            &mut retry_after,
            &token,
        )
        .await;
        match outcome {
            Ok(()) => return Ok(()),
            Err(error) if error.retriable && !sent_output && attempt < MAX_RETRIES => {
                let delay = retry_delay(attempt, retry_after);
                attempt += 1;
                tokio::select! {
                    _ = token.cancelled() => return Err(cancelled()),
                    _ = tokio::time::sleep(delay) => {}
                }
            }
            Err(error) => return Err(error),
        }
    }
}

fn emit(sink: &mut impl FnMut(StreamEvent), sent_output: &mut bool, event: StreamEvent) {
    if matches!(
        event,
        StreamEvent::Text { .. } | StreamEvent::ToolCall { .. }
    ) {
        *sent_output = true;
    }
    sink(event);
}

#[allow(clippy::too_many_arguments)]
async fn attempt_once(
    request: &GenerateRequest,
    key: Option<&ApiKey>,
    base: &reqwest::Url,
    sink: &mut impl FnMut(StreamEvent),
    sent_output: &mut bool,
    retry_after: &mut Option<u64>,
    token: &CancellationToken,
) -> Result<(), IpcError> {
    let mut adapter = adapter_for(request.provider)?;
    if request.provider == ProviderKind::Ollama {
        let facts = crate::ai::local::client::ollama_facts(base, &request.model).await;
        adapter.note_model_thinking(facts.thinking);
        adapter.note_model_vision(facts.shown.then_some(facts.vision));
    }
    let client = http::client();
    let pending = adapter.build(&client, base, request, key)?.send();
    let response = tokio::select! {
        _ = token.cancelled() => return Err(cancelled()),
        response = pending => response.map_err(|error| IpcError::retriable("ai.network", error.to_string()))?,
    };
    if !response.status().is_success() {
        let status = response.status().as_u16();
        *retry_after = response
            .headers()
            .get("retry-after")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.trim().parse::<u64>().ok());
        let body = response.text().await.unwrap_or_default();
        return Err(errors::classify_with_key(status, &body, key));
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
                emit(sink, sent_output, event);
            }
        }
    }
    for frame in decoder.end()? {
        for event in adapter.parse(&frame)? {
            emit(sink, sent_output, event);
        }
    }
    for event in adapter.finish()? {
        emit(sink, sent_output, event);
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn ai_generate(
    request: GenerateRequest,
    on_event: Channel<StreamEvent>,
    state: tauri::State<'_, AiState>,
    app: tauri::AppHandle,
) -> Result<(), IpcError> {
    let run_id = request.run_id.clone();
    let handle = begin_run(&state.runs, &run_id)?;
    let base = resolve_base(request.provider, request.endpoint.as_deref())?;
    let key = keys::lookup(state.inner(), &keys::account(request.provider, &base));
    let policy =
        {
            let stored = crate::ai::policy::app_policy(&app);
            let workspace =
                crate::ai::policy::workspace_policy(&stored, request.workspace_root.as_deref());
            EgressPolicy {
                remote_allowed: workspace.remote_allowed && !workspace.local_only,
                local_only: workspace.local_only,
                user_trusts_url: crate::ai::policy::url_is_trusted(&stored, base.as_str()),
                runtime_kind: state.detected.lock().ok().and_then(|detected| {
                    detected.get(base.as_str().trim_end_matches('/')).copied()
                }),
            }
        };
    let priority = match request.role {
        Some(Role::Embedding) | Some(Role::AssetEmbedding) => Priority::Background,
        _ => Priority::Interactive,
    };
    let _permit = state
        .queue
        .acquire(base.host_str().unwrap_or(""), priority)
        .await;
    run(
        request,
        key,
        |event| {
            let _ = on_event.send(event);
        },
        handle.token(),
        policy,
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

    #[tokio::test]
    async fn loopback_hosts_are_allowed_for_trusted_generic_providers() {
        for endpoint in [
            "http://127.0.0.1:1234",
            "http://localhost:1234",
            "http://[::1]:8080",
        ] {
            let base = reqwest::Url::parse(endpoint).expect("url");
            enforce_egress(
                ProviderKind::OpenAiCompatible,
                &base,
                "model",
                EgressPolicy {
                    remote_allowed: true,
                    local_only: false,
                    runtime_kind: None,
                    user_trusts_url: true,
                },
            )
            .await
            .expect("loopback is local");
        }
    }

    #[tokio::test]
    async fn remote_hosts_and_remote_providers_are_blocked() {
        let remote = reqwest::Url::parse("https://api.example.com").expect("url");
        assert_eq!(
            enforce_egress(
                ProviderKind::OpenAiCompatible,
                &remote,
                "model",
                EgressPolicy::default()
            )
            .await
            .expect_err("remote")
            .code,
            "ai.remoteBlocked"
        );
        let local = reqwest::Url::parse("http://127.0.0.1:1234").expect("url");
        assert_eq!(
            enforce_egress(
                ProviderKind::Anthropic,
                &local,
                "model",
                EgressPolicy::default()
            )
            .await
            .expect_err("remote provider")
            .code,
            "ai.remoteBlocked"
        );
        let lan = reqwest::Url::parse("http://192.168.1.5:1234").expect("url");
        assert_eq!(
            enforce_egress(
                ProviderKind::OpenAiCompatible,
                &lan,
                "model",
                EgressPolicy {
                    remote_allowed: true,
                    local_only: false,
                    runtime_kind: None,
                    user_trusts_url: true
                },
            )
            .await
            .expect_err("http lan")
            .code,
            "ai.request"
        );
    }
}
