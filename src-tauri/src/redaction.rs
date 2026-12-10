use std::ops::Range;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RedactMode {
    Remove,
    Mask,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Redaction {
    pub text: String,
    /// Byte ranges in the input, markers included.
    pub spans: Vec<Range<usize>>,
    /// `line_origin[i]` is the 0-based input line of output line `i`.
    pub line_origin: Vec<usize>,
}

const MASK: &str = "[redacted]";

fn find_spans(text: &str) -> Vec<Range<usize>> {
    let mut spans = Vec::new();
    let mut depth = 0usize;
    let mut open_from: Option<usize> = None;
    let mut cursor = 0usize;
    while cursor < text.len() {
        let Some(start) = text[cursor..].find("<!--").map(|index| cursor + index) else {
            break;
        };
        let content_start = start + 4;
        let Some(close) = text[content_start..]
            .find("-->")
            .map(|index| content_start + index)
        else {
            break;
        };
        let content = text[content_start..close].trim();
        let marker_end = close + 3;
        if content == "redact:start" {
            if depth == 0 {
                open_from = Some(start);
            }
            depth += 1;
        } else if content == "redact:end" {
            if depth > 0 {
                depth -= 1;
                if depth == 0 {
                    spans.push(open_from.expect("open span")..marker_end);
                    open_from = None;
                }
            } else {
                spans.push(start..marker_end);
            }
        }
        cursor = marker_end;
    }
    if depth > 0 {
        if let Some(from) = open_from {
            spans.push(from..text.len());
        }
    }
    spans
}

fn is_whitespace_only(text: &str) -> bool {
    text.chars().all(|ch| ch == ' ' || ch == '\t' || ch == '\r')
}

fn line_start(text: &str, offset: usize) -> usize {
    text[..offset].rfind('\n').map_or(0, |index| index + 1)
}

fn line_end(text: &str, offset: usize) -> usize {
    text[offset..]
        .find('\n')
        .map_or(text.len(), |index| offset + index)
}

fn deletion_ranges(text: &str, spans: &[Range<usize>]) -> Vec<Range<usize>> {
    let mut ranges: Vec<Range<usize>> = spans
        .iter()
        .map(|span| {
            let start_line = line_start(text, span.start);
            let end_line_end = line_end(text, span.end);
            let prefix = &text[start_line..span.start];
            let suffix = &text[span.end..end_line_end];
            if is_whitespace_only(prefix) && is_whitespace_only(suffix) {
                let end = if end_line_end < text.len() {
                    end_line_end + 1
                } else {
                    end_line_end
                };
                start_line..end
            } else {
                span.clone()
            }
        })
        .collect();
    ranges.sort_by_key(|range| range.start);
    let mut merged: Vec<Range<usize>> = Vec::new();
    for range in ranges {
        match merged.last_mut() {
            Some(last) if range.start <= last.end => {
                last.end = last.end.max(range.end);
            }
            _ => merged.push(range),
        }
    }
    merged
}

/// Redact `text` per the S01 rules. See the TypeScript twin in
/// `src/lib/redaction.ts`; both are driven by the shared cases fixture.
pub(crate) fn redact(text: &str, mode: RedactMode) -> Redaction {
    let spans = find_spans(text);
    if spans.is_empty() {
        let lines = if text.is_empty() {
            0
        } else {
            text.matches('\n').count() + usize::from(!text.ends_with('\n'))
        };
        return Redaction {
            text: text.to_string(),
            spans,
            line_origin: (0..lines).collect(),
        };
    }
    // Build the output while tracking, per output byte, the input byte it
    // came from (inserted mask text maps to its span start).
    let mut output = String::new();
    let mut output_map: Vec<usize> = Vec::new();
    let mut push_range = |from: usize, to: usize, output: &mut String, map: &mut Vec<usize>| {
        output.push_str(&text[from..to]);
        map.extend(from..to);
    };
    match mode {
        RedactMode::Mask => {
            let mut cursor = 0usize;
            for span in &spans {
                push_range(cursor, span.start, &mut output, &mut output_map);
                output.push_str(MASK);
                output_map.extend(std::iter::repeat(span.start).take(MASK.len()));
                cursor = span.end;
            }
            push_range(cursor, text.len(), &mut output, &mut output_map);
        }
        RedactMode::Remove => {
            let ranges = deletion_ranges(text, &spans);
            let mut cursor = 0usize;
            for range in &ranges {
                push_range(cursor, range.start, &mut output, &mut output_map);
                cursor = range.end;
            }
            push_range(cursor, text.len(), &mut output, &mut output_map);
        }
    }
    let line_origin = compute_line_origin(text, &output, &output_map);
    Redaction {
        text: output,
        spans,
        line_origin,
    }
}

fn compute_line_origin(input: &str, output: &str, output_map: &[usize]) -> Vec<usize> {
    if output.is_empty() {
        return Vec::new();
    }
    let mut origins = Vec::new();
    let mut line_start = 0usize;
    for (index, ch) in output.char_indices() {
        if ch == '\n' {
            origins.push(input[..output_map[line_start]].matches('\n').count());
            line_start = index + ch.len_utf8();
        }
    }
    if line_start < output.len() {
        origins.push(input[..output_map[line_start]].matches('\n').count());
    }
    origins
}

#[cfg(test)]
mod tests {
    use super::*;

    const CASES: &str = include_str!("../../tests/fixtures/redaction/cases.json");

    #[derive(serde::Deserialize)]
    struct Case {
        name: String,
        input: String,
        remove: String,
        mask: String,
    }

    #[test]
    fn shared_cases_match() {
        let cases: Vec<Case> = serde_json::from_str(CASES).expect("cases parse");
        assert!(!cases.is_empty());
        for case in &cases {
            assert_eq!(
                redact(&case.input, RedactMode::Remove).text,
                case.remove,
                "remove: {}",
                case.name
            );
            assert_eq!(
                redact(&case.input, RedactMode::Mask).text,
                case.mask,
                "mask: {}",
                case.name
            );
        }
    }

    #[test]
    fn spans_are_byte_ranges_including_markers() {
        let input = "café <!-- redact:start -->秘密<!-- redact:end --> fin";
        let result = redact(input, RedactMode::Mask);
        assert_eq!(result.spans.len(), 1);
        let span = &result.spans[0];
        assert_eq!(
            &input[span.clone()],
            "<!-- redact:start -->秘密<!-- redact:end -->"
        );
        // Byte offsets, not char counts: the span starts after "café " (6 bytes).
        assert_eq!(span.start, 6);
    }

    #[test]
    fn line_origin_maps_output_lines_to_input_lines() {
        let input = "Before\n<!-- redact:start -->\nsecret line\n<!-- redact:end -->\nAfter\n";
        let removed = redact(input, RedactMode::Remove);
        assert_eq!(removed.text, "Before\nAfter\n");
        assert_eq!(removed.line_origin, vec![0, 4]);
        let masked = redact(input, RedactMode::Mask);
        assert_eq!(masked.text, "Before\n[redacted]\nAfter\n");
        assert_eq!(masked.line_origin, vec![0, 1, 4]);
    }
}
