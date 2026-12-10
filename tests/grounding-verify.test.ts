import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { sentenceRanges } from "../src/lib/grounding/capture.js";
import { verify } from "../src/lib/grounding/verify.js";
import type { Source } from "../src/lib/grounding/sources.js";

function source(id: string, text: string): Source {
  return {
    id,
    kind: "chunk",
    title: "T",
    locator: {},
    text,
    hash: `h-${id}`,
    trusted: false,
  };
}

/** A tag citation on the sentence containing `needle`. */
function citeAt(clean: string, needle: string, sourceId: string) {
  const sentence = sentenceRanges(clean).find((s) =>
    clean.slice(s.from, s.to).includes(needle),
  );
  if (!sentence) throw new Error(`no sentence for ${needle}`);
  return { sourceId, sentence, citedText: null };
}

test("a fabricated source id is a blocker and is dropped", () => {
  const clean = "Claim one. Claim two.";
  const { issues } = verify(clean, [citeAt(clean, "Claim two", "S9")], [], "prefer");
  strictEqual(issues.length, 1);
  strictEqual(issues[0].kind, "unknownSource");
  strictEqual(issues[0].severity, "blocker");
});

test("an altered number is unsupported", () => {
  const clean = "The value is 43.";
  const { issues } = verify(
    clean,
    [citeAt(clean, "value", "S1")],
    [source("S1", "The value is 42.")],
    "prefer",
  );
  strictEqual(issues.length, 1);
  strictEqual(issues[0].kind, "unsupportedDetail");
  strictEqual(issues[0].severity, "warning");
  strictEqual(issues[0].detail, "43");
});

test("the same altered number blocks in strict", () => {
  const clean = "The value is 43.";
  const { issues } = verify(
    clean,
    [citeAt(clean, "value", "S1")],
    [source("S1", "The value is 42.")],
    "strict",
  );
  strictEqual(issues[0].severity, "blocker");
});

test("a number with thousands separators matches", () => {
  const clean = "It cost 1,000 dollars.";
  const { issues } = verify(
    clean,
    [citeAt(clean, "cost", "S1")],
    [source("S1", "It cost 1000 dollars.")],
    "prefer",
  );
  deepStrictEqual(issues, []);
});

test("a quotation not in the source is unsupported", () => {
  const clean = 'It said "exact words" here.';
  const { issues } = verify(
    clean,
    [citeAt(clean, "said", "S1")],
    [source("S1", "It said something else.")],
    "prefer",
  );
  strictEqual(issues.some((i) => i.kind === "unsupportedDetail"), true);
});

test("an uncited date gets a todo in strict", () => {
  const clean = "In 2024 the policy changed.";
  const { text, issues } = verify(clean, [], [], "strict");
  strictEqual(text, "In 2024 the policy changed. {{todo: source needed}}");
  strictEqual(issues[0].kind, "uncited");
});

test("the same date in prefer is left alone", () => {
  const clean = "In 2024 the policy changed.";
  const { text, issues } = verify(clean, [], [], "prefer");
  strictEqual(text, clean);
  deepStrictEqual(issues, []);
});

test("API cited text missing from the source is a blocker", () => {
  const clean = "Alpha beta. Gamma delta.";
  const sentence = sentenceRanges(clean)[1];
  const { issues } = verify(
    clean,
    [{ sourceId: "S1", sentence, citedText: "not present" }],
    [source("S1", "Gamma delta.")],
    "prefer",
  );
  strictEqual(issues[0].kind, "citedTextMissing");
  strictEqual(issues[0].severity, "blocker");
});
