//! Global and workspace memory files.
//!
//! `<appData>/memory.json` holds global entries and
//! `<workspace>/.neditor/memory.json` holds workspace ones. Document-scope
//! memory stays in the review sidecar. Writes are atomic and confined.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::ipc_error::IpcError;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MemoryLoadRequest {
    #[serde(default)]
    pub(crate) workspace_root: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MemoryLoadResponse {
    pub(crate) global: Value,
    pub(crate) workspace: Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MemorySaveRequest {
    pub(crate) scope: String,
    #[serde(default)]
    pub(crate) workspace_root: Option<String>,
    pub(crate) entries: Vec<Value>,
}

fn empty_memory() -> Value {
    json!({ "version": 1, "entries": [] })
}

fn corrupt(message: impl Into<String>) -> IpcError {
    IpcError::new("memory.corrupt", message)
}

/// Read one memory file: missing is empty, invalid JSON is `memory.corrupt`
/// and leaves the file untouched.
pub(crate) fn load_at(path: &Path) -> Result<Value, IpcError> {
    if !path.exists() {
        return Ok(empty_memory());
    }
    let text = fs::read_to_string(path).map_err(|error| corrupt(error.to_string()))?;
    let value: Value =
        serde_json::from_str(&text).map_err(|_| corrupt("The memory file is not valid JSON."))?;
    if !value.is_object() {
        return Err(corrupt("The memory file is not a JSON object."));
    }
    Ok(value)
}

/// Write one memory file atomically with the `{ version, entries }` shape.
pub(crate) fn save_at(path: &Path, entries: &[Value]) -> Result<(), IpcError> {
    let parent = path
        .parent()
        .ok_or_else(|| corrupt("The memory path has no parent."))?;
    fs::create_dir_all(parent).map_err(|error| corrupt(error.to_string()))?;
    let document = json!({ "version": 1, "entries": entries });
    let text =
        serde_json::to_string_pretty(&document).map_err(|error| corrupt(error.to_string()))?;
    let temp = parent.join(format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("memory")
    ));
    {
        let mut file = fs::File::create(&temp).map_err(|error| corrupt(error.to_string()))?;
        file.write_all(text.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|error| {
                let _ = fs::remove_file(&temp);
                corrupt(error.to_string())
            })?;
    }
    fs::rename(&temp, path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        corrupt(error.to_string())
    })
}

/// The workspace memory path, canonicalised and confined to the root.
pub(crate) fn workspace_memory_path(root: &str) -> Result<PathBuf, IpcError> {
    let root = Path::new(root)
        .canonicalize()
        .map_err(|_| IpcError::new("memory.workspace", "The workspace root does not exist."))?;
    Ok(root.join(".neditor").join("memory.json"))
}

fn global_memory_path(app: &tauri::AppHandle) -> Result<PathBuf, IpcError> {
    use tauri::Manager;
    app.path()
        .app_data_dir()
        .map(|directory| directory.join("memory.json"))
        .map_err(|error| corrupt(error.to_string()))
}

#[tauri::command]
pub(crate) fn memory_load(
    app: tauri::AppHandle,
    request: MemoryLoadRequest,
) -> Result<MemoryLoadResponse, IpcError> {
    let global = load_at(&global_memory_path(&app)?)?;
    let workspace = match request.workspace_root.as_deref() {
        Some(root) => load_at(&workspace_memory_path(root)?)?,
        None => empty_memory(),
    };
    Ok(MemoryLoadResponse { global, workspace })
}

#[tauri::command]
pub(crate) fn memory_save(
    app: tauri::AppHandle,
    request: MemorySaveRequest,
) -> Result<(), IpcError> {
    let path = match request.scope.as_str() {
        "global" => global_memory_path(&app)?,
        "workspace" => {
            let root = request.workspace_root.as_deref().ok_or_else(|| {
                IpcError::new("memory.workspace", "A workspace root is required.")
            })?;
            workspace_memory_path(root)?
        }
        other => {
            return Err(IpcError::new(
                "memory.scope",
                format!("Unknown memory scope: {other}."),
            ))
        }
    };
    save_at(&path, &request.entries)
}
