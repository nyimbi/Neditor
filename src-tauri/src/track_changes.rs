use serde::{Deserialize, Serialize};

const SUGGEST_DELETE_OPEN: &str = "<!--suggest-delete:";
const SUGGEST_INSERT_OPEN: &str = "<!--suggest-insert:";
const SUGGEST_CLOSE: &str = "-->";
const END_DELETE: &str = "<!--/suggest-delete-->";
const END_INSERT: &str = "<!--/suggest-insert-->";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Suggestion {
    pub id: String,
    pub kind: String, // "delete" | "insert"
    pub text: String,
    pub author: String,
    pub at: Option<String>,
    pub line: usize,
}

fn generate_suggestion_id() -> Result<String, String> {
    let mut bytes = [0u8; 6];
    getrandom::getrandom(&mut bytes)
        .map_err(|e| format!("Failed to generate suggestion ID: {e}"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

#[tauri::command]
pub(crate) fn create_delete_suggestion(
    text_to_delete: String,
    author: String,
    at: String,
) -> Result<String, String> {
    refuse_nested(&text_to_delete)?;
    let id = generate_suggestion_id()?;
    Ok(format!(
        "{SUGGEST_DELETE_OPEN}{id} author:{author} at:{at}{SUGGEST_CLOSE}{text_to_delete}{END_DELETE}"
    ))
}

fn refuse_nested(text: &str) -> Result<(), String> {
    if text.contains(END_DELETE) || text.contains(END_INSERT) {
        return Err("suggestion.nested".to_string());
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn create_insert_suggestion(
    text_to_insert: String,
    author: String,
    at: String,
) -> Result<String, String> {
    refuse_nested(&text_to_insert)?;
    let id = generate_suggestion_id()?;
    Ok(format!(
        "{SUGGEST_INSERT_OPEN}{id} author:{author} at:{at}{SUGGEST_CLOSE}{text_to_insert}{END_INSERT}"
    ))
}

#[tauri::command]
pub(crate) fn accept_suggestion(document: String, suggestion_id: String) -> Result<String, String> {
    let result = process_suggestion(&document, &suggestion_id, true);
    Ok(result)
}

#[tauri::command]
pub(crate) fn reject_suggestion(document: String, suggestion_id: String) -> Result<String, String> {
    let result = process_suggestion(&document, &suggestion_id, false);
    Ok(result)
}

fn process_suggestion(doc: &str, id: &str, accept: bool) -> String {
    let mut result = doc.to_string();

    // Anchor with trailing space so id "abc" doesn't match "abcdef"
    let delete_marker = format!("{SUGGEST_DELETE_OPEN}{id} ");
    if let Some(start) = result.find(&delete_marker) {
        if let Some(close_pos) = result[start..].find(SUGGEST_CLOSE) {
            let content_start = start + close_pos + SUGGEST_CLOSE.len();
            if let Some(end_pos) = result[content_start..].find(END_DELETE) {
                let content = result[content_start..content_start + end_pos].to_string();
                let full_end = content_start + end_pos + END_DELETE.len();
                if accept {
                    // Accepting the deletion removes the text.
                    result.replace_range(start..full_end, "");
                } else {
                    // Rejecting the deletion keeps it.
                    result.replace_range(start..full_end, &content);
                }
                return result;
            }
        }
    }

    // Handle insert suggestions
    let insert_marker = format!("{SUGGEST_INSERT_OPEN}{id} ");
    if let Some(start) = result.find(&insert_marker) {
        if let Some(close_pos) = result[start..].find(SUGGEST_CLOSE) {
            let content_start = start + close_pos + SUGGEST_CLOSE.len();
            if let Some(end_pos) = result[content_start..].find(END_INSERT) {
                let content = result[content_start..content_start + end_pos].to_string();
                let full_end = content_start + end_pos + END_INSERT.len();
                if accept {
                    // Keep the inserted text
                    result.replace_range(start..full_end, &content);
                } else {
                    // Remove the inserted text
                    result.replace_range(start..full_end, "");
                }
                return result;
            }
        }
    }

    result
}

#[tauri::command]
pub(crate) fn accept_all_suggestions(document: String) -> String {
    let mut result = document;
    // Accept all delete suggestions (remove the text)
    result = accept_all_of_kind(
        result,
        SUGGEST_DELETE_OPEN,
        SUGGEST_CLOSE,
        END_DELETE,
        false,
    );
    // Accept all insert suggestions (keep text)
    result = accept_all_of_kind(result, SUGGEST_INSERT_OPEN, SUGGEST_CLOSE, END_INSERT, true);
    result
}

#[tauri::command]
pub(crate) fn reject_all_suggestions(document: String) -> String {
    let mut result = document;
    // Reject all delete suggestions (keep the text)
    result = accept_all_of_kind(result, SUGGEST_DELETE_OPEN, SUGGEST_CLOSE, END_DELETE, true);
    // Reject all insert suggestions (remove text)
    result = accept_all_of_kind(
        result,
        SUGGEST_INSERT_OPEN,
        SUGGEST_CLOSE,
        END_INSERT,
        false,
    );
    result
}

fn accept_all_of_kind(mut doc: String, open: &str, close: &str, end: &str, accept: bool) -> String {
    loop {
        let Some(start) = doc.find(open) else { break };
        let Some(close_pos) = doc[start..].find(close) else {
            break;
        };
        let content_start = start + close_pos + close.len();
        let Some(end_pos) = doc[content_start..].find(end) else {
            break;
        };
        let content = doc[content_start..content_start + end_pos].to_string();
        let full_end = content_start + end_pos + end.len();
        if accept {
            doc.replace_range(start..full_end, &content);
        } else {
            doc.replace_range(start..full_end, "");
        }
    }
    doc
}

#[tauri::command]
pub(crate) fn list_suggestions(document: String) -> Vec<Suggestion> {
    let mut suggestions = Vec::new();

    parse_suggestions_of_kind(
        &document,
        SUGGEST_DELETE_OPEN,
        SUGGEST_CLOSE,
        END_DELETE,
        "delete",
        &mut suggestions,
    );
    parse_suggestions_of_kind(
        &document,
        SUGGEST_INSERT_OPEN,
        SUGGEST_CLOSE,
        END_INSERT,
        "insert",
        &mut suggestions,
    );

    suggestions.sort_by_key(|s| s.line);
    suggestions
}

fn parse_suggestions_of_kind(
    doc: &str,
    open: &str,
    close: &str,
    end: &str,
    kind: &str,
    out: &mut Vec<Suggestion>,
) {
    let mut search = 0usize;
    loop {
        let Some(rel_start) = doc[search..].find(open) else {
            break;
        };
        let start = search + rel_start;
        let Some(rel_close) = doc[start..].find(close) else {
            break;
        };
        let meta_raw = &doc[start + open.len()..start + rel_close];
        // Require at least one space after the id to prevent prefix collisions
        if !meta_raw.contains(' ') {
            search = start + 1;
            continue;
        }
        let meta = meta_raw;
        let content_start = start + rel_close + close.len();
        let Some(rel_end) = doc[content_start..].find(end) else {
            break;
        };

        // Parse id, author and at from meta: "id123 author:Name at:2026-05-01"
        let (id, rest) = meta.split_once(' ').unwrap_or((meta, ""));
        let id = id.trim().to_string();
        let rest = rest.strip_prefix("author:").unwrap_or("unknown");
        let (author, at) = match rest.find(" at:") {
            Some(position) => (
                rest[..position].to_string(),
                Some(rest[position + 4..].trim().to_string()).filter(|value| !value.is_empty()),
            ),
            None => (rest.to_string(), None),
        };
        let text = doc[content_start..content_start + rel_end].to_string();

        // Calculate line number
        let line = doc[..start].chars().filter(|&c| c == '\n').count() + 1;

        out.push(Suggestion {
            id,
            kind: kind.to_string(),
            text,
            author,
            at,
            line,
        });
        search = content_start + rel_end + end.len();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Fixture {
        rows: Vec<Row>,
    }

    #[derive(serde::Deserialize)]
    struct Row {
        name: String,
        doc: String,
        ids: serde_json::Value,
        accept: bool,
        parsed: Vec<FixtureParsed>,
        resolved: String,
    }

    #[derive(serde::Deserialize)]
    struct FixtureParsed {
        id: String,
        kind: String,
        author: String,
        at: Option<String>,
        text: String,
        line: usize,
    }

    #[test]
    fn suggestions_match_the_shared_fixture() {
        let fixture: Fixture =
            serde_json::from_str(include_str!("../../tests/fixtures/review/suggestions.json"))
                .expect("suggestions fixture");
        assert!(!fixture.rows.is_empty());
        for row in fixture.rows {
            let parsed = list_suggestions(row.doc.clone());
            let expected: Vec<_> = row
                .parsed
                .iter()
                .map(|p| (&p.id, &p.kind, &p.author, &p.at, &p.text, p.line))
                .collect();
            let actual: Vec<_> = parsed
                .iter()
                .map(|s| (&s.id, &s.kind, &s.author, &s.at, &s.text, s.line))
                .collect();
            assert_eq!(actual, expected, "{}", row.name);

            let resolved = if row.ids == serde_json::json!("all") {
                if row.accept {
                    accept_all_suggestions(row.doc.clone())
                } else {
                    reject_all_suggestions(row.doc.clone())
                }
            } else {
                let mut doc = row.doc.clone();
                for id in row.ids.as_array().expect("ids") {
                    doc = process_suggestion(&doc, id.as_str().expect("id"), row.accept);
                }
                doc
            };
            assert_eq!(resolved, row.resolved, "{}", row.name);
        }
    }
}

/// Rewrite suggestion markers as tracked-change text: deleted text as
/// `~~text~~` and inserted text as `[+text+]`.
pub(crate) fn redline_suggestions(document: String) -> String {
    let mut result = document;
    for (open, end, wrap) in [
        (SUGGEST_DELETE_OPEN, END_DELETE, "delete"),
        (SUGGEST_INSERT_OPEN, END_INSERT, "insert"),
    ] {
        loop {
            let Some(start) = result.find(open) else {
                break;
            };
            let Some(close) = result[start..].find(SUGGEST_CLOSE) else {
                break;
            };
            let content_start = start + close + SUGGEST_CLOSE.len();
            let Some(content_end) = result[content_start..].find(end) else {
                break;
            };
            let content = result[content_start..content_start + content_end].to_string();
            let full_end = content_start + content_end + end.len();
            let replacement = if wrap == "delete" {
                format!("~~{content}~~")
            } else {
                format!("[+{content}+]")
            };
            result.replace_range(start..full_end, &replacement);
        }
    }
    result
}
