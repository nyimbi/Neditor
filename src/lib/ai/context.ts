import { redact } from "../redaction.js";
import type { Section } from "../editor/structure.js";
import { estimateTokens, truncateToTokens } from "./tokens.js";
import type { AiIntent, AiScope } from "./runTypes.js";

export type PartKind =
  | "instruction"
  | "target"
  | "thread"
  | "before"
  | "after"
  | "rules"
  | "frontMatter"
  | "section"
  | "outline"
  | "sources"
  | "others";

export interface ContextPart {
  kind: PartKind;
  text: string;
  tokens: number;
  truncated: boolean;
  omitted: boolean;
}

export interface SourceText {
  id: string;
  title: string;
  text: string;
}

export interface ContextInput {
  docText: string;
  sections: Section[];
  target: { from: number; to: number };
  intent: AiIntent;
  scope: AiScope;
  instruction: string;
  frontMatter: Record<string, string>;
  locality: "local" | "remote";
  modelContext: number;
  maxOutput: number;
  localCap: number;
  includeRedacted: boolean;
  rules: string[];
  sources: SourceText[];
  thread: string;
  excluded: PartKind[];
}

export interface ContextBundle {
  intent: AiIntent;
  scope: AiScope;
  target: { from: number; to: number };
  parts: ContextPart[];
  sources: SourceText[];
  budget: number;
  totalTokens: number;
}

export type ContextResult =
  | { ok: true; bundle: ContextBundle }
  | { ok: false; code: "ai.targetTooLarge" | "ai.redacted" };

const FLOORS: Partial<Record<PartKind, number>> = {
  thread: 300,
  before: 400,
  after: 200,
  rules: 200,
  frontMatter: 50,
  section: 0,
  outline: 100,
  sources: 0,
  others: 0,
};

const CEILINGS: Partial<Record<PartKind, number>> = {
  thread: 2000,
  before: 3000,
  after: 1200,
  rules: 1000,
  frontMatter: 300,
  section: 4000,
  outline: 1000,
  sources: 8000,
};

const ALLOCATED_KINDS: PartKind[] = [
  "thread",
  "before",
  "after",
  "rules",
  "frontMatter",
  "section",
  "outline",
  "sources",
  "others",
];

function emptyPart(kind: PartKind, omitted: boolean): ContextPart {
  return { kind, text: "", tokens: 0, truncated: false, omitted };
}

export function buildContext(input: ContextInput): ContextResult {
  const redaction = redact(input.docText, "remove");
  const spans = redaction.spans;
  const targetIntersectsSpan = spans.some(
    (span) => input.target.from < span.to && span.from < input.target.to,
  );
  if (targetIntersectsSpan && input.locality === "remote") {
    return { ok: false, code: "ai.redacted" };
  }
  const useRedacted = input.locality === "local" && input.includeRedacted;
  const workingText = useRedacted ? input.docText : redaction.text;
  const visibleOffset = (pos: number): number => {
    if (useRedacted) return pos;
    let cut = 0;
    for (const span of spans) {
      if (pos <= span.from) break;
      cut += Math.min(pos, span.to) - span.from;
    }
    return pos - cut;
  };

  const cap = input.locality === "remote" ? 24_000 : input.localCap;
  const budget = Math.max(
    0,
    Math.min(input.modelContext - input.maxOutput - 1000, cap),
  );

  const instructionText = input.instruction.trim()
    ? `${input.intent}: ${input.instruction.trim()}`
    : input.intent;
  const instructionTokens = estimateTokens(instructionText);

  // Document scope: the whole (redacted) document is the target when it fits
  // what is left after the instruction, and no other document part is built.
  if (input.scope === "document") {
    const wholeTokens = estimateTokens(workingText);
    if (instructionTokens + wholeTokens <= budget) {
      const parts: ContextPart[] = [
        { kind: "instruction", text: instructionText, tokens: instructionTokens, truncated: false, omitted: false },
        { kind: "target", text: workingText, tokens: wholeTokens, truncated: false, omitted: false },
        ...ALLOCATED_KINDS.map((kind) => emptyPart(kind, true)),
      ];
      return {
        ok: true,
        bundle: {
          intent: input.intent,
          scope: input.scope,
          target: { from: 0, to: input.docText.length },
          parts,
          sources: input.sources,
          budget,
          totalTokens: instructionTokens + wholeTokens,
        },
      };
    }
  }

  const targetFrom = visibleOffset(input.target.from);
  const targetTo = visibleOffset(input.target.to);
  const targetText = workingText.slice(targetFrom, targetTo);
  const targetTokens = estimateTokens(targetText);
  if (instructionTokens + targetTokens > budget) {
    return { ok: false, code: "ai.targetTooLarge" };
  }

  const excluded = new Set(input.excluded);
  excluded.delete("instruction");
  excluded.delete("target");

  // Section geometry in working-text coordinates.
  type Range = { from: number; to: number };
  type VisibleSection = Section & { vFrom: number; vBodyFrom: number; vTo: number };
  const visibleSections: VisibleSection[] = input.sections.map((section) => ({
    ...section,
    vFrom: visibleOffset(section.from),
    vBodyFrom: visibleOffset(section.bodyFrom),
    vTo: visibleOffset(section.to),
  }));
  const containing = visibleSections
    .filter((section) => section.vFrom <= targetFrom && targetTo <= section.vTo)
    .sort((a, b) => b.vFrom - a.vFrom)[0];
  const sectionBody: Range | null = containing
    ? { from: Math.max(containing.vBodyFrom, 0), to: containing.vTo }
    : null;
  const beforeRange: Range = sectionBody && targetFrom > sectionBody.from
    ? { from: sectionBody.from, to: targetFrom }
    : { from: targetFrom, to: targetFrom };
  const afterRange: Range = sectionBody && targetTo < sectionBody.to
    ? { from: targetTo, to: sectionBody.to }
    : { from: targetTo, to: targetTo };
  const beforeRaw = workingText.slice(beforeRange.from, beforeRange.to);
  const afterRaw = workingText.slice(afterRange.from, afterRange.to);

  const frontMatterText = Object.entries(input.frontMatter)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
  const outlineText = (() => {
    if (!containing) {
      return visibleSections
        .filter((section) => section.level === 1)
        .map((section) => `# ${section.title}`)
        .join("\n");
    }
    const path: VisibleSection[] = [];
    let cursor: VisibleSection | undefined = containing;
    while (cursor) {
      path.unshift(cursor);
      const parentId: string | null = cursor.parentId;
      cursor = parentId
        ? visibleSections.find((section) => section.id === parentId)
        : undefined;
    }
    const children = visibleSections.filter(
      (section) => section.parentId === containing.id,
    );
    return [...path, ...children]
      .map((section) => `${"#".repeat(section.level)} ${section.title}`)
      .join("\n");
  })();
  const othersRaw = visibleSections
    .filter((section) => section !== containing)
    .sort((a, b) => Math.abs(a.vFrom - targetFrom) - Math.abs(b.vFrom - targetFrom) || a.vFrom - b.vFrom)
    .map((section) => workingText.slice(section.vBodyFrom, section.vTo))
    .filter((text) => text.trim().length > 0)
    .join("\n\n");

  const rawByKind: Record<string, string> = {
    thread: input.thread,
    before: beforeRaw,
    after: afterRaw,
    rules: input.rules.join("\n"),
    frontMatter: frontMatterText,
    outline: outlineText,
    sources: input.sources.map((source) => `${source.title}\n${source.text}`).join("\n\n"),
    others: othersRaw,
  };

  const allocations = new Map<PartKind, number>();
  for (const kind of ALLOCATED_KINDS) allocations.set(kind, 0);
  let left = budget - instructionTokens - targetTokens;

  const farSectionText = (beforeText: string, afterText: string): string => {
    const beforeTakenStart = beforeText ? beforeRaw.lastIndexOf(beforeText) : -1;
    const farBefore = !beforeText
      ? beforeRaw
      : beforeTakenStart > 0
        ? beforeRaw.slice(0, beforeTakenStart)
        : "";
    const afterTakenEnd = afterText ? afterRaw.indexOf(afterText) + afterText.length : 0;
    const farAfter = !afterText ? afterRaw : afterTakenEnd > 0 ? afterRaw.slice(afterTakenEnd) : "";
    return [farBefore, farAfter].filter((text) => text.trim().length > 0).join("\n\n");
  };
  const needFor = (kind: PartKind, beforeAlloc: number, afterAlloc: number): number => {
    if (kind === "section") {
      const beforeText = truncateToTokens(beforeRaw, beforeAlloc, "end").text;
      const afterText = truncateToTokens(afterRaw, afterAlloc, "start").text;
      return estimateTokens(farSectionText(beforeText, afterText));
    }
    return estimateTokens(rawByKind[kind] ?? "");
  };

  // Floors first, in priority order.
  for (const kind of ALLOCATED_KINDS) {
    if (excluded.has(kind)) continue;
    const need = needFor(kind, allocations.get("before") ?? 0, allocations.get("after") ?? 0);
    const granted = Math.min(FLOORS[kind] ?? 0, need, left);
    allocations.set(kind, granted);
    left -= granted;
  }
  // Then top-ups, in priority order.
  for (const kind of ALLOCATED_KINDS) {
    if (excluded.has(kind)) continue;
    const ceiling = CEILINGS[kind] ?? Number.POSITIVE_INFINITY;
    const current = allocations.get(kind) ?? 0;
    if (current >= ceiling) continue;
    const need = needFor(kind, allocations.get("before") ?? 0, allocations.get("after") ?? 0);
    const granted = Math.min(ceiling - current, Math.max(0, need - current), left);
    allocations.set(kind, current + granted);
    left -= granted;
  }

  const beforeText = truncateToTokens(beforeRaw, allocations.get("before") ?? 0, "end").text;
  const afterText = truncateToTokens(afterRaw, allocations.get("after") ?? 0, "start").text;
  const sectionRaw = farSectionText(beforeText, afterText);

  const truncatedPart = (kind: PartKind): ContextPart => {
    if (excluded.has(kind)) return emptyPart(kind, true);
    const raw = kind === "section" ? sectionRaw : (rawByKind[kind] ?? "");
    const alloc = allocations.get(kind) ?? 0;
    const result = truncateToTokens(raw, alloc, kind === "before" ? "end" : "start");
    return {
      kind,
      text: result.text,
      tokens: estimateTokens(result.text),
      truncated: result.truncated,
      omitted: false,
    };
  };

  const parts: ContextPart[] = [
    { kind: "instruction", text: instructionText, tokens: instructionTokens, truncated: false, omitted: false },
    { kind: "target", text: targetText, tokens: targetTokens, truncated: false, omitted: false },
    ...ALLOCATED_KINDS.map(truncatedPart),
  ];
  const totalTokens = parts.reduce((sum, part) => sum + part.tokens, 0);
  return {
    ok: true,
    bundle: {
      intent: input.intent,
      scope: input.scope,
      target: input.target,
      parts,
      sources: input.sources,
      budget,
      totalTokens,
    },
  };
}
