import { test } from "node:test";
import { strictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import { makeAnchor, resolveAnchor } from "../src/lib/review/anchors.js";

interface Case {
  id: string;
  kind: string;
  before: string;
  after: string;
  quote: { from: number; to: number };
  expected: { from: number; to: number } | null;
}

const cases: Case[] = JSON.parse(
  readFileSync("tests/fixtures/anchors/cases.json", "utf8"),
);

function overlaps(a: { from: number; to: number }, b: { from: number; to: number }): boolean {
  if (a.from === a.to) return b.from <= a.from && a.from <= b.to;
  if (b.from === b.to) return a.from <= b.from && b.from <= a.to;
  return a.from < b.to && b.from < a.to;
}

test("the corpus has every kind and at least five of each", () => {
  const kinds = new Map<string, number>();
  for (const c of cases) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
  for (const kind of [
    "insert-above",
    "delete-above",
    "reflow",
    "duplicate-quote",
    "one-word-edit",
    "heading-rename",
    "move-to-another-section",
    "deletion-of-quote",
    "cjk",
    "emoji",
  ]) {
    strictEqual((kinds.get(kind) ?? 0) >= 5, true, `${kind} needs 5 cases`);
  }
});

test("no confident result is placed wrongly", () => {
  let correct = 0;
  let missed = 0;
  let wrong = 0;
  for (const c of cases) {
    const anchor = makeAnchor(c.before, c.quote.from, c.quote.to, "");
    const resolution = resolveAnchor(anchor, c.after, []);
    if (resolution.status !== "exact" && resolution.status !== "recovered") {
      missed += 1;
      continue;
    }
    const placed = { from: resolution.from, to: resolution.to };
    if (!c.expected || !overlaps(placed, c.expected)) {
      wrong += 1;
      continue;
    }
    correct += 1;
  }
  console.log(`correct: ${correct}, missed: ${missed}, wrong: ${wrong}`);
  strictEqual(wrong, 0, "a confident result was placed wrongly");
  strictEqual(correct > 0, true);
});
