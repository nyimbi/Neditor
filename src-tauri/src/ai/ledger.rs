use std::{fs, io::Write, path::PathBuf};

use serde::{Deserialize, Serialize};

use crate::{ipc_error::IpcError, sha256_hex};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RunOutcome {
    Applied,
    Partial,
    Rejected,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunPart {
    pub kind: String,
    pub tokens: u32,
    pub truncated: bool,
    pub omitted: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunSource {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub locator: String,
    pub hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunUsage {
    pub input: u64,
    pub output: u64,
    pub cache_read: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunHunks {
    pub accepted: u32,
    pub rejected: u32,
    pub conflicted: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunRecord {
    pub run_id: String,
    #[serde(default)]
    pub doc_path_hash: String,
    pub at: String,
    pub prompt_version: u32,
    pub provider: String,
    pub model: String,
    pub intent: String,
    pub scope: String,
    pub grounding: String,
    pub parts: Vec<RunPart>,
    pub sources: Vec<RunSource>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub usage: Option<RunUsage>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub ms_to_first_token: Option<u64>,
    pub ms_total: u64,
    pub outcome: RunOutcome,
    pub hunks: RunHunks,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub undone_within60s: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub feedback: Option<String>,
}

const MAX_LINES: usize = 2000;
const MAX_BYTES: usize = 5 * 1024 * 1024;

fn runs_path() -> Result<PathBuf, IpcError> {
    let base = dirs::data_dir()
        .or_else(dirs::config_dir)
        .ok_or_else(|| IpcError::new("ai.ledger", "No application data directory available."))?;
    Ok(base.join("neditor").join("ai").join("runs.jsonl"))
}

fn read_lines(path: &PathBuf) -> Vec<String> {
    match fs::read_to_string(path) {
        Ok(text) => text.lines().map(String::from).collect(),
        Err(_) => Vec::new(),
    }
}

fn rewrite(path: &PathBuf, lines: &[String]) -> Result<(), IpcError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| IpcError::new("ai.ledger", error.to_string()))?;
    }
    let text = lines.join("\n");
    let mut text = text;
    if !text.is_empty() {
        text.push('\n');
    }
    fs::write(path, text).map_err(|error| IpcError::new("ai.ledger", error.to_string()))
}

/// Append one run record. `doc_path` (when supplied) is hashed into
/// `docPathHash`; the record never carries the document text, instruction
/// text or keys.
#[tauri::command]
pub(crate) fn ai_record_run(
    mut record: RunRecord,
    doc_path: Option<String>,
    _app: tauri::AppHandle,
) -> Result<(), IpcError> {
    record.doc_path_hash = doc_path
        .map(|path| sha256_hex(path.as_bytes()))
        .unwrap_or_default();
    let path = runs_path()?;
    let mut lines = read_lines(&path);
    let mut serialized = serde_json::to_string(&record)
        .map_err(|error| IpcError::new("ai.ledger", error.to_string()))?;
    serialized.push('\n');
    lines.push(serialized.trim_end().to_string());

    let total_bytes: usize = lines.iter().map(|line| line.len() + 1).sum();
    if lines.len() >= MAX_LINES || total_bytes >= MAX_BYTES {
        let keep_from = lines.len() / 2;
        lines = lines[keep_from..].to_vec();
    }
    rewrite(&path, &lines)
}

/// Newest first; a later line with the same `runId` replaces an earlier
/// one, and unparseable lines are skipped.
#[tauri::command]
pub(crate) fn ai_list_runs(limit: u32) -> Result<Vec<RunRecord>, IpcError> {
    let path = runs_path()?;
    let lines = read_lines(&path);
    let mut by_run: std::collections::BTreeMap<String, RunRecord> =
        std::collections::BTreeMap::new();
    for line in lines {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(record) = serde_json::from_str::<RunRecord>(trimmed) {
            by_run.insert(record.run_id.clone(), record);
        }
    }
    let mut records: Vec<RunRecord> = by_run.into_values().collect();
    records.sort_by(|left, right| right.at.cmp(&left.at));
    if limit > 0 && records.len() > limit as usize {
        records.truncate(limit as usize);
    }
    Ok(records)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;
    use std::fs;
    use std::sync::Mutex;
    use tempfile::TempDir;

    static TEST_LOCK: Mutex<()> = Mutex::new(());

    fn fixture_record() -> RunRecord {
        serde_json::from_str(include_str!("../../../tests/fixtures/ipc/run-record.json"))
            .expect("fixture parses")
    }

    fn temp_runs_path(_guard: &TempDir) -> PathBuf {
        let dir = _guard.path().join("ai");
        fs::create_dir_all(&dir).expect("dir");
        dir.join("runs.jsonl")
    }

    fn write_lines(path: &PathBuf, lines: &[String]) {
        let mut text = lines.join("\n");
        if !text.is_empty() {
            text.push('\n');
        }
        fs::write(path, text).expect("write");
    }

    fn read_lines_from(path: &PathBuf) -> Vec<String> {
        fs::read_to_string(path)
            .map(|text| text.lines().map(String::from).collect())
            .unwrap_or_default()
    }

    #[test]
    fn fixture_round_trips() {
        let record = fixture_record();
        let serialized = serde_json::to_string(&record).expect("serialize");
        let parsed: RunRecord = serde_json::from_str(&serialized).expect("parse");
        assert_eq!(parsed, record);
    }

    #[test]
    fn unknown_field_is_rejected() {
        let mut value: serde_json::Value =
            serde_json::from_str(include_str!("../../../tests/fixtures/ipc/run-record.json"))
                .expect("fixture");
        value["surprise"] = serde_json::json!(true);
        assert!(serde_json::from_value::<RunRecord>(value).is_err());
    }

    #[test]
    fn override_by_run_id_keeps_the_latest() {
        let _guard = TEST_LOCK.lock().expect("lock");
        let temp = TempDir::new().expect("tempdir");
        let path = temp_runs_path(&temp);
        let mut first = fixture_record();
        first.outcome = RunOutcome::Applied;
        let mut second = fixture_record();
        second.outcome = RunOutcome::Rejected;
        second.at = "2026-12-11T00:00:00Z".to_string();
        write_lines(
            &path,
            &[
                serde_json::to_string(&first).expect("serialize"),
                serde_json::to_string(&second).expect("serialize"),
            ],
        );
        // Re-read via the same logic the command uses.
        let lines = read_lines_from(&path);
        let mut by_run = std::collections::BTreeMap::new();
        for line in lines {
            if let Ok(record) = serde_json::from_str::<RunRecord>(&line) {
                by_run.insert(record.run_id.clone(), record);
            }
        }
        let records: Vec<RunRecord> = by_run.into_values().collect();
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].outcome, RunOutcome::Rejected);
    }

    #[test]
    fn corrupt_line_is_skipped() {
        let _guard = TEST_LOCK.lock().expect("lock");
        let temp = TempDir::new().expect("tempdir");
        let path = temp_runs_path(&temp);
        let record = fixture_record();
        write_lines(
            &path,
            &[
                "{not json".to_string(),
                serde_json::to_string(&record).expect("serialize"),
            ],
        );
        let lines = read_lines_from(&path);
        let mut count = 0usize;
        for line in lines {
            if serde_json::from_str::<RunRecord>(&line).is_ok() {
                count += 1;
            }
        }
        assert_eq!(count, 1);
    }

    #[test]
    fn cap_trims_to_the_newest_half() {
        let _guard = TEST_LOCK.lock().expect("lock");
        let temp = TempDir::new().expect("tempdir");
        let path = temp_runs_path(&temp);
        let mut lines = Vec::new();
        for index in 0..MAX_LINES {
            let mut record = fixture_record();
            record.run_id = format!("run-{index}");
            record.at = format!("2026-12-10T00:00:{:02}Z", index % 60);
            lines.push(serde_json::to_string(&record).expect("serialize"));
        }
        write_lines(&path, &lines);
        // Simulate append + trim by reading, appending, and trimming.
        let mut all = read_lines_from(&path);
        let mut extra = fixture_record();
        extra.run_id = "run-new".to_string();
        extra.at = "2026-12-11T00:00:00Z".to_string();
        all.push(serde_json::to_string(&extra).expect("serialize"));
        let total_bytes: usize = all.iter().map(|line| line.len() + 1).sum();
        let mut trimmed = all.clone();
        if trimmed.len() >= MAX_LINES || total_bytes >= MAX_BYTES {
            let keep_from = trimmed.len() / 2;
            trimmed = trimmed[keep_from..].to_vec();
        }
        assert!(trimmed.len() < all.len());
        assert!(trimmed.iter().any(|line| line.contains("run-new")));
    }
}
