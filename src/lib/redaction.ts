export type RedactMode = "remove" | "mask";

export interface RedactionSpan {
  from: number;
  to: number;
}

export interface RedactionResult {
  text: string;
  spans: RedactionSpan[];
}

const MASK = "[redacted]";

/**
 * Find redact spans (markers included, UTF-16 offsets). Markers nest by
 * counting; an unmatched start runs to end of text (fail closed); an
 * unmatched end is a span on its own. Markers inside code fences count too.
 */
function findSpans(text: string): RedactionSpan[] {
  const spans: RedactionSpan[] = [];
  let depth = 0;
  let openFrom = -1;
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf("<!--", cursor);
    if (start < 0) break;
    const contentStart = start + 4;
    const close = text.indexOf("-->", contentStart);
    if (close < 0) break;
    const content = text.slice(contentStart, close).trim();
    const markerEnd = close + 3;
    if (content === "redact:start") {
      if (depth === 0) openFrom = start;
      depth += 1;
    } else if (content === "redact:end") {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0) {
          spans.push({ from: openFrom, to: markerEnd });
          openFrom = -1;
        }
      } else {
        spans.push({ from: start, to: markerEnd });
      }
    }
    cursor = markerEnd;
  }
  if (depth > 0 && openFrom >= 0) {
    spans.push({ from: openFrom, to: text.length });
  }
  return spans;
}

function isWhitespaceOnly(text: string): boolean {
  return /^[ \t\r]*$/.test(text);
}

function lineStart(text: string, offset: number): number {
  return text.lastIndexOf("\n", offset - 1) + 1;
}

function lineEnd(text: string, offset: number): number {
  const newline = text.indexOf("\n", offset);
  return newline < 0 ? text.length : newline;
}

/**
 * Deletion ranges for remove mode. When the parts of a span's first and
 * last lines outside the span are both whitespace-only, the whole lines go
 * too, so a redacted table row leaves the table intact.
 */
function deletionRanges(text: string, spans: RedactionSpan[]): RedactionSpan[] {
  const ranges = spans.map((span) => {
    const startLine = lineStart(text, span.from);
    const endLineEnd = lineEnd(text, span.to);
    const prefix = text.slice(startLine, span.from);
    const suffix = text.slice(span.to, endLineEnd);
    if (isWhitespaceOnly(prefix) && isWhitespaceOnly(suffix)) {
      const end = endLineEnd < text.length ? endLineEnd + 1 : endLineEnd;
      return { from: startLine, to: end };
    }
    return span;
  });
  ranges.sort((a, b) => a.from - b.from);
  const merged: RedactionSpan[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.from <= last.to) {
      last.to = Math.max(last.to, range.to);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

export function redact(text: string, mode: RedactMode): RedactionResult {
  const spans = findSpans(text);
  if (spans.length === 0) return { text, spans };
  if (mode === "mask") {
    let result = "";
    let cursor = 0;
    for (const span of spans) {
      result += text.slice(cursor, span.from) + MASK;
      cursor = span.to;
    }
    result += text.slice(cursor);
    return { text: result, spans };
  }
  const ranges = deletionRanges(text, spans);
  let result = "";
  let cursor = 0;
  for (const range of ranges) {
    result += text.slice(cursor, range.from);
    cursor = range.to;
  }
  result += text.slice(cursor);
  return { text: result, spans };
}
