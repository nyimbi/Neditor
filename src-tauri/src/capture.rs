//! Quick capture: append one note to `<workspace>/inbox.md`.

use std::io::Write;
use std::path::PathBuf;

/// Append `\n- [ ] <time> (<source>) <text>\n`; continuation lines are
/// indented two spaces. The inbox is created when missing.
#[tauri::command]
pub(crate) fn capture_note(
    workspace_root: String,
    text: String,
    source: String,
) -> Result<(), String> {
    let root = PathBuf::from(&workspace_root)
        .canonicalize()
        .map_err(|error| format!("Cannot resolve the workspace root: {error}"))?;
    let inbox = root.join("inbox.md");
    let source = {
        let trimmed = source.trim();
        if trimmed.is_empty() {
            "app".to_string()
        } else {
            trimmed.to_string()
        }
    };
    let now = chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    let mut entry = format!("\n- [ ] {now} ({source}) ");
    for (index, line) in text.lines().enumerate() {
        if index == 0 {
            entry.push_str(line);
        } else {
            entry.push_str("\n  ");
            entry.push_str(line);
        }
    }
    entry.push('\n');
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&inbox)
        .map_err(|error| error.to_string())?;
    file.write_all(entry.as_bytes())
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn two_appends_are_both_present() {
        let dir = TempDir::new().unwrap();
        capture_note(
            dir.path().to_string_lossy().to_string(),
            "First note".to_string(),
            "chapter.md".to_string(),
        )
        .unwrap();
        capture_note(
            dir.path().to_string_lossy().to_string(),
            "Second note\nwith a continuation".to_string(),
            "app".to_string(),
        )
        .unwrap();
        let inbox = std::fs::read_to_string(dir.path().join("inbox.md")).unwrap();
        assert_eq!(inbox.matches("- [ ] ").count(), 2);
        assert!(inbox.contains("(chapter.md) First note"));
        assert!(inbox.contains("(app) Second note\n  with a continuation"));
    }

    #[test]
    fn an_empty_source_becomes_app() {
        let dir = TempDir::new().unwrap();
        capture_note(
            dir.path().to_string_lossy().to_string(),
            "Note".to_string(),
            "  ".to_string(),
        )
        .unwrap();
        let inbox = std::fs::read_to_string(dir.path().join("inbox.md")).unwrap();
        assert!(inbox.contains("(app) Note"));
    }
}
