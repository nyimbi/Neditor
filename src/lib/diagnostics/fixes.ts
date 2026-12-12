export type FixResult =
  | { kind: "edit"; changes: { from: number; to: number; insert: string }[] }
  | { kind: "createFile"; path: string; content: string }
  | { kind: "appendFile"; path: string; content: string }
  | { kind: "open"; panel: "references" }
  | { kind: "stale" };

export interface DiagnosticFix {
  id: string;
  args: Record<string, unknown>;
}

interface LineRange {
  from: number;
  to: number;
  text: string;
}

/** 1-based line range in `doc`, or null when the line no longer exists. */
function lineRange(doc: string, line: number): LineRange | null {
  if (!Number.isFinite(line) || line < 1) return null;
  const lines = doc.split("\n");
  if (line > lines.length) return null;
  let from = 0;
  for (let index = 0; index < line - 1; index += 1) from += lines[index].length + 1;
  const text = lines[line - 1];
  return { from, to: from + text.length, text };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stem(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? path;
  return name.replace(/\.[^.]+$/, "");
}

function bibliographyPath(doc: string): string | null {
  const match = /^---[\s\S]*?\n([A-Za-z_-]*bibliography[A-Za-z_-]*):\s*(.+?)\s*$/m.exec(doc);
  if (!match) return null;
  const value = match[2].trim().replace(/^["']|["']$/g, "");
  return value || null;
}

/**
 * The edit (or file action) a diagnostic fix performs. Returns `stale` when the
 * line no longer holds the construct the fix expects, and for unknown ids.
 */
export function computeFix(doc: string, fix: DiagnosticFix, input?: string): FixResult {
  const line = Number(fix.args.line ?? 0);
  switch (fix.id) {
    case "addAltText": {
      const src = String(fix.args.src ?? "");
      const range = lineRange(doc, line);
      if (!range) return { kind: "stale" };
      const pattern = new RegExp(`!\\[\\s*\\]\\(\\s*${escapeRegExp(src)}`);
      const index = range.text.search(pattern);
      if (index < 0) return { kind: "stale" };
      const close = doc.indexOf("]", range.from + index);
      if (close < 0) return { kind: "stale" };
      return { kind: "edit", changes: [{ from: close, to: close, insert: input ?? "Image" }] };
    }
    case "createFile": {
      const path = String(fix.args.path ?? "");
      if (!path) return { kind: "stale" };
      return { kind: "createFile", path, content: `# ${stem(path)}\n` };
    }
    case "addCitation": {
      const key = String(fix.args.key ?? "");
      if (!key) return { kind: "stale" };
      const path = bibliographyPath(doc);
      if (!path) return { kind: "open", panel: "references" };
      return { kind: "appendFile", path, content: `\n@misc{${key},\n  title = {TODO}\n}\n` };
    }
    case "fixHeadingLevel": {
      const level = Math.min(6, Math.max(1, Number(fix.args.level ?? 1)));
      const range = lineRange(doc, line);
      if (!range) return { kind: "stale" };
      const match = /^(#{1,6})\s/.exec(range.text);
      if (!match) return { kind: "stale" };
      return {
        kind: "edit",
        changes: [
          { from: range.from, to: range.from + match[1].length, insert: "#".repeat(level) },
        ],
      };
    }
    case "addFrontMatter": {
      const key = String(fix.args.key ?? "");
      if (!key) return { kind: "stale" };
      const value = input ?? "";
      if (/^---\r?\n/.test(doc)) {
        const close = doc.indexOf("\n---", 3);
        if (close < 0) return { kind: "stale" };
        return {
          kind: "edit",
          changes: [{ from: close + 1, to: close + 1, insert: `${key}: ${value}\n` }],
        };
      }
      return {
        kind: "edit",
        changes: [{ from: 0, to: 0, insert: `---\n${key}: ${value}\n---\n` }],
      };
    }
    case "resolveTodo": {
      const range = lineRange(doc, line);
      if (!range) return { kind: "stale" };
      const index = range.text.indexOf("TODO");
      if (index < 0) return { kind: "stale" };
      let end = index + "TODO".length;
      if (range.text[end] === ":") end += 1;
      if (range.text[end] === " ") end += 1;
      return {
        kind: "edit",
        changes: [{ from: range.from + index, to: range.from + end, insert: "" }],
      };
    }
    default:
      return { kind: "stale" };
  }
}
