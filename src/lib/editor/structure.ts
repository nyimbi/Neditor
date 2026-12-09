import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

export interface Section {
  id: string;
  level: number;
  title: string;
  from: number;
  to: number;
  bodyFrom: number;
  parentId: string | null;
  partial: boolean;
}

export interface Block {
  kind: "paragraph" | "list" | "table" | "code" | "quote" | "heading" | "html" | "frontMatter";
  from: number;
  to: number;
  sectionId: string | null;
}

const HEADING_LEVELS: Record<string, number> = {
  ATXHeading1: 1,
  ATXHeading2: 2,
  ATXHeading3: 3,
  ATXHeading4: 4,
  ATXHeading5: 5,
  ATXHeading6: 6,
  SetextHeading1: 1,
  SetextHeading2: 2,
};

const BLOCK_KINDS: Record<string, Block["kind"]> = {
  Paragraph: "paragraph",
  BulletList: "list",
  OrderedList: "list",
  ListItem: "list",
  Table: "table",
  FencedCode: "code",
  CodeBlock: "code",
  IndentedCode: "code",
  Blockquote: "quote",
  HTMLBlock: "html",
  ATXHeading1: "heading",
  ATXHeading2: "heading",
  ATXHeading3: "heading",
  ATXHeading4: "heading",
  ATXHeading5: "heading",
  ATXHeading6: "heading",
  SetextHeading1: "heading",
  SetextHeading2: "heading",
};

/**
 * The end of the front matter block, or null when the document has none.
 * Line 1 must be exactly `---` and a later line must be `---` or `...`.
 */
function frontMatterEnd(state: EditorState): number | null {
  const doc = state.doc;
  if (doc.lines < 3 || doc.line(1).text !== "---") return null;
  for (let number = 2; number <= doc.lines; number += 1) {
    const line = doc.line(number);
    if (line.text === "---" || line.text === "...") return line.to;
  }
  return null;
}

function parseTree(state: EditorState) {
  const complete = ensureSyntaxTree(state, state.doc.length, 200);
  return { tree: complete ?? syntaxTree(state), partial: complete === null };
}

function headingTitle(state: EditorState, from: number, to: number): string {
  const raw = state.doc.sliceString(from, to);
  const firstLine = raw.split("\n")[0];
  if (/^#{1,6}/.test(firstLine)) {
    return firstLine.replace(/^#{1,6}\s*/, "").replace(/\s*#+\s*$/, "").trim();
  }
  return firstLine.trim();
}

/** Lowercase, NFKD, strip marks, runs of non letters and digits become `-`, trimmed. */
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

export function outline(state: EditorState): Section[] {
  const { tree, partial } = parseTree(state);
  const frontMatterTo = frontMatterEnd(state);
  const headings: Array<{ level: number; title: string; from: number; to: number }> = [];
  tree.iterate({
    enter(node) {
      const level = HEADING_LEVELS[node.name];
      if (!level) return;
      if (frontMatterTo !== null && node.from < frontMatterTo) return;
      headings.push({
        level,
        title: headingTitle(state, node.from, node.to),
        from: node.from,
        to: node.to,
      });
    },
  });

  const sections: Section[] = [];
  const idCounts = new Map<string, number>();
  const stack: Section[] = [];
  for (const heading of headings) {
    while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
    const parent = stack[stack.length - 1] ?? null;
    const slug = slugify(heading.title);
    const baseId = parent ? `${parent.id}/${slug}` : slug;
    const seen = idCounts.get(baseId) ?? 0;
    idCounts.set(baseId, seen + 1);
    const section: Section = {
      id: seen === 0 ? baseId : `${baseId}~${seen + 1}`,
      level: heading.level,
      title: heading.title,
      from: heading.from,
      to: state.doc.length,
      bodyFrom: Math.min(state.doc.lineAt(heading.to).to + 1, state.doc.length),
      parentId: parent?.id ?? null,
      partial,
    };
    sections.push(section);
    stack.push(section);
  }

  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    const next = sections.slice(index + 1).find((candidate) => candidate.level <= section.level);
    section.to = next ? next.from : state.doc.length;
  }
  return sections;
}

/** Deepest section containing `pos`; a boundary belongs to the later section. */
export function sectionAt(state: EditorState, pos: number): Section | null {
  let best: Section | null = null;
  for (const section of outline(state)) {
    if (section.from <= pos && pos <= section.to && (!best || section.from >= best.from)) best = section;
  }
  return best;
}

export function blockAt(state: EditorState, pos: number): Block | null {
  const frontMatterTo = frontMatterEnd(state);
  if (frontMatterTo !== null && pos <= frontMatterTo) {
    return { kind: "frontMatter", from: state.doc.line(1).from, to: frontMatterTo, sectionId: null };
  }
  const { tree } = parseTree(state);
  const clamped = Math.min(Math.max(pos, 0), state.doc.length);
  let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(clamped, 1);
  while (node && !BLOCK_KINDS[node.name]) node = node.parent;
  if (!node) return null;
  return {
    kind: BLOCK_KINDS[node.name],
    from: node.from,
    to: node.to,
    sectionId: sectionAt(state, clamped)?.id ?? null,
  };
}
