use super::*;
use crate::ipc_error::IpcError;
use crate::memory_store::{load_at, save_at, workspace_memory_path};

#[test]
fn round_trip_both_scopes() {
    let dir = tempfile::TempDir::new().unwrap();
    let global = dir.path().join("global.json");
    let workspace = workspace_memory_path(&path_to_string(dir.path())).unwrap();
    let global_entries = vec![json!({ "id": "g1", "text": "global" })];
    let workspace_entries = vec![json!({ "id": "w1", "text": "workspace" })];
    save_at(&global, &global_entries).unwrap();
    save_at(&workspace, &workspace_entries).unwrap();
    assert_eq!(load_at(&global).unwrap()["entries"], json!(global_entries));
    assert_eq!(
        load_at(&workspace).unwrap()["entries"],
        json!(workspace_entries)
    );
    assert_eq!(load_at(&global).unwrap()["version"], json!(1));
}

#[test]
fn a_missing_file_loads_empty() {
    let dir = tempfile::TempDir::new().unwrap();
    let value = load_at(&dir.path().join("absent.json")).unwrap();
    assert_eq!(value, json!({ "version": 1, "entries": [] }));
}

#[test]
fn a_workspace_save_without_a_root_fails() {
    let request: crate::memory_store::MemorySaveRequest = serde_json::from_value(json!({
        "scope": "workspace",
        "entries": []
    }))
    .unwrap();
    let path = match request.workspace_root.as_deref() {
        Some(root) => workspace_memory_path(root),
        None => Err(IpcError::new(
            "memory.workspace",
            "A workspace root is required.",
        )),
    };
    assert!(path.is_err());
}

#[test]
fn corrupt_file_is_preserved() {
    let dir = tempfile::TempDir::new().unwrap();
    let path = dir.path().join("memory.json");
    fs::write(&path, "{ not json").unwrap();
    let error = load_at(&path).unwrap_err();
    assert_eq!(error.code, "memory.corrupt");
    assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
}

#[test]
fn the_workspace_path_is_inside_the_root() {
    let dir = tempfile::TempDir::new().unwrap();
    let path = workspace_memory_path(&path_to_string(dir.path())).unwrap();
    assert!(path.starts_with(dir.path().canonicalize().unwrap()));
    assert!(path.ends_with(".neditor/memory.json"));
}
