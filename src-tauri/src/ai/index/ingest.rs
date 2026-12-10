use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;

use crate::ai::index::{chunk::chunk_document, Index};
use crate::ipc_error::IpcError;

const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;

/// Walk `root` and bring the index up to date: ingest changed files, drop rows
/// for files that no longer exist, then prune unused vectors.
pub(crate) fn reconcile(
    index: &Index,
    root: &Path,
    cancel: &CancellationToken,
    progress: &mut dyn FnMut(u32, u32),
) -> Result<(), IpcError> {
    let files = collect_files(root)?;
    let total = files.len() as u32;
    for (i, path) in files.iter().enumerate() {
        if cancel.is_cancelled() {
            return Ok(());
        }
        update_one(index, root, path)?;
        progress(i as u32 + 1, total);
    }

    let present: std::collections::BTreeSet<String> =
        files.iter().filter_map(|p| relative(root, p)).collect();
    let known: Vec<String> = {
        let mut stmt = index
            .conn
            .prepare("SELECT path FROM files")
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        rows.filter_map(Result::ok).collect()
    };
    for path in known {
        if !present.contains(&path) {
            index.delete_file(&path)?;
        }
    }
    index.prune_vectors()?;
    Ok(())
}

/// Ingest or drop the given paths (workspace-relative or absolute).
pub(crate) fn update_paths(index: &Index, root: &Path, paths: &[PathBuf]) -> Result<(), IpcError> {
    for path in paths {
        let abs = if path.is_absolute() {
            path.clone()
        } else {
            root.join(path)
        };
        if !eligible(root, &abs) {
            if let Some(rel) = relative(root, &abs) {
                index.delete_file(&rel)?;
            }
            continue;
        }
        update_one(index, root, &abs)?;
    }
    index.prune_vectors()?;
    Ok(())
}

fn update_one(index: &Index, root: &Path, path: &Path) -> Result<(), IpcError> {
    let Some(rel) = relative(root, path) else {
        return Ok(());
    };
    let meta = match std::fs::metadata(path) {
        Ok(m) => m,
        Err(_) => {
            index.delete_file(&rel)?;
            return Ok(());
        }
    };
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_nanos() as i64)
        .unwrap_or(0);
    let size = meta.len() as i64;

    let existing: Option<(i64, i64, String)> = index
        .conn
        .query_row(
            "SELECT mtime, size, hash FROM files WHERE path = ?1",
            [&rel],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .ok();
    if let Some((m, s, _)) = &existing {
        if *m == mtime && *s == size {
            return Ok(());
        }
    }

    let bytes = match std::fs::read(path) {
        Ok(b) => b,
        Err(_) => {
            index.delete_file(&rel)?;
            return Ok(());
        }
    };
    let Ok(text) = String::from_utf8(bytes) else {
        // Non-UTF-8 files are out of scope.
        index.delete_file(&rel)?;
        return Ok(());
    };
    let hash = hex_sha256(&text);
    if let Some((_, _, old_hash)) = &existing {
        if *old_hash == hash {
            index
                .conn
                .execute(
                    "UPDATE files SET mtime = ?1, size = ?2 WHERE path = ?3",
                    rusqlite::params![mtime, size, rel],
                )
                .map_err(|e| IpcError::new("index.query", e.to_string()))?;
            return Ok(());
        }
    }

    let title = document_title(&text, path);
    let chunks = chunk_document(&title, &text);
    let tx = index
        .conn
        .unchecked_transaction()
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index
        .conn
        .execute("DELETE FROM chunks_fts WHERE path = ?1", [&rel])
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index
        .conn
        .execute(
            "DELETE FROM vectors WHERE chunk_hash IN (SELECT chunk_hash FROM chunks WHERE path = ?1)",
            [&rel],
        )
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index
        .conn
        .execute("DELETE FROM chunks WHERE path = ?1", [&rel])
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    index
        .conn
        .execute(
            "INSERT INTO files (path, mtime, size, hash) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(path) DO UPDATE SET mtime = excluded.mtime, size = excluded.size, hash = excluded.hash",
            rusqlite::params![rel, mtime, size, hash],
        )
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    for chunk in &chunks {
        index
            .conn
            .execute(
                "INSERT INTO chunks (path, heading_path, start_line, end_line, text, chunk_hash)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                rusqlite::params![
                    rel,
                    chunk.heading_path,
                    chunk.start_line,
                    chunk.end_line,
                    chunk.text,
                    chunk.chunk_hash
                ],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
        let id = index.conn.last_insert_rowid();
        let (title, body) = chunk
            .text
            .split_once('\n')
            .map(|(title, body)| (title, body))
            .unwrap_or((chunk.text.as_str(), ""));
        index
            .conn
            .execute(
                "INSERT INTO chunks_fts (rowid, path, title, content) VALUES (?1, ?2, ?3, ?4)",
                rusqlite::params![id, rel, title, body],
            )
            .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    }
    index.bump_revision()?;
    tx.commit()
        .map_err(|e| IpcError::new("index.query", e.to_string()))?;
    Ok(())
}

fn hex_sha256(text: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    format!("{:x}", hasher.finalize())
}

fn relative(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    Some(rel.to_string_lossy().replace('\\', "/"))
}

/// Scope filter shared by the walker and the watcher: Markdown or text under
/// the root, not in a skipped directory, at most 2 MB, not a symlink escaping
/// the root.
pub(crate) fn eligible(root: &Path, path: &Path) -> bool {
    let Ok(rel) = path.strip_prefix(root) else {
        return false;
    };
    if rel.components().any(|c| {
        let s = c.as_os_str().to_string_lossy();
        s.starts_with('.') || s == "node_modules" || s == "target"
    }) {
        return false;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase());
    if !matches!(ext.as_deref(), Some("md") | Some("txt")) {
        return false;
    }
    let Ok(link_meta) = std::fs::symlink_metadata(path) else {
        return false;
    };
    if link_meta.file_type().is_symlink() {
        let Ok(real) = std::fs::canonicalize(path) else {
            return false;
        };
        let Ok(root_real) = std::fs::canonicalize(root) else {
            return false;
        };
        if !real.starts_with(&root_real) {
            return false;
        }
    }
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    meta.is_file() && meta.len() <= MAX_FILE_BYTES
}

fn collect_files(root: &Path) -> Result<Vec<PathBuf>, IpcError> {
    let mut out = Vec::new();
    walk(root, root, &mut out)?;
    out.sort();
    Ok(out)
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), IpcError> {
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return Ok(()),
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.is_dir() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "node_modules" || name == "target" {
                continue;
            }
            walk(root, &path, out)?;
        } else if eligible(root, &path) {
            out.push(path);
        }
    }
    Ok(())
}

fn document_title(text: &str, path: &Path) -> String {
    if let Some(front) = front_matter(text) {
        for line in front.lines() {
            if let Some(rest) = line.strip_prefix("title:") {
                let t = rest.trim().trim_matches('"').trim_matches('\'');
                if !t.is_empty() {
                    return t.to_string();
                }
            }
        }
    }
    path.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled".to_string())
}

fn front_matter(text: &str) -> Option<&str> {
    let mut lines = text.lines();
    if lines.next()?.trim_end() != "---" {
        return None;
    }
    let mut end = 0;
    for line in text.lines().skip(1) {
        end += line.len() + 1;
        if line.trim_end() == "---" || line.trim_end() == "..." {
            return Some(&text[..end.min(text.len())]);
        }
    }
    None
}
