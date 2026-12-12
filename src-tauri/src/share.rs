//! Share packets: a deterministic zip of one export, optional redacted
//! source, referenced assets and a manifest. A dry run writes nothing.

use std::collections::BTreeMap;
use std::fs;
use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::compiler_types::CompileRequest;
use crate::export::{render_docx_bytes, render_full_html, render_pdf_bytes};
use crate::ipc_error::IpcError;
use crate::{compile_for_export, sha256_hex};

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct ShareOptions {
    pub(crate) source: bool,
    pub(crate) export: String,
    pub(crate) comments: String,
    pub(crate) change_summary: bool,
    pub(crate) provenance: bool,
}

impl ShareOptions {
    fn export(&self) -> &str {
        if self.export.is_empty() {
            "html"
        } else {
            &self.export
        }
    }

    fn comments(&self) -> &str {
        if self.comments.is_empty() {
            "open"
        } else {
            &self.comments
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ShareRequest {
    pub(crate) text: String,
    pub(crate) file_path: Option<String>,
    pub(crate) workspace_root: Option<String>,
    pub(crate) output_dir: String,
    pub(crate) packet_id: String,
    pub(crate) created_at: String,
    #[serde(default)]
    pub(crate) dry_run: bool,
    #[serde(default)]
    pub(crate) expected: Option<Vec<String>>,
    #[serde(default)]
    pub(crate) options: ShareOptions,
    /// Review threads, as the review sidecar stores them.
    #[serde(default)]
    pub(crate) threads: Vec<Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ShareBlocker {
    pub(crate) file: String,
    pub(crate) line: usize,
    pub(crate) reason: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ShareResult {
    pub(crate) path: Option<String>,
    pub(crate) manifest: Value,
    pub(crate) blockers: Vec<ShareBlocker>,
}

fn request_error(message: impl Into<String>) -> IpcError {
    IpcError::new("share.request", message)
}

/// A secret pattern hit on one line, by prefix plus a run of `[A-Za-z0-9_-]`.
fn secret_in(line: &str) -> Option<String> {
    let run_after = |prefix: &str, minimum: usize| -> bool {
        let mut rest = line;
        while let Some(index) = rest.find(prefix) {
            let after = &rest[index + prefix.len()..];
            let run = after
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
                .count();
            if run >= minimum {
                return true;
            }
            rest = &after[run..];
        }
        false
    };
    if run_after("sk-ant-", 20) {
        return Some("Anthropic API key".to_string());
    }
    if run_after("sk-", 20) {
        return Some("API key".to_string());
    }
    if run_after("AIza", 30) {
        return Some("Google API key".to_string());
    }
    if run_after("ghp_", 30) {
        return Some("GitHub token".to_string());
    }
    let mut rest = line;
    while let Some(index) = rest.find("AKIA") {
        let after = &rest[index + 4..];
        let run = after
            .chars()
            .take_while(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
            .count();
        if run >= 16 {
            return Some("AWS access key".to_string());
        }
        rest = &after[run.min(after.len())..];
    }
    if line.contains("-----BEGIN") && line.contains("PRIVATE KEY") {
        return Some("Private key".to_string());
    }
    None
}

fn relative_document_path(file_path: &Option<String>, root: Option<&Path>) -> String {
    match (file_path, root) {
        (Some(path), Some(root)) => Path::new(path)
            .strip_prefix(root)
            .unwrap_or(Path::new(path))
            .to_string_lossy()
            .replace('\\', "/"),
        (Some(path), None) => Path::new(path)
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_default(),
        _ => String::new(),
    }
}

/// Build the packet. Dry runs, and a packet with a blocker, write nothing.
#[tauri::command]
pub(crate) fn share_build_packet(request: ShareRequest) -> Result<ShareResult, IpcError> {
    let raw_root = request.workspace_root.clone();
    let root = request
        .workspace_root
        .as_deref()
        .map(PathBuf::from)
        .and_then(|root| root.canonicalize().ok());
    let options = json!({
        "includeManifest": false,
        "includeStyles": true,
        "includeComments": request.options.comments() != "none",
        "includeProvenance": request.options.provenance,
        "includeChangeSummary": request.options.change_summary,
    });
    let mut response = compile_for_export(
        CompileRequest {
            text: request.text.clone(),
            file_path: request.file_path.clone(),
        },
        &options,
    );
    // The packet's timestamp replaces the compile time, so builds are
    // byte-identical.
    response.export_manifest.exported_at = request.created_at.clone();

    let mut artifacts: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    match request.options.export() {
        "pdf" => {
            artifacts.insert(
                "export.pdf".to_string(),
                render_pdf_bytes(&response, &options),
            );
        }
        "docx" => {
            let bytes = render_docx_bytes(&response, &options)
                .map_err(|error| IpcError::new("share.export", error))?;
            artifacts.insert("export.docx".to_string(), bytes);
        }
        _ => {
            artifacts.insert(
                "export.html".to_string(),
                render_full_html(&response, &options).into_bytes(),
            );
        }
    }
    if request.options.comments() != "none" {
        let review = crate::share_review::render_review_html(&response, &request.threads);
        artifacts.insert("review.html".to_string(), review.into_bytes());
    }
    if request.options.source {
        let redacted =
            crate::redaction::redact(&request.text, crate::redaction::RedactMode::Remove).text;
        artifacts.insert("source.md".to_string(), redacted.into_bytes());
    }

    // Referenced assets, only from inside the workspace.
    let mut asset_count = 0usize;
    if let Some(root) = &root {
        for media in &response.export_manifest.media_files {
            let candidate = PathBuf::from(&media.path);
            let resolved = if candidate.is_absolute() {
                candidate.clone()
            } else {
                root.join(&candidate)
            };
            let Ok(canonical) = resolved.canonicalize() else {
                continue;
            };
            if !canonical.starts_with(root) {
                continue;
            }
            let Ok(bytes) = fs::read(&canonical) else {
                continue;
            };
            let extension = canonical
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("bin");
            asset_count += 1;
            artifacts.insert(format!("assets/{asset_count}.{extension}"), bytes);
        }
    }

    // Absolute paths never leave: the root and the home directory are stripped.
    let home = dirs::home_dir().map(|path| path.to_string_lossy().to_string());
    for bytes in artifacts.values_mut() {
        let Ok(text) = String::from_utf8(bytes.clone()) else {
            continue;
        };
        let mut text = text;
        if let Some(root) = &root {
            text = text.replace(root.to_string_lossy().as_ref(), "");
        }
        if let Some(raw) = &raw_root {
            text = text.replace(raw.as_str(), "");
        }
        if let Some(home) = &home {
            text = text.replace(home.as_str(), "~");
        }
        *bytes = text.into_bytes();
    }

    // The manifest names every artifact and carries the stripped export manifest.
    let mut export_manifest = response.export_manifest.clone();
    export_manifest.output_path = None;
    export_manifest.exported_at = request.created_at.clone();
    let manifest = json!({
        "version": 1,
        "packetId": request.packet_id,
        "createdAt": request.created_at,
        "document": {
            "title": response.semantic.title,
            "relativePath": relative_document_path(&request.file_path, root.as_deref()),
            "sha256": sha256_hex(request.text.as_bytes()),
            "release": null,
        },
        "artifacts": artifacts
            .iter()
            .map(|(name, bytes)| json!({ "name": name, "sha256": sha256_hex(bytes), "bytes": bytes.len() }))
            .collect::<Vec<_>>(),
        "options": request.options,
        "redactions": 0,
        "exportManifest": serde_json::to_value(&export_manifest).unwrap_or(Value::Null),
    });

    // One map for the zip, sorted by name, including the manifest itself.
    let mut files = artifacts;
    let mut manifest_text = serde_json::to_string_pretty(&manifest)
        .map_err(|error| request_error(error.to_string()))?;
    if let Some(root) = &root {
        manifest_text = manifest_text.replace(root.to_string_lossy().as_ref(), "");
    }
    if let Some(raw) = &raw_root {
        manifest_text = manifest_text.replace(raw.as_str(), "");
    }
    if let Some(home) = &home {
        manifest_text = manifest_text.replace(home.as_str(), "~");
    }
    files.insert("manifest.json".to_string(), manifest_text.into_bytes());

    // Secret scan of every text entry: a hit blocks the packet.
    let mut blockers = Vec::new();
    for (name, bytes) in &files {
        let Ok(text) = String::from_utf8(bytes.clone()) else {
            continue;
        };
        for (index, line) in text.lines().enumerate() {
            if let Some(reason) = secret_in(line) {
                blockers.push(ShareBlocker {
                    file: name.clone(),
                    line: index + 1,
                    reason,
                });
            }
        }
    }

    let names: Vec<String> = files.keys().cloned().collect();
    if let Some(expected) = &request.expected {
        if expected != &names {
            return Err(IpcError::new(
                "share.changed",
                format!("The packet changed: expected {expected:?}, found {names:?}."),
            ));
        }
    }
    if !blockers.is_empty() || request.dry_run {
        return Ok(ShareResult {
            path: None,
            manifest,
            blockers,
        });
    }

    let output_dir = PathBuf::from(&request.output_dir);
    fs::create_dir_all(&output_dir).map_err(|error| request_error(error.to_string()))?;
    let path = output_dir.join(format!("{}.zip", request.packet_id));
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let zip_options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .last_modified_time(zip::DateTime::default());
    for (name, bytes) in &files {
        zip.start_file(name.as_str(), zip_options)
            .map_err(|error| request_error(error.to_string()))?;
        zip.write_all(bytes)
            .map_err(|error| request_error(error.to_string()))?;
    }
    let bytes = zip
        .finish()
        .map_err(|error| request_error(error.to_string()))?
        .into_inner();
    fs::write(&path, bytes).map_err(|error| request_error(error.to_string()))?;
    Ok(ShareResult {
        path: Some(path.to_string_lossy().to_string()),
        manifest,
        blockers,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn request(dir: &Path, text: &str, options: ShareOptions) -> ShareRequest {
        ShareRequest {
            text: text.to_string(),
            file_path: Some(dir.join("doc.md").to_string_lossy().to_string()),
            workspace_root: Some(dir.to_string_lossy().to_string()),
            output_dir: dir.join("out").to_string_lossy().to_string(),
            packet_id: "packet-1".to_string(),
            created_at: "2026-01-02T03:04:05Z".to_string(),
            dry_run: false,
            expected: None,
            options,
            threads: Vec::new(),
        }
    }

    fn source_options() -> ShareOptions {
        ShareOptions {
            source: true,
            ..ShareOptions::default()
        }
    }

    #[test]
    fn two_builds_give_identical_bytes() {
        let dir = TempDir::new().unwrap();
        fs::write(dir.path().join("doc.md"), "# Doc\n\nBody.").unwrap();
        let first =
            share_build_packet(request(dir.path(), "# Doc\n\nBody.", source_options())).unwrap();
        let bytes_one = fs::read(first.path.unwrap()).unwrap();
        let second =
            share_build_packet(request(dir.path(), "# Doc\n\nBody.", source_options())).unwrap();
        let bytes_two = fs::read(second.path.unwrap()).unwrap();
        assert_eq!(bytes_one, bytes_two);
        // The zip holds the export, the source and the manifest, sorted.
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes_one)).unwrap();
        let names: Vec<String> = (0..archive.len())
            .map(|index| archive.by_index(index).unwrap().name().to_string())
            .collect();
        let mut sorted = names.clone();
        sorted.sort();
        assert_eq!(names, sorted);
        assert!(names.contains(&"manifest.json".to_string()));
        assert!(names.contains(&"source.md".to_string()));
    }

    #[test]
    fn a_dry_run_writes_nothing() {
        let dir = TempDir::new().unwrap();
        let mut req = request(dir.path(), "# Doc", ShareOptions::default());
        req.dry_run = true;
        let result = share_build_packet(req).unwrap();
        assert!(result.path.is_none());
        assert!(!dir.path().join("out").exists());
    }

    #[test]
    fn an_asset_outside_the_workspace_is_excluded() {
        let dir = TempDir::new().unwrap();
        let outside = TempDir::new().unwrap();
        fs::write(outside.path().join("secret.png"), b"outside-bytes").unwrap();
        let text = format!(
            "# Doc\n\n![Outside]({})\n",
            outside.path().join("secret.png").to_string_lossy()
        );
        fs::write(dir.path().join("doc.md"), &text).unwrap();
        let result =
            share_build_packet(request(dir.path(), &text, ShareOptions::default())).unwrap();
        let bytes = fs::read(result.path.unwrap()).unwrap();
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).unwrap();
            let mut content = Vec::new();
            std::io::Read::read_to_end(&mut entry, &mut content).unwrap();
            assert!(!content.windows(13).any(|window| window == b"outside-bytes"));
        }
    }

    #[test]
    fn each_secret_pattern_blocks() {
        let dir = TempDir::new().unwrap();
        fs::write(dir.path().join("doc.md"), "# Doc").unwrap();
        for secret in [
            "sk-abcdefghijklmnopqrstuvwx",
            "sk-ant-abcdefghijklmnopqrstuvwx",
            "AIzaabcdefghijklmnopqrstuvwxyz0123",
            "ghp_abcdefghijklmnopqrstuvwxyz0123456",
            "AKIAABCDEFGHIJKLMNOP",
            "-----BEGIN RSA PRIVATE KEY-----",
        ] {
            let text = format!("# Doc\n\nKey: {secret}\n");
            let result = share_build_packet(request(dir.path(), &text, source_options())).unwrap();
            assert!(result.path.is_none(), "{secret}");
            assert!(!result.blockers.is_empty(), "{secret}");
            assert!(
                ["source.md", "export.html"].contains(&result.blockers[0].file.as_str()),
                "{secret}: {}",
                result.blockers[0].file
            );
            assert!(result.blockers[0].line >= 1);
        }
    }

    #[test]
    fn no_absolute_path_in_any_entry() {
        let dir = TempDir::new().unwrap();
        let root = dir.path().to_string_lossy().to_string();
        fs::write(dir.path().join("doc.md"), "# Doc").unwrap();
        let text = format!("# Doc\n\nA local link to {root}/doc.md.\n");
        let result = share_build_packet(request(dir.path(), &text, source_options())).unwrap();
        let bytes = fs::read(result.path.unwrap()).unwrap();
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).unwrap();
            let mut content = String::new();
            std::io::Read::read_to_string(&mut entry, &mut content).unwrap_or_default();
            assert!(
                !content.contains(&root),
                "{} contains the root",
                entry.name()
            );
        }
    }

    #[test]
    fn a_changed_packet_fails_against_expected() {
        let dir = TempDir::new().unwrap();
        let mut req = request(dir.path(), "# Doc", ShareOptions::default());
        req.expected = Some(vec!["other.html".to_string()]);
        let error = share_build_packet(req).unwrap_err();
        assert_eq!(error.code, "share.changed");
    }
}

#[cfg(test)]
mod fixture_tests {
    use super::*;

    #[test]
    fn the_fixture_shape_round_trips() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/ipc/share-packet.json"))
                .unwrap();
        let request: ShareRequest = serde_json::from_value(fixture["request"].clone()).unwrap();
        assert_eq!(request.packet_id, "packet-demo");
        assert_eq!(request.dry_run, true);
        assert_eq!(request.options.export, "html");
        let result = serde_json::to_value(&ShareResult {
            path: Some("out/packet-demo.zip".to_string()),
            manifest: fixture["manifest"].clone(),
            blockers: vec![],
        })
        .unwrap();
        assert_eq!(result["manifest"], fixture["manifest"]);
        assert_eq!(result["path"], "out/packet-demo.zip");
    }
}
