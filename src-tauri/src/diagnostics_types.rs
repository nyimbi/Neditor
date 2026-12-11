use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub(crate) struct DocumentDiagnostic {
    pub(crate) severity: String,
    pub(crate) message: String,
    pub(crate) source_file: Option<String>,
    pub(crate) line: Option<usize>,
    pub(crate) column: Option<usize>,
    pub(crate) end_line: Option<usize>,
    pub(crate) end_column: Option<usize>,
    pub(crate) suggestion: Option<String>,
    pub(crate) related: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) fix: Option<DiagnosticFix>,
}

/// A machine-applicable fix: an id the frontend knows and its arguments.
#[derive(Debug, Serialize, Deserialize, Clone)]
pub(crate) struct DiagnosticFix {
    pub(crate) id: String,
    pub(crate) args: Value,
}
