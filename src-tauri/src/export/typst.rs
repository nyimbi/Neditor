//! Typst export: block elements to Typst source, with a line map back to the
//! Markdown source and the assets the document references.

use std::path::PathBuf;

use crate::compiler_types::CompileResponse;
use crate::document_ast::DocumentBlock;
use crate::format::FormatProfile;

/// Typst source plus provenance.
pub(crate) struct TypstSource {
    pub(crate) text: String,
    /// `(typst line, source file, source line)` for each emitted line that has
    /// a source.
    pub(crate) lines: Vec<(usize, String, usize)>,
    /// Assets the source references, as `(bundle name, path on disk)`.
    pub(crate) assets: Vec<(String, PathBuf)>,
    /// Extra files to write beside the Typst document.
    pub(crate) extra_files: Vec<(String, Vec<u8>)>,
}

/// A Typst string literal: quotes, backslashes, newlines and control
/// characters are escaped.
pub(crate) fn typst_string(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            ch if (ch as u32) < 0x20 || ch as u32 == 0x7f => {
                out.push_str(&format!("\\u{{{:x}}}", ch as u32))
            }
            ch => out.push(ch),
        }
    }
    out.push('"');
    out
}

fn paper(size: &str) -> &'static str {
    match size {
        "Letter" => "us-letter",
        "Legal" => "us-legal",
        "A5" => "a5",
        _ => "a4",
    }
}

fn strip_html(html: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            ch if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out
}

struct Writer<'a> {
    text: String,
    lines: Vec<(usize, String, usize)>,
    assets: Vec<(String, PathBuf)>,
    disk_assets: &'a [(String, PathBuf)],
    /// `\newcommand` lines for the math macros, prefixed to every formula.
    macros: String,
}

impl Writer<'_> {
    fn line_count(&self) -> usize {
        self.text.matches('\n').count()
    }

    fn push(&mut self, text: &str, source: Option<(String, usize)>) {
        let start = self.line_count();
        self.text.push_str(text);
        if !text.ends_with('\n') {
            self.text.push('\n');
        }
        if let Some((file, line)) = source {
            for offset in 0..text.lines().count().max(1) {
                self.lines.push((start + offset + 1, file.clone(), line));
            }
        }
    }

    fn block(&mut self, block: &DocumentBlock, ctx: &mut crate::export::InlineContext) {
        let source = match block {
            DocumentBlock::Heading { source, line, .. }
            | DocumentBlock::Paragraph { source, line, .. }
            | DocumentBlock::List { source, line, .. }
            | DocumentBlock::TaskList { source, line, .. }
            | DocumentBlock::BlockQuote { source, line, .. }
            | DocumentBlock::CodeBlock { source, line, .. }
            | DocumentBlock::Table { source, line, .. }
            | DocumentBlock::Figure { source, line, .. }
            | DocumentBlock::Equation { source, line, .. }
            | DocumentBlock::Layout { source, line, .. }
            | DocumentBlock::Callout { source, line, .. }
            | DocumentBlock::Footnotes { source, line, .. }
            | DocumentBlock::ReviewComment { source, line, .. }
            | DocumentBlock::ChangeNote { source, line, .. }
            | DocumentBlock::AiSource { source, line, .. }
            | DocumentBlock::Transform { source, line, .. }
            | DocumentBlock::RawHtml { source, line, .. } => source
                .as_ref()
                .map(|range| (range.source_file.clone(), range.source_line))
                .or(Some((String::new(), *line))),
        };
        let text = match block {
            DocumentBlock::Heading { level, text, .. } => format!(
                "{} {}\n",
                "=".repeat((*level).clamp(1, 6)),
                crate::export::inline(text, ctx)
            ),
            DocumentBlock::Paragraph { text, inlines, .. } => {
                let body = if inlines.is_empty() {
                    crate::export::inline(text, ctx)
                } else {
                    inlines
                        .iter()
                        .map(|node| crate::export::inline_node(node, ctx))
                        .collect::<String>()
                };
                format!("{body}\n")
            }
            DocumentBlock::List {
                ordered,
                items,
                levels,
                ..
            } => {
                let marker = if *ordered { "+" } else { "-" };
                items
                    .iter()
                    .zip(levels.iter().chain(std::iter::repeat(&0)))
                    .map(|(item, level)| {
                        format!(
                            "{}{} {}\n",
                            "  ".repeat(*level as usize),
                            marker,
                            crate::export::inline(item, ctx)
                        )
                    })
                    .collect()
            }
            DocumentBlock::TaskList { items, .. } => items
                .iter()
                .map(|item| {
                    let mark = if item.checked { "x" } else { " " };
                    format!("- [{}] {}\n", mark, crate::export::inline(&item.text, ctx))
                })
                .collect(),
            DocumentBlock::BlockQuote { text, .. } => {
                format!(
                    "#quote(block: true)[{}]\n",
                    crate::export::inline(text, ctx)
                )
            }
            DocumentBlock::CodeBlock { language, code, .. } => {
                let language = language.as_deref().unwrap_or("");
                format!("```{language}\n{code}\n```\n")
            }
            DocumentBlock::Table {
                caption,
                headers,
                header_cells,
                row_cells,
                alignments,
                ..
            } => {
                let columns = headers.len().max(1);
                let align = if alignments.is_empty() {
                    String::new()
                } else {
                    format!(
                        "align: ({}), ",
                        alignments
                            .iter()
                            .map(|value| match value.as_str() {
                                "right" => "right",
                                "center" => "center",
                                _ => "left",
                            })
                            .collect::<Vec<_>>()
                            .join(", ")
                    )
                };
                let mut cells = String::new();
                if !header_cells.is_empty() {
                    let header = header_cells
                        .iter()
                        .filter(|cell| !cell.covered)
                        .map(|cell| typst_table_cell(cell, ctx))
                        .collect::<Vec<_>>()
                        .join(", ");
                    cells.push_str(&format!("table.header({header}), "));
                }
                for row in row_cells {
                    for cell in row {
                        if cell.covered {
                            continue;
                        }
                        cells.push_str(&typst_table_cell(cell, ctx));
                        cells.push_str(", ");
                    }
                }
                let table = format!("#table(columns: {columns}, {align}{cells})");
                match caption {
                    Some(caption) if !caption.trim().is_empty() => format!(
                        "#figure(caption: [{}], {table})\n",
                        crate::export::inline(caption, ctx)
                    ),
                    _ => format!("{table}\n"),
                }
            }
            DocumentBlock::Figure {
                src, alt, caption, ..
            } => {
                let asset = src.as_ref().and_then(|src| {
                    self.disk_assets.iter().find(|(name, path)| {
                        name == src || path.to_string_lossy().ends_with(src.as_str())
                    })
                });
                match asset {
                    Some((name, _)) => format!(
                        "#figure(image({}), caption: [{}])\n",
                        typst_string(name),
                        crate::export::inline(
                            caption
                                .as_deref()
                                .unwrap_or_else(|| alt.as_deref().unwrap_or("")),
                            ctx
                        )
                    ),
                    None => format!(
                        "#S({})\n",
                        typst_string(&format!("[Figure] {}", alt.as_deref().unwrap_or("")))
                    ),
                }
            }
            DocumentBlock::Equation { caption, text, .. } => {
                let alt = caption
                    .as_deref()
                    .filter(|caption| !caption.trim().is_empty())
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("Equation: {text}"));
                let mut body = String::new();
                body.push_str(&self.macros);
                body.push_str(text);
                let equation = format!(
                    "#{{ set math.equation(alt: {}); mitex({}) }}",
                    typst_string(&alt),
                    typst_string(&body)
                );
                match caption {
                    Some(caption) if !caption.trim().is_empty() => {
                        format!("{equation}\n#S({})\n", typst_string(caption))
                    }
                    _ => format!("{equation}\n"),
                }
            }
            DocumentBlock::Layout { settings, .. } => {
                format!("#page(columns: {})\n", settings.columns.unwrap_or(1))
            }
            DocumentBlock::Callout {
                callout_type,
                title,
                text,
                ..
            } => format!(
                "#callout({}, {}, {})\n",
                typst_string(callout_type),
                crate::export::inline(title, ctx),
                crate::export::inline(text, ctx)
            ),
            DocumentBlock::Footnotes { .. } => String::new(),
            DocumentBlock::ReviewComment { comment, .. } => format!(
                "#comment({})\n",
                crate::export::inline(&format!("{}: {}", comment.author, comment.text), ctx)
            ),
            DocumentBlock::ChangeNote { note, .. } => format!(
                "#change({})\n",
                crate::export::inline(&format!("{}: {}", note.author, note.text), ctx)
            ),
            DocumentBlock::AiSource { provenance, .. } => format!(
                "#ai-source({})\n",
                crate::export::inline(
                    &format!("{} {}", provenance.provider, provenance.model),
                    ctx
                )
            ),
            DocumentBlock::Transform { name, text, .. } => {
                let svg_asset = self.disk_assets.iter().find(|(asset_name, _)| {
                    asset_name.ends_with(".svg") && asset_name.contains(name)
                });
                match svg_asset {
                    Some((asset_name, _)) => format!(
                        "#figure(image({}, alt: {}))\n",
                        typst_string(asset_name),
                        typst_string(&format!("{name} diagram"))
                    ),
                    None => format!("{}\n", crate::export::inline(text, ctx)),
                }
            }
            DocumentBlock::RawHtml { html, .. } => {
                format!("{}\n", crate::export::inline(&strip_html(html), ctx))
            }
        };
        self.push(&text, source);
    }
}

/// Write the whole document as Typst source.
pub(crate) fn write_typst(
    response: &CompileResponse,
    format: &FormatProfile,
    assets: &[(String, PathBuf)],
) -> TypstSource {
    let macros = math_macro_prefix(&response.metadata);
    let mut source = write_blocks(&response.document_ast.blocks, format, assets, &macros);
    // Rename referenced assets to stable bundle paths (assets/<n>.<ext>).
    let mut text = source.text;
    let mut referenced = Vec::new();
    let mut count = 0usize;
    for (name, path) in assets {
        let literal = typst_string(name);
        if !text.contains(&literal) {
            continue;
        }
        count += 1;
        let extension = path.extension().and_then(|e| e.to_str()).unwrap_or("png");
        let bundle_name = format!("assets/{count}.{extension}");
        text = text.replace(&literal, &typst_string(&bundle_name));
        referenced.push((bundle_name, path.clone()));
    }
    source.text = text;
    source.assets = referenced;
    source
}

fn math_macro_prefix(metadata: &serde_json::Value) -> String {
    metadata
        .get("math")
        .and_then(|math| math.get("macros"))
        .and_then(|macros| macros.as_object())
        .map(|macros| {
            macros
                .iter()
                .filter_map(|(name, value)| {
                    value
                        .as_str()
                        .map(|value| format!("\\newcommand{{{name}}}{{{value}}}\n"))
                })
                .collect::<String>()
        })
        .unwrap_or_default()
}

/// Write a block list as Typst source; split out so tests can drive one block.
pub(crate) fn write_typst_blocks(
    blocks: &[DocumentBlock],
    format: &FormatProfile,
    assets: &[(String, PathBuf)],
) -> TypstSource {
    write_blocks(blocks, format, assets, "")
}

fn write_blocks(
    blocks: &[DocumentBlock],
    format: &FormatProfile,
    assets: &[(String, PathBuf)],
    macros: &str,
) -> TypstSource {
    let mut writer = Writer {
        text: String::new(),
        lines: Vec::new(),
        assets: Vec::new(),
        disk_assets: assets,
        macros: macros.to_string(),
    };
    let page = format!(
        "#set page(paper: {}, margin: {}pt, columns: {})\n#set text(size: {}pt)\n",
        paper(&format.page.size),
        format.page.margins_mm[0] * 72.0 / 25.4,
        format.page.columns,
        format.styles.body.size_pt.unwrap_or(11.0),
    );
    writer.push("#import \"@preview/mitex:0.2.7\": mi, mitex\n", None);
    writer.push(&page, None);
    let mut footnotes: std::collections::BTreeMap<String, String> =
        std::collections::BTreeMap::new();
    for block in blocks {
        if let DocumentBlock::Footnotes { entries, .. } = block {
            for entry in entries {
                footnotes.insert(entry.key.clone(), entry.text.clone());
            }
        }
    }
    let mut ctx = crate::export::InlineContext::new(&footnotes);
    for block in blocks {
        writer.block(block, &mut ctx);
    }
    // Every referenced asset travels with the source.
    let text = writer.text.clone();
    let mut referenced = Vec::new();
    for (name, path) in assets {
        if text.contains(&typst_string(name)) {
            referenced.push((name.clone(), path.clone()));
        }
    }
    TypstSource {
        text: writer.text,
        lines: writer.lines,
        assets: referenced,
        extra_files: Vec::new(),
    }
}

fn typst_table_cell(
    cell: &crate::table_cells::TableCell,
    ctx: &mut crate::export::InlineContext,
) -> String {
    let body = crate::export::inline(&cell.text, ctx);
    if cell.colspan > 1 || cell.rowspan > 1 {
        format!(
            "table.cell(colspan: {}, rowspan: {})[{}]",
            cell.colspan, cell.rowspan, body
        )
    } else {
        format!("[{body}]")
    }
}
