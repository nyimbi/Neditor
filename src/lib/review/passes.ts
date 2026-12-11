export type PassName =
  | "clarity"
  | "structure"
  | "evidence"
  | "compliance"
  | "readiness"
  | "accessibility";

export type Severity = "blocker" | "warning" | "info";

export interface Finding {
  pass: PassName;
  from: number;
  to: number;
  severity: Severity;
  problem: string;
  fix: string | null;
  risk: string;
  /** sha256(pass + quote + problem), hex. */
  hash: string;
}

export interface PassDiagnostic {
  severity: string;
  message: string;
  line?: number | null;
}

export interface PassInput {
  doc: string;
  diagnostics: PassDiagnostic[];
  pendingSuggestions: number;
}

async function hashFinding(pass: PassName, quote: string, problem: string): Promise<string> {
  const bytes = new TextEncoder().encode(pass + quote + problem);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function lineOffset(doc: string, line: number | null | undefined): number {
  if (!line || line < 1) return 0;
  const lines = doc.split("\n");
  let offset = 0;
  for (let index = 0; index < Math.min(line - 1, lines.length); index += 1) {
    offset += lines[index].length + 1;
  }
  return offset;
}

/** Line ranges of fenced code, so prose rules skip it. */
function fenceRanges(doc: string): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = [];
  let open: number | null = null;
  let offset = 0;
  for (const line of doc.split("\n")) {
    const isFence = /^\s*(```|~~~)/.test(line);
    if (isFence && open === null) open = offset;
    else if (isFence && open !== null) {
      ranges.push({ from: open, to: offset + line.length });
      open = null;
    }
    offset += line.length + 1;
  }
  if (open !== null) ranges.push({ from: open, to: doc.length });
  return ranges;
}

function inFence(ranges: Array<{ from: number; to: number }>, position: number): boolean {
  return ranges.some((range) => position >= range.from && position <= range.to);
}

async function finding(
  pass: PassName,
  doc: string,
  from: number,
  to: number,
  severity: Severity,
  problem: string,
  fix: string | null,
  risk: string,
): Promise<Finding> {
  const quote = doc.slice(from, to);
  return { pass, from, to, severity, problem, fix, risk, hash: await hashFinding(pass, quote, problem) };
}

/** Readiness and accessibility passes. Neither calls a model. */
export async function runDeterministicPasses(input: PassInput): Promise<Finding[]> {
  const { doc } = input;
  const findings: Finding[] = [];
  const fences = fenceRanges(doc);

  for (const diagnostic of input.diagnostics) {
    const from = lineOffset(doc, diagnostic.line);
    const to = Math.min(doc.length, doc.indexOf("\n", from) < 0 ? doc.length : doc.indexOf("\n", from));
    if (diagnostic.severity === "error") {
      findings.push(
        await finding("readiness", doc, from, to, "blocker", diagnostic.message, null, "The document does not compile."),
      );
    } else if (/link|image/i.test(diagnostic.message)) {
      findings.push(
        await finding("readiness", doc, from, to, "warning", diagnostic.message, null, "A link or image target is missing."),
      );
    }
  }

  for (const match of doc.matchAll(/\{\{todo[^}]*\}\}/g)) {
    const from = match.index ?? 0;
    findings.push(
      await finding("readiness", doc, from, from + match[0].length, "warning", "A TODO is left in the document.", null, "The claim is not sourced yet."),
    );
  }

  if (input.pendingSuggestions > 0) {
    findings.push(
      await finding("readiness", doc, 0, 0, "blocker", `${input.pendingSuggestions} pending suggestions`, null, "The document is not final while suggestions are open."),
    );
  }

  for (const match of doc.matchAll(/!\[(\s*)\]\(([^)]*)\)/g)) {
    if (inFence(fences, match.index ?? 0)) continue;
    const from = match.index ?? 0;
    findings.push(
      await finding("accessibility", doc, from, from + match[0].length, "warning", "Image has no alt text.", "Describe the image.", "Screen reader users lose the image's meaning."),
    );
  }

  let previous = 0;
  let offset = 0;
  for (const line of doc.split("\n")) {
    const trimmed = line.trimStart();
    const level = trimmed.match(/^#+/)?.[0].length ?? 0;
    if (level > 0 && trimmed[level] === " " && !inFence(fences, offset)) {
      if (previous > 0 && level > previous + 1) {
        findings.push(
          await finding("accessibility", doc, offset, offset + line.length, "warning", `Heading level jumps from ${previous} to ${level}.`, null, "The outline skips a level."),
        );
      }
      previous = level;
    }
    offset += line.length + 1;
  }

  for (const match of doc.matchAll(/\[([^\]]+)\]\(([^)]*)\)/g)) {
    const label = match[1].trim();
    if (!/^(here|link)$/i.test(label) && !/^https?:\/\//i.test(label)) continue;
    if (inFence(fences, match.index ?? 0)) continue;
    const from = match.index ?? 0;
    findings.push(
      await finding("accessibility", doc, from, from + match[0].length, "info", "Link text does not say where it goes.", "Name the destination.", "Readers scan link text, not URLs."),
    );
  }

  return findings;
}
