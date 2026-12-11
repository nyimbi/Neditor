//! Per-segment summary of everything the global phase needs.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::json;
use sha2::{Digest, Sha256};

use crate::incremental::{Segment, SegmentKey, SegmentSummary};

const MARKERS: &[&str] = &[
    "[TOC]",
    "[INDEX]",
    "[BIBLIOGRAPHY]",
    "[GLOSSARY]",
    "[LIST_OF_FIGURES]",
    "[LIST_OF_TABLES]",
];

fn key_for(text: &str) -> SegmentKey {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    hasher.update(b"\0neditor\0");
    hasher.update(b"{}\0");
    hasher.update(env!("CARGO_PKG_VERSION").as_bytes());
    SegmentKey(hasher.finalize().into())
}

fn explicit_id(line: &str) -> Option<String> {
    let start = line.find("{#")?;
    let rest = &line[start + 2..];
    let end = rest.find('}')?;
    Some(rest[..end].trim().to_string()).filter(|id| !id.is_empty())
}

/// Collect the segment's definitions, references and generated inputs.
pub(crate) fn summarise(segment: &Segment) -> SegmentSummary {
    let text = &segment.text;
    let mut summary = SegmentSummary {
        key: Some(key_for(text)),
        ..SegmentSummary::default()
    };

    let headings = crate::compiler_support::extract_headings(text);
    summary.headings = headings
        .iter()
        .map(|heading| {
            let line_text = text
                .lines()
                .nth(heading.line.saturating_sub(1))
                .unwrap_or("");
            (
                heading.line,
                heading.level as u8,
                heading.text.clone(),
                explicit_id(line_text),
            )
        })
        .collect();
    summary.glossary = crate::compiler_support::collect_glossary(text);
    summary.citations = crate::bibliography::collect_citation_references(text);
    summary.bibliography_inline = crate::bibliography::collect_bibliography(
        text,
        &json!({}),
        None,
        None,
        None,
        &mut Vec::new(),
    );
    summary.index_terms =
        crate::indexing::collect_index_entries(text, &json!({}), &headings, &summary.glossary)
            .into_iter()
            .map(|entry| entry.term)
            .collect();

    let ast = crate::document_ast::build_document_ast(text);
    for block in &ast.blocks {
        match block {
            crate::document_ast::DocumentBlock::Figure { id, caption, .. } => {
                summary.figures.push((
                    id.clone().unwrap_or_default(),
                    caption.clone().unwrap_or_default(),
                ));
            }
            crate::document_ast::DocumentBlock::Table { id, caption, .. } => {
                summary.tables.push((
                    id.clone().unwrap_or_default(),
                    caption.clone().unwrap_or_default(),
                ));
            }
            _ => {}
        }
    }

    let mut in_calc = false;
    let mut in_fence = false;
    let mut fence_marker = String::new();
    let mut equation_open = false;
    for (index, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        let fence = trimmed.starts_with("```") || trimmed.starts_with("~~~");
        if fence {
            let marker: String = trimmed.chars().take(3).collect();
            if in_fence {
                if marker == fence_marker {
                    in_fence = false;
                    in_calc = false;
                }
            } else {
                in_fence = true;
                fence_marker = marker;
                in_calc = trimmed[3..].trim() == "calc";
            }
            continue;
        }
        if in_calc {
            if let Some((name, expression)) = line.split_once('=') {
                let name = name.trim();
                if !name.is_empty() && name.chars().all(|c| c.is_alphanumeric() || c == '_') {
                    summary
                        .calc_definitions
                        .push((index + 1, format!("{name} = {}", expression.trim())));
                }
            }
            continue;
        }
        if in_fence {
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("$$") {
            if !rest.is_empty() && rest.trim_end().ends_with("$$") {
                summary.equation_count += 1;
            } else if equation_open {
                equation_open = false;
            } else {
                equation_open = true;
                summary.equation_count += 1;
            }
        }
        for marker in MARKERS {
            if line.contains(marker) {
                summary.markers.insert(marker.to_string());
            }
        }
        for capture in line.match_indices("{{") {
            let rest = &line[capture.0 + 2..];
            let Some(end) = rest.find("}}") else {
                continue;
            };
            let inner = rest[..end].trim();
            let name = inner
                .strip_prefix('=')
                .unwrap_or(inner)
                .split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '.'))
                .find(|part| !part.is_empty())
                .unwrap_or("")
                .to_string();
            if !name.is_empty() {
                summary.variables_used.insert(name);
            }
        }
        if let Some((_, id)) = line.split_once("{#") {
            if let Some(end) = id.find('}') {
                let id = id[..end].trim();
                if !id.is_empty() && !id.starts_with('@') {
                    summary.labels.push((index + 1, id.to_string()));
                }
            }
        }
        for capture in line.match_indices("{@") {
            let rest = &line[capture.0 + 2..];
            if let Some(end) = rest.find('}') {
                summary.label_refs.insert(rest[..end].trim().to_string());
            }
        }
        let leading = line.len() - line.trim_start().len();
        if let Some(rest) = line.trim_start().strip_prefix("[^") {
            if let Some((key, definition)) = rest.split_once("]: ") {
                summary
                    .footnotes
                    .push((key.to_string(), definition.to_string()));
            }
        }
        for capture in line.match_indices("[^") {
            let rest = &line[capture.0 + 2..];
            let Some(end) = rest.find(']') else {
                continue;
            };
            let key = &rest[..end];
            let is_definition = capture.0 == leading && rest[end..].starts_with("]: ");
            if !key.is_empty() && !is_definition {
                summary.footnote_refs.push(key.to_string());
            }
        }
    }
    summary.fence_open_at_end = in_fence;
    summary
}
