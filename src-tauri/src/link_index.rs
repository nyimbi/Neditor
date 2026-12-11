//! Persistent link index in the G01 database.
//!
//! Every Markdown file under the workspace root is parsed once per change;
//! wiki links and relative Markdown links are stored as `(src, dst, anchor,
//! line)` rows. Code is ignored.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use crate::ai::index::Index;
use crate::ipc_error::IpcError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LinkRow {
    pub src: String,
    pub dst: String,
    pub anchor: String,
    pub line: usize,
}

fn query_error(error: rusqlite::Error) -> IpcError {
    IpcError::new("index.query", error.to_string())
}

fn collect_markdown(root: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "node_modules" || name == "target" {
            continue;
        }
        if path
            .symlink_metadata()
            .map(|meta| meta.file_type().is_symlink())
            .unwrap_or(false)
        {
            continue;
        }
        if path.is_dir() {
            collect_markdown(&path, out);
        } else if path.extension().and_then(|e| e.to_str()) == Some("md") {
            out.push(path);
        }
    }
}

/// Resolve a link target against the source file, keeping it root-relative.
fn normalize_target(src: &str, target: &str) -> Option<String> {
    let target = target.trim();
    if target.is_empty() {
        return Some(src.to_string());
    }
    if target.starts_with("http://")
        || target.starts_with("https://")
        || target.starts_with("mailto:")
        || target.starts_with("data:")
        || target.starts_with('#')
    {
        return None;
    }
    let cleaned = target.split('#').next().unwrap_or("").trim();
    if cleaned.is_empty() {
        return None;
    }
    let base = if cleaned.starts_with('/') {
        PathBuf::new()
    } else {
        Path::new(src)
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_default()
    };
    let joined = base.join(cleaned.trim_start_matches('/'));
    let mut parts: Vec<String> = Vec::new();
    for component in joined.components() {
        use std::path::Component;
        match component {
            Component::ParentDir => {
                parts.pop();
            }
            Component::CurDir => {}
            Component::Normal(part) => parts.push(part.to_string_lossy().to_string()),
            _ => return None,
        }
    }
    Some(parts.join("/"))
}

/// Links in one file, skipping fenced and inline code.
pub(crate) fn parse_links(src: &str, content: &str) -> Vec<LinkRow> {
    let mut rows = Vec::new();
    let mut fence: Option<String> = None;
    for (index, line) in content.lines().enumerate() {
        let trimmed = line.trim_start();
        if let Some(marker) = &fence {
            if trimmed.starts_with(marker.as_str()) {
                fence = None;
            }
            continue;
        }
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fence = Some(trimmed.chars().take(3).collect());
            continue;
        }
        let line_number = index + 1;
        let masked = mask_inline_code(line);
        let mut rest = masked.as_str();
        while let Some(start) = rest.find("[[") {
            let after = &rest[start + 2..];
            let Some(end) = after.find("]]") else {
                break;
            };
            let inner = after[..end].trim();
            let path = inner
                .split('|')
                .next()
                .unwrap_or(inner)
                .split('#')
                .next()
                .unwrap_or(inner);
            if let Some(dst) = normalize_target(src, path) {
                rows.push(LinkRow {
                    src: src.to_string(),
                    dst,
                    anchor: inner.to_string(),
                    line: line_number,
                });
            }
            rest = &after[end + 2..];
        }
        for (start, _) in masked.match_indices("](") {
            let target_part = &masked[start + 2..];
            let Some(end) = target_part.find(')') else {
                continue;
            };
            let target = target_part[..end]
                .trim()
                .trim_matches(|c| c == '"' || c == '\'');
            if !(target.ends_with(".md") || target.contains(".md#")) {
                continue;
            }
            let Some(dst) = normalize_target(src, target) else {
                continue;
            };
            let label_start = masked[..start].rfind('[').map(|i| i + 1).unwrap_or(start);
            let anchor = masked[label_start..start].to_string();
            rows.push(LinkRow {
                src: src.to_string(),
                dst,
                anchor,
                line: line_number,
            });
        }
    }
    rows
}

fn mask_inline_code(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(tick) = rest.find('`') {
        out.push_str(&rest[..tick]);
        let run = rest[tick..].chars().take_while(|c| *c == '`').count();
        let marker = "`".repeat(run);
        let after = &rest[tick + run..];
        match after.find(&marker) {
            Some(close) => {
                let end = tick + run + close + run;
                out.push_str(&" ".repeat(end - tick));
                rest = &rest[end..];
            }
            None => {
                out.push_str(&rest[tick..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

/// Reparse only changed files and drop removed ones. Returns rows written.
pub(crate) fn refresh_links(index: &Index, root: &Path) -> Result<usize, IpcError> {
    let root = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let mut files = Vec::new();
    collect_markdown(&root, &mut files);
    files.sort();
    let mut present: BTreeSet<String> = BTreeSet::new();
    let mut written = 0usize;
    for file in &files {
        let rel = file
            .strip_prefix(&root)
            .unwrap_or(file)
            .to_string_lossy()
            .replace('\\', "/");
        present.insert(rel.clone());
        let Ok(metadata) = std::fs::metadata(file) else {
            continue;
        };
        let mtime = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_secs() as i64)
            .unwrap_or(0);
        let size = metadata.len() as i64;
        let known: Option<(i64, i64)> = index
            .conn
            .query_row(
                "SELECT mtime, size FROM link_files WHERE path = ?1",
                [&rel],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .ok();
        if known == Some((mtime, size)) {
            continue;
        }
        let Ok(content) = std::fs::read_to_string(file) else {
            continue;
        };
        let rows = parse_links(&rel, &content);
        let transaction = index.conn.unchecked_transaction().map_err(query_error)?;
        index
            .conn
            .execute("DELETE FROM links WHERE src = ?1", [&rel])
            .map_err(query_error)?;
        for row in &rows {
            index
                .conn
                .execute(
                    "INSERT INTO links (src, dst, anchor, line) VALUES (?1, ?2, ?3, ?4)",
                    rusqlite::params![row.src, row.dst, row.anchor, row.line as i64],
                )
                .map_err(query_error)?;
        }
        index
            .conn
            .execute(
                "INSERT INTO link_files (path, mtime, size) VALUES (?1, ?2, ?3)
                 ON CONFLICT(path) DO UPDATE SET mtime = excluded.mtime, size = excluded.size",
                rusqlite::params![rel, mtime, size],
            )
            .map_err(query_error)?;
        transaction.commit().map_err(query_error)?;
        written += rows.len();
    }

    let known: Vec<String> = {
        let mut statement = index
            .conn
            .prepare("SELECT path FROM link_files")
            .map_err(query_error)?;
        let rows = statement
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(query_error)?;
        rows.filter_map(Result::ok).collect()
    };
    for path in known {
        if present.contains(&path) {
            continue;
        }
        let transaction = index.conn.unchecked_transaction().map_err(query_error)?;
        index
            .conn
            .execute("DELETE FROM links WHERE src = ?1", [&path])
            .map_err(query_error)?;
        index
            .conn
            .execute("DELETE FROM link_files WHERE path = ?1", [&path])
            .map_err(query_error)?;
        transaction.commit().map_err(query_error)?;
    }
    Ok(written)
}

/// `(src, line, anchor)` for every link pointing at `dst` or at a file with
/// the same stem (the pre-index scanner matched by stem).
pub(crate) fn backlink_rows(
    index: &Index,
    dst: &str,
    stem: &str,
) -> Result<Vec<(String, usize, String)>, IpcError> {
    let mut statement = index
        .conn
        .prepare(
            "SELECT DISTINCT src, line, anchor FROM links
             WHERE dst = ?1
                OR lower(dst) = lower(?2)
                OR lower(dst) LIKE '%/' || lower(?2)
                OR lower(dst) LIKE '%/' || lower(?2) || '.%'
             ORDER BY src, line",
        )
        .map_err(query_error)?;
    let rows = statement
        .query_map(rusqlite::params![dst, stem], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)? as usize,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(query_error)?;
    Ok(rows.filter_map(Result::ok).collect())
}

/// `(src, dst, anchor)` for every stored link.
pub(crate) fn link_edges(index: &Index) -> Result<Vec<(String, String, String)>, IpcError> {
    let mut statement = index
        .conn
        .prepare("SELECT src, dst, anchor FROM links ORDER BY src, dst, line")
        .map_err(query_error)?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(query_error)?;
    Ok(rows.filter_map(Result::ok).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn workspace(content: &str) -> (TempDir, Index) {
        let dir = TempDir::new().unwrap();
        std::fs::write(dir.path().join("note.md"), content).unwrap();
        let index = Index::open(&dir.path().join("index"), dir.path()).unwrap();
        (dir, index)
    }

    fn rows(index: &Index) -> Vec<(String, String, String, i64)> {
        let mut statement = index
            .conn
            .prepare("SELECT src, dst, anchor, line FROM links ORDER BY src, dst, line")
            .unwrap();
        statement
            .query_map([], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
            })
            .unwrap()
            .filter_map(Result::ok)
            .collect()
    }

    #[test]
    fn parses_wiki_and_relative_links() {
        let parsed = parse_links(
            "docs/a.md",
            "See [[b]] and [[c#Part|C part]].\n\n[Link](d.md) and [web](https://x).\n",
        );
        let pairs: Vec<(String, String)> = parsed
            .iter()
            .map(|row| (row.dst.clone(), row.anchor.clone()))
            .collect();
        assert_eq!(
            pairs,
            vec![
                ("docs/b".to_string(), "b".to_string()),
                ("docs/c".to_string(), "c#Part|C part".to_string()),
                ("docs/d.md".to_string(), "Link".to_string()),
            ]
        );
        assert_eq!(parsed[0].line, 1);
        assert_eq!(parsed[2].line, 3);
    }

    #[test]
    fn code_is_ignored() {
        let parsed = parse_links(
            "root.md",
            "```\n[[inside]]\n```\n\nInline `[[code]]` stays code.\n\n[[real]]\n",
        );
        let targets: Vec<&str> = parsed.iter().map(|row| row.dst.as_str()).collect();
        assert_eq!(targets, vec!["real"]);
    }

    #[test]
    fn parent_segments_resolve() {
        assert_eq!(
            normalize_target("docs/a.md", "../b.md").as_deref(),
            Some("b.md")
        );
        assert_eq!(
            normalize_target("docs/a.md", "/top.md").as_deref(),
            Some("top.md")
        );
        assert_eq!(normalize_target("docs/a.md", "#anchor"), None);
    }

    #[test]
    fn an_edit_updates_rows() {
        let (dir, index) = workspace("[[one]]\n");
        refresh_links(&index, dir.path()).unwrap();
        assert_eq!(rows(&index).len(), 1);
        std::fs::write(dir.path().join("note.md"), "[[two]]\n[[three]]\n").unwrap();
        // A different mtime is guaranteed by an explicit touch.
        let file = std::fs::File::options()
            .write(true)
            .open(dir.path().join("note.md"))
            .unwrap();
        file.set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(1))
            .unwrap();
        refresh_links(&index, dir.path()).unwrap();
        let targets: Vec<String> = rows(&index).into_iter().map(|row| row.1).collect();
        assert_eq!(targets, vec!["three".to_string(), "two".to_string()]);
    }

    #[test]
    fn a_delete_removes_rows() {
        let (dir, index) = workspace("[[one]]\n");
        refresh_links(&index, dir.path()).unwrap();
        std::fs::remove_file(dir.path().join("note.md")).unwrap();
        refresh_links(&index, dir.path()).unwrap();
        assert!(rows(&index).is_empty());
        let files: i64 = index
            .conn
            .query_row("SELECT count(*) FROM link_files", [], |row| row.get(0))
            .unwrap();
        assert_eq!(files, 0);
    }

    #[test]
    fn backlink_rows_match_the_old_scanner_on_a_fixture() {
        let dir = TempDir::new().unwrap();
        std::fs::create_dir_all(dir.path().join("chapters")).unwrap();
        std::fs::write(
            dir.path().join("chapters/one.md"),
            "See [[two]] and [[two]].\n",
        )
        .unwrap();
        std::fs::write(dir.path().join("chapters/two.md"), "# Two\n").unwrap();
        let index = Index::open(&dir.path().join("index"), dir.path()).unwrap();
        refresh_links(&index, dir.path()).unwrap();
        let backlinks = backlink_rows(&index, "chapters/two.md", "two").unwrap();
        // The old scanner reported one backlink per matching line.
        assert_eq!(backlinks.len(), 1);
        assert_eq!(backlinks[0].0, "chapters/one.md");
        assert_eq!(backlinks[0].1, 1);
        let edges = link_edges(&index).unwrap();
        assert_eq!(edges.len(), 2);
    }
}
