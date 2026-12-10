import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { captureCitations } from "../src/lib/grounding/capture.js";

test("a tag after the period attaches to that sentence", () => {
  const { clean, cites } = captureCitations("First claim. Second claim. [[S1]]");
  strictEqual(clean, "First claim. Second claim.");
  strictEqual(cites.length, 1);
  strictEqual(cites[0].sourceId, "S1");
  strictEqual(cites[0].sentence.from, 13);
});

test("a tag before the period attaches to the same sentence", () => {
  const { clean, cites } = captureCitations("First claim [[S1]]. More text.");
  strictEqual(clean, "First claim. More text.");
  strictEqual(cites.length, 1);
  strictEqual(cites[0].sourceId, "S1");
  strictEqual(cites[0].sentence.from, 0);
});

test("two tags give two citations", () => {
  const { clean, cites } = captureCitations("Claim. [[S1]] [[S2]]");
  strictEqual(clean, "Claim.");
  deepStrictEqual(
    cites.map((c) => c.sourceId),
    ["S1", "S2"],
  );
});

test("tags inside a code fence are untouched", () => {
  const { clean, cites } = captureCitations("```\n[[S1]]\n```\n\nText.");
  strictEqual(clean, "```\n[[S1]]\n```\n\nText.");
  strictEqual(cites.length, 0);
});

test("tags inside inline code are untouched", () => {
  const { clean, cites } = captureCitations("Use `[[S1]]` literally.");
  strictEqual(clean, "Use `[[S1]]` literally.");
  strictEqual(cites.length, 0);
});

test("API citation events attach to the sentence at their position", () => {
  const { cites } = captureCitations("Alpha beta. Gamma delta.", [
    { sourceId: "S1", citedText: "Gamma", position: 12 },
  ]);
  strictEqual(cites.length, 1);
  strictEqual(cites[0].sentence.from, 12);
  strictEqual(cites[0].citedText, "Gamma");
});

test("an API event without a position finds its cited text", () => {
  const { cites } = captureCitations("Alpha beta. Gamma delta.", [
    { sourceId: "S2", citedText: "Gamma" },
  ]);
  strictEqual(cites[0].sentence.from, 12);
});
