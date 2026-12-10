use std::collections::HashMap;

use crate::{
    ai::{
        gateway::{resolve_base, AiState},
        types::{ApiKey, ProviderKind},
    },
    ipc_error::IpcError,
};

pub(crate) const KEYRING_SERVICE: &str = "neditor.ai";

pub(crate) fn provider_name(provider: ProviderKind) -> &'static str {
    match provider {
        ProviderKind::Anthropic => "anthropic",
        ProviderKind::OpenAi => "openai",
        ProviderKind::OpenAiCompatible => "openaiCompatible",
        ProviderKind::Gemini => "gemini",
        ProviderKind::Ollama => "ollama",
    }
}

/// `<provider>:<host[:port]>`, so a key reaches only the host it was saved for.
pub(crate) fn account(provider: ProviderKind, base: &reqwest::Url) -> String {
    let host = base.host_str().unwrap_or("");
    match base.port() {
        Some(port) => format!("{}:{host}:{port}", provider_name(provider)),
        None => format!("{}:{host}", provider_name(provider)),
    }
}

pub(crate) fn session_get(session: &HashMap<String, String>, account: &str) -> Option<String> {
    session.get(account).cloned()
}

fn keyring_entry(account: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, account).map_err(|error| error.to_string())
}

fn store_in_keyring(account: &str, key: &str) -> Result<(), String> {
    keyring_entry(account)?
        .set_password(key)
        .map_err(|error| error.to_string())
}

fn recall(account: &str) -> Option<String> {
    keyring_entry(account).ok()?.get_password().ok()
}

fn forget(account: &str) -> Result<(), String> {
    match keyring_entry(account)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

/// The key for an account: the session copy first, then the keyring.
pub(crate) fn lookup(state: &AiState, account: &str) -> Option<ApiKey> {
    let session = state.keys.lock().ok()?;
    session_get(&session, account)
        .or_else(|| recall(account))
        .map(ApiKey::new)
}

fn endpoint_base(provider: ProviderKind, endpoint: Option<&str>) -> Result<reqwest::Url, IpcError> {
    resolve_base(provider, endpoint)
}

#[tauri::command]
pub(crate) fn ai_set_key(
    provider: ProviderKind,
    endpoint: Option<String>,
    key: String,
    remember: bool,
    state: tauri::State<'_, AiState>,
) -> Result<(), IpcError> {
    let base = endpoint_base(provider, endpoint.as_deref())?;
    let account = account(provider, &base);
    {
        let mut keys = state
            .keys
            .lock()
            .map_err(|_| IpcError::new("ai.request", "The key table is unavailable."))?;
        keys.insert(account.clone(), key.clone());
    }
    if remember {
        if let Err(message) = store_in_keyring(&account, &key) {
            return Err(IpcError::new("ai.keyring", message));
        }
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn ai_delete_key(
    provider: ProviderKind,
    endpoint: Option<String>,
    state: tauri::State<'_, AiState>,
) -> Result<(), IpcError> {
    let base = endpoint_base(provider, endpoint.as_deref())?;
    let account = account(provider, &base);
    if let Ok(mut keys) = state.keys.lock() {
        keys.remove(&account);
    }
    forget(&account).map_err(|message| IpcError::new("ai.keyring", message))
}

#[tauri::command]
pub(crate) fn ai_has_key(
    provider: ProviderKind,
    endpoint: Option<String>,
    state: tauri::State<'_, AiState>,
) -> Result<bool, IpcError> {
    let base = endpoint_base(provider, endpoint.as_deref())?;
    let account = account(provider, &base);
    let in_session = state
        .keys
        .lock()
        .map(|keys| keys.contains_key(&account))
        .unwrap_or(false);
    Ok(in_session || recall(&account).is_some())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> reqwest::Url {
        reqwest::Url::parse(value).expect("url")
    }

    #[test]
    fn the_account_names_the_provider_and_host() {
        assert_eq!(
            account(ProviderKind::Ollama, &url("http://127.0.0.1:11434")),
            "ollama:127.0.0.1:11434"
        );
        assert_eq!(
            account(
                ProviderKind::OpenAiCompatible,
                &url("http://localhost:1234")
            ),
            "openaiCompatible:localhost:1234"
        );
    }

    #[test]
    fn a_key_is_scoped_to_its_host_and_port() {
        let host_a = url("http://127.0.0.1:11434");
        let other_host = url("http://localhost:11434");
        let other_port = url("http://127.0.0.1:1234");
        let mut session = HashMap::new();
        session.insert(account(ProviderKind::Ollama, &host_a), "key-a".to_string());

        assert_eq!(
            session_get(&session, &account(ProviderKind::Ollama, &host_a)).as_deref(),
            Some("key-a")
        );
        assert_eq!(
            session_get(&session, &account(ProviderKind::Ollama, &other_host)),
            None
        );
        assert_eq!(
            session_get(&session, &account(ProviderKind::Ollama, &other_port)),
            None
        );
    }
}
