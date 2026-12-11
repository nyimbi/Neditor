use crate::{
    bibliography::{BibliographyEntry, CitationReference},
    compiler_support::{citation_style_value, supported_citation_style},
    diagnostics::{diag, with_range, DocumentDiagnostic},
    document_ast::DocumentBlock,
    layout::{
        layout_column_gap_option, layout_margins_option, layout_option_text_any,
        layout_orientation_option, layout_page_size_option,
    },
    metadata_string,
    provenance::{AiAssistedSection, AiSource},
    review::{ChangeNote, ReviewComment},
    source_mapping::diagnostic_location_for_generated_line,
    SourceMapEntry,
};
use serde_json::Value;
use std::collections::HashSet;

pub(crate) struct DocumentValidationInput<'a> {
    pub(crate) metadata: &'a Value,
    pub(crate) citation_references: &'a [CitationReference],
    pub(crate) bibliography: &'a [BibliographyEntry],
    pub(crate) duplicate_bibliography_keys: &'a [String],
    pub(crate) generated_toc_requested: bool,
    pub(crate) heading_count: usize,
    pub(crate) generated_bibliography_requested: bool,
    pub(crate) bibliography_count: usize,
    pub(crate) generated_index_requested: bool,
    pub(crate) index_terms: &'a [String],
    pub(crate) generated_glossary_requested: bool,
    pub(crate) glossary_term_count: usize,
    pub(crate) generated_figure_list_requested: bool,
    pub(crate) figure_count: usize,
    pub(crate) generated_table_list_requested: bool,
    pub(crate) table_count: usize,
    pub(crate) comments: &'a [ReviewComment],
    pub(crate) change_notes: &'a [ChangeNote],
    pub(crate) ai_sources: &'a [AiSource],
    pub(crate) ai_assisted_sections: &'a [AiAssistedSection],
    pub(crate) has_bibliography_source: bool,
    pub(crate) source_map: &'a [SourceMapEntry],
    /// The compiled Markdown the checks scan.
    pub(crate) document_text: &'a str,
    /// The resolved presentation profile, for contrast checks.
    pub(crate) format: &'a crate::format::FormatProfile,
}

pub(crate) fn validate_document(
    input: DocumentValidationInput<'_>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    let metadata = input.metadata;
    if metadata
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("")
        .is_empty()
    {
        let mut diagnostic = diag(
            "warning",
            "Missing title metadata.",
            None,
            None,
            Some("Add title to YAML front matter."),
        );
        diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
            id: "addFrontMatter".to_string(),
            args: serde_json::json!({ "key": "title" }),
        });
        diagnostics.push(diagnostic);
    }
    if metadata
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or("")
        .is_empty()
    {
        diagnostics.push(diag(
            "warning",
            "Missing version metadata.",
            None,
            None,
            Some("Add version to YAML front matter for export traceability."),
        ));
    }
    let document_status = metadata
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("draft");
    let normalized_status = document_status.trim().to_ascii_lowercase();
    if normalized_status == "draft" {
        diagnostics.push(diag(
            "warning",
            "Document status is draft.",
            None,
            None,
            Some("Set status to approved or published before final export."),
        ));
    }
    if let Some(status) = metadata.get("status").and_then(Value::as_str) {
        if !matches!(
            normalized_status.as_str(),
            "draft" | "in-review" | "approved" | "published" | "archived"
        ) {
            diagnostics.push(diag(
                "warning",
                format!("Invalid document status: {status}"),
                None,
                None,
                Some("Use draft, in-review, approved, published, or archived."),
            ));
        }
    }
    let release_status = matches!(normalized_status.as_str(), "approved" | "published");
    if release_status {
        let approved_by_missing = metadata
            .get("approvedBy")
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty();
        let approved_at_missing = metadata
            .get("approvedAt")
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty();
        if approved_by_missing || approved_at_missing {
            diagnostics.push(diag(
                "warning",
                "Approved or published document is missing approval metadata.",
                None,
                None,
                Some("Add approvedBy and approvedAt front matter for release auditability."),
            ));
        }
    }
    validate_layout_metadata(metadata, diagnostics);
    validate_citation_style_metadata(metadata, diagnostics);
    let known_keys = input
        .bibliography
        .iter()
        .map(|entry| entry.key.as_str())
        .collect::<HashSet<_>>();
    for key in input.duplicate_bibliography_keys {
        push_duplicate_bibliography_diagnostic(&input, key, diagnostics);
    }
    if !input.citation_references.is_empty() && !input.has_bibliography_source {
        let first = &input.citation_references[0];
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, first.line);
        let mut diagnostic = with_range(
            diag(
                "warning",
                "Document contains citations but no bibliography source.",
                source_file,
                line,
                Some("Add bibliography front matter, a bibtex fence, or a bibliography marker."),
            ),
            first.column,
            line,
            first.end_column,
        );
        diagnostic
            .related
            .push(format!("First citation: {}", first.raw));
        diagnostics.push(diagnostic);
        push_missing_citation_source_diagnostics(&input, diagnostics);
    }
    validate_generated_reference_sections(&input, diagnostics);
    let mut reported_broken_citations = HashSet::new();
    for reference in input.citation_references {
        if !known_keys.is_empty()
            && !known_keys.contains(reference.key.as_str())
            && reported_broken_citations.insert(reference.key.as_str())
        {
            let (source_file, line) =
                diagnostic_location_for_generated_line(input.source_map, reference.line);
            let mut diagnostic = with_range(
                diag(
                    "error",
                    format!("Broken citation: {}", reference.key),
                    source_file,
                    line,
                    Some("Add the key to a BibTeX or CSL bibliography source."),
                ),
                reference.column,
                line,
                reference.end_column,
            );
            diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
                id: "addCitation".to_string(),
                args: serde_json::json!({ "key": reference.key }),
            });
            diagnostic
                .related
                .push(format!("Citation syntax: {}", reference.raw));
            diagnostics.push(diagnostic);
        }
    }
    if let Some(comment) = input
        .comments
        .iter()
        .find(|comment| comment.state != "resolved")
    {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, comment.line);
        let mut diagnostic = review_diagnostic_with_range(
            comment.column,
            comment.end_column,
            if release_status { "error" } else { "warning" },
            "Document has unresolved review comments.",
            source_file,
            line,
            Some("Resolve comments before publishing."),
        );
        diagnostic.related.push(format!(
            "First unresolved comment by {}: {}",
            comment.author, comment.text
        ));
        diagnostics.push(diagnostic);
    }
    if let Some(comment) = input.comments.iter().find(|comment| {
        !comment.has_author || !comment.has_created_at || comment.text.trim().is_empty()
    }) {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, comment.line);
        let mut diagnostic = review_diagnostic_with_range(
            comment.column,
            comment.end_column,
            "warning",
            "Review comment is missing audit metadata.",
            source_file,
            line,
            Some("Add author, at timestamp, and comment text before export."),
        );
        diagnostic.related.push(format!(
            "Comment metadata: author={}, at={}",
            if comment.has_author {
                "present"
            } else {
                "missing"
            },
            if comment.has_created_at {
                "present"
            } else {
                "missing"
            }
        ));
        diagnostics.push(diagnostic);
    }
    if let Some(note) = input
        .change_notes
        .iter()
        .find(|note| !note.has_author || !note.has_created_at || note.text.trim().is_empty())
    {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, note.line);
        let mut diagnostic = review_diagnostic_with_range(
            note.column,
            note.end_column,
            "warning",
            "Change note is missing audit metadata.",
            source_file,
            line,
            Some("Add author, at timestamp, and change note text before export."),
        );
        diagnostic.related.push(format!(
            "Change note metadata: author={}, at={}",
            if note.has_author {
                "present"
            } else {
                "missing"
            },
            if note.has_created_at {
                "present"
            } else {
                "missing"
            }
        ));
        diagnostics.push(diagnostic);
    }
    if let Some(line_number) = first_pending_ai_review_line(&input) {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, line_number);
        diagnostics.push(diag(
            if release_status { "error" } else { "warning" },
            "Document has AI-assisted sections that are not human-reviewed.",
            source_file,
            line,
            Some("Mark AI source blocks and AI-assisted section markers as human-reviewed after review."),
        ));
    }
    validate_ai_provenance_metadata(&input, diagnostics);
    validate_document_checks(&input, diagnostics);
}

fn review_diagnostic_with_range(
    column: Option<usize>,
    end_column: Option<usize>,
    severity: impl Into<String>,
    message: impl Into<String>,
    source_file: Option<String>,
    line: Option<usize>,
    suggestion: Option<&str>,
) -> DocumentDiagnostic {
    let diagnostic = diag(severity, message, source_file, line, suggestion);
    if let (Some(column), Some(end_column)) = (column, end_column) {
        return with_range(diagnostic, column, line, end_column);
    }
    diagnostic
}

fn validate_document_checks(
    input: &DocumentValidationInput<'_>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    use crate::diagnostics_types::DiagnosticFix;
    let text = input.document_text;

    // Heading skip: a level more than one deeper than the previous heading.
    let mut previous = 0usize;
    let mut in_fence = false;
    for (index, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let level = trimmed.chars().take_while(|c| *c == '#').count();
        if level == 0 || trimmed.chars().nth(level) != Some(' ') {
            continue;
        }
        if previous > 0 && level >= previous + 2 {
            let mut diagnostic = diag(
                "warning",
                format!("Heading level jumps from {previous} to {level}."),
                None,
                Some(index + 1),
                Some("Use the next heading level."),
            );
            diagnostic.fix = Some(DiagnosticFix {
                id: "fixHeadingLevel".to_string(),
                args: serde_json::json!({ "line": index + 1, "level": previous + 1 }),
            });
            diagnostics.push(diagnostic);
        }
        previous = level;
    }

    // Missing alt text on an inline image.
    in_fence = false;
    for (index, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let mut rest = line;
        while let Some(start) = rest.find("![") {
            let after = &rest[start + 2..];
            let Some(close) = after.find(']') else {
                break;
            };
            let alt = &after[..close];
            let Some(target) = after[close..].strip_prefix("](") else {
                rest = &after[close + 1..];
                continue;
            };
            let Some(target_end) = target.find(')') else {
                rest = &after[close + 1..];
                continue;
            };
            if alt.trim().is_empty() {
                let src = &target[..target_end];
                let mut diagnostic = diag(
                    "warning",
                    "Image is missing alt text.",
                    None,
                    Some(index + 1),
                    Some("Describe the image for readers who cannot see it."),
                );
                diagnostic.fix = Some(DiagnosticFix {
                    id: "addAltText".to_string(),
                    args: serde_json::json!({ "line": index + 1, "src": src }),
                });
                diagnostics.push(diagnostic);
            }
            rest = &after[close + target_end + 2..];
        }
    }

    // A TODO marker left in prose.
    in_fence = false;
    for (index, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence || !line.contains("TODO") {
            continue;
        }
        let mut diagnostic = diag(
            "warning",
            "TODO left in the document.",
            None,
            Some(index + 1),
            Some("Resolve it before sharing."),
        );
        diagnostic.fix = Some(DiagnosticFix {
            id: "resolveTodo".to_string(),
            args: serde_json::json!({ "line": index + 1 }),
        });
        diagnostics.push(diagnostic);
    }

    // More than one citation form in one document.
    let forms = [
        text.contains("[@"),
        text.contains("data-citation-keys"),
        text.contains("{@"),
    ];
    if forms.iter().filter(|present| **present).count() > 1 {
        diagnostics.push(diag(
            "warning",
            "Mixed citation syntax in one document.",
            None,
            None,
            Some("Pick one citation form."),
        ));
    }

    // A style colour against white below 4.5:1.
    let styles = &input.format.styles;
    for (name, style) in [
        ("body", &styles.body),
        ("h1", &styles.h1),
        ("h2", &styles.h2),
        ("h3", &styles.h3),
        ("h4", &styles.h4),
        ("h5", &styles.h5),
        ("h6", &styles.h6),
        ("caption", &styles.caption),
        ("quote", &styles.quote),
        ("code", &styles.code),
        ("table", &styles.table),
        ("footnote", &styles.footnote),
    ] {
        let Some(color) = style.color.as_deref() else {
            continue;
        };
        let Some(ratio) = contrast_against_white(color) else {
            continue;
        };
        if ratio < 4.5 {
            diagnostics.push(diag(
                "warning",
                format!("Low contrast for {name}: {color} is {ratio:.2}:1 against white."),
                None,
                None,
                Some("Use a darker colour (at least 4.5:1)."),
            ));
        }
    }
}

fn relative_luminance(hex: &str) -> Option<f64> {
    let hex = hex.trim().trim_start_matches('#');
    if hex.len() != 6 {
        return None;
    }
    let channel = |index: usize| -> Option<f64> {
        let value = u8::from_str_radix(&hex[index..index + 2], 16).ok()? as f64 / 255.0;
        Some(if value <= 0.03928 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        })
    };
    Some(0.2126 * channel(0)? + 0.7152 * channel(2)? + 0.0722 * channel(4)?)
}

fn contrast_against_white(hex: &str) -> Option<f64> {
    relative_luminance(hex).map(|luminance| 1.05 / (luminance + 0.05))
}

fn validate_generated_reference_sections(
    input: &DocumentValidationInput<'_>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    if input.generated_toc_requested && input.heading_count == 0 {
        let mut diagnostic = diag(
            "warning",
            "Generated table of contents was requested but no headings were found.",
            None,
            None,
            Some("Add document headings or disable the generated table of contents before final export."),
        );
        diagnostic.related.push("headings: 0".to_string());
        diagnostics.push(diagnostic);
    }
    if input.generated_bibliography_requested && input.bibliography_count == 0 {
        let mut diagnostic = diag(
            "warning",
            "Generated bibliography was requested but no bibliography entries were found.",
            None,
            None,
            Some("Add bibliography front matter, a bibliography fenced block, or remove the bibliography marker before final export."),
        );
        diagnostic
            .related
            .push("bibliography entries: 0".to_string());
        diagnostics.push(diagnostic);
    }
    if input.generated_index_requested && input.index_terms.is_empty() {
        let mut diagnostic = diag(
            "warning",
            "Generated index was requested but no index terms were found.",
            None,
            None,
            Some("Add headings, glossary terms, bold key terms, or explicit {#index:Term} markers before final export."),
        );
        diagnostic.related.push("index terms: 0".to_string());
        diagnostics.push(diagnostic);
    }
    if input.generated_glossary_requested && input.glossary_term_count == 0 {
        let mut diagnostic = diag(
            "warning",
            "Generated glossary was requested but no glossary entries were found.",
            None,
            None,
            Some("Add a glossary fenced block or disable the generated glossary section before final export."),
        );
        diagnostic.related.push("glossary entries: 0".to_string());
        diagnostics.push(diagnostic);
    }
    if input.generated_figure_list_requested && input.figure_count == 0 {
        let mut diagnostic = diag(
            "warning",
            "Generated list of figures was requested but no figures were found.",
            None,
            None,
            Some("Add figures with labels/captions or disable the generated list of figures before final export."),
        );
        diagnostic.related.push("figures: 0".to_string());
        diagnostics.push(diagnostic);
    }
    if input.generated_table_list_requested && input.table_count == 0 {
        let mut diagnostic = diag(
            "warning",
            "Generated list of tables was requested but no tables were found.",
            None,
            None,
            Some(
                "Add captioned tables or disable the generated list of tables before final export.",
            ),
        );
        diagnostic.related.push("tables: 0".to_string());
        diagnostics.push(diagnostic);
    }
}

fn push_missing_citation_source_diagnostics(
    input: &DocumentValidationInput<'_>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    let mut reported_missing_citations = HashSet::new();
    for reference in input.citation_references {
        if !reported_missing_citations.insert(reference.key.as_str()) {
            continue;
        }
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, reference.line);
        let mut diagnostic = with_range(
            diag(
                "warning",
                format!("Missing citation bibliography entry: {}", reference.key),
                source_file,
                line,
                Some(
                    "Add a bibliography source that defines this key, or remove the citation before export.",
                ),
            ),
            reference.column,
            line,
            reference.end_column,
        );
        diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
            id: "addCitation".to_string(),
            args: serde_json::json!({ "key": reference.key }),
        });
        diagnostic
            .related
            .push(format!("Citation syntax: {}", reference.raw));
        diagnostics.push(diagnostic);
    }
}

fn validate_citation_style_metadata(metadata: &Value, diagnostics: &mut Vec<DocumentDiagnostic>) {
    let Some(style) = citation_style_value(metadata) else {
        return;
    };
    if supported_citation_style(style) {
        return;
    }
    diagnostics.push(diag(
        "warning",
        format!("Unsupported citation style: {style}"),
        None,
        None,
        Some("Use title, author-year, key, numeric, or a supported CSL alias such as apa, mla, chicago-author-date, chicago-notes, harvard, ieee, vancouver, acm, acs, nature, ama, or elsevier-vancouver."),
    ));
}

fn push_duplicate_bibliography_diagnostic(
    input: &DocumentValidationInput<'_>,
    key: &str,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    let entries = input
        .bibliography
        .iter()
        .filter(|entry| entry.key == key)
        .collect::<Vec<_>>();
    if entries.len() < 2 {
        return;
    }
    let primary = entries.get(1).or_else(|| entries.first());
    let (source_file, line) = primary
        .and_then(|entry| bibliography_entry_location(entry, input.source_map))
        .unwrap_or((None, None));
    let mut diagnostic = diag(
        "error",
        format!("Duplicate bibliography key: {key}"),
        source_file,
        line,
        Some("Keep bibliography keys unique so citations resolve deterministically."),
    );
    if let Some(entry) = primary {
        if let (Some(column), Some(end_column)) = (entry.column, entry.end_column) {
            let end_line = diagnostic.line;
            diagnostic = with_range(diagnostic, column, end_line, end_column);
        }
    }
    diagnostic
        .related
        .push(format!("Duplicate occurrences: {}", entries.len()));
    if let Some(first) = entries.first() {
        if let Some((source_file, line)) = bibliography_entry_location(first, input.source_map) {
            diagnostic.related.push(format!(
                "First occurrence: {}:{}",
                source_file.unwrap_or_else(|| "document".to_string()),
                line.unwrap_or(first.line.unwrap_or_default())
            ));
        }
    }
    diagnostics.push(diagnostic);
}

fn bibliography_entry_location(
    entry: &BibliographyEntry,
    source_map: &[SourceMapEntry],
) -> Option<(Option<String>, Option<usize>)> {
    if entry.source_file.is_some() {
        return Some((entry.source_file.clone(), entry.line));
    }
    entry
        .line
        .map(|line| diagnostic_location_for_generated_line(source_map, line))
}

pub(crate) fn validate_layout_directives(
    blocks: &[DocumentBlock],
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    for block in blocks {
        let DocumentBlock::Layout {
            options, source, ..
        } = block
        else {
            continue;
        };
        let source_file = source.as_ref().map(|range| range.source_file.clone());
        let line = source.as_ref().map(|range| range.source_line);
        let cases = [
            (
                &[
                    "columnGap",
                    "column-gap",
                    "column_gap",
                    "gutter",
                    "columnGutter",
                    "column_gutter",
                ] as &[&str],
                layout_column_gap_option(options),
                "columnGap",
                "Use compact, normal, wide, or a length such as 24px, 18pt, or 8mm.",
            ),
            (
                &["pageSize", "page-size", "page_size", "paper", "size"] as &[&str],
                layout_page_size_option(options),
                "pageSize",
                "Use A4, Letter, or Legal.",
            ),
            (
                &["orientation", "pageOrientation", "page_orientation"] as &[&str],
                layout_orientation_option(options),
                "orientation",
                "Use portrait or landscape.",
            ),
            (
                &["margins", "margin", "pageMargins", "page_margins"] as &[&str],
                layout_margins_option(options),
                "margins",
                "Use narrow, normal, wide, or compact.",
            ),
        ];
        for (keys, normalized, label, suggestion) in cases {
            if normalized.is_some() {
                continue;
            }
            let Some(raw) = layout_option_text_any(options, keys) else {
                continue;
            };
            diagnostics.push(diag(
                "warning",
                format!("Unsupported layout directive {label}: {raw}"),
                source_file.clone(),
                line,
                Some(suggestion),
            ));
        }
    }
}

pub(crate) fn validate_captioned_business_objects(
    blocks: &[DocumentBlock],
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    for block in blocks {
        match block {
            DocumentBlock::Figure {
                id,
                caption,
                line,
                source,
                ..
            } if missing_label_or_caption(id, caption) => {
                push_caption_diagnostic(
                    diagnostics,
                    CaptionDiagnosticInput {
                        kind: "Figure",
                        message: "Figure is missing a stable label or caption.",
                        suggestion:
                            "Add a figure label such as {#fig:name} and a caption attribute before export.",
                        id,
                        caption,
                        fallback_line: *line,
                        source: source.as_ref(),
                    },
                );
            }
            DocumentBlock::Table {
                id,
                caption,
                line,
                source,
                ..
            } if missing_label_or_caption(id, caption) => {
                push_caption_diagnostic(
                    diagnostics,
                    CaptionDiagnosticInput {
                        kind: "Table",
                        message: "Table is missing a stable label or caption.",
                        suggestion:
                            "Add a table caption such as Table: Caption {{#tbl:name}} before export.",
                        id,
                        caption,
                        fallback_line: *line,
                        source: source.as_ref(),
                    },
                );
            }
            DocumentBlock::Equation {
                id,
                caption,
                line,
                source,
                ..
            } if missing_label_or_caption(id, caption) => {
                push_caption_diagnostic(
                    diagnostics,
                    CaptionDiagnosticInput {
                        kind: "Equation",
                        message: "Equation is missing a stable label or caption.",
                        suggestion:
                            "Add an equation label such as {#eq:name} and a caption before export.",
                        id,
                        caption,
                        fallback_line: *line,
                        source: source.as_ref(),
                    },
                );
            }
            _ => {}
        }
    }
}

fn missing_label_or_caption(id: &Option<String>, caption: &Option<String>) -> bool {
    id.as_deref().unwrap_or("").trim().is_empty()
        || caption.as_deref().unwrap_or("").trim().is_empty()
}

struct CaptionDiagnosticInput<'a> {
    kind: &'a str,
    message: &'a str,
    suggestion: &'a str,
    id: &'a Option<String>,
    caption: &'a Option<String>,
    fallback_line: usize,
    source: Option<&'a crate::document_ast::AstSourceRange>,
}

fn push_caption_diagnostic(
    diagnostics: &mut Vec<DocumentDiagnostic>,
    input: CaptionDiagnosticInput<'_>,
) {
    let (source_file, line) = input
        .source
        .map(|source| (Some(source.source_file.clone()), Some(source.source_line)))
        .unwrap_or((None, Some(input.fallback_line)));
    let mut diagnostic = diag(
        "warning",
        input.message,
        source_file,
        line,
        Some(input.suggestion),
    );
    diagnostic.related.push(format!(
        "{} metadata: label={}, caption={}",
        input.kind,
        present_or_missing(input.id.as_deref().unwrap_or_default()),
        present_or_missing(input.caption.as_deref().unwrap_or_default())
    ));
    diagnostics.push(diagnostic);
}

fn first_pending_ai_review_line(input: &DocumentValidationInput<'_>) -> Option<usize> {
    input
        .ai_sources
        .iter()
        .find(|source| source.status != "human-reviewed")
        .map(|source| source.line)
        .or_else(|| {
            input
                .ai_assisted_sections
                .iter()
                .find(|section| section.status != "human-reviewed")
                .map(|section| section.line)
        })
}

fn validate_ai_provenance_metadata(
    input: &DocumentValidationInput<'_>,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    if let Some(source) = input.ai_sources.iter().find(|source| {
        source.provider.trim().is_empty()
            || source.model.trim().is_empty()
            || source.date.trim().is_empty()
            || source.prompt_summary.trim().is_empty()
    }) {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, source.line);
        let mut diagnostic = diag(
            "warning",
            "AI source block is missing provenance metadata.",
            source_file,
            line,
            Some("Record provider, model, date, and promptSummary in ai-source blocks."),
        );
        diagnostic
            .related
            .push(missing_ai_source_metadata_summary(source));
        diagnostics.push(diagnostic);
    }

    if let Some(source) = input
        .ai_sources
        .iter()
        .find(|source| !is_known_ai_review_status(&source.status))
    {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, source.line);
        diagnostics.push(diag(
            "warning",
            format!("Invalid AI source review status: {}", source.status),
            source_file,
            line,
            Some("Use unreviewed, needs-review, or human-reviewed."),
        ));
    }

    if let Some(source) = input.ai_sources.iter().find(|source| {
        source.status == "human-reviewed"
            && (source.reviewed_by.trim().is_empty() || source.reviewed_at.trim().is_empty())
    }) {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, source.line);
        let mut diagnostic = diag(
            "warning",
            "AI source is marked human-reviewed without reviewer metadata.",
            source_file,
            line,
            Some("Add reviewedBy and reviewedAt to human-reviewed ai-source blocks."),
        );
        diagnostic.related.push(format!(
            "AI source review metadata: reviewedBy={}, reviewedAt={}",
            present_or_missing(&source.reviewed_by),
            present_or_missing(&source.reviewed_at)
        ));
        diagnostics.push(diagnostic);
    }

    if let Some(section) = input.ai_assisted_sections.iter().find(|section| {
        section.source.trim().is_empty() || section.prompt_summary.trim().is_empty()
    }) {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, section.line);
        let mut diagnostic = diag(
            "warning",
            "AI-assisted section marker is missing provenance metadata.",
            source_file,
            line,
            Some("Record source and promptSummary on AI-assisted section markers."),
        );
        diagnostic.related.push(format!(
            "AI-assisted section metadata: source={}, promptSummary={}",
            present_or_missing(&section.source),
            present_or_missing(&section.prompt_summary)
        ));
        diagnostics.push(diagnostic);
    }

    if let Some(section) = input
        .ai_assisted_sections
        .iter()
        .find(|section| !is_known_ai_review_status(&section.status))
    {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, section.line);
        diagnostics.push(diag(
            "warning",
            format!(
                "Invalid AI-assisted section review status: {}",
                section.status
            ),
            source_file,
            line,
            Some("Use unreviewed, needs-review, or human-reviewed."),
        ));
    }

    if let Some(section) = input.ai_assisted_sections.iter().find(|section| {
        section.status == "human-reviewed"
            && (section.reviewed_by.trim().is_empty() || section.reviewed_at.trim().is_empty())
    }) {
        let (source_file, line) =
            diagnostic_location_for_generated_line(input.source_map, section.line);
        let mut diagnostic = diag(
            "warning",
            "AI-assisted section is marked human-reviewed without reviewer metadata.",
            source_file,
            line,
            Some("Add reviewedBy and reviewedAt to human-reviewed AI-assisted section markers."),
        );
        diagnostic.related.push(format!(
            "AI-assisted review metadata: reviewedBy={}, reviewedAt={}",
            present_or_missing(&section.reviewed_by),
            present_or_missing(&section.reviewed_at)
        ));
        diagnostics.push(diagnostic);
    }
}

fn is_known_ai_review_status(status: &str) -> bool {
    matches!(status, "unreviewed" | "needs-review" | "human-reviewed")
}

fn missing_ai_source_metadata_summary(source: &AiSource) -> String {
    format!(
        "AI source metadata: provider={}, model={}, date={}, promptSummary={}",
        present_or_missing(&source.provider),
        present_or_missing(&source.model),
        present_or_missing(&source.date),
        present_or_missing(&source.prompt_summary)
    )
}

fn present_or_missing(value: &str) -> &'static str {
    if value.trim().is_empty() {
        "missing"
    } else {
        "present"
    }
}

fn validate_layout_metadata(metadata: &Value, diagnostics: &mut Vec<DocumentDiagnostic>) {
    if let Some(page_size) = metadata_string(metadata, "layout.pageSize")
        .or_else(|| metadata_string(metadata, "pageSize"))
    {
        let normalized = page_size.to_ascii_lowercase().replace([' ', '-'], "");
        if !matches!(
            normalized.as_str(),
            "a4" | "letter" | "usletter" | "legal" | "uslegal"
        ) {
            diagnostics.push(diag(
                "warning",
                format!("Unsupported layout pageSize: {page_size}"),
                None,
                None,
                Some("Use A4, Letter, or Legal."),
            ));
        }
    }
    if let Some(margins) =
        metadata_string(metadata, "layout.margins").or_else(|| metadata_string(metadata, "margins"))
    {
        let normalized = margins.to_ascii_lowercase().replace([' ', '-'], "");
        if !matches!(
            normalized.as_str(),
            "narrow" | "compact" | "normal" | "wide"
        ) {
            diagnostics.push(diag(
                "warning",
                format!("Unsupported layout margins: {margins}"),
                None,
                None,
                Some("Use narrow, normal, wide, or compact."),
            ));
        }
    }
    if let Some(column_gap) = metadata_string(metadata, "layout.columnGap")
        .or_else(|| metadata_string(metadata, "layout.column-gap"))
        .or_else(|| metadata_string(metadata, "columnGap"))
    {
        let normalized = layout_column_gap_option(&format!("columnGap={column_gap}"));
        if normalized.is_none() {
            diagnostics.push(diag(
                "warning",
                format!("Unsupported layout columnGap: {column_gap}"),
                None,
                None,
                Some("Use compact, normal, wide, or a length such as 24px, 18pt, or 8mm."),
            ));
        }
    }
    if let Some(orientation) = metadata_string(metadata, "layout.orientation")
        .or_else(|| metadata_string(metadata, "orientation"))
    {
        let normalized = orientation.to_ascii_lowercase().replace([' ', '-'], "");
        if !matches!(normalized.as_str(), "portrait" | "landscape") {
            diagnostics.push(diag(
                "warning",
                format!("Unsupported layout orientation: {orientation}"),
                None,
                None,
                Some("Use portrait or landscape."),
            ));
        }
    }
}
