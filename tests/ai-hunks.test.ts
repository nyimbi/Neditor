import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { EditorState } from "@codemirror/state";
import { computeHunks, planApply } from "../src/lib/ai/hunks.js";
import type { Proposal } from "../src/lib/ai/runTypes.js";

function ids() {
  let n = 0;
  return () => `h-${(n += 1)}`;
}

function applyChanges(text: string, changes: { from: number; to: number; insert: string }[]): string {
  let result = text;
  const sorted = [...changes].sort((a, b) => b.from - a.from);
  for (const change of sorted) {
    result = result.slice(0, change.from) + change.insert + result.slice(change.to);
  }
  return result;
}

function applyHunks(text: string, hunks: ReturnType<typeof computeHunks>): string {
  return applyChanges(
    text,
    hunks.map((hunk) => ({ from: hunk.from, to: hunk.to, insert: hunk.after })),
  );
}

test("computeHunks reconstructs the replacement and handles empty diffs", () => {
  strictEqual(computeHunks("same text", "same text", ids()).length, 0);
  const original = "The quick brown fox jumps over the lazy dog.";
  const replacement = "The quick red fox leaps over the lazy dog!";
  const hunks = computeHunks(original, replacement, ids());
  strictEqual(hunks.length >= 1, true);
  strictEqual(applyHunks(original, hunks), replacement);
  for (const hunk of hunks) {
    strictEqual(original.slice(hunk.from, hunk.to), hunk.before);
    strictEqual(hunk.status, "pending");
  }
});

test("changes merge across an eleven character gap but not twelve", () => {
  const prefix = "The opening sentence gives the diff enough surrounding context to anchor. ";
  const suffix = " The closing sentence gives the diff enough surrounding context to anchor too.";
  const gap11 = "123456789";
  const merged = computeHunks(
    `${prefix}alpha ${gap11} beta${suffix}`,
    `${prefix}omega ${gap11} sigma${suffix}`,
    ids(),
  );
  strictEqual(merged.length, 1, `gap 11 merged into ${merged.length} hunks`);

  const gap12 = "1234567890";
  const separate = computeHunks(
    `${prefix}alpha ${gap12} beta${suffix}`,
    `${prefix}omega ${gap12} sigma${suffix}`,
    ids(),
  );
  strictEqual(separate.length, 2, `gap 12 stayed separate: ${separate.length}`);
});

test("changes do not merge across a newline gap", () => {
  const prefix = "The opening sentence gives the diff enough surrounding context to anchor. ";
  const suffix = " The closing sentence gives the diff enough surrounding context to anchor too.";
  const hunks = computeHunks(
    `${prefix}alpha ab\ncd beta${suffix}`,
    `${prefix}omega ab\ncd sigma${suffix}`,
    ids(),
  );
  strictEqual(hunks.length, 2);
});

function proposalWith(hunks: Proposal["hunks"]): Proposal {
  return {
    id: "proposal-1",
    runId: "run-1",
    docId: "doc-1",
    baseRevision: 1,
    target: { from: 0, to: 0 },
    original: "",
    replacement: "",
    hunks,
    warnings: [],
  };
}

test("planApply conflicts touched, missing, and mismatched hunks only", () => {
  const docText = "alpha beta gamma epsilon zeta delta";
  const doc = EditorState.create({ doc: docText }).doc;
  const hunks = computeHunks(docText, "alpha BETA gamma epsilon zeta DELTA", ids());
  strictEqual(hunks.length >= 1, true);
  const proposal = proposalWith(hunks);
  const touchedId = hunks[0].id;
  const plan = planApply({
    doc,
    proposal,
    ids: hunks.map((hunk) => hunk.id),
    lookup: (id) => {
      const hunk = hunks.find((candidate) => candidate.id === id);
      if (!hunk) return null;
      return { from: hunk.from, to: hunk.to, touched: id === touchedId };
    },
  });
  deepStrictEqual(plan.conflicted, [touchedId]);
  strictEqual(plan.snapshotFirst, false);
  const applied = applyChanges(docText, plan.changes);
  strictEqual(applied.includes("alpha beta"), true);
  strictEqual(applied.includes("DELTA"), true);

  const missingAndMismatched = planApply({
    doc,
    proposal,
    ids: ["missing-id", hunks[0].id],
    lookup: (id) =>
      id === hunks[0].id
        ? { from: hunks[0].from, to: hunks[0].to + 1, touched: false }
        : null,
  });
  deepStrictEqual(missingAndMismatched.conflicted, ["missing-id", hunks[0].id]);
  deepStrictEqual(missingAndMismatched.changes, []);
});

test("snapshotFirst is set when replaced characters exceed two thousand", () => {
  const before = "x".repeat(2001);
  const doc = EditorState.create({ doc: before }).doc;
  const hunks = computeHunks(before, "y".repeat(10), ids());
  const plan = planApply({
    doc,
    proposal: proposalWith(hunks),
    ids: hunks.map((hunk) => hunk.id),
    lookup: (id) => {
      const hunk = hunks.find((candidate) => candidate.id === id);
      return hunk ? { from: hunk.from, to: hunk.to, touched: false } : null;
    },
  });
  strictEqual(plan.snapshotFirst, true);
});

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("seeded property: apply changes exactly the intended slices or nothing", () => {
  const random = mulberry32(20261210);
  for (let iteration = 0; iteration < 200; iteration += 1) {
    const wordCount = 8 + Math.floor(random() * 20);
    const words = Array.from({ length: wordCount }, (_, i) => `w${iteration}x${i}`);
    const original = words.join(" ");
    const replacementWords = words.map((word, i) =>
      random() < 0.3 ? `r${i}` : word,
    );
    const replacement = replacementWords.join(" ");
    const hunks = computeHunks(original, replacement, ids());
    strictEqual(applyHunks(original, hunks), replacement, `reconstruct ${iteration}`);

    const editIndex = hunks.length === 0 || random() < 0.4
      ? -1
      : Math.floor(random() * hunks.length);
    const insert = "CONCURRENT";
    let concurrentDoc = original;
    let delta = 0;
    if (editIndex >= 0) {
      const edited = hunks[editIndex];
      concurrentDoc =
        original.slice(0, edited.from) + insert + original.slice(edited.to);
      delta = insert.length - (edited.to - edited.from);
    }
    const doc = EditorState.create({ doc: concurrentDoc }).doc;
    const proposal = proposalWith(hunks);
    const plan = planApply({
      doc,
      proposal,
      ids: hunks.map((hunk) => hunk.id),
      lookup: (id) => {
        const index = hunks.findIndex((hunk) => hunk.id === id);
        const hunk = hunks[index];
        if (!hunk) return null;
        if (index === editIndex) {
          return { from: hunk.from, to: hunk.from + insert.length, touched: true };
        }
        const shift = editIndex >= 0 && index > editIndex ? delta : 0;
        return { from: hunk.from + shift, to: hunk.to + shift, touched: false };
      },
    });
    deepStrictEqual(
      plan.conflicted,
      editIndex >= 0 ? [hunks[editIndex].id] : [],
      `conflicted ${iteration}`,
    );
    // Expected: concurrent doc with every untouched hunk applied.
    let expected = concurrentDoc;
    const applicable = hunks.filter((_, index) => index !== editIndex);
    {
      const shifted = applicable.map((hunk) => {
        const index = hunks.indexOf(hunk);
        const shift = editIndex >= 0 && index > editIndex ? delta : 0;
        return { from: hunk.from + shift, to: hunk.to + shift, insert: hunk.after };
      });
      expected = applyChanges(concurrentDoc, shifted);
    }
    strictEqual(applyChanges(concurrentDoc, plan.changes), expected, `applied ${iteration}`);
  }
});
