use crate::{
    bibliography::{
        citation_keys_from_references, collect_bibliography, collect_citation_references,
        duplicate_bibliography_keys, render_citations,
    },
    calculations::{collect_calculations, formula_dependency_edges},
    citations_csl,
    compile_options::apply_compile_options,
    compiler_support::{citation_style, collect_fence_bodies, collect_glossary, extract_headings},
    compiler_types::{
        export_progress_steps, export_readiness_summary, CompileRequest, CompileResponse,
        CompileWithOptionsRequest, ExportManifest, SemanticDocument, SourceMapEntry,
    },
    diag,
    diagnostics::DocumentDiagnostic,
    document_ast::{
        attach_source_ranges, attach_transform_artifacts, build_document_ast, AstDocumentMetadata,
        DocumentBlock,
    },
    footnotes::render_footnotes,
    front_matter::{merge_project_variables, parse_front_matter, render_front_matter_data_sources},
    generated_sections::{
        generated_figure_list_requested as figure_list_requested_from_metadata,
        generated_glossary_section_requested, generated_index_section_requested,
        generated_section_marker_requested,
        generated_table_list_requested as table_list_requested_from_metadata,
        generated_toc_requested as toc_requested_from_metadata, inject_generated_sections,
    },
    html_preview::{markdown_to_html, SourceContext},
    indexing::{collect_index_entries, strip_index_markers},
    link_validation::{validate_image_paths, validate_link_paths, validate_logo_path},
    manifest::{
        count_ast_equations, count_ast_figures, manifest_file, manifest_layout_sections,
        manifest_media_files,
    },
    metadata_string,
    paged_document::build_paged_document,
    path_to_string,
    provenance::{collect_ai_assisted_sections, collect_ai_sources},
    references::{collect_cross_references, collect_labels, render_cross_references},
    review::{collect_change_notes, collect_comments},
    rich_blocks::{render_callouts, render_equations, render_figures, render_layout_tokens},
    sha256_uri,
    source_mapping::{
        ast_source_range_for_generated_lines, expand_includes,
        normalize_source_map_after_front_matter,
    },
    tables::{collect_table_summaries, evaluate_markdown_table_formulas},
    transforms::{
        options::TransformExecutionOptions,
        pipeline::apply_transform_fences,
        renderer::{render_transform, supported_transform},
        TransformArtifact,
    },
    validation::{validate_document, validate_layout_directives, DocumentValidationInput},
    variables::interpolate_variables,
};
use chrono::Utc;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    env,
    path::PathBuf,
};

#[tauri::command]
pub(crate) fn compile_document(request: CompileRequest) -> Result<CompileResponse, String> {
    Ok(compile(request))
}

#[tauri::command]
pub(crate) fn compile_document_with_options(
    request: CompileWithOptionsRequest,
) -> Result<CompileResponse, String> {
    Ok(compile_with_options(
        CompileRequest {
            text: request.text,
            file_path: request.file_path,
        },
        &request.options,
    ))
}

#[tauri::command]
pub(crate) fn run_transform(name: String, body: String) -> Result<TransformArtifact, String> {
    if !supported_transform(&name) {
        return Err(format!("Unknown transform: {name}"));
    }
    let mut diagnostics = Vec::new();
    Ok(render_transform(
        &name,
        &body,
        &json!({}),
        &TransformExecutionOptions::default(),
        &mut diagnostics,
    ))
}

pub(crate) fn compile(request: CompileRequest) -> CompileResponse {
    compile_inner(request, None, false)
}

pub(crate) fn compile_with_options(request: CompileRequest, options: &Value) -> CompileResponse {
    compile_inner(request, Some(options), false)
}

/// Compile for an output that leaves the app: redacted spans are removed
/// after includes are expanded, so a span may cross includes. Preview and
/// diagnostics keep using `compile`/`compile_with_options` and show the
/// source.
pub(crate) fn compile_for_export(request: CompileRequest, options: &Value) -> CompileResponse {
    compile_inner(request, Some(options), true)
}

fn rebuild_source_map(entries: &[SourceMapEntry], line_origin: &[usize]) -> Vec<SourceMapEntry> {
    let mut out = Vec::new();
    for (output_index, origin) in line_origin.iter().enumerate() {
        for entry in entries
            .iter()
            .filter(|entry| entry.generated_line == origin + 1)
        {
            out.push(SourceMapEntry {
                generated_line: output_index + 1,
                source_file: entry.source_file.clone(),
                source_line: entry.source_line,
            });
        }
    }
    out
}

fn compile_inner(
    request: CompileRequest,
    options: Option<&Value>,
    redact_for_export: bool,
) -> CompileResponse {
    let mut diagnostics = Vec::new();
    let mut include_graph = Vec::new();
    let root_path = request.file_path.as_deref().map(PathBuf::from);
    let root_file = root_path
        .as_ref()
        .map(|path| path_to_string(path.as_path()))
        .unwrap_or_else(|| "untitled.md".to_string());
    // The dialect comes from the root front matter before includes run, so a
    // dialect can switch the include pass off. Front matter is parsed again
    // after expansion, as before.
    let mut early_diagnostics = Vec::new();
    let (early_metadata, _, _) = parse_front_matter(
        &request.text,
        &mut early_diagnostics,
        Some(root_file.clone()),
    );
    let dialect = crate::dialect::Dialect::from_metadata(&early_metadata, &mut diagnostics);
    let enabled = dialect.neditor_passes();
    let mut visited = HashSet::new();
    let mut source_map = Vec::new();
    let mut generated_line_count = 0usize;
    let source = if enabled {
        expand_includes(
            &request.text,
            root_path.as_deref(),
            &root_file,
            0,
            &mut visited,
            &mut include_graph,
            &mut source_map,
            &mut generated_line_count,
            &mut diagnostics,
        )
    } else {
        request.text.clone()
    };
    let (source, mut source_map) = if redact_for_export {
        let redaction = crate::redaction::redact(&source, crate::redaction::RedactMode::Remove);
        let map = rebuild_source_map(&source_map, &redaction.line_origin);
        (redaction.text, map)
    } else {
        (source, source_map)
    };
    validate_wiki_targets(&source, root_path.as_deref(), &root_file, &mut diagnostics);
    let (mut metadata, body, body_start_line) =
        parse_front_matter(&source, &mut diagnostics, Some(root_file.clone()));
    merge_project_variables(&mut metadata, root_path.as_deref(), &mut diagnostics);
    apply_compile_options(&mut metadata, options);
    let format_profile =
        crate::format::resolve_format(&metadata, options, root_path.as_deref(), &mut diagnostics);
    let mut body = body;
    let data_source_markdown = render_front_matter_data_sources(
        &metadata,
        root_path.as_deref(),
        &root_file,
        &mut include_graph,
        &mut diagnostics,
    );
    let data_source_markdown = if redact_for_export {
        crate::redaction::redact(&data_source_markdown, crate::redaction::RedactMode::Remove).text
    } else {
        data_source_markdown
    };
    if !data_source_markdown.is_empty() {
        body.push_str("\n\n");
        body.push_str(&data_source_markdown);
    }
    normalize_source_map_after_front_matter(&mut source_map, body_start_line);
    let mut calculation_context = HashMap::new();
    let formula_graph = if enabled {
        collect_calculations(
            &body,
            &mut calculation_context,
            &source_map,
            &mut diagnostics,
        )
    } else {
        Vec::new()
    };
    let formula_edges = formula_dependency_edges(&formula_graph);
    let interpolated = if enabled {
        interpolate_variables(
            &body,
            &metadata,
            &calculation_context,
            &source_map,
            &mut diagnostics,
        )
    } else {
        body.clone()
    };
    let interpolated = if enabled {
        let export_date = chrono::Utc::now().format("%Y-%m-%d").to_string();
        crate::fields::expand_fields(
            &interpolated,
            &metadata,
            &export_date,
            false,
            &mut diagnostics,
        )
    } else {
        interpolated
    };
    let headings = extract_headings(&interpolated);
    let bibliography = if enabled {
        collect_bibliography(
            &interpolated,
            &metadata,
            root_path.as_deref(),
            Some(&source),
            Some(&root_file),
            &mut diagnostics,
        )
    } else {
        Vec::new()
    };
    let duplicate_bibliography_keys = duplicate_bibliography_keys(&bibliography);
    let glossary = if enabled {
        collect_glossary(&interpolated)
    } else {
        std::collections::BTreeMap::new()
    };
    let citation_references = collect_citation_references(&interpolated);
    let citations = citation_keys_from_references(&citation_references);
    // CSL rendering is used when the style resolves and the engine is not
    // explicitly legacy; the native styles keep the old formatter.
    let csl_style = if !enabled || citations_csl::legacy_requested(options) {
        None
    } else {
        citations_csl::resolve_style(citation_style(&metadata), root_path.as_deref())
    };
    let csl_library = csl_style
        .as_ref()
        .map(|_| citations_csl::to_library(&bibliography).0)
        .filter(|library| library.iter().next().is_some());
    let csl_rendered = match (&csl_style, &csl_library) {
        (Some(style), Some(library)) => Some(citations_csl::render_csl(
            library,
            &citation_references,
            style,
        )),
        _ => None,
    };
    let labels = if enabled {
        collect_labels(&interpolated, &headings, &source_map, &mut diagnostics)
    } else {
        Vec::new()
    };
    let cross_references = if enabled {
        collect_cross_references(&interpolated, &labels, &source_map, &mut diagnostics)
    } else {
        Vec::new()
    };
    let reference_markdown = if enabled {
        render_cross_references(&interpolated, &cross_references)
    } else {
        interpolated.clone()
    };
    let index_entries = if enabled {
        collect_index_entries(&interpolated, &metadata, &headings, &glossary)
    } else {
        Vec::new()
    };
    let index_terms = index_entries
        .iter()
        .map(|entry| entry.term.clone())
        .collect::<Vec<_>>();
    let generated_figure_list_requested = enabled
        && (generated_section_marker_requested(&reference_markdown, "[LIST_OF_FIGURES]")
            || figure_list_requested_from_metadata(&metadata));
    let generated_table_list_requested = enabled
        && (generated_section_marker_requested(&reference_markdown, "[LIST_OF_TABLES]")
            || table_list_requested_from_metadata(&metadata));
    let generated_toc_requested = enabled
        && (generated_section_marker_requested(&reference_markdown, "[TOC]")
            || toc_requested_from_metadata(&metadata));
    let generated_bibliography_requested =
        enabled && generated_section_marker_requested(&reference_markdown, "[BIBLIOGRAPHY]");
    let generated_index_requested = enabled
        && (generated_section_marker_requested(&reference_markdown, "[INDEX]")
            || generated_index_section_requested(&metadata));
    let generated_glossary_requested = enabled
        && (generated_section_marker_requested(&reference_markdown, "[GLOSSARY]")
            || generated_glossary_section_requested(&metadata));
    let layout_directives = collect_fence_bodies(&interpolated, "layout");
    let comments = collect_comments(&interpolated);
    let change_notes = collect_change_notes(&interpolated);
    let ai_sources = collect_ai_sources(&interpolated);
    let ai_assisted_sections = collect_ai_assisted_sections(&interpolated, &headings);
    let with_toc = if enabled {
        inject_generated_sections(
            &reference_markdown,
            &metadata,
            &headings,
            &index_entries,
            &bibliography,
            &glossary,
            csl_rendered
                .as_ref()
                .map(|rendered| rendered.bibliography.as_slice()),
        )
    } else {
        reference_markdown.clone()
    };
    let index_marker_markdown = strip_index_markers(&with_toc);
    let transform_options =
        TransformExecutionOptions::from_compile_options(options, root_path.as_deref());
    let (transformed_markdown, transform_artifacts) = if enabled {
        apply_transforms(
            &index_marker_markdown,
            &source_map,
            &transform_options,
            &mut diagnostics,
        )
    } else {
        (index_marker_markdown.clone(), Vec::new())
    };
    let citation_markdown = if !enabled {
        transformed_markdown.clone()
    } else {
        match &csl_rendered {
            Some(rendered) => {
                let (markdown, missing) =
                    citations_csl::apply_citations(&transformed_markdown, &rendered.citations);
                for bracket in missing {
                    diagnostics.push(diag(
                        "warning",
                        format!("Citation could not be rendered: {bracket}"),
                        None,
                        None,
                        Some("Add the missing entry to the bibliography."),
                    ));
                }
                markdown
            }
            None => render_citations(
                &transformed_markdown,
                &bibliography,
                citation_style(&metadata),
            ),
        }
    };
    let table_formula_markdown = if enabled {
        evaluate_markdown_table_formulas(&citation_markdown, &mut diagnostics)
    } else {
        citation_markdown.clone()
    };
    validate_image_paths(
        &table_formula_markdown,
        root_path.as_deref(),
        &source_map,
        &mut diagnostics,
    );
    validate_logo_path(
        &metadata,
        &source,
        &root_file,
        root_path.as_deref(),
        &mut diagnostics,
    );
    validate_link_paths(
        &table_formula_markdown,
        root_path.as_deref(),
        &source_map,
        &mut diagnostics,
    );
    let mut source_files: Vec<String> = Vec::new();
    for entry in &source_map {
        if !source_files.contains(&entry.source_file) {
            source_files.push(entry.source_file.clone());
        }
    }
    let source_context = SourceContext {
        map: &source_map,
        files: &source_files,
    };
    let footnote_markdown = if enabled {
        render_footnotes(&table_formula_markdown)
    } else {
        table_formula_markdown.clone()
    };
    let figure_markdown = if enabled {
        render_figures(&footnote_markdown, &source_context, 1)
    } else {
        footnote_markdown.clone()
    };
    let equation_markdown = if enabled {
        render_equations(
            &crate::rich_blocks::normalize_tex_delimiters(&figure_markdown),
            &source_context,
            1,
        )
    } else {
        figure_markdown.clone()
    };
    let callout_markdown = if enabled {
        render_callouts(&equation_markdown, &source_context, 1)
    } else {
        equation_markdown.clone()
    };
    let layout_markdown = if enabled {
        render_layout_tokens(&callout_markdown, &source_context, 1)
    } else {
        callout_markdown.clone()
    };
    // Exports drop the embed wrapper markers and block ids; the preview
    // above keeps them.
    let export_markdown = crate::embeds::strip_export_markers(&layout_markdown);
    let mut document_ast = build_document_ast(&export_markdown);
    if metadata
        .get("layout")
        .and_then(|layout| layout.get("notes"))
        .and_then(Value::as_str)
        == Some("endnotes")
    {
        crate::document_ast::relocate_endnotes(&mut document_ast);
    }
    attach_source_ranges(&mut document_ast, |line, end_line| {
        ast_source_range_for_generated_lines(&source_map, line, end_line)
    });
    attach_transform_artifacts(&mut document_ast, &transform_artifacts);
    validate_layout_directives(&document_ast.blocks, &mut diagnostics);
    let figure_count = document_ast
        .blocks
        .iter()
        .filter(|block| matches!(block, DocumentBlock::Figure { .. }))
        .count();
    let table_count = document_ast
        .blocks
        .iter()
        .filter(|block| matches!(block, DocumentBlock::Table { .. }))
        .count();
    let preview_headings = extract_headings(&layout_markdown);
    let heading_anchors = preview_headings
        .iter()
        .map(|heading| heading.anchor.as_str())
        .collect::<Vec<_>>();
    let html = markdown_to_html(
        &layout_markdown,
        &heading_anchors,
        &glossary,
        &source_context,
        dialect,
    );
    let title = metadata
        .get("title")
        .and_then(Value::as_str)
        .map(ToString::to_string)
        .or_else(|| headings.first().map(|heading| heading.text.clone()))
        .unwrap_or_else(|| "Untitled Document".to_string());
    let status = metadata
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("draft")
        .to_string();
    document_ast.metadata = AstDocumentMetadata {
        title: title.clone(),
        status: status.clone(),
        version: metadata_string(&metadata, "version").unwrap_or_default(),
        source_hash: sha256_uri(layout_markdown.as_bytes()),
    };
    let paged_document = build_paged_document(&document_ast);
    validate_document(
        DocumentValidationInput {
            metadata: &metadata,
            citation_references: &citation_references,
            bibliography: &bibliography,
            duplicate_bibliography_keys: &duplicate_bibliography_keys,
            generated_toc_requested,
            heading_count: headings.len(),
            generated_bibliography_requested,
            bibliography_count: bibliography.len(),
            generated_index_requested,
            index_terms: &index_terms,
            generated_glossary_requested,
            glossary_term_count: glossary.len(),
            generated_figure_list_requested,
            figure_count,
            generated_table_list_requested,
            table_count,
            comments: &comments,
            change_notes: &change_notes,
            ai_sources: &ai_sources,
            ai_assisted_sections: &ai_assisted_sections,
            has_bibliography_source: !bibliography.is_empty(),
            source_map: &source_map,
            document_text: &layout_markdown,
            format: &format_profile,
        },
        &mut diagnostics,
    );
    let included_files = include_graph
        .iter()
        .filter_map(|edge| manifest_file(&edge.child))
        .collect::<Vec<_>>();
    let media_files = manifest_media_files(&document_ast);
    let layout_sections = manifest_layout_sections(&paged_document);
    let manifest = ExportManifest {
        document_title: title.clone(),
        document_version: metadata
            .get("version")
            .and_then(Value::as_str)
            .unwrap_or("0.1.0")
            .to_string(),
        status: status.clone(),
        approved_by: metadata_string(&metadata, "approvedBy")
            .or_else(|| metadata_string(&metadata, "reviewer")),
        approved_at: metadata_string(&metadata, "approvedAt"),
        owner: metadata_string(&metadata, "owner"),
        release_target: metadata_string(&metadata, "releaseTarget"),
        exported_at: Utc::now().to_rfc3339(),
        source_hash: sha256_uri(source.as_bytes()),
        output_path: None,
        output_hash: None,
        included_files,
        include_graph: include_graph.clone(),
        media_files,
        layout_sections,
        export_target: "preview".to_string(),
        export_options: json!({}),
        transform_artifacts: transform_artifacts
            .iter()
            .map(|artifact| {
                json!({
                    "id": artifact.id,
                    "name": artifact.name,
                    "outputKind": artifact.output_kind,
                    "sourceHash": artifact.source_hash,
                    "source": artifact.source.clone(),
                    "sourceFile": artifact.source_file.clone(),
                    "sourceLine": artifact.source_line,
                    "endSourceLine": artifact.end_source_line,
                    "options": artifact.options.clone(),
                    "outputHash": artifact.output_hash,
                    "cacheKey": artifact.cache_key,
                    "executionKind": artifact.execution_kind,
                    "engineVersion": artifact.engine_version,
                    "enginePath": artifact.engine_path,
                    "inputMode": artifact.input_mode,
                    "durationMs": artifact.duration_ms,
                    "diagnostics": artifact.diagnostics
                })
            })
            .collect(),
        progress_steps: export_progress_steps(
            "preview",
            transform_artifacts.len(),
            false,
            None,
            true,
        ),
        readiness: export_readiness_summary(&diagnostics),
        diagnostics: diagnostics.clone(),
        source_map: source_map.clone(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    };
    let table_summaries = collect_table_summaries(&document_ast);
    let math = collect_math(&document_ast.blocks);
    let semantic = SemanticDocument {
        title,
        status,
        headings: headings.clone(),
        outline: headings,
        tables: table_summaries.len(),
        table_summaries,
        figures: count_ast_figures(&document_ast),
        equations: count_ast_equations(&document_ast),
        math,
        citations,
        citation_references,
        duplicate_bibliography_keys,
        glossary,
        layout_directives,
        comments,
        change_notes,
        ai_sources,
        ai_assisted_sections,
        labels,
        cross_references,
    };
    CompileResponse {
        compiled_markdown: layout_markdown,
        html,
        semantic,
        document_ast,
        paged_document,
        diagnostics,
        include_graph,
        source_map,
        metadata,
        bibliography,
        index_terms,
        formula_graph,
        formula_dependency_edges: formula_edges,
        transform_artifacts,
        export_manifest: manifest,
        format: format_profile,
    }
}

/// Warn about `[[targets]]` that name no file, with a create-file fix.
fn validate_wiki_targets(
    source: &str,
    root_path: Option<&std::path::Path>,
    source_file: &str,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) {
    let base = root_path
        .and_then(std::path::Path::parent)
        .map(std::path::Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));
    let mut in_fence = false;
    for (index, line) in source.lines().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        // Inline code is not a link.
        let masked = mask_inline_code(line);
        let mut rest = masked.as_str();
        while let Some(start) = rest.find("[[") {
            let after = &rest[start + 2..];
            let Some(end) = after.find("]]") else {
                break;
            };
            let inner = &after[..end];
            let target = inner
                .split('|')
                .next()
                .unwrap_or(inner)
                .split('#')
                .next()
                .unwrap_or(inner)
                .trim();
            rest = &after[end + 2..];
            if target.is_empty() || target.contains("://") {
                continue;
            }
            let path = base.join(target);
            let candidates = [path.clone(), path.with_extension("md")];
            if candidates.iter().any(|candidate| candidate.exists()) {
                continue;
            }
            let mut diagnostic = diag(
                "warning",
                format!("Linked target not found: {target}"),
                Some(source_file.to_string()),
                Some(index + 1),
                Some("Create the file or fix the link."),
            );
            diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
                id: "createFile".to_string(),
                args: serde_json::json!({ "path": path.display().to_string() }),
            });
            diagnostics.push(diagnostic);
        }
    }
}

/// Blank inline code spans, keeping byte positions.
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

fn apply_transforms(
    text: &str,
    source_map: &[SourceMapEntry],
    options: &TransformExecutionOptions,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> (String, Vec<TransformArtifact>) {
    apply_transform_fences(
        text,
        source_map,
        diagnostics,
        supported_transform,
        |name, body, fence_options, diagnostics| {
            render_transform(name, body, fence_options, options, diagnostics)
        },
    )
}

/// Math in document order: inline math in paragraphs, then equation blocks.
fn collect_math(blocks: &[DocumentBlock]) -> Vec<String> {
    let mut out = Vec::new();
    for block in blocks {
        match block {
            DocumentBlock::Paragraph { inlines, .. } => {
                for inline in inlines {
                    if let crate::document_ast::InlineNode::Math { tex, .. } = inline {
                        out.push(tex.clone());
                    }
                }
            }
            DocumentBlock::Equation { text, .. } => out.push(text.trim().to_string()),
            _ => {}
        }
    }
    out
}
