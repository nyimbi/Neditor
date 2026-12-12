//! Document fields: `{{date}}`, `{{version}}`, `{{author}}`, `{{title}}` and
//! the header/footer page counters.

use serde_json::Value;

use crate::diagnostics::{diag, DocumentDiagnostic};

/// The field names filled from front matter.
const FIELDS: &[&str] = &["date", "version", "author", "title"];

fn metadata_string(metadata: &Value, key: &str) -> Option<String> {
    metadata
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

/// Blank inline code, keeping byte positions.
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

/// Replace document fields outside code. `export_date` is `YYYY-MM-DD` and
/// backs `{{date}}` when front matter has none. `{{page}}` and `{{pages}}` are
/// only valid in a header or footer, so `in_running_element` says whether this
/// text is one; elsewhere they emit a diagnostic.
pub(crate) fn expand_fields(
    markdown: &str,
    metadata: &Value,
    export_date: &str,
    in_running_element: bool,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> String {
    let mut out = String::with_capacity(markdown.len());
    let mut fence: Option<String> = None;
    for line in markdown.split_inclusive('\n') {
        let (content, newline) = match line.strip_suffix('\n') {
            Some(content) => (content, "\n"),
            None => (line, ""),
        };
        let trimmed = content.trim_start();
        if let Some(marker) = &fence {
            out.push_str(content);
            out.push_str(newline);
            if trimmed.starts_with(marker.as_str()) {
                fence = None;
            }
            continue;
        }
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fence = Some(trimmed.chars().take(3).collect());
            out.push_str(content);
            out.push_str(newline);
            continue;
        }
        out.push_str(&expand_line(
            content,
            metadata,
            export_date,
            in_running_element,
            diagnostics,
        ));
        out.push_str(newline);
    }
    out
}

fn expand_line(
    line: &str,
    metadata: &Value,
    export_date: &str,
    in_running_element: bool,
    diagnostics: &mut Vec<DocumentDiagnostic>,
) -> String {
    let masked = mask_inline_code(line);
    let mut out = String::with_capacity(line.len());
    let mut index = 0usize;
    while let Some(start) = masked[index..].find("{{") {
        let start = index + start;
        let after = &masked[start + 2..];
        let Some(end) = after.find("}}") else {
            break;
        };
        let name = after[..end].trim();
        out.push_str(&line[index..start]);
        let replacement = if FIELDS.contains(&name) {
            let value = if name == "date" {
                metadata_string(metadata, "date").unwrap_or_else(|| export_date.to_string())
            } else {
                metadata_string(metadata, name).unwrap_or_default()
            };
            if value.is_empty() {
                diagnostics.push(field_diagnostic(name));
                line[start..start + end + 4].to_string()
            } else {
                value
            }
        } else if name == "page" || name == "pages" {
            if in_running_element {
                line[start..start + end + 4].to_string()
            } else {
                diagnostics.push(diag(
                    "warning",
                    format!("The {{{{name}}}} field is only valid in the header or footer."),
                    None,
                    None,
                    Some("Move it to layout.header or layout.footer."),
                ));
                line[start..start + end + 4].to_string()
            }
        } else {
            line[start..start + end + 4].to_string()
        };
        out.push_str(&replacement);
        index = start + end + 4;
    }
    out.push_str(&line[index..]);
    out
}

fn field_diagnostic(name: &str) -> DocumentDiagnostic {
    let mut diagnostic = diag(
        "warning",
        format!("Field has no value: {name}"),
        None,
        None,
        Some("Add the value to the front matter."),
    );
    diagnostic.fix = Some(crate::diagnostics_types::DiagnosticFix {
        id: "addFrontMatter".to_string(),
        args: serde_json::json!({ "key": name }),
    });
    diagnostic
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn expand(text: &str, metadata: Value, in_running: bool) -> (String, Vec<DocumentDiagnostic>) {
        let mut diagnostics = Vec::new();
        let out = expand_fields(text, &metadata, "2026-12-11", in_running, &mut diagnostics);
        (out, diagnostics)
    }

    #[test]
    fn fields_fill_from_front_matter() {
        let (out, diagnostics) = expand(
            "# {{title}}\n\nBy {{author}}, version {{version}}, {{date}}.",
            json!({ "title": "Report", "author": "Ada", "version": "2.0.0", "date": "2026-05-01" }),
            false,
        );
        assert_eq!(out, "# Report\n\nBy Ada, version 2.0.0, 2026-05-01.");
        assert!(diagnostics.is_empty());
    }

    #[test]
    fn the_date_falls_back_to_the_export_date() {
        let (out, _) = expand("{{date}}", json!({}), false);
        assert_eq!(out, "2026-12-11");
    }

    #[test]
    fn code_is_untouched() {
        let (out, diagnostics) = expand(
            "`{{title}}` and\n```\n{{author}}\n```\nand {{title}}",
            json!({ "title": "T", "author": "A" }),
            false,
        );
        assert!(out.contains("`{{title}}`"));
        assert!(out.contains("```\n{{author}}\n```"));
        assert!(out.ends_with("and T"));
        assert!(diagnostics.is_empty());
    }

    #[test]
    fn a_missing_author_is_diagnosed_with_a_fix() {
        let (out, diagnostics) = expand("By {{author}}.", json!({}), false);
        assert_eq!(out, "By {{author}}.");
        assert_eq!(diagnostics.len(), 1);
        assert_eq!(diagnostics[0].message, "Field has no value: author");
        assert_eq!(
            diagnostics[0].fix.as_ref().map(|fix| fix.id.as_str()),
            Some("addFrontMatter")
        );
    }

    #[test]
    fn page_fields_are_allowed_only_in_running_elements() {
        let (_out, body) = expand("Page {{page}} of {{pages}}", json!({}), false);
        assert_eq!(body.len(), 2);
        let (out, running) = expand("Page {{page}} of {{pages}}", json!({}), true);
        assert_eq!(out, "Page {{page}} of {{pages}}");
        assert!(running.is_empty());
    }

    #[test]
    fn unknown_names_are_left_alone() {
        let (out, diagnostics) = expand("{{client}} {{=margin + 1}}", json!({}), false);
        assert_eq!(out, "{{client}} {{=margin + 1}}");
        assert!(diagnostics.is_empty());
    }
}
