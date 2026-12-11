use crate::{
    document_ast::{export_body_text_from_ast, DocumentBlock, FootnoteEntry, InlineNode},
    escape_css, escape_html, escape_pdf, escape_xml,
    export_media::{
        drawingml_source_crop, export_dimensions_emu_size, normalized_fit, normalized_position,
        parse_export_image, safe_bundle_path, ExportImageDimensions,
    },
    generated_sections::toc_depth,
    layout::{
        layout_column_gap_points, layout_column_gap_twips, matches_layout_break, LayoutSettings,
    },
    metadata_lookup, metadata_string, metadata_string_list, render_export_template, sha256_uri,
    table_cells::TableCell,
    tables::delimited_rows_for_export,
    CompileResponse, ExportManifest,
};
use chrono::Utc;
use serde_json::{json, Value};
use std::{
    fs,
    io::{Cursor, Write},
};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

mod shared;
pub(crate) use shared::export_text;
use shared::*;

mod html;
pub(crate) use html::{html_appendix_sections, render_full_html};

mod pdf;
pub(crate) use pdf::render_pdf_bytes;

mod docx_styles;
pub(crate) use docx_styles::render_docx_styles;

mod docx;
pub(crate) use docx::render_docx_bytes;

mod latex;
pub(crate) use latex::render_latex_bytes;

mod typst;
mod typst_inline;
pub(crate) use typst::{typst_string, write_typst, write_typst_blocks, TypstSource};
pub(crate) use typst_inline::{inline, inline_node, InlineContext};

mod omml;
pub(crate) use omml::{mathml_to_omml, OmmlError};

pub(crate) mod typst_run;
pub(crate) use typst_run::{run_typst, typst_binary_path, TypstRun};

mod rendered_assets;
pub(crate) use rendered_assets::{apply_mathml, math_hash, safe_mathml, RenderedAssets};

mod pptx;
pub(crate) use pptx::render_pptx_bytes;

mod bundle;
pub(crate) use bundle::render_markdown_bundle_bytes;

mod blog;
pub(crate) use blog::render_blog_publish_package_bytes;

mod google_docs;
pub(crate) use google_docs::render_google_docs_package_bytes;

mod epub;
pub(crate) use epub::render_epub_bytes;

mod html_slides;
pub(crate) use html_slides::render_html_slides_bytes;
