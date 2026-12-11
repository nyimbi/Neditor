import { presentableDiff } from "@codemirror/merge";

export type BlockKind = "equal" | "added" | "removed" | "changed";

export interface InnerChange {
  from: number;
  to: number;
  insert: string;
}

export interface BlockDiff {
  section: string;
  kind: BlockKind;
  before: string;
  after: string;
  inner: InnerChange[];
}

const HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;

function headingText(block: string): string | null {
  const first = block.split("\n")[0];
  const match = HEADING.exec(first);
  if (!match) return null;
  return match[1].replace(/\s+#+\s*$/, "").trim();
}

/** Split on blank lines, keeping fenced blocks whole. */
export function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: string | null = null;
  for (const line of text.split("\n")) {
    if (fence) {
      current.push(line);
      if (line.trimStart().startsWith(fence)) fence = null;
      continue;
    }
    const open = /^\s*(```|~~~)/.exec(line);
    if (open) {
      fence = open[1];
      current.push(line);
      continue;
    }
    if (line.trim() === "") {
      if (current.length) {
        blocks.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length) blocks.push(current.join("\n"));
  return blocks;
}

type Op = { kind: "equal" | "removed" | "added"; a?: number; b?: number };

/** LCS alignment of two block lists. */
function align(a: string[], b: string[]): Op[] {
  const rows = a.length;
  const cols = b.length;
  const table: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (a[i] === b[j]) {
      ops.push({ kind: "equal", a: i, b: j });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ kind: "removed", a: i });
      i += 1;
    } else {
      ops.push({ kind: "added", b: j });
      j += 1;
    }
  }
  while (i < rows) {
    ops.push({ kind: "removed", a: i });
    i += 1;
  }
  while (j < cols) {
    ops.push({ kind: "added", b: j });
    j += 1;
  }
  return ops;
}

function innerChanges(before: string, after: string): InnerChange[] {
  return presentableDiff(before, after, { timeout: 200 }).map((change) => ({
    from: change.fromA,
    to: change.toA,
    insert: after.slice(change.fromB, change.toB),
  }));
}

/**
 * Compare two documents block by block.
 *
 * Blocks are aligned by LCS; an adjacent removed and added run is paired
 * position by position as `changed`, with character-level `inner` changes.
 * Each entry carries the nearest preceding heading.
 */
export function compareBlocks(a: string, b: string): BlockDiff[] {
  const blocksA = splitBlocks(a);
  const blocksB = splitBlocks(b);
  const ops = align(blocksA, blocksB);
  const out: BlockDiff[] = [];
  let headingA = "";
  let headingB = "";

  const advanceHeadings = (op: Op) => {
    if (op.a !== undefined) headingA = headingText(blocksA[op.a]) ?? headingA;
    if (op.b !== undefined) headingB = headingText(blocksB[op.b]) ?? headingB;
  };

  let index = 0;
  while (index < ops.length) {
    const op = ops[index];
    if (op.kind !== "equal") {
      const removed: number[] = [];
      const added: number[] = [];
      while (index < ops.length && ops[index].kind !== "equal") {
        const run = ops[index];
        if (run.kind === "removed") removed.push(run.a as number);
        else added.push(run.b as number);
        index += 1;
      }
      // Heading context comes from the position before the run.
      const sectionA = headingA;
      const sectionB = headingB;
      const paired = Math.min(removed.length, added.length);
      for (let k = 0; k < paired; k += 1) {
        const before = blocksA[removed[k]];
        const after = blocksB[added[k]];
        out.push({
          section: sectionA || sectionB,
          kind: "changed",
          before,
          after,
          inner: innerChanges(before, after),
        });
      }
      for (const i of removed.slice(paired)) {
        out.push({ section: sectionA, kind: "removed", before: blocksA[i], after: "", inner: [] });
      }
      for (const j of added.slice(paired)) {
        out.push({ section: sectionB, kind: "added", before: "", after: blocksB[j], inner: [] });
      }
      // The run's headings apply to whatever follows.
      for (const i of removed) headingA = headingText(blocksA[i]) ?? headingA;
      for (const j of added) headingB = headingText(blocksB[j]) ?? headingB;
      continue;
    }
    advanceHeadings(op);
    out.push({
      section: headingA || headingB,
      kind: "equal",
      before: blocksA[op.a as number],
      after: blocksB[op.b as number],
      inner: [],
    });
    index += 1;
  }
  return out;
}

/** A Markdown comparison report. */
export function compareToMarkdown(entries: BlockDiff[], labelA: string, labelB: string): string {
  const lines = [`# ${labelA} vs ${labelB}`, ""];
  let section = "";
  for (const entry of entries) {
    if (entry.kind === "equal") continue;
    if (entry.section !== section) {
      section = entry.section;
      lines.push(`## ${section || "(preamble)"}`, "");
    }
    if (entry.kind === "changed") {
      lines.push("```diff");
      for (const line of entry.before.split("\n")) lines.push(`- ${line}`);
      for (const line of entry.after.split("\n")) lines.push(`+ ${line}`);
      lines.push("```", "");
    } else if (entry.kind === "added") {
      lines.push("```added", entry.after, "```", "");
    } else {
      lines.push("```removed", entry.before, "```", "");
    }
  }
  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** An HTML comparison report with every entry preformatted and escaped. */
export function compareToHtml(entries: BlockDiff[], labelA: string, labelB: string): string {
  const parts = [
    '<section class="compare-report">',
    `<h1>${escapeHtml(labelA)} vs ${escapeHtml(labelB)}</h1>`,
  ];
  let section: string | null = null;
  for (const entry of entries) {
    if (entry.kind === "equal") continue;
    if (entry.section !== section) {
      section = entry.section;
      parts.push(`<h2>${escapeHtml(section || "(preamble)")}</h2>`);
    }
    parts.push(`<div class="compare-entry compare-${entry.kind}">`);
    if (entry.before) {
      parts.push(`<pre class="compare-before">${escapeHtml(entry.before)}</pre>`);
    }
    if (entry.after) {
      parts.push(`<pre class="compare-after">${escapeHtml(entry.after)}</pre>`);
    }
    parts.push("</div>");
  }
  parts.push("</section>");
  return parts.join("\n");
}
