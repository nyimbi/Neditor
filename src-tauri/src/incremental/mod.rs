//! Segment-level view of a workspace: maximal runs of lines between include
//! directives, each with a summary for incremental compilation.

pub(crate) mod summary;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use crate::bibliography::{BibliographyEntry, CitationReference};
use crate::source_mapping::{parse_include_directive, MAX_INCLUDE_DEPTH};

/// sha256(text, dialect, canonical options JSON, app version).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct SegmentKey(pub(crate) [u8; 32]);

impl SegmentKey {
    pub(crate) fn hex(&self) -> String {
        self.0.iter().map(|byte| format!("{byte:02x}")).collect()
    }
}

#[derive(Debug, Clone)]
pub(crate) struct Segment {
    pub(crate) path: PathBuf,
    pub(crate) text: String,
    /// 1-based line in `path` where the segment starts.
    pub(crate) start_line: usize,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct SegmentSummary {
    pub(crate) key: Option<SegmentKey>,
    /// Line and "name = expr".
    pub(crate) calc_definitions: Vec<(usize, String)>,
    pub(crate) variables_used: std::collections::BTreeSet<String>,
    /// Line, level, text, explicit id.
    pub(crate) headings: Vec<(usize, u8, String, Option<String>)>,
    pub(crate) labels: Vec<(usize, String)>,
    pub(crate) label_refs: std::collections::BTreeSet<String>,
    pub(crate) citations: Vec<CitationReference>,
    /// Key and definition.
    pub(crate) footnotes: Vec<(String, String)>,
    pub(crate) footnote_refs: Vec<String>,
    pub(crate) equation_count: usize,
    /// Id and caption.
    pub(crate) figures: Vec<(String, String)>,
    pub(crate) tables: Vec<(String, String)>,
    pub(crate) glossary: std::collections::BTreeMap<String, String>,
    pub(crate) index_terms: Vec<String>,
    pub(crate) bibliography_inline: Vec<BibliographyEntry>,
    /// "[TOC]", "[INDEX]", ...
    pub(crate) markers: std::collections::BTreeSet<String>,
    pub(crate) fence_open_at_end: bool,
}

impl Default for SegmentKey {
    fn default() -> Self {
        SegmentKey([0u8; 32])
    }
}

fn flush(path: &Path, lines: &mut Vec<String>, start_line: usize, out: &mut Vec<Segment>) {
    let text = lines.join("\n");
    lines.clear();
    if text.trim().is_empty() {
        return;
    }
    out.push(Segment {
        path: path.to_path_buf(),
        text,
        start_line,
    });
}

fn collect_markdown_files(root: &Path, out: &mut Vec<PathBuf>) {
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
            collect_markdown_files(&path, out);
        } else if matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("md") | Some("txt")
        ) {
            out.push(path);
        }
    }
}

fn collect_file(
    path: &Path,
    overlays: &HashMap<PathBuf, String>,
    visited: &mut HashSet<PathBuf>,
    depth: usize,
    out: &mut Vec<Segment>,
) {
    if depth > MAX_INCLUDE_DEPTH {
        return;
    }
    let text = match overlays.get(path) {
        Some(text) => text.clone(),
        None => std::fs::read_to_string(path).unwrap_or_default(),
    };
    let mut current: Vec<String> = Vec::new();
    let mut start_line = 1usize;
    for (index, line) in text.lines().enumerate() {
        if let Some(target) = parse_include_directive(line) {
            flush(path, &mut current, start_line, out);
            let child = path
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .join(target.trim());
            let canonical = child.canonicalize().unwrap_or_else(|_| child.clone());
            if visited.insert(canonical.clone()) {
                collect_file(&child, overlays, visited, depth + 1, out);
                visited.remove(&canonical);
            }
            start_line = index + 2;
        } else {
            if current.is_empty() {
                start_line = index + 1;
            }
            current.push(line.to_string());
        }
    }
    flush(path, &mut current, start_line, out);
}

/// Split a workspace (or one file) into segments. `overlays` replaces disk
/// content for unsaved buffers.
pub(crate) fn split_segments(root: &Path, overlays: &HashMap<PathBuf, String>) -> Vec<Segment> {
    let mut visited: HashSet<PathBuf> = HashSet::new();
    let mut out = Vec::new();
    if root.is_file() {
        let canonical = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
        visited.insert(canonical);
        collect_file(root, overlays, &mut visited, 0, &mut out);
        return out;
    }
    let mut files = Vec::new();
    collect_markdown_files(root, &mut files);
    files.sort();
    for file in files {
        let canonical = file.canonicalize().unwrap_or_else(|_| file.clone());
        if !visited.insert(canonical) {
            continue;
        }
        collect_file(&file, overlays, &mut visited, 0, &mut out);
    }
    out
}
