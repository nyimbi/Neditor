use std::{collections::BTreeMap, path::Path};

use serde::{Deserialize, Serialize};

use crate::{filesystem::write_atomic, ipc_error::IpcError, path_to_string};

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct WorkspacePolicy {
    pub(crate) remote_allowed: bool,
    pub(crate) local_only: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct AiPolicy {
    pub(crate) workspaces: BTreeMap<String, WorkspacePolicy>,
    pub(crate) trusted_local_urls: Vec<String>,
}

/// An unreadable or invalid policy file means every permission is false.
pub(crate) fn load(path: &Path) -> AiPolicy {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub(crate) fn save(path: &Path, policy: &AiPolicy) -> Result<(), IpcError> {
    let text = serde_json::to_vec_pretty(policy)
        .map_err(|error| IpcError::new("ai.policy", error.to_string()))?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| IpcError::new("ai.policy", error.to_string()))?;
    }
    write_atomic(path, &text).map_err(|error| IpcError::new("ai.policy", error.to_string()))
}

/// The canonical workspace root, or the empty string for no workspace.
pub(crate) fn workspace_key(root: Option<&str>) -> String {
    match root {
        Some(root) if !root.trim().is_empty() => std::fs::canonicalize(root.trim())
            .map(|path| path_to_string(&path))
            .unwrap_or_else(|_| root.trim().to_string()),
        _ => String::new(),
    }
}

pub(crate) fn workspace_policy(policy: &AiPolicy, root: Option<&str>) -> WorkspacePolicy {
    policy
        .workspaces
        .get(&workspace_key(root))
        .cloned()
        .unwrap_or_default()
}

pub(crate) fn set_remote_allowed(policy: &mut AiPolicy, root: Option<&str>, allowed: bool) {
    policy
        .workspaces
        .entry(workspace_key(root))
        .or_default()
        .remote_allowed = allowed;
}

pub(crate) fn revoke_remote(policy: &mut AiPolicy, root: Option<&str>) {
    set_remote_allowed(policy, root, false);
}

pub(crate) fn set_local_only(policy: &mut AiPolicy, root: Option<&str>, value: bool) {
    policy
        .workspaces
        .entry(workspace_key(root))
        .or_default()
        .local_only = value;
}

pub(crate) fn set_url_trusted(policy: &mut AiPolicy, url: &str, trusted: bool) {
    policy.trusted_local_urls.retain(|entry| entry != url);
    if trusted {
        policy.trusted_local_urls.push(url.to_string());
    }
}

pub(crate) fn url_is_trusted(policy: &AiPolicy, url: &str) -> bool {
    policy.trusted_local_urls.iter().any(|entry| entry == url)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(prefix: &str) -> std::path::PathBuf {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system time should be after epoch")
            .as_nanos();
        std::env::temp_dir()
            .join(format!("neditor-{prefix}-{unique}"))
            .join("policy.json")
    }

    #[test]
    fn a_corrupt_file_denies() {
        let path = temp_path("policy-corrupt");
        std::fs::create_dir_all(path.parent().expect("parent")).expect("create dir");
        std::fs::write(&path, "{not json").expect("write corrupt policy");
        let policy = load(&path);
        assert_eq!(policy, AiPolicy::default());
        assert!(!workspace_policy(&policy, Some("/workspace")).remote_allowed);
        assert!(!workspace_policy(&policy, Some("/workspace")).local_only);
        assert!(!url_is_trusted(&policy, "http://127.0.0.1:1234"));
        std::fs::remove_dir_all(path.parent().expect("parent")).expect("clean");
    }

    #[test]
    fn permissions_round_trip() {
        let path = temp_path("policy-round");
        let mut policy = AiPolicy::default();
        set_remote_allowed(&mut policy, None, true);
        set_local_only(&mut policy, None, true);
        set_url_trusted(&mut policy, "http://127.0.0.1:1234", true);
        save(&path, &policy).expect("save");
        let loaded = load(&path);
        assert!(workspace_policy(&loaded, None).remote_allowed);
        assert!(workspace_policy(&loaded, None).local_only);
        assert!(url_is_trusted(&loaded, "http://127.0.0.1:1234"));
        revoke_remote(&mut policy, None);
        set_url_trusted(&mut policy, "http://127.0.0.1:1234", false);
        assert!(!workspace_policy(&policy, None).remote_allowed);
        assert!(!url_is_trusted(&policy, "http://127.0.0.1:1234"));
        std::fs::remove_dir_all(path.parent().expect("parent")).expect("clean");
    }
}
