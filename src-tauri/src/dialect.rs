//! Markdown dialect selection: which parser options and compiler passes run.

use pulldown_cmark::Options;
use serde_json::Value;

use crate::diagnostics::{diag, DocumentDiagnostic};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Dialect {
    CommonMark,
    Gfm,
    Neditor,
}

fn gfm_options() -> Options {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_GFM);
    options
}

impl Dialect {
    /// `dialect: commonmark | gfm | neditor`; absent means neditor.
    pub(crate) fn from_metadata(
        metadata: &Value,
        diagnostics: &mut Vec<DocumentDiagnostic>,
    ) -> Dialect {
        let Some(value) = metadata.get("dialect") else {
            return Dialect::Neditor;
        };
        match value.as_str() {
            Some("commonmark") => Dialect::CommonMark,
            Some("gfm") => Dialect::Gfm,
            Some("neditor") => Dialect::Neditor,
            _ => {
                diagnostics.push(diag(
                    "warning",
                    format!("Unknown Markdown dialect: {value}."),
                    None,
                    None,
                    Some("Use commonmark, gfm or neditor."),
                ));
                Dialect::Neditor
            }
        }
    }

    pub(crate) fn parser_options(self) -> Options {
        match self {
            Dialect::CommonMark => Options::empty(),
            Dialect::Gfm => gfm_options(),
            Dialect::Neditor => {
                let mut options = gfm_options();
                options.insert(Options::ENABLE_HEADING_ATTRIBUTES);
                options.insert(Options::ENABLE_MATH);
                options.insert(Options::ENABLE_DEFINITION_LIST);
                options.insert(Options::ENABLE_WIKILINKS);
                options
            }
        }
    }

    /// Whether NEditor's compiler passes run.
    pub(crate) fn neditor_passes(self) -> bool {
        self == Dialect::Neditor
    }

    /// Whether bare URLs become autolinks.
    pub(crate) fn autolinks(self) -> bool {
        self != Dialect::CommonMark
    }
}
