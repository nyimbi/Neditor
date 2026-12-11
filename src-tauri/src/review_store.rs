//! Review sidecars: one JSON file per document under
//! `<root>/.neditor/review/<hash>.json`, confined to the workspace.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::ipc_error::IpcError;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewLoadRequest {
    workspace_root: String,
    doc_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewLoadResponse {
    pub(crate) file: Option<Value>,
    pub(crate) hash: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewSaveRequest {
    workspace_root: String,
    doc_path: String,
    file: Value,
    #[serde(default)]
    expected_hash: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewSaveResponse {
    pub(crate) hash: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewMoveRequest {
    workspace_root: String,
    from_path: String,
    to_path: String,
    #[serde(default)]
    copy: bool,
}

fn hash_bytes(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn outside(message: &str) -> IpcError {
    IpcError::new("review.outsideWorkspace", message.to_string())
}

fn corrupt(message: impl Into<String>) -> IpcError {
    IpcError::new("review.corrupt", message)
}

/// Canonical document path and its workspace-relative form.
fn contained(root: &Path, doc: &Path) -> Result<(PathBuf, PathBuf, String), IpcError> {
    let root = root
        .canonicalize()
        .map_err(|_| outside("The workspace root does not exist."))?;
    let doc = doc
        .canonicalize()
        .map_err(|_| outside("The document does not exist inside the workspace."))?;
    if !doc.starts_with(&root) {
        return Err(outside("The document is outside the workspace."));
    }
    let relative = doc
        .strip_prefix(&root)
        .map_err(|_| outside("The document is outside the workspace."))?
        .to_path_buf();
    let key = relative.to_string_lossy().replace('\\', "/");
    Ok((root, relative, key))
}

fn sidecar_path(root: &Path, doc: &Path) -> Result<PathBuf, IpcError> {
    let (root, _relative, key) = contained(root, doc)?;
    let hash: String = hash_bytes(key.as_bytes()).chars().take(16).collect();
    Ok(root
        .join(".neditor")
        .join("review")
        .join(format!("{hash}.json")))
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), IpcError> {
    let parent = path
        .parent()
        .ok_or_else(|| corrupt("The review path has no parent."))?;
    fs::create_dir_all(parent).map_err(|error| corrupt(error.to_string()))?;
    let temp = parent.join(format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("review")
    ));
    {
        let mut file = fs::File::create(&temp).map_err(|error| corrupt(error.to_string()))?;
        file.write_all(bytes)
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

#[tauri::command]
pub(crate) fn review_load(request: ReviewLoadRequest) -> Result<ReviewLoadResponse, IpcError> {
    let path = sidecar_path(
        Path::new(&request.workspace_root),
        Path::new(&request.doc_path),
    )?;
    if !path.exists() {
        return Ok(ReviewLoadResponse {
            file: None,
            hash: None,
        });
    }
    let text = fs::read_to_string(&path).map_err(|error| corrupt(error.to_string()))?;
    let file: Value =
        serde_json::from_str(&text).map_err(|_| corrupt("The review file is not valid JSON."))?;
    Ok(ReviewLoadResponse {
        file: Some(file),
        hash: Some(hash_bytes(text.as_bytes())),
    })
}

#[tauri::command]
pub(crate) fn review_save(request: ReviewSaveRequest) -> Result<ReviewSaveResponse, IpcError> {
    let path = sidecar_path(
        Path::new(&request.workspace_root),
        Path::new(&request.doc_path),
    )?;
    if let Some(expected) = request.expected_hash.as_deref() {
        let current = fs::read_to_string(&path)
            .map(|text| hash_bytes(text.as_bytes()))
            .unwrap_or_default();
        if current != expected {
            return Err(IpcError::retriable(
                "review.conflict",
                "The review file changed on disk.",
            ));
        }
    }
    let text =
        serde_json::to_string_pretty(&request.file).map_err(|error| corrupt(error.to_string()))?;
    write_atomic(&path, text.as_bytes())?;
    Ok(ReviewSaveResponse {
        hash: hash_bytes(text.as_bytes()),
    })
}

#[tauri::command]
pub(crate) fn review_move(request: ReviewMoveRequest) -> Result<(), IpcError> {
    let root = Path::new(&request.workspace_root);
    let from = sidecar_path(root, Path::new(&request.from_path))?;
    let to = sidecar_path(root, Path::new(&request.to_path))?;
    if !from.exists() {
        return Ok(());
    }
    let text = fs::read_to_string(&from).map_err(|error| corrupt(error.to_string()))?;
    let mut file: Value =
        serde_json::from_str(&text).map_err(|_| corrupt("The review file is not valid JSON."))?;
    let (_root, _relative, key) = contained(root, Path::new(&request.to_path))?;
    if let Some(object) = file.as_object_mut() {
        object.insert("docPath".to_string(), Value::String(key));
    }
    let pretty = serde_json::to_string_pretty(&file).map_err(|error| corrupt(error.to_string()))?;
    write_atomic(&to, pretty.as_bytes())?;
    if !request.copy {
        fs::remove_file(&from).map_err(|error| corrupt(error.to_string()))?;
    }
    Ok(())
}
