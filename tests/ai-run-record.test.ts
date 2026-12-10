import { test } from "node:test";
import { strictEqual } from "node:assert";
import { toRunRecord, serializeAiAssistedMarker } from "../src/lib/ai/runRecord.js";
import type { ContextBundle } from "../src/lib/ai/context.js";

function bundle(): ContextBundle {
  return {
    intent: "rewrite",
    scope: "selection",
    target: { from: 0, to: 5 },
    parts: [
      { kind: "instruction", text: "secret instruction text", tokens: 12, truncated: false, omitted: false },
      { kind: "target", text: "secret target text", tokens: 100, truncated: false, omitted: false },
    ],
    sources: [],
    budget: 1000,
    totalTokens: 112,
  };
}

test("the run record carries no document or instruction text", () => {
  const record = toRunRecord({
    runId: "run-1",
    docPath: "/tmp/secret-document.md",
    promptVersion: 1,
    provider: "ollama",
    model: "llama3.1:8b",
    intent: "rewrite",
    scope: "selection",
    grounding: "free",
    bundle: bundle(),
    sourceDescriptors: [{ id: "src-1", kind: "document", title: "Doc", locator: "intro", hash: "abc" }],
    usage: { input: 100, output: 50, cacheRead: 0 },
    msToFirstToken: 42,
    msTotal: 123,
    outcome: "applied",
    hunks: { accepted: 2, rejected: 0, conflicted: 0 },
    undoneWithin60s: false,
    feedback: "up",
  });
  const serialized = JSON.stringify(record);
  strictEqual(serialized.includes("secret instruction text"), false);
  strictEqual(serialized.includes("secret target text"), false);
  strictEqual(serialized.includes("/tmp/secret-document.md"), false);
  strictEqual(record.parts[0].kind, "instruction");
  strictEqual(record.parts[0].tokens, 12);
  strictEqual(record.sources.length, 1);
});

test("each outcome round-trips through the record", () => {
  for (const outcome of ["applied", "partial", "rejected", "cancelled", "error"] as const) {
    const record = toRunRecord({
      runId: "run-1",
      docPath: null,
      promptVersion: 1,
      provider: "ollama",
      model: "llama3.1:8b",
      intent: "rewrite",
      scope: "selection",
      grounding: "free",
      bundle: bundle(),
      sourceDescriptors: [],
      usage: null,
      msToFirstToken: null,
      msTotal: 1,
      outcome,
      hunks: { accepted: 0, rejected: 0, conflicted: 0 },
      undoneWithin60s: null,
      feedback: null,
    });
    strictEqual(record.outcome, outcome);
  }
});

test("the provenance marker is stable", () => {
  strictEqual(
    serializeAiAssistedMarker({ provider: "ollama", model: "llama3.1:8b", promptSummary: "rewrite" }),
    "<!-- ai-assisted: status=unreviewed | source=ollama/llama3.1:8b | promptSummary=rewrite -->",
  );
});
