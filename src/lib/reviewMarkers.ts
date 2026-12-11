const reviewCommentFallback = "Review comment";
const changeNoteFallback = "Change note";

export interface ParsedReviewMarker {
  state: "resolved" | "unresolved";
  id: string | null;
  author: string;
  createdAt: string;
  text: string;
}

function sanitizeMarkerText(text: string, fallback: string) {
  return (text.trim() || fallback).replace(/-->/g, "->");
}

/** Newlines become a space, `|` becomes `/`, and `-->` becomes `->`. */
function sanitizeBody(text: string, fallback: string) {
  return sanitizeMarkerText(text, fallback)
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "/");
}

export function reviewCommentMarker(text: string, createdAt: string, id: string) {
  return `<!-- comment: unresolved | id: ${id} | author: local | at: ${createdAt} | ${sanitizeBody(text, reviewCommentFallback)} -->`;
}

export function changeNoteMarker(text: string, createdAt: string) {
  return `<!-- change: author: local | at: ${createdAt} | ${sanitizeMarkerText(text, changeNoteFallback)} -->`;
}

/**
 * Parse a comment marker the same way the Rust compiler does: state only from
 * a whole field, known fields read in any order, and the body from the first
 * unrecognised field onward (rejoined with ` | `).
 */
export function parseReviewCommentMarker(marker: string): ParsedReviewMarker | null {
  const content = marker
    .trim()
    .replace(/^<!--\s*comment:?/, "")
    .replace(/-->$/, "");
  let state: "resolved" | "unresolved" = "unresolved";
  let id: string | null = null;
  let author = "local";
  let createdAt = "";
  const body: string[] = [];
  let inBody = false;
  for (const raw of content.split("|")) {
    const part = raw.trim();
    if (inBody) {
      body.push(part);
      continue;
    }
    if (!part) continue;
    if (part === "resolved" || part === "unresolved") {
      state = part;
    } else if (part.startsWith("id:") || part.startsWith("id=")) {
      const value = part.slice(3).trim();
      id = value || null;
    } else if (part.startsWith("author:") || part.startsWith("author=")) {
      author = part.slice(7).trim();
    } else if (part.startsWith("at:") || part.startsWith("at=")) {
      createdAt = part.slice(3).trim();
    } else if (part.startsWith("createdAt:") || part.startsWith("createdAt=")) {
      createdAt = part.slice(10).trim();
    } else {
      inBody = true;
      body.push(part);
    }
  }
  return { state, id, author, createdAt, text: body.join(" | ") };
}

/**
 * The change that places `marker` on its own line after the block ending at
 * `blockTo`.
 */
export function insertReviewCommentMarker(
  documentText: string,
  blockTo: number,
  marker: string,
): { from: number; insert: string } {
  const before = documentText.slice(0, blockTo);
  const insert = before.endsWith("\n") ? `${marker}\n` : `\n${marker}\n`;
  return { from: blockTo, insert };
}

export function appendChangeNoteMarker(documentText: string, text: string, createdAt: string) {
  return `${documentText}\n\n${changeNoteMarker(text, createdAt)}\n`;
}

export function resolveReviewCommentAtLine(documentText: string, line: number) {
  const lines = documentText.split("\n");
  if (line < 1 || line > lines.length) return null;
  const index = line - 1;
  const currentLine = lines[index] || "";
  const resolvedLine = currentLine.replace(/<!--\s*comment:\s*unresolved\b/, "<!-- comment: resolved");
  if (resolvedLine === currentLine) return null;
  lines[index] = resolvedLine;
  return lines.join("\n");
}

/** Set the state of the comment marker carrying `id`. */
export function setReviewCommentState(documentText: string, id: string, state: "resolved" | "unresolved") {
  const lines = documentText.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const parsed = parseReviewCommentMarker(lines[index]);
    if (!parsed || parsed.id !== id) continue;
    const current = lines[index];
    const next = current.replace(
      /<!--\s*comment:\s*(unresolved|resolved)\b/,
      `<!-- comment: ${state}`,
    );
    if (next === current) return null;
    lines[index] = next;
    return lines.join("\n");
  }
  return null;
}
