use std::ops::Range;

use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};
use sha2::{Digest, Sha256};

use crate::redaction::{redact, RedactMode};

const TARGET_TOKENS: usize = 400;
const MAX_TOKENS: usize = 600;
const MIN_UNIT_TOKENS: usize = 80;

/// One packable piece: one or more source ranges, concatenated in order.
/// A table row group carries its header range first so the header repeats.
type Piece = Vec<Range<usize>>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Chunk {
    pub heading_path: String,
    pub start_line: u32,
    pub end_line: u32,
    pub text: String,
    pub chunk_hash: String,
}

fn options() -> Options {
    Options::ENABLE_TABLES
}

pub(crate) fn chunk_document(title: &str, source: &str) -> Vec<Chunk> {
    let mut masked = blank(source, &front_matter_range(source).unwrap_or(0..0));
    for span in redact(source, RedactMode::Remove).spans {
        masked = blank(&masked, &span);
    }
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

    let mut units: Vec<(usize, usize, String)> = Vec::new();
    for (i, (start, path)) in boundaries.iter().enumerate() {
        let end = boundaries.get(i + 1).map_or(masked.len(), |b| b.0);
        units.push((*start, end, path.clone()));
    }
    // A unit under 80 tokens merges forward; the receiver keeps its path and
    // the merged range keeps the first unit's start.
    let mut i = 0;
    while i + 1 < units.len() {
        if tokens(&masked[units[i].0..units[i].1]) < MIN_UNIT_TOKENS {
            units[i + 1].0 = units[i].0;
            units.remove(i);
        } else {
            i += 1;
        }
    }

    let mut chunks = Vec::new();
    for (start, end, path) in &units {
        let mut pieces = Vec::new();
        for block in block_ranges(&masked, *start..*end) {
            split_block(&masked, block, &mut pieces);
        }
        pack(&masked, &pieces, path, title, &mut chunks);
    }
    chunks
}

/// Replace everything in `range` with spaces, keeping newlines and byte length.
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
    for (event, range) in Parser::new_ext(text, options()).into_offset_iter() {
        if let Event::Start(Tag::CodeBlock(pulldown_cmark::CodeBlockKind::Fenced(info))) = event {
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
    for (event, range) in Parser::new_ext(text, options()).into_offset_iter() {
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
    for (event, range) in Parser::new_ext(text, options()).into_offset_iter() {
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

fn piece_text<'a>(text: &'a str, piece: &Piece) -> String {
    piece.iter().map(|r| &text[r.clone()]).collect()
}

fn piece_tokens(text: &str, piece: &Piece) -> usize {
    piece.iter().map(|r| tokens(&text[r.clone()])).sum()
}

fn pack(text: &str, pieces: &[Piece], path: &str, title: &str, out: &mut Vec<Chunk>) {
    let mut current: Vec<Range<usize>> = Vec::new();
    let mut total = 0usize;
    for piece in pieces {
        let t = piece_tokens(text, piece);
        if total > 0 && total + t > MAX_TOKENS {
            flush(text, &current, path, title, out);
            current.clear();
            total = 0;
        }
        current.extend(piece.iter().cloned());
        total += t;
        if total >= TARGET_TOKENS {
            flush(text, &current, path, title, out);
            current.clear();
            total = 0;
        }
    }
    if !current.is_empty() {
        flush(text, &current, path, title, out);
    }
}

fn flush(text: &str, ranges: &[Range<usize>], path: &str, title: &str, out: &mut Vec<Chunk>) {
    let Some(first) = ranges.first() else { return };
    let last = ranges.last().expect("non-empty");
    let mut body = String::new();
    for r in ranges {
        let part = &text[r.clone()];
        if !body.is_empty() && !body.ends_with('\n') && !part.starts_with('\n') {
            body.push('\n');
        }
        body.push_str(part);
    }
    let body = body.trim();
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
    out.push(Chunk {
        heading_path: path.to_string(),
        start_line: (text[..first.start].matches('\n').count() + 1) as u32,
        end_line: (text[..last.end].matches('\n').count() + 1) as u32,
        text: indexed,
        chunk_hash,
    });
}

fn split_block(text: &str, range: Range<usize>, out: &mut Vec<Piece>) {
    if tokens(&text[range.clone()]) <= MAX_TOKENS {
        out.push(vec![range]);
        return;
    }
    let slice = &text[range.clone()];
    let body_start = range.start + (slice.len() - slice.trim_start().len());
    let first_line = text[body_start..range.end]
        .lines()
        .next()
        .unwrap_or("")
        .to_string();

    if first_line.trim_start().starts_with('|') {
        table_pieces(text, body_start..range.end, out);
        return;
    }
    let groups = if first_line.trim_start().starts_with("```")
        || first_line.trim_start().starts_with("~~~")
    {
        line_groups(text, body_start..range.end)
    } else if is_list_line(&first_line) {
        item_groups(text, body_start..range.end)
    } else {
        sentence_groups(text, body_start..range.end)
    };
    for group in groups {
        push_bounded(text, group, out);
    }
}

/// Split one range at the 600-token budget, cutting at a character boundary.
fn push_bounded(text: &str, range: Range<usize>, out: &mut Vec<Piece>) {
    let max_bytes = MAX_TOKENS * 3;
    let mut start = range.start;
    while start < range.end {
        let mut end = (start + max_bytes).min(range.end);
        while end < range.end && !text.is_char_boundary(end) {
            end -= 1;
        }
        if end == start {
            end = range.end;
        }
        out.push(vec![start..end]);
        start = end;
    }
}

fn is_list_line(line: &str) -> bool {
    let t = line.trim_start();
    let ordered = |marker: &str| {
        t.split_once(marker).map_or(false, |(n, _)| {
            !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())
        })
    };
    t.starts_with("- ")
        || t.starts_with("* ")
        || t.starts_with("+ ")
        || ordered(". ")
        || ordered(") ")
}

fn line_offsets(text: &str, range: &Range<usize>) -> Vec<(usize, usize)> {
    let mut lines = Vec::new();
    let mut start = range.start;
    for line in text[range.clone()].split_inclusive('\n') {
        let end = start + line.len();
        lines.push((start, end));
        start = end;
    }
    if start < range.end {
        lines.push((start, range.end));
    }
    lines
}

/// Greedily join consecutive ranges up to the token budget.
fn group_contiguous(items: Vec<Range<usize>>) -> Vec<Range<usize>> {
    let mut out: Vec<Range<usize>> = Vec::new();
    let mut total = 0usize;
    for item in items {
        let t = tokens_len(item.len());
        match out.last_mut() {
            Some(last) if last.end == item.start && total + t <= MAX_TOKENS => {
                last.end = item.end;
                total += t;
            }
            _ => {
                out.push(item.clone());
                total = t;
            }
        }
    }
    out
}

fn tokens_len(bytes: usize) -> usize {
    bytes.div_ceil(3)
}

fn line_groups(text: &str, range: Range<usize>) -> Vec<Range<usize>> {
    group_contiguous(
        line_offsets(text, &range)
            .into_iter()
            .map(|(s, e)| s..e)
            .collect(),
    )
}

fn item_groups(text: &str, range: Range<usize>) -> Vec<Range<usize>> {
    let mut items: Vec<Range<usize>> = Vec::new();
    for (start, end) in line_offsets(text, &range) {
        if items.is_empty() || is_list_line(&text[start..end]) {
            items.push(start..end);
        } else if let Some(last) = items.last_mut() {
            last.end = end;
        }
    }
    group_contiguous(items)
}

fn table_pieces(text: &str, range: Range<usize>, out: &mut Vec<Piece>) {
    let lines = line_offsets(text, &range);
    if lines.is_empty() {
        return;
    }
    let header_len = if lines.len() > 1 && is_delimiter_row(&text[lines[1].0..lines[1].1]) {
        2
    } else {
        1
    };
    let header = lines[0].0..lines[header_len - 1].1;
    let rows = &lines[header_len..];
    if rows.is_empty() {
        out.push(vec![header]);
        return;
    }
    let header_tokens = tokens(&text[header.clone()]);
    let mut group_start = rows[0].0;
    let mut group_end = rows[0].1;
    let mut total = header_tokens + tokens(&text[rows[0].0..rows[0].1]);
    for row in &rows[1..] {
        let t = tokens(&text[row.0..row.1]);
        if total + t > MAX_TOKENS {
            out.push(vec![header.clone(), group_start..group_end]);
            group_start = row.0;
            group_end = row.1;
            total = header_tokens + t;
        } else {
            group_end = row.1;
            total += t;
        }
    }
    out.push(vec![header, group_start..group_end]);
}

fn is_delimiter_row(line: &str) -> bool {
    let t = line.trim();
    t.starts_with('|') && t.chars().all(|c| matches!(c, '|' | '-' | ':' | ' ' | '\t'))
}

fn sentence_groups(text: &str, range: Range<usize>) -> Vec<Range<usize>> {
    let slice = &text[range.clone()];
    let chars: Vec<(usize, char)> = slice.char_indices().collect();
    let mut sentences: Vec<Range<usize>> = Vec::new();
    let mut start = 0usize;
    for (i, (offset, ch)) in chars.iter().enumerate() {
        let ascii_end = matches!(ch, '.' | '!' | '?')
            && chars
                .get(i + 1)
                .map_or(true, |(_, next)| next.is_whitespace());
        let cjk_end = matches!(ch, '。' | '！' | '？');
        if ascii_end || cjk_end {
            let end = offset + ch.len_utf8();
            sentences.push(range.start + start..range.start + end);
            start = end;
        }
    }
    if start < slice.len() {
        sentences.push(range.start + start..range.end);
    }
    group_contiguous(sentences)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn joined(chunks: &[Chunk]) -> String {
        chunks.iter().map(|c| c.text.as_str()).collect()
    }

    #[test]
    fn no_headings() {
        let chunks = chunk_document("Doc", "first paragraph\n\nsecond paragraph");
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].heading_path, "");
        assert_eq!(chunks[0].start_line, 1);
    }

    #[test]
    fn deep_nesting() {
        let chunks = chunk_document("Doc", "# A\n\n## B\n\n### C\n\ntext");
        let last = chunks.last().unwrap();
        assert_eq!(last.heading_path, "A > B > C");
    }

    #[test]
    fn hash_inside_fence_is_not_a_heading() {
        let chunks = chunk_document("Doc", "```\n# not a heading\n```\n\nafter");
        assert!(chunks.iter().all(|c| c.heading_path.is_empty()));
    }

    #[test]
    fn redacted_text_absent() {
        let chunks = chunk_document(
            "Doc",
            "before <!-- redact:start --> SECRET <!-- redact:end --> after",
        );
        let text = joined(&chunks);
        assert!(!text.contains("SECRET"));
        assert!(text.contains("before"));
    }

    #[test]
    fn ai_source_fence_absent() {
        let chunks = chunk_document("Doc", "```ai-source\nSECRET\n```\n\nvisible");
        let text = joined(&chunks);
        assert!(!text.contains("SECRET"));
        assert!(text.contains("visible"));
    }

    #[test]
    fn line_numbers_after_front_matter() {
        let chunks = chunk_document("T", "---\ntitle: T\n---\n# H\n\nbody");
        assert!(chunks.iter().all(|c| c.start_line >= 4));
        assert_eq!(chunks[0].heading_path, "H");
    }

    #[test]
    fn splits_one_huge_table() {
        let mut src = String::from("| a | b |\n| --- | --- |\n");
        for i in 0..200 {
            src.push_str(&format!("| row {i} | value {i} |\n"));
        }
        let chunks = chunk_document("Doc", &src);
        assert!(chunks.len() > 1);
        for c in &chunks {
            assert!(
                tokens(&c.text) <= MAX_TOKENS + 40,
                "chunk too big: {}",
                tokens(&c.text)
            );
        }
        assert!(chunks.iter().all(|c| c.text.contains("| --- | --- |")));
    }

    #[test]
    fn splits_cjk_paragraph() {
        let src = "这是一句话。".repeat(300);
        let chunks = chunk_document("Doc", &src);
        assert!(chunks.len() > 1);
        for c in &chunks {
            assert!(tokens(&c.text) <= MAX_TOKENS + 40);
        }
    }

    #[test]
    fn merges_three_tiny_units() {
        let chunks = chunk_document(
            "Doc",
            "# A\n\ntiny one\n\n# B\n\ntiny two\n\n# C\n\ntiny three",
        );
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].heading_path, "C");
        assert_eq!(chunks[0].start_line, 1);
    }

    #[test]
    fn fixture_lines_are_covered_once() {
        let src = "# Title\n\nA paragraph with a sentence. Another sentence!\n\n- item one\n- item two\n  continued\n\n```\ncode line\n```\n\n| h1 | h2 |\n| --- | --- |\n| a | b |\n\n> quote\n";
        let chunks = chunk_document("Doc", src);
        let mut counts: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        for c in &chunks {
            let body = c.text.split_once('\n').map(|x| x.1).unwrap_or("");
            for line in body.lines() {
                if line.trim().is_empty() {
                    continue;
                }
                *counts.entry(line.to_string()).or_default() += 1;
            }
        }
        let mut expected: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        for line in src.lines() {
            if line.trim().is_empty() {
                continue;
            }
            *expected.entry(line.to_string()).or_default() += 1;
        }
        for (line, n) in expected {
            let got = counts.get(&line).copied().unwrap_or(0);
            if line.trim_start().starts_with('|') {
                assert!(got >= n, "table line {line:?} missing");
            } else {
                assert_eq!(got, n, "line {line:?} covered {got} times, want {n}");
            }
        }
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
