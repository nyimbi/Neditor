use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};

#[derive(Debug, Deserialize)]
pub struct MailMergeRequest {
    pub template_path: String,
    pub data_path: String, // CSV or JSON file path
    pub output_dir: String,
    pub filename_field: String, // which CSV column to use as output filename
    pub workspace_root: Option<String>, // when set, all paths must be contained within it
}

/// RFC 4180 records over a whole CSV/TSV file: quoted fields may hold the
/// separator, quotes (doubled) and newlines.
pub(crate) fn parse_delimited_records(content: &str, sep: char) -> Vec<Vec<String>> {
    let mut records = Vec::new();
    let mut record: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = content.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if !in_quotes => in_quotes = true,
            '"' if in_quotes => {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            }
            '\r' if !in_quotes => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                record.push(field.trim().to_string());
                records.push(std::mem::take(&mut record));
                field = String::new();
            }
            '\n' if !in_quotes => {
                record.push(field.trim().to_string());
                records.push(std::mem::take(&mut record));
                field = String::new();
            }
            c if c == sep && !in_quotes => {
                record.push(field.trim().to_string());
                field = String::new();
            }
            _ => field.push(c),
        }
    }
    if !field.is_empty() || !record.is_empty() {
        record.push(field.trim().to_string());
        records.push(record);
    }
    records
        .into_iter()
        .filter(|record| record.iter().any(|field| !field.is_empty()))
        .collect()
}

/// The previous single-line parser, kept for callers that split first.
fn parse_delimited_line(line: &str, sep: char) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if !in_quotes => {
                in_quotes = true;
            }
            '"' if in_quotes => {
                if chars.peek() == Some(&'"') {
                    chars.next(); // escaped double-quote inside quoted field
                    current.push('"');
                } else {
                    in_quotes = false;
                }
            }
            c if c == sep && !in_quotes => {
                fields.push(current.trim().to_string());
                current = String::new();
            }
            _ => {
                current.push(c);
            }
        }
    }
    fields.push(current.trim().to_string());
    fields
}

/// Canonicalize `p`, handling paths whose tail components do not yet exist.
///
/// Walks up to the first existing ancestor, canonicalizes it, then re-appends
/// the remaining (non-existent) components. This prevents attackers from
/// bypassing the workspace sandbox by supplying a not-yet-existing path like
/// `../../etc` whose `canonicalize` call would otherwise fail and fall back to
/// the raw (non-canonical) path.
fn canonicalize_with_missing_tail(p: &std::path::Path) -> Result<PathBuf, String> {
    // Fast path: the entire path already exists.
    if let Ok(c) = p.canonicalize() {
        return Ok(c);
    }

    // Collect components so we can rebuild after canonicalizing the prefix.
    let mut parts: Vec<std::ffi::OsString> = Vec::new();
    let mut ancestor = p.to_path_buf();

    loop {
        match ancestor.parent() {
            Some(parent) if parent != ancestor => {
                if let Some(name) = ancestor.file_name() {
                    parts.push(name.to_os_string());
                }
                ancestor = parent.to_path_buf();
            }
            _ => break,
        }
        if ancestor.exists() {
            break;
        }
    }

    let canon_ancestor = ancestor
        .canonicalize()
        .map_err(|e| format!("Cannot resolve path '{}': {e}", p.display()))?;

    // Re-append the missing tail components (they were collected in reverse order).
    let result = parts
        .iter()
        .rev()
        .fold(canon_ancestor, |acc, part| acc.join(part));
    Ok(result)
}

fn safe_path(path: &str, workspace_root: &Option<String>) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    let canonical = canonicalize_with_missing_tail(&p)?;
    if let Some(root) = workspace_root {
        let root_canon = PathBuf::from(root)
            .canonicalize()
            .map_err(|e| format!("Cannot resolve workspace root '{}': {e}", root))?;
        if !canonical.starts_with(&root_canon) {
            return Err(format!("Path '{}' is outside the workspace root.", path));
        }
    }
    Ok(canonical)
}

#[derive(Debug, Serialize)]
pub struct MailMergeResult {
    pub generated: usize,
    pub output_paths: Vec<String>,
    pub errors: Vec<String>,
}

/// Load merge records from a CSV, TSV or JSON file.
fn load_records(
    data_path: &PathBuf,
) -> Result<Vec<std::collections::HashMap<String, String>>, String> {
    let ext = data_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default();
    if ext == "csv" || ext == "tsv" {
        let sep = if ext == "tsv" { '\t' } else { ',' };
        let content = fs::read_to_string(data_path).map_err(|e| e.to_string())?;
        let mut records = parse_delimited_records(&content, sep);
        if records.is_empty() {
            return Ok(Vec::new());
        }
        let headers = records.remove(0);
        Ok(records
            .into_iter()
            .map(|values| {
                headers
                    .iter()
                    .zip(values.into_iter().chain(std::iter::repeat(String::new())))
                    .map(|(k, v)| (k.clone(), v))
                    .collect()
            })
            .collect())
    } else if ext == "json" {
        let content = fs::read_to_string(data_path).map_err(|e| e.to_string())?;
        serde_json::from_str(&content).map_err(|e| e.to_string())
    } else {
        Err(format!("Unsupported data format: .{ext}. Use CSV or JSON."))
    }
}

fn merge_record(template: &str, record: &std::collections::HashMap<String, String>) -> String {
    let mut merged = template.to_string();
    for (key, value) in record {
        merged = merged.replace(&format!("{{{{{key}}}}}"), value);
    }
    merged
}

fn record_filename(
    record: &std::collections::HashMap<String, String>,
    filename_field: &str,
    fallback: usize,
) -> String {
    record
        .get(filename_field)
        .map(|s| s.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_"))
        .unwrap_or_else(|| format!("document_{}", fallback + 1))
}

/// Placeholder keys left in merged text.
fn unresolved_placeholders(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find("{{") {
        let after = &rest[start + 2..];
        let Some(end) = after.find("}}") else {
            break;
        };
        let key = after[..end].trim();
        if !key.is_empty() && !key.starts_with('=') && !out.iter().any(|item| item == key) {
            out.push(key.to_string());
        }
        rest = &after[end + 2..];
    }
    out
}

#[derive(Debug, Serialize)]
pub struct MailMergePreviewRecord {
    pub filename: String,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct MailMergePreview {
    pub total: usize,
    /// The first three merged records.
    pub records: Vec<MailMergePreviewRecord>,
    pub unresolved: Vec<String>,
    pub duplicates: Vec<String>,
}

/// Preview a merge without writing anything.
#[tauri::command]
pub(crate) fn preview_mail_merge(request: MailMergeRequest) -> Result<MailMergePreview, String> {
    let template_path = safe_path(&request.template_path, &request.workspace_root)?;
    let data_path = safe_path(&request.data_path, &request.workspace_root)?;
    let template =
        fs::read_to_string(&template_path).map_err(|e| format!("Cannot read template: {e}"))?;
    let records = load_records(&data_path)?;
    let mut previews = Vec::new();
    let mut unresolved: Vec<String> = Vec::new();
    let mut duplicates: Vec<String> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for (index, record) in records.iter().enumerate() {
        let merged = merge_record(&template, record);
        let filename = record_filename(record, &request.filename_field, index);
        if !filename.trim().is_empty() && !seen.insert(filename.clone()) {
            duplicates.push(filename.clone());
        }
        for key in unresolved_placeholders(&merged) {
            if !unresolved.iter().any(|item| item == &key) {
                unresolved.push(key);
            }
        }
        if index < 3 {
            previews.push(MailMergePreviewRecord {
                filename,
                text: merged,
            });
        }
    }
    Ok(MailMergePreview {
        total: records.len(),
        records: previews,
        unresolved,
        duplicates,
    })
}

#[tauri::command]
pub(crate) fn run_mail_merge(request: MailMergeRequest) -> Result<MailMergeResult, String> {
    let template_path = safe_path(&request.template_path, &request.workspace_root)?;
    let data_path_safe = safe_path(&request.data_path, &request.workspace_root)?;
    let out_dir_safe = safe_path(&request.output_dir, &request.workspace_root)?;

    let template =
        fs::read_to_string(&template_path).map_err(|e| format!("Cannot read template: {e}"))?;
    let template = crate::redaction::redact(&template, crate::redaction::RedactMode::Remove).text;
    let records = load_records(&PathBuf::from(&data_path_safe))?;
    let out_dir = out_dir_safe;
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let mut output_paths = Vec::new();
    let mut errors = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for (index, record) in records.iter().enumerate() {
        let merged = merge_record(&template, record);
        let filename = record_filename(record, &request.filename_field, index);
        if filename.trim().is_empty() {
            errors.push(format!("record {}: empty file name", index + 1));
            continue;
        }
        if !seen.insert(filename.clone()) {
            errors.push(format!("{filename}: duplicate file name"));
            continue;
        }
        let out_path = out_dir.join(format!("{filename}.md"));
        if out_path.exists() {
            errors.push(format!("{filename}: the output file already exists"));
            continue;
        }
        match fs::write(&out_path, &merged) {
            Ok(_) => output_paths.push(out_path.to_string_lossy().to_string()),
            Err(e) => errors.push(format!("{filename}: {e}")),
        }
    }
    Ok(MailMergeResult {
        generated: output_paths.len(),
        output_paths,
        errors,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::path_to_string;
    use tempfile::TempDir;

    #[test]
    fn a_multiline_field_parses() {
        let records =
            parse_delimited_records("name,note\nalice,\"line one\nline two\"\nbob,short\n", ',');
        assert_eq!(records.len(), 3);
        assert_eq!(
            records[1],
            vec!["alice".to_string(), "line one\nline two".to_string()]
        );
        assert_eq!(records[2], vec!["bob".to_string(), "short".to_string()]);
    }

    #[test]
    fn quoted_commas_and_escaped_quotes() {
        let records = parse_delimited_records("a,\"b, c\",\"say \"\"hi\"\"\"\n", ',');
        assert_eq!(
            records[0],
            vec![
                "a".to_string(),
                "b, c".to_string(),
                "say \"hi\"".to_string()
            ]
        );
    }

    fn workspace() -> (TempDir, MailMergeRequest) {
        let dir = TempDir::new().unwrap();
        let template = dir.path().join("template.md");
        fs::write(&template, "Hello {{name}}.\n\n{{missing}}\n").unwrap();
        let data = dir.path().join("data.csv");
        fs::write(&data, "name\nAda\nAda\nBob\n").unwrap();
        let request = MailMergeRequest {
            template_path: path_to_string(&template),
            data_path: path_to_string(&data),
            output_dir: path_to_string(&dir.path().join("out")),
            filename_field: "name".to_string(),
            workspace_root: Some(path_to_string(dir.path())),
        };
        (dir, request)
    }

    #[test]
    fn a_duplicate_name_is_reported_and_written_once() {
        let (_dir, request) = workspace();
        let result = run_mail_merge(request).unwrap();
        assert_eq!(result.generated, 2);
        assert!(result
            .errors
            .iter()
            .any(|error| error.contains("duplicate")));
    }

    #[test]
    fn an_existing_output_is_never_overwritten() {
        let (dir, request) = workspace();
        let out = dir.path().join("out");
        fs::create_dir_all(&out).unwrap();
        fs::write(out.join("Ada.md"), "keep me").unwrap();
        let result = run_mail_merge(request).unwrap();
        assert_eq!(fs::read_to_string(out.join("Ada.md")).unwrap(), "keep me");
        assert!(result
            .errors
            .iter()
            .any(|error| error.contains("already exists")));
    }

    #[test]
    fn the_preview_lists_unresolved_and_duplicates() {
        let (_dir, request) = workspace();
        let preview = preview_mail_merge(request).unwrap();
        assert_eq!(preview.total, 3);
        assert_eq!(preview.records.len(), 3);
        assert_eq!(preview.unresolved, vec!["missing".to_string()]);
        assert_eq!(preview.duplicates, vec!["Ada".to_string()]);
    }
}
