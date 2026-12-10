import { presentableDiff } from "@codemirror/merge";
import type { Text } from "@codemirror/state";
import { uuid7 } from "../ids.js";
import type { Hunk, Proposal } from "./runTypes.js";

const MERGE_GAP_LIMIT = 12;

/**
 * Diff `original` to `replacement` into reviewable hunks. Offsets are
 * relative to the start of `original` (callers add `Proposal.target.from`).
 * Adjacent changes merge into one hunk when the unchanged gap between them
 * is under 12 characters and contains no newline.
 */
export function computeHunks(
  original: string,
  replacement: string,
  newId: () => string = uuid7,
): Hunk[] {
  const changes = presentableDiff(original, replacement, { timeout: 200 });
  const merged: { fromA: number; toA: number; fromB: number; toB: number }[] = [];
  for (const change of changes) {
    const previous = merged[merged.length - 1];
    if (previous) {
      const gap = original.slice(previous.toA, change.fromA);
      if (gap.length < MERGE_GAP_LIMIT && !gap.includes("\n")) {
        previous.toA = change.toA;
        previous.toB = change.toB;
        continue;
      }
    }
    merged.push({
      fromA: change.fromA,
      toA: change.toA,
      fromB: change.fromB,
      toB: change.toB,
    });
  }
  return merged.map((range) => ({
    id: newId(),
    from: range.fromA,
    to: range.toA,
    before: original.slice(range.fromA, range.toA),
    after: replacement.slice(range.fromB, range.toB),
    status: "pending" as const,
  }));
}

export interface ApplyLookupResult {
  from: number;
  to: number;
  touched: boolean;
}

export interface ApplyPlan {
  changes: { from: number; to: number; insert: string }[];
  conflicted: string[];
  snapshotFirst: boolean;
}

/**
 * Plan a safe apply for the requested hunks. A hunk is applicable only when
 * the lookup finds its tracked range, the range is untouched, and the
 * document still holds the hunk's `before` text there; everything else is
 * conflicted. Touched hunks never block untouched ones.
 */
export function planApply(input: {
  doc: Text;
  proposal: Proposal;
  ids: string[];
  lookup: (hunkId: string) => ApplyLookupResult | null;
}): ApplyPlan {
  const changes: ApplyPlan["changes"] = [];
  const conflicted: string[] = [];
  let replacedCharacters = 0;
  for (const id of input.ids) {
    const hunk = input.proposal.hunks.find((candidate) => candidate.id === id);
    const located = hunk ? input.lookup(id) : null;
    if (
      !hunk ||
      !located ||
      located.touched ||
      input.doc.sliceString(located.from, located.to) !== hunk.before
    ) {
      conflicted.push(id);
      continue;
    }
    changes.push({ from: located.from, to: located.to, insert: hunk.after });
    replacedCharacters += hunk.before.length;
  }
  return { changes, conflicted, snapshotFirst: replacedCharacters > 2000 };
}
