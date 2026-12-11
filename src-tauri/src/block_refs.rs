use serde::Serialize;
use std::{fs, path::PathBuf};

#[derive(Debug, Clone, Serialize)]
pub struct BlockRefResult {
    pub content: String,
    pub source_path: String,
    pub heading: String,
    pub found: bool,
}

fn slug(text: &str) -> String {
    text.chars()
        .map(|c| {
            if c.is_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

fn heading_level(line: &str) -> Option<usize> {
    let trimmed = line.trim_start_matches('#');
    let level = line.len() - trimmed.len();
    if level >= 1 && level <= 6 && trimmed.starts_with(' ') {
        Some(level)
    } else {
        None
    }
}

#[tauri::command]
pub(crate) fn resolve_block_reference(
    workspace_root: String,
    ref_path: String,
    heading_id: String,
) -> Result<BlockRefResult, String> {
    let root = PathBuf::from(&workspace_root);

    // Reject absolute paths — only workspace-relative paths allowed.
    // Covers POSIX (/), tilde (~), Windows drive letters (C:), and UNC (\\).
    let is_absolute = ref_path.starts_with('/')
        || ref_path.starts_with('~')
        || ref_path.starts_with("\\\\")
        || (ref_path.len() >= 3 && ref_path.chars().nth(1) == Some(':'));
    if is_absolute {
        return Err("Block reference path must be relative to the workspace root".to_string());
    }
    let file_path = root.join(&ref_path);

    // Path containment guard
    let canonical = file_path
        .canonicalize()
        .map_err(|e| format!("Cannot resolve path: {e}"))?;
    let canonical_root = root
        .canonicalize()
        .map_err(|e| format!("Cannot resolve root: {e}"))?;
    if !canonical.starts_with(&canonical_root) {
        return Err("Block reference path escapes workspace root".to_string());
    }

    let content = fs::read_to_string(&canonical).map_err(|e| format!("Cannot read file: {e}"))?;
    match extract_reference(&content, &heading_id) {
        Some((block, heading)) => Ok(BlockRefResult {
            content: block,
            source_path: canonical.to_string_lossy().to_string(),
            heading,
            found: true,
        }),
        None => Ok(BlockRefResult {
            content: format!("> *Block reference not found: `{ref_path}#{heading_id}`*"),
            source_path: canonical.to_string_lossy().to_string(),
            heading: heading_id.clone(),
            found: false,
        }),
    }
}

/// The block or section a reference names: `^id` for a block id, otherwise a
/// heading. Returns the content and the heading (or block id) it came from.
pub(crate) fn extract_reference(content: &str, heading_id: &str) -> Option<(String, String)> {
    if let Some(block_id) = heading_id.trim().strip_prefix('^') {
        let block = extract_block_id(content, block_id.trim())?;
        return Some((block, format!("^{block_id}")));
    }
    let target_slug = slug(heading_id);
    let lines: Vec<&str> = content.lines().collect();
    let mut in_fence = false;
    let mut found: Option<(usize, usize, String)> = None;
    for (i, line) in lines.iter().enumerate() {
        if line.trim_start().starts_with("```") || line.trim_start().starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        if let Some(level) = heading_level(line) {
            let heading_text = line.trim_start_matches('#').trim();
            if slug(heading_text) == target_slug
                || heading_text.to_ascii_lowercase() == heading_id.to_ascii_lowercase()
            {
                found = Some((i, level, heading_text.to_string()));
                break;
            }
        }
    }
    let (start, found_level, found_heading) = found?;
    let mut block_lines = vec![lines[start]];
    for line in lines[start + 1..].iter().take(999) {
        if let Some(level) = heading_level(line) {
            if level <= found_level {
                break;
            }
        }
        block_lines.push(line);
    }
    while block_lines
        .last()
        .map(|l| l.trim().is_empty())
        .unwrap_or(false)
    {
        block_lines.pop();
    }
    Some((block_lines.join("\n"), found_heading))
}

fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

fn is_list_marker(line: &str) -> bool {
    let trimmed = line.trim_start();
    trimmed.starts_with("- ")
        || trimmed.starts_with("* ")
        || trimmed.starts_with("+ ")
        || trimmed
            .split_once(". ")
            .map(|(number, _)| !number.is_empty() && number.chars().all(|c| c.is_ascii_digit()))
            .unwrap_or(false)
}

/// The first line of the block that ends just before `id_line`.
fn preceding_block_start(lines: &[&str], id_line: usize) -> usize {
    let mut end = id_line;
    while end > 0 && lines[end - 1].trim().is_empty() {
        end -= 1;
    }
    if end == 0 {
        return 0;
    }
    let last = lines[end - 1];
    let mut start = end - 1;
    if last.trim_start().starts_with('|') {
        while start > 0 && lines[start - 1].trim_start().starts_with('|') {
            start -= 1;
        }
    } else if is_list_marker(last) || indent_of(last) > 0 {
        let base = indent_of(last);
        while start > 0 {
            let previous = lines[start - 1];
            if previous.trim().is_empty() {
                break;
            }
            if is_list_marker(previous) || indent_of(previous) >= base {
                start -= 1;
            } else {
                break;
            }
        }
    } else if last.trim_start().starts_with("```") || last.trim_start().starts_with("~~~") {
        let marker = last.trim_start().chars().take(3).collect::<String>();
        while start > 0 {
            start -= 1;
            if lines[start].trim_start().starts_with(&marker) {
                break;
            }
        }
    } else {
        while start > 0 && !lines[start - 1].trim().is_empty() {
            start -= 1;
        }
    }
    start
}

/// The block carrying `^id`, with the id removed.
fn extract_block_id(content: &str, block_id: &str) -> Option<String> {
    if block_id.is_empty() {
        return None;
    }
    let target = format!("^{block_id}");
    let lines: Vec<&str> = content.lines().collect();
    let mut fence_start: Option<usize> = None;
    for (i, line) in lines.iter().enumerate() {
        let trimmed = line.trim_end();
        let fence =
            trimmed.trim_start().starts_with("```") || trimmed.trim_start().starts_with("~~~");
        if fence {
            fence_start = if fence_start.is_some() { None } else { Some(i) };
            continue;
        }
        let carries = trimmed == target || trimmed.ends_with(&format!(" {target}"));
        if !carries {
            continue;
        }
        if let Some(open) = fence_start {
            // The id line after a fence: the whole fence is the block.
            return Some(
                lines[open..=i]
                    .join("\n")
                    .trim_end_matches(&target)
                    .trim_end()
                    .to_string(),
            );
        }
        if trimmed == target {
            let start = preceding_block_start(&lines, i);
            return Some(lines[start..i].join("\n").trim_end().to_string());
        }
        return Some(trimmed.trim_end_matches(&target).trim_end().to_string());
    }
    None
}
