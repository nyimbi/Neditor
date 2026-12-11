import { estimateTokens } from "../ai/tokens.js";

export type MemoryScope = "global" | "workspace" | "document";
export type MemoryKind = "term" | "style" | "decision" | "constraint" | "claim" | "preference";
export type MemorySource = "manual" | "aiSuggested" | "acceptedEdit" | "comment";

export interface MemoryEntry {
  id: string;
  scope: MemoryScope;
  kind: MemoryKind;
  text: string;
  source: MemorySource;
  createdAt: string;
  enabled: boolean;
  reviewed: boolean;
  terms: string[];
}

export interface SelectMemoryResult {
  used: MemoryEntry[];
  omitted: MemoryEntry[];
}

const SCOPE_RANK: Record<MemoryScope, number> = { document: 0, workspace: 1, global: 2 };
const KIND_RANK: Record<MemoryKind, number> = {
  constraint: 0,
  style: 1,
  term: 2,
  decision: 3,
  claim: 4,
  preference: 5,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive whole-word occurrence (Unicode letters and digits). */
export function containsWord(haystack: string, term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{N}_])${escapeRegExp(trimmed)}($|[^\\p{L}\\p{N}_])`,
    "iu",
  );
  return pattern.test(haystack);
}

function ordered(list: MemoryEntry[]): MemoryEntry[] {
  return [...list].sort(
    (a, b) =>
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * Pick the memory to include in a request.
 *
 * Only enabled and reviewed entries qualify. Constraints and styles come
 * first, then entries whose terms occur in the haystack. Within that order:
 * document before workspace before global, then newest. The list stops at the
 * token budget; the rest is `omitted`.
 */
export function selectMemory(
  entries: MemoryEntry[],
  haystack: string,
  budgetTokens: number,
): SelectMemoryResult {
  const qualified = entries.filter((entry) => entry.enabled && entry.reviewed);
  const primary = ordered(
    qualified.filter((entry) => entry.kind === "constraint" || entry.kind === "style"),
  );
  const secondary = ordered(
    qualified.filter(
      (entry) =>
        entry.kind !== "constraint" &&
        entry.kind !== "style" &&
        entry.terms.some((term) => containsWord(haystack, term)),
    ),
  );
  const used: MemoryEntry[] = [];
  const omitted: MemoryEntry[] = [];
  let spent = 0;
  for (const entry of [...primary, ...secondary]) {
    const tokens = estimateTokens(entry.text);
    if (spent + tokens > budgetTokens) {
      omitted.push(entry);
      continue;
    }
    spent += tokens;
    used.push(entry);
  }
  return { used, omitted };
}

/**
 * Pairs of enabled `term` or `preference` entries that share a term but say
 * different things, as entry id pairs.
 */
export function memoryConflicts(entries: MemoryEntry[]): [string, string][] {
  const relevant = entries.filter(
    (entry) => entry.enabled && (entry.kind === "term" || entry.kind === "preference"),
  );
  const pairs: [string, string][] = [];
  for (let i = 0; i < relevant.length; i += 1) {
    for (let j = i + 1; j < relevant.length; j += 1) {
      const a = relevant[i];
      const b = relevant[j];
      const shared = a.terms.some((term) =>
        b.terms.some((other) => other.toLowerCase() === term.toLowerCase()),
      );
      if (shared && a.text.trim() !== b.text.trim()) {
        const pair: [string, string] = [a.id, b.id].sort() as [string, string];
        if (!pairs.some(([x, y]) => x === pair[0] && y === pair[1])) pairs.push(pair);
      }
    }
  }
  return pairs.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
}
