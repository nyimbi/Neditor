import { test } from "node:test";
import { strictEqual } from "node:assert";
import { formatMs, formatPercent, summarise } from "../src/lib/ai/usage.js";
import type { RunRecord } from "../src/lib/ai/runRecord.js";

function record(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    runId: "r",
    docPathHash: "",
    at: "2026-01-01T00:00:00Z",
    promptVersion: 2,
    provider: "ollama",
    model: "m",
    intent: "rewrite",
    scope: "block",
    grounding: "free",
    parts: [{ kind: "target", tokens: 10, truncated: false, omitted: false }],
    sources: [],
    usage: null,
    msToFirstToken: 100,
    msTotal: 500,
    outcome: "applied",
    hunks: { accepted: 1, rejected: 0, conflicted: 0 },
    undoneWithin60s: null,
    feedback: null,
    ...overrides,
  };
}

test("every rate on a fixture", () => {
  const summary = summarise([
    record({ outcome: "applied", msToFirstToken: 100, feedback: "up" }),
    record({ outcome: "applied", msToFirstToken: 300 }),
    record({ outcome: "partial", msToFirstToken: 200, undoneWithin60s: true }),
    record({ outcome: "rejected", msToFirstToken: null, hunks: { accepted: 0, rejected: 1, conflicted: 1 }, parts: [{ kind: "target", tokens: 5, truncated: true, omitted: false }], feedback: "down" }),
  ]);
  strictEqual(summary.runs, 4);
  strictEqual(summary.acceptRate, 0.5);
  strictEqual(summary.partialRate, 0.25);
  strictEqual(summary.undoneWithin60sRate, 1);
  strictEqual(summary.conflictRate, 0.25);
  strictEqual(summary.p50FirstTokenMs, 200);
  strictEqual(summary.truncationRate, 0.25);
  strictEqual(summary.thumbsUp, 1);
  strictEqual(summary.thumbsDown, 1);
});

test("an empty list gives dashes, not NaN", () => {
  const summary = summarise([]);
  strictEqual(summary.runs, 0);
  strictEqual(summary.acceptRate, null);
  strictEqual(summary.partialRate, null);
  strictEqual(summary.undoneWithin60sRate, null);
  strictEqual(summary.conflictRate, null);
  strictEqual(summary.p50FirstTokenMs, null);
  strictEqual(summary.truncationRate, null);
  strictEqual(formatPercent(summary.acceptRate), "–");
  strictEqual(formatMs(summary.p50FirstTokenMs), "–");
  strictEqual(formatPercent(0.5), "50%");
  strictEqual(formatMs(120), "120 ms");
});

test("the undo rate ignores unmeasured records", () => {
  const summary = summarise([record({ undoneWithin60s: null }), record({ undoneWithin60s: false })]);
  strictEqual(summary.undoneWithin60sRate, 0);
});
