//! Safe import of images referenced by a document.
//!
//! Every asset is content addressed (`<slug>-<hash8>.<ext>`), verified by
//! magic bytes, confined to the document's workspace, and written atomically.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const MAX_BYTES: usize = 25 * 1024 * 1024;
const ALLOWED: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg"];

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum AssetSource {
    Path { path: String },
    Bytes { base64: String, extension: String },
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportAssetRequest {
    pub(crate) document_path: String,
    #[serde(default)]
    pub(crate) workspace_root: Option<String>,
    pub(crate) source: AssetSource,
    #[serde(default)]
    pub(crate) name: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ImportAssetResponse {
    pub(crate) relative_path: String,
    pub(crate) reused: bool,
}

fn normalized_extension(extension: &str) -> Option<&'static str> {
    let lower = extension
        .trim()
        .trim_start_matches('.')
        .to_ascii_lowercase();
    if !ALLOWED.contains(&lower.as_str()) {
        return None;
    }
    Some(match lower.as_str() {
        "png" => "png",
        "jpg" | "jpeg" => "jpeg",
        "gif" => "gif",
        "webp" => "webp",
        "svg" => "svg",
        _ => unreachable!(),
    })
}

fn detected_kind(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpeg")
    } else if bytes.starts_with(b"GIF8") {
        Some("gif")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else if std::str::from_utf8(bytes)
        .ok()
        .map(|text| text.trim_start().starts_with("<svg"))
        .unwrap_or(false)
    {
        Some("svg")
    } else {
        None
    }
}

fn slug(name: Option<&str>) -> String {
    let raw = name.unwrap_or("image");
    let mut out = String::new();
    let mut last_hyphen = false;
    for ch in raw.to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            last_hyphen = false;
        } else if !last_hyphen && !out.is_empty() {
            out.push('-');
            last_hyphen = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    let truncated: String = trimmed.chars().take(48).collect();
    let result = truncated.trim_matches('-').to_string();
    if result.is_empty() {
        "image".to_string()
    } else {
        result
    }
}

fn hash8(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    format!("{:x}", digest).chars().take(8).collect()
}

fn inside(path: &Path, root: &Path) -> bool {
    path.starts_with(root)
}

#[tauri::command]
pub(crate) fn import_asset(request: ImportAssetRequest) -> Result<ImportAssetResponse, String> {
    let (bytes, declared_extension) = match &request.source {
        AssetSource::Path { path } => {
            let bytes = std::fs::read(path).map_err(|err| err.to_string())?;
            let extension = Path::new(path)
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or_default()
                .to_string();
            (bytes, extension)
        }
        AssetSource::Bytes { base64, extension } => {
            use base64::Engine;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(base64)
                .map_err(|_| "Asset bytes are not valid base64.".to_string())?;
            (bytes, extension.clone())
        }
    };
    if bytes.len() > MAX_BYTES {
        return Err("Asset exceeds the 25 MB limit.".to_string());
    }
    let Some(kind) = normalized_extension(&declared_extension) else {
        return Err(format!(
            "Unsupported asset extension: {declared_extension}."
        ));
    };
    if detected_kind(&bytes) != Some(kind) {
        return Err("Asset content does not match its extension.".to_string());
    }
    let file_extension = if kind == "jpeg" {
        declared_extension
            .trim_start_matches('.')
            .to_ascii_lowercase()
    } else {
        kind.to_string()
    };

    let document = PathBuf::from(&request.document_path);
    let document_dir = document
        .parent()
        .ok_or_else(|| "The document has no directory.".to_string())?;
    let document_dir = document_dir
        .canonicalize()
        .map_err(|err| format!("Cannot resolve the document directory: {err}"))?;
    if let Some(root) = request.workspace_root.as_deref() {
        let root = Path::new(root)
            .canonicalize()
            .map_err(|err| format!("Cannot resolve the workspace root: {err}"))?;
        if !inside(&document_dir, &root) {
            return Err("The document is outside the workspace.".to_string());
        }
    }

    let assets_dir = document_dir.join("assets");
    if let Ok(metadata) = std::fs::symlink_metadata(&assets_dir) {
        if metadata.file_type().is_symlink() {
            let resolved = assets_dir
                .canonicalize()
                .map_err(|err| format!("Cannot resolve assets: {err}"))?;
            let allowed_root = match request.workspace_root.as_deref() {
                Some(root) => Path::new(root)
                    .canonicalize()
                    .map_err(|err| format!("Cannot resolve the workspace root: {err}"))?,
                None => document_dir.clone(),
            };
            if !inside(&resolved, &allowed_root) {
                return Err("The assets directory links outside the workspace.".to_string());
            }
        }
    }

    let hash = hash8(&bytes);
    let slug = slug(request.name.as_deref());
    let file_name = format!("{slug}-{hash}.{file_extension}");
    let target = assets_dir.join(&file_name);

    if assets_dir.is_dir() {
        for entry in std::fs::read_dir(&assets_dir).map_err(|err| err.to_string())? {
            let entry = entry.map_err(|err| err.to_string())?;
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.ends_with(&format!("-{hash}.{file_extension}")) {
                continue;
            }
            if std::fs::read(&path).ok().as_deref() == Some(bytes.as_slice()) {
                return Ok(ImportAssetResponse {
                    relative_path: format!("assets/{name}"),
                    reused: true,
                });
            }
        }
    }

    std::fs::create_dir_all(&assets_dir).map_err(|err| err.to_string())?;
    let temp = assets_dir.join(format!(".{file_name}.tmp"));
    std::fs::write(&temp, &bytes).map_err(|err| err.to_string())?;
    std::fs::rename(&temp, &target).map_err(|err| {
        let _ = std::fs::remove_file(&temp);
        err.to_string()
    })?;

    Ok(ImportAssetResponse {
        relative_path: format!("assets/{file_name}"),
        reused: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use tempfile::TempDir;

    const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 1];

    fn workspace() -> (TempDir, PathBuf) {
        let dir = TempDir::new().unwrap();
        let document = dir.path().join("notes").join("doc.md");
        std::fs::create_dir_all(document.parent().unwrap()).unwrap();
        std::fs::write(&document, "# Doc").unwrap();
        (dir, document)
    }

    fn request(document: &Path, root: &Path, bytes: &[u8], extension: &str) -> ImportAssetRequest {
        ImportAssetRequest {
            document_path: document.to_string_lossy().to_string(),
            workspace_root: Some(root.to_string_lossy().to_string()),
            source: AssetSource::Bytes {
                base64: base64::engine::general_purpose::STANDARD.encode(bytes),
                extension: extension.to_string(),
            },
            name: Some("My Image".to_string()),
        }
    }

    #[test]
    fn the_same_bytes_are_reused() {
        let (dir, document) = workspace();
        let first = import_asset(request(&document, dir.path(), PNG, "png")).unwrap();
        assert!(!first.reused);
        assert!(first.relative_path.starts_with("assets/my-image-"));
        assert!(first.relative_path.ends_with(".png"));
        let second = import_asset(request(&document, dir.path(), PNG, "png")).unwrap();
        assert!(second.reused);
        assert_eq!(first.relative_path, second.relative_path);
    }

    #[test]
    fn wrong_magic_bytes_are_rejected() {
        let (dir, document) = workspace();
        let error =
            import_asset(request(&document, dir.path(), b"not an image", "png")).unwrap_err();
        assert!(error.contains("does not match"), "{error}");
    }

    #[test]
    fn an_unsupported_extension_is_rejected() {
        let (dir, document) = workspace();
        let error = import_asset(request(&document, dir.path(), PNG, "bmp")).unwrap_err();
        assert!(error.contains("Unsupported"), "{error}");
    }

    #[cfg(unix)]
    #[test]
    fn a_symlinked_assets_directory_outside_the_workspace_is_rejected() {
        let (dir, document) = workspace();
        let outside = TempDir::new().unwrap();
        std::os::unix::fs::symlink(outside.path(), document.parent().unwrap().join("assets"))
            .unwrap();
        let error = import_asset(request(&document, dir.path(), PNG, "png")).unwrap_err();
        assert!(error.contains("outside"), "{error}");
    }

    #[test]
    fn a_referenced_file_is_not_unused() {
        let dir = TempDir::new().unwrap();
        std::fs::create_dir_all(dir.path().join("assets")).unwrap();
        std::fs::write(dir.path().join("assets/used.png"), b"png").unwrap();
        std::fs::write(dir.path().join("assets/orphan.png"), b"png").unwrap();
        std::fs::write(
            dir.path().join("doc.md"),
            "# Doc\n\n![Used](assets/used.png)\n\n<img src=\"assets/used.png\">\n",
        )
        .unwrap();
        let audit = audit_assets(dir.path().to_string_lossy().to_string()).unwrap();
        assert!(audit.missing.is_empty(), "{:?}", audit.missing);
        let unused: Vec<&str> = audit.unused.iter().map(|item| item.path.as_str()).collect();
        assert_eq!(unused, vec!["assets/orphan.png"]);
        assert!(audit.unused[0].bytes > 0);
    }

    #[test]
    fn a_missing_link_is_listed() {
        let dir = TempDir::new().unwrap();
        std::fs::write(
            dir.path().join("doc.md"),
            "# Doc\n\n![Gone](assets/gone.png)\n",
        )
        .unwrap();
        let audit = audit_assets(dir.path().to_string_lossy().to_string()).unwrap();
        assert_eq!(audit.missing.len(), 1);
        assert_eq!(audit.missing[0].line, 3);
        assert_eq!(audit.missing[0].link, "assets/gone.png");
        assert_eq!(audit.missing[0].document, "doc.md");
    }

    #[test]
    fn a_parent_path_is_refused_by_trash() {
        let dir = TempDir::new().unwrap();
        std::fs::create_dir_all(dir.path().join("assets")).unwrap();
        std::fs::write(dir.path().join("assets/a.png"), b"png").unwrap();
        let outside = dir.path().parent().unwrap().join("neditor-trash-test.png");
        std::fs::write(&outside, b"png").unwrap();
        let error = trash_asset(
            dir.path().to_string_lossy().to_string(),
            "../neditor-trash-test.png".to_string(),
        )
        .unwrap_err();
        assert!(!error.is_empty());
        assert!(outside.exists(), "nothing outside the workspace is touched");
        std::fs::remove_file(outside).ok();
    }

    #[test]
    fn a_file_outside_assets_is_refused_by_trash() {
        let dir = TempDir::new().unwrap();
        std::fs::write(dir.path().join("note.md"), b"text").unwrap();
        let error = trash_asset(
            dir.path().to_string_lossy().to_string(),
            "note.md".to_string(),
        )
        .unwrap_err();
        assert!(error.contains("assets"), "{error}");
        assert!(dir.path().join("note.md").exists());
    }

    #[test]
    fn the_fixture_shape_round_trips() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("../../tests/fixtures/ipc/import_asset.json"))
                .unwrap();
        let request: ImportAssetRequest =
            serde_json::from_value(fixture["request"].clone()).unwrap();
        assert_eq!(request.name.as_deref(), Some("Architecture Diagram"));
        let response = ImportAssetResponse {
            relative_path: "assets/architecture-diagram-1a2b3c4d.png".to_string(),
            reused: false,
        };
        assert_eq!(
            serde_json::to_value(&response).unwrap(),
            fixture["response"]
        );
    }
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MissingAsset {
    pub document: String,
    pub line: usize,
    pub link: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UnusedAsset {
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AssetAudit {
    pub missing: Vec<MissingAsset>,
    pub unused: Vec<UnusedAsset>,
}

fn collect_documents(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "node_modules" || name == "target" {
            continue;
        }
        if path.is_dir() {
            collect_documents(&path, out);
        } else if path.extension().and_then(|e| e.to_str()) == Some("md") {
            out.push(path);
        }
    }
}

/// Root-relative, normalised path from `base` (a directory) and `target`.
fn normalise(base: &str, target: &str) -> String {
    let joined = if target.starts_with('/') {
        target.trim_start_matches('/').to_string()
    } else {
        format!("{base}/{target}")
    };
    let mut parts: Vec<&str> = Vec::new();
    for part in joined.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    parts.join("/")
}

/// Markdown image targets and `<img src>` values on one line.
fn image_links(line: &str) -> Vec<String> {
    let mut links = Vec::new();
    let mut rest = line;
    while let Some(start) = rest.find("![") {
        let after = &rest[start + 2..];
        let Some(close) = after.find("](") else {
            break;
        };
        let target = &after[close + 2..];
        let Some(end) = target.find(')') else {
            break;
        };
        links.push(
            target[..end]
                .trim()
                .trim_matches(|c| c == '"' || c == '\'')
                .to_string(),
        );
        rest = &target[end..];
    }
    let mut rest = line;
    while let Some(start) = rest.find("<img") {
        let after = &rest[start..];
        let Some(end) = after.find('>') else {
            break;
        };
        let tag = &after[..end];
        if let Some(src) = tag
            .split("src=\"")
            .nth(1)
            .and_then(|rest| rest.split('"').next())
        {
            links.push(src.to_string());
        }
        rest = &after[end..];
    }
    links
}

fn is_remote(link: &str) -> bool {
    link.contains("://") || link.starts_with("data:") || link.starts_with('#')
}

/// Missing image targets and unused files under any `assets/` directory.
#[tauri::command]
pub(crate) fn audit_assets(workspace_root: String) -> Result<AssetAudit, String> {
    let root = PathBuf::from(&workspace_root)
        .canonicalize()
        .map_err(|error| format!("Cannot resolve the workspace root: {error}"))?;
    let mut documents = Vec::new();
    collect_documents(&root, &mut documents);
    documents.sort();
    let mut referenced: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    let mut missing = Vec::new();
    for document in &documents {
        let Ok(text) = std::fs::read_to_string(document) else {
            continue;
        };
        let relative = document
            .strip_prefix(&root)
            .unwrap_or(document)
            .to_string_lossy()
            .replace('\\', "/");
        let directory = relative.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("");
        for (index, line) in text.lines().enumerate() {
            for link in image_links(line) {
                if is_remote(&link) {
                    continue;
                }
                let path = normalise(directory, link.split('#').next().unwrap_or(&link));
                if root.join(&path).exists() {
                    referenced.insert(path);
                } else {
                    missing.push(MissingAsset {
                        document: relative.clone(),
                        line: index + 1,
                        link,
                    });
                }
            }
        }
    }
    let mut unused = Vec::new();
    let mut assets = Vec::new();
    collect_assets(&root, &mut assets);
    assets.sort();
    for asset in assets {
        let relative = asset
            .strip_prefix(&root)
            .unwrap_or(&asset)
            .to_string_lossy()
            .replace('\\', "/");
        if referenced.contains(&relative) {
            continue;
        }
        let bytes = std::fs::metadata(&asset)
            .map(|meta| meta.len())
            .unwrap_or(0);
        unused.push(UnusedAsset {
            path: relative,
            bytes,
        });
    }
    Ok(AssetAudit { missing, unused })
}

fn collect_assets(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "node_modules" || name == "target" {
            continue;
        }
        if path.is_dir() {
            collect_assets(&path, out);
        } else if path
            .components()
            .any(|component| component.as_os_str() == "assets")
        {
            out.push(path);
        }
    }
}

/// Move a workspace asset to the OS trash.
#[tauri::command]
pub(crate) fn trash_asset(workspace_root: String, relative_path: String) -> Result<(), String> {
    let root = PathBuf::from(&workspace_root)
        .canonicalize()
        .map_err(|error| format!("Cannot resolve the workspace root: {error}"))?;
    let target = root
        .join(&relative_path)
        .canonicalize()
        .map_err(|error| format!("Cannot resolve the asset: {error}"))?;
    if !target.starts_with(&root) {
        return Err("The asset is outside the workspace.".to_string());
    }
    if !target
        .components()
        .any(|component| component.as_os_str() == "assets")
    {
        return Err("Only files under an assets directory can be trashed.".to_string());
    }
    trash::delete(&target).map_err(|error| error.to_string())
}
