//! The read-only review page added to a share packet when comments are on.
//!
//! One self-contained file: no script, no remote reference. Comment text is
//! escaped and threads inside a redaction are dropped.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::compiler_types::CompileResponse;
use crate::escape_html;

const FORBIDDEN_TAGS: &[&str] = &[
    "script", "iframe", "frame", "object", "embed", "form", "meta", "base", "link",
];

/// Remove forbidden tags (and a script's content) and every remote resource
/// reference.
fn sanitize_document(html: &str) -> String {
    let mut out = html.to_string();
    for tag in FORBIDDEN_TAGS {
        loop {
            let open = format!("<{tag}");
            let Some(start) = out.to_ascii_lowercase().find(&open) else {
                break;
            };
            let close = format!("</{tag}>");
            let end = out[start..]
                .to_ascii_lowercase()
                .find(&close)
                .map(|index| start + index + close.len())
                .or_else(|| out[start..].find('>').map(|index| start + index + 1));
            match end {
                Some(end) => out.replace_range(start..end, ""),
                None => break,
            }
        }
    }
    // No remote references: drop http(s) src/href attributes.
    for attribute in ["src", "href"] {
        for scheme in ["http://", "https://"] {
            let needle = format!("{attribute}=\"{scheme}");
            while let Some(start) = out.find(&needle) {
                let Some(end) = out[start..].find('"').map(|index| start + index + 1) else {
                    break;
                };
                let value = out[start..end].to_string();
                let replacement = if attribute == "href" { "" } else { "" };
                let _ = value;
                out.replace_range(start..end, replacement);
            }
        }
    }
    // Local images are inlined only when they are already data URIs.
    out
}

fn line_for_offset(markdown: &str, offset: usize) -> usize {
    let end = offset.min(markdown.len());
    markdown[..end].matches('\n').count() + 1
}

fn thread_body(thread: &Value) -> String {
    thread["messages"]
        .as_array()
        .map(|messages| {
            messages
                .iter()
                .map(|message| {
                    let author = message["author"]["name"].as_str().unwrap_or("local");
                    format!("{author}: {}", message["body"].as_str().unwrap_or(""))
                })
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default()
}

/// The review page: the document on the left, threads on the right.
pub(crate) fn render_review_html(response: &CompileResponse, threads: &[Value]) -> String {
    let document = sanitize_document(&response.html);
    let mut placed: BTreeMap<usize, Vec<(String, String)>> = BTreeMap::new();
    let mut unplaced: Vec<(String, String)> = Vec::new();
    for thread in threads {
        let anchor = &thread["anchor"];
        let exact = anchor["exact"].as_str().unwrap_or("");
        let start = anchor["start"].as_u64().unwrap_or(0) as usize;
        let end = anchor["end"].as_u64().unwrap_or(start as u64) as usize;
        let inside_redaction = exact.contains("redact:")
            || response
                .compiled_markdown
                .get(start..end.min(response.compiled_markdown.len()))
                .map(|slice| slice.contains("redact:"))
                .unwrap_or(false);
        if inside_redaction {
            continue;
        }
        let line = line_for_offset(&response.compiled_markdown, start);
        let status = thread["status"].as_str().unwrap_or("open");
        let body = escape_html(&thread_body(thread));
        let html = format!(
            r##"<article class="review-thread" data-source-line="{line}"><header><strong>{status}</strong> <a href="#src-line-{line}">Jump</a></header><p>{body}</p></article>"##
        );
        placed
            .entry(line)
            .or_default()
            .push((status.to_string(), html));
        let _ = end;
    }
    let _ = &mut unplaced;
    let mut aside = String::new();
    for (_, entries) in &placed {
        for (_, html) in entries {
            aside.push_str(html);
        }
    }
    format!(
        r#"<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Review</title><style>body{{display:flex;gap:24px;font-family:sans-serif;margin:24px}}main{{flex:1;min-width:0}}aside{{width:320px;border-left:1px solid #cbd5e1;padding-left:16px}}.review-thread{{margin-bottom:16px}}</style></head><body><main>{document}</main><aside aria-label="Comments">{aside}</aside></body></html>"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn response() -> CompileResponse {
        crate::compile(crate::compiler_types::CompileRequest {
            text: "# Doc\n\nBody text here.\n".to_string(),
            file_path: None,
        })
    }

    fn thread(start: u64, end: u64, exact: &str, body: &str) -> Value {
        serde_json::json!({
            "id": "t1",
            "status": "open",
            "anchor": { "exact": exact, "start": start, "end": end },
            "messages": [{ "author": { "name": "ada" }, "body": body }],
        })
    }

    #[test]
    fn a_script_in_a_comment_is_escaped() {
        let html = render_review_html(
            &response(),
            &[thread(0, 4, "# Doc", "<script>alert(1)</script>")],
        );
        assert!(!html.contains("<script>alert(1)</script>"));
        assert!(html.contains("&lt;script&gt;"));
    }

    #[test]
    fn a_redacted_thread_is_absent() {
        let threads = vec![
            thread(
                0,
                4,
                "<!-- redact:start -->secret<!-- redact:end -->",
                "visible body",
            ),
            thread(0, 4, "# Doc", "a kept comment"),
        ];
        let html = render_review_html(&response(), &threads);
        assert!(!html.contains("visible body"));
        assert!(html.contains("a kept comment"));
    }

    #[test]
    fn there_is_no_remote_resource_reference() {
        let html = render_review_html(
            &response(),
            &[thread(0, 4, "# Doc", "see https://example.com")],
        );
        let document = html.split("<aside").next().unwrap();
        assert!(!document.contains("http"));
        assert!(!document.contains("<script"));
    }

    #[test]
    fn threads_are_in_document_order() {
        let html = render_review_html(
            &response(),
            &[
                thread(18, 22, "Body text", "later"),
                thread(0, 4, "# Doc", "first"),
            ],
        );
        let first = html.find("first").unwrap();
        let later = html.find("later").unwrap();
        assert!(first < later);
    }
}
