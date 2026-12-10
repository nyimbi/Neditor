use std::ops::Range;

use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};
use sha2::{Digest, Sha256};

use crate::redaction::{redact, RedactMode};

const TARGET_TOKENS: usize = 400;
const MAX_TOKENS: usize = 600;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Chunk {
    pub heading_path: String,
    pub start_line: u32,
    pub end_line: u32,
    pub text: String,
    pub chunk_hash: String,
}

pub(crate) fn chunk_document(title: &str, source: &str) -> Vec<Chunk> {
    let mut masked = blank(source, &front_matter_range(source).unwrap_or(0..0));
    for span in redact(source, RedactMode::Remove).spans {
        masked = blank(&masked, &span);
    }
    // Blank fences whose info string is ai-source.
    for range in ai_source_fences(&masked) {
        masked = blank(&masked, &range);
    }

    let headings = heading_positions(&masked);
    let mut boundaries: Vec<(usize, String)> = vec![(0, String::new())];
    let mut stack: Vec<(u32, String)> = Vec::new();
    for h in &headings {
        while let Some((level, _)) = stack.last() {
            if *level >= h.level {
                stack.pop();
            } else {
                break;
            }
        }
        stack.push((h.level, h.title.clone()));
        let path = stack
            .iter()
            .map(|(_, t)| t.as_str())
            .collect::<Vec<_>>()
            .join(" > ");
        boundaries.push((h.start, path));
    }

    let mut chunks = Vec::new();
    for (i, (start, path)) in boundaries.iter().enumerate() {
        let end = boundaries.get(i + 1).map_or(masked.len(), |b| b.0);
        let blocks = block_ranges(&masked, *start..end);
        pack(&masked, &blocks, path, title, &mut chunks);
    }
    chunks
}

fn blank(text: &str, range: &Range<usize>) -> String {
    let start = range.start.min(text.len());
    let end = range.end.min(text.len());
    let mut out = String::with_capacity(text.len());
    out.push_str(&text[..start]);
    for ch in text[start..end].chars() {
        if ch == '\n' {
            out.push('\n');
        } else {
            for _ in 0..ch.len_utf8() {
                out.push(' ');
            }
        }
    }
    out.push_str(&text[end..]);
    out
}

/// Byte range of a leading YAML front matter block, excluding the final newline.
fn front_matter_range(source: &str) -> Option<Range<usize>> {
    let first = source.lines().next()?;
    if first.trim_end() != "---" {
        return None;
    }
    let mut offset = first.len() + 1;
    for line in source.lines().skip(1) {
        let line_end = offset + line.len();
        if line.trim_end() == "---" || line.trim_end() == "..." {
            return Some(0..line_end);
        }
        offset = line_end + 1;
    }
    None
}

fn ai_source_fences(text: &str) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    for (event, range) in Parser::new_ext(text, Options::empty()).into_offset_iter() {
        if let Event::Start(Tag::CodeBlock(kind)) = event {
            let info = match kind {
                pulldown_cmark::CodeBlockKind::Fenced(info) => info.to_string(),
                _ => String::new(),
            };
            if info.split_whitespace().next() == Some("ai-source") {
                out.push(range);
            }
        }
    }
    out
}

struct Heading {
    start: usize,
    level: u32,
    title: String,
}

fn heading_positions(text: &str) -> Vec<Heading> {
    let mut out = Vec::new();
    let mut current: Option<Heading> = None;
    for (event, range) in Parser::new_ext(text, Options::empty()).into_offset_iter() {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                current = Some(Heading {
                    start: range.start,
                    level: level as u32,
                    title: String::new(),
                });
            }
            Event::Text(t) | Event::Code(t) => {
                if let Some(h) = current.as_mut() {
                    h.title.push_str(&t);
                }
            }
            Event::End(TagEnd::Heading(_)) => {
                if let Some(mut h) = current.take() {
                    h.title = h.title.trim().to_string();
                    out.push(h);
                }
            }
            _ => {}
        }
    }
    out
}

fn block_ranges(text: &str, unit: Range<usize>) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    let mut stack: Vec<&'static str> = Vec::new();
    let mut open: Option<usize> = None;
    for (event, range) in Parser::new_ext(text, Options::empty()).into_offset_iter() {
        if range.start < unit.start || range.end > unit.end {
            continue;
        }
        match event {
            Event::Start(tag) => {
                if let Some(name) = block_name(&tag) {
                    if stack.is_empty() {
                        open = Some(range.start);
                    }
                    stack.push(name);
                }
            }
            Event::End(tag) => {
                if let Some(name) = block_end_name(&tag) {
                    if stack.last() == Some(&name) {
                        stack.pop();
                        if stack.is_empty() {
                            if let Some(start) = open.take() {
                                out.push(start..range.end);
                            }
                        }
                    }
                }
            }
            Event::Rule => out.push(range),
            _ => {}
        }
    }
    if let Some(start) = open {
        out.push(start..unit.end);
    }
    out
}

fn block_name(tag: &Tag) -> Option<&'static str> {
    Some(match tag {
        Tag::Paragraph => "p",
        Tag::Heading { .. } => "h",
        Tag::BlockQuote(_) => "bq",
        Tag::CodeBlock(_) => "code",
        Tag::HtmlBlock => "html",
        Tag::List(_) => "list",
        Tag::Item => "item",
        Tag::Table(_) => "table",
        Tag::TableHead => "thead",
        Tag::TableRow => "tr",
        Tag::FootnoteDefinition(_) => "fn",
        _ => return None,
    })
}

fn block_end_name(tag: &TagEnd) -> Option<&'static str> {
    Some(match tag {
        TagEnd::Paragraph => "p",
        TagEnd::Heading(_) => "h",
        TagEnd::BlockQuote(_) => "bq",
        TagEnd::CodeBlock => "code",
        TagEnd::HtmlBlock => "html",
        TagEnd::List(_) => "list",
        TagEnd::Item => "item",
        TagEnd::Table => "table",
        TagEnd::TableHead => "thead",
        TagEnd::TableRow => "tr",
        TagEnd::FootnoteDefinition => "fn",
        _ => return None,
    })
}

fn tokens(text: &str) -> usize {
    text.len().div_ceil(3)
}

fn pack(text: &str, blocks: &[Range<usize>], path: &str, title: &str, out: &mut Vec<Chunk>) {
    let mut chunk_start: Option<usize> = None;
    let mut chunk_end = 0usize;
    let mut total = 0usize;
    for block in blocks {
        let piece = text[block.clone()].trim();
        if piece.is_empty() {
            continue;
        }
        let t = tokens(piece);
        if total > 0 && total + t > MAX_TOKENS {
            flush(text, chunk_start, chunk_end, path, title, out);
            chunk_start = None;
            total = 0;
        }
        if chunk_start.is_none() {
            chunk_start = Some(block.start);
        }
        chunk_end = block.end;
        total += t;
        if total >= TARGET_TOKENS {
            flush(text, chunk_start, chunk_end, path, title, out);
            chunk_start = None;
            total = 0;
        }
    }
    if chunk_start.is_some() {
        flush(text, chunk_start, chunk_end, path, title, out);
    }
}

fn flush(
    text: &str,
    start: Option<usize>,
    end: usize,
    path: &str,
    title: &str,
    out: &mut Vec<Chunk>,
) {
    let Some(start) = start else { return };
    let body = text[start..end].trim();
    if body.is_empty() {
        return;
    }
    let prefix = if path.is_empty() {
        title.to_string()
    } else {
        format!("{title} > {path}")
    };
    let indexed = format!("{prefix}\n{body}");
    let mut hasher = Sha256::new();
    hasher.update(indexed.as_bytes());
    let chunk_hash = format!("{:x}", hasher.finalize());
    let start_line = (text[..start].matches('\n').count() + 1) as u32;
    let end_line = (text[..end].matches('\n').count() + 1) as u32;
    out.push(Chunk {
        heading_path: path.to_string(),
        start_line,
        end_line,
        text: indexed,
        chunk_hash,
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_headings() {
        let chunks = chunk_document("Doc", "first paragraph\n\nsecond paragraph");
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].heading_path, "");
        assert_eq!(chunks[0].start_line, 1);
    }

    #[test]
    fn deep_nesting() {
        let src = "# A\n\n## B\n\n### C\n\ntext";
        let chunks = chunk_document("Doc", src);
        let last = chunks.last().unwrap();
        assert_eq!(last.heading_path, "A > B > C");
    }

    #[test]
    fn hash_inside_fence_is_not_a_heading() {
        let src = "```\n# not a heading\n```\n\nafter";
        let chunks = chunk_document("Doc", src);
        assert!(chunks.iter().all(|c| c.heading_path.is_empty()));
    }

    #[test]
    fn redacted_text_absent() {
        let src = "before <!-- redact:start --> SECRET <!-- redact:end --> after";
        let chunks = chunk_document("Doc", src);
        let joined = chunks.iter().map(|c| c.text.as_str()).collect::<String>();
        assert!(!joined.contains("SECRET"));
        assert!(joined.contains("before"));
    }

    #[test]
    fn ai_source_fence_absent() {
        let src = "```ai-source\nSECRET\n```\n\nvisible";
        let chunks = chunk_document("Doc", src);
        let joined = chunks.iter().map(|c| c.text.as_str()).collect::<String>();
        assert!(!joined.contains("SECRET"));
        assert!(joined.contains("visible"));
    }

    #[test]
    fn line_numbers_after_front_matter() {
        let src = "---\ntitle: T\n---\n# H\n\nbody";
        let chunks = chunk_document("T", src);
        // front matter is not chunked; heading is line 4
        assert!(chunks.iter().all(|c| c.start_line >= 4));
        assert_eq!(chunks[0].heading_path, "H");
    }

    #[test]
    fn packs_to_target() {
        let long = vec!["word ".repeat(100); 10].join("\n\n");
        let chunks = chunk_document("Doc", &long);
        assert!(chunks.len() > 1);
        for c in &chunks {
            assert!(c.text.len() <= MAX_TOKENS * 3 + 64);
        }
    }
}
