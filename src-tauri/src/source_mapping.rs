use crate::{
    diagnostics::{diag, with_range},
    document_ast::AstSourceRange,
    front_matter::strip_front_matter,
    path_to_string, DocumentDiagnostic, IncludeEdge, SourceMapEntry,
};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
};

pub(crate) const MAX_INCLUDE_DEPTH: usize = 16;

#[allow(clippy::too_many_arguments)]
pub(crate) fn expand_includes(
    text: &str,
    current_path: Option<&Path>,
    source_file: &str,
    depth: usize,
    visited: &mut HashSet<PathBuf>,
    include_graph: &mut Vec<IncludeEdge>,
    source_map: &mut Vec<SourceMapEntry>,
    generated_line_count: &mut usize,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> String {
    if depth > MAX_INCLUDE_DEPTH {
        diagnostics.push(diag(
            "error",
            "Maximum include depth exceeded.",
            Some(source_file.to_string()),
            None,
            Some("Reduce nested include directives."),
        ));
        return String::new();
    }

    let base_dir = current_path
        .and_then(Path::parent)
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));
    let canonical_base_dir = base_dir.canonicalize().unwrap_or_else(|_| base_dir.clone());
    let mut output = String::new();
    for (line_index, line) in text.lines().enumerate() {
        if let Some(include_target) = parse_include_directive(line) {
            let child = base_dir.join(include_target);
            // Check existence before canonicalize so that the fallback path is
            // never reached for files that do exist: if canonicalize fails for a
            // file that is present (e.g. a broken symlink) we emit a warning and
            // skip rather than silently falling back to the unresolved path, which
            // would defeat both the traversal guard and cycle detection.
            if !child.exists() {
                let mut diagnostic = include_diagnostic_for_target(
                    "error",
                    format!("Missing include file: {}", child.display()),
                    source_file,
                    line_index + 1,
                    line,
                    include_target,
                    Some("Create the file or update the include path."),
                );
                diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
                    id: "createFile".to_string(),
                    args: serde_json::json!({ "path": child.display().to_string() }),
                });
                diagnostic
                    .related
                    .push(format!("Include target: {include_target}"));
                diagnostic
                    .related
                    .push(format!("Resolved path: {}", child.display()));
                diagnostics.push(diagnostic);
                continue;
            }
            let canonical = match child.canonicalize() {
                Ok(p) => p,
                Err(err) => {
                    // File exists but canonicalize failed (e.g. broken symlink).
                    // Falling back to the unresolved path is unsafe: it would
                    // defeat the traversal guard and cycle detection. Emit a
                    // warning and skip instead.
                    let mut diagnostic = include_diagnostic_for_target(
                        "warning",
                        format!("Cannot resolve include path: {err}"),
                        source_file,
                        line_index + 1,
                        line,
                        include_target,
                        Some("Check that the file and any symlinks it uses are valid."),
                    );
                    diagnostic
                        .related
                        .push(format!("Include target: {include_target}"));
                    diagnostic
                        .related
                        .push(format!("Resolved path: {}", child.display()));
                    diagnostics.push(diagnostic);
                    continue;
                }
            };
            if !canonical.starts_with(&canonical_base_dir) {
                let mut diagnostic = include_diagnostic_for_target(
                    "error",
                    "Include path escapes the document root.",
                    source_file,
                    line_index + 1,
                    line,
                    include_target,
                    Some("Use a path that stays within the document directory."),
                );
                diagnostic
                    .related
                    .push(format!("Include target: {include_target}"));
                diagnostic
                    .related
                    .push(format!("Resolved path: {}", canonical.display()));
                diagnostics.push(diagnostic);
                continue;
            }
            if visited.contains(&canonical) {
                let mut diagnostic = include_diagnostic_for_target(
                    "error",
                    "Circular include detected.",
                    source_file,
                    line_index + 1,
                    line,
                    include_target,
                    Some("Remove the cycle or include a different file."),
                );
                diagnostic
                    .related
                    .push(format!("Include target: {}", child.display()));
                diagnostic
                    .related
                    .push(format!("Canonical path: {}", canonical.display()));
                diagnostics.push(diagnostic);
                continue;
            }
            match fs::read_to_string(&child) {
                Ok(child_text) => {
                    include_graph.push(IncludeEdge {
                        parent: source_file.to_string(),
                        child: path_to_string(&child),
                        depth: depth + 1,
                    });
                    visited.insert(canonical.clone());
                    let child_without_front_matter = strip_front_matter(&child_text);
                    push_unmapped_expanded_text(
                        &mut output,
                        generated_line_count,
                        &format!("\n\n<!-- begin include: {} -->\n", child.display()),
                    );
                    output.push_str(&expand_includes(
                        &child_without_front_matter,
                        Some(&child),
                        &path_to_string(&child),
                        depth + 1,
                        visited,
                        include_graph,
                        source_map,
                        generated_line_count,
                        diagnostics,
                    ));
                    push_unmapped_expanded_text(
                        &mut output,
                        generated_line_count,
                        &format!("\n<!-- end include: {} -->\n\n", child.display()),
                    );
                    visited.remove(&canonical);
                }
                Err(err) => {
                    let mut diagnostic = include_diagnostic_for_target(
                        "error",
                        format!("Unable to read include file: {err}"),
                        source_file,
                        line_index + 1,
                        line,
                        include_target,
                        Some("Check file permissions."),
                    );
                    diagnostic
                        .related
                        .push(format!("Include target: {include_target}"));
                    diagnostic
                        .related
                        .push(format!("Resolved path: {}", child.display()));
                    diagnostics.push(diagnostic);
                }
            }
        } else if let Some(embed_target) = crate::embeds::parse_embed_line(line) {
            // The embed shares the include guards: containment, cycle
            // detection and the depth limit.
            match crate::embeds::resolve_embed(&base_dir, embed_target) {
                Ok(embed) => {
                    let canonical = PathBuf::from(&embed.source_path);
                    if visited.contains(&canonical) {
                        let mut diagnostic = include_diagnostic_for_target(
                            "error",
                            "Circular embed detected.",
                            source_file,
                            line_index + 1,
                            line,
                            embed_target,
                            Some("Remove the cycle or embed a different file."),
                        );
                        diagnostic
                            .related
                            .push(format!("Canonical path: {}", canonical.display()));
                        diagnostics.push(diagnostic);
                        continue;
                    }
                    visited.insert(canonical.clone());
                    push_unmapped_expanded_text(
                        &mut output,
                        generated_line_count,
                        &format!("<!-- begin embed: {} -->\n", embed.source_path),
                    );
                    output.push_str(&expand_includes(
                        &embed.content,
                        Some(&canonical),
                        &embed.source_path,
                        depth + 1,
                        visited,
                        include_graph,
                        source_map,
                        generated_line_count,
                        diagnostics,
                    ));
                    push_unmapped_expanded_text(
                        &mut output,
                        generated_line_count,
                        &format!("<!-- end embed: {} -->\n", embed.source_path),
                    );
                    visited.remove(&canonical);
                }
                Err(message) => {
                    let missing = base_dir
                        .join(crate::embeds::embed_path(embed_target))
                        .exists()
                        == false;
                    let mut diagnostic = include_diagnostic_for_target(
                        "error",
                        message,
                        source_file,
                        line_index + 1,
                        line,
                        embed_target,
                        Some("Create the file or fix the embed target."),
                    );
                    if missing {
                        diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
                            id: "createFile".to_string(),
                            args: serde_json::json!({ "path": base_dir.join(crate::embeds::embed_path(embed_target)).display().to_string() }),
                        });
                    }
                    diagnostics.push(diagnostic);
                }
            }
        } else {
            let generated_line = *generated_line_count + 1;
            source_map.push(SourceMapEntry {
                generated_line,
                source_file: source_file.to_string(),
                source_line: line_index + 1,
            });
            output.push_str(line);
            output.push('\n');
            *generated_line_count += 1;
        }
    }
    output
}

fn push_unmapped_expanded_text(output: &mut String, generated_line_count: &mut usize, text: &str) {
    output.push_str(text);
    *generated_line_count += text.chars().filter(|ch| *ch == '\n').count();
}

fn include_diagnostic_for_target(
    severity: &str,
    message: impl Into<String>,
    source_file: &str,
    line_number: usize,
    source_line: &str,
    include_target: &str,
    suggestion: Option<&str>,
) -> DocumentDiagnostic {
    let diagnostic = diag(
        severity,
        message,
        Some(source_file.to_string()),
        Some(line_number),
        suggestion,
    );
    if let Some((column, end_column)) = include_target_range(source_line, include_target) {
        return with_range(diagnostic, column, Some(line_number), end_column);
    }
    diagnostic
}

fn include_target_range(source_line: &str, include_target: &str) -> Option<(usize, usize)> {
    if include_target.is_empty() {
        return None;
    }
    let start = source_line.find(include_target)? + 1;
    Some((start, start + include_target.len()))
}

pub(crate) fn parse_include_directive(line: &str) -> Option<&str> {
    let trimmed = line.trim();
    if let Some(rest) = trimmed.strip_prefix("!include ") {
        return Some(rest.trim());
    }
    if let Some(rest) = trimmed.strip_prefix("{{include ") {
        return rest.strip_suffix("}}").map(str::trim);
    }
    if let Some(rest) = trimmed.strip_prefix("<!-- include:") {
        return rest.strip_suffix("-->").map(str::trim);
    }
    None
}

pub(crate) fn normalize_source_map_after_front_matter(
    source_map: &mut Vec<SourceMapEntry>,
    body_start_line: usize,
) {
    let offset = body_start_line.saturating_sub(1);
    source_map.retain(|entry| entry.generated_line >= body_start_line);
    for entry in source_map {
        entry.generated_line = entry.generated_line.saturating_sub(offset);
    }
}

pub(crate) fn ast_source_range_for_generated_lines(
    source_map: &[SourceMapEntry],
    line: usize,
    end_line: usize,
) -> Option<AstSourceRange> {
    let start = source_map
        .iter()
        .find(|entry| entry.generated_line == line)?;
    let end = source_map
        .iter()
        .rev()
        .find(|entry| {
            entry.generated_line >= line
                && entry.generated_line <= end_line
                && entry.source_file == start.source_file
        })
        .unwrap_or(start);
    Some(AstSourceRange {
        source_file: start.source_file.clone(),
        source_line: start.source_line,
        end_source_line: end.source_line,
    })
}

pub(crate) fn advance_source_position(line: &mut usize, column: &mut usize, text: &str) {
    for ch in text.chars() {
        if ch == '\n' {
            *line += 1;
            *column = 1;
        } else {
            *column += 1;
        }
    }
}

pub(crate) fn source_position_after(line: usize, column: usize, text: &str) -> (usize, usize) {
    let mut end_line = line;
    let mut end_column = column;
    advance_source_position(&mut end_line, &mut end_column, text);
    (end_line, end_column)
}

pub(crate) fn diagnostic_end_line(
    source_line: Option<usize>,
    generated_start_line: usize,
    generated_end_line: usize,
) -> Option<usize> {
    source_line.map(|line| line + generated_end_line.saturating_sub(generated_start_line))
}

pub(crate) fn diagnostic_location_for_generated_line(
    source_map: &[SourceMapEntry],
    generated_line: usize,
) -> (Option<String>, Option<usize>) {
    source_map
        .iter()
        .find(|entry| entry.generated_line == generated_line)
        .map(|entry| (Some(entry.source_file.clone()), Some(entry.source_line)))
        .unwrap_or((None, Some(generated_line)))
}
