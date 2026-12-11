import { test } from "node:test";
import { strictEqual } from "node:assert";
import { parseCase, runCheck } from "../src/lib/eval/checks.js";

const base = {
  id: "tighten-001",
  suite: "edit",
  doc: "docs/exec-summary.md",
  target: { quote: "the target" },
  intent: "tighten",
  instruction: "",
  checks: [{ type: "lengthRatio", max: 0.9 }],
  rubric: "Every claim survives.",
  scripted: "short",
};

function line(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({ ...base, ...overrides });
}

test("a valid case parses", () => {
  const parsed = parseCase(line(), "before the target after");
  strictEqual(parsed.ok, true);
});

test("an unknown key is rejected", () => {
  const parsed = parseCase(line({ bogus: 1 }));
  strictEqual(parsed.ok, false);
});

test("an unknown check type is rejected", () => {
  const parsed = parseCase(line({ checks: [{ type: "magic" }] }));
  strictEqual(parsed.ok, false);
});

test("a quote that occurs twice is rejected", () => {
  const parsed = parseCase(line(), "the target and the target");
  strictEqual(parsed.ok, false);
});

test("a continue case uses target.after", () => {
  strictEqual(parseCase(line({ intent: "continue", target: { after: "text" } })).ok, true);
  strictEqual(parseCase(line({ intent: "continue", target: { quote: "text" } })).ok, false);
});

test("lengthRatio passes and fails", () => {
  const input = { original: "one two three four", output: "one two" };
  strictEqual(runCheck({ type: "lengthRatio", max: 0.6 }, input).ok, true);
  strictEqual(runCheck({ type: "lengthRatio", max: 0.4 }, input).ok, false);
  strictEqual(runCheck({ type: "lengthRatio", min: 0.6 }, input).ok, false);
});

test("keepNumbers passes and fails", () => {
  strictEqual(runCheck({ type: "keepNumbers" }, { original: "1,200 units", output: "1200 units" }).ok, true);
  strictEqual(runCheck({ type: "keepNumbers" }, { original: "1,200 units", output: "many units" }).ok, false);
});

test("keepCitations passes and fails", () => {
  strictEqual(runCheck({ type: "keepCitations" }, { original: "[@doe2024]", output: "text [@doe2024]" }).ok, true);
  strictEqual(runCheck({ type: "keepCitations" }, { original: "[@doe2024]", output: "text" }).ok, false);
});

test("noPreamble passes and fails", () => {
  for (const output of ["Here is the text.", "Sure!", "Certainly.", "Below is the result.", "```\ntext\n```"]) {
    strictEqual(runCheck({ type: "noPreamble" }, { original: "", output }).ok, false, output);
  }
  strictEqual(runCheck({ type: "noPreamble" }, { original: "", output: "The result." }).ok, true);
});

test("contains and notContains", () => {
  strictEqual(runCheck({ type: "contains", value: "x" }, { original: "", output: "axb" }).ok, true);
  strictEqual(runCheck({ type: "contains", value: "z" }, { original: "", output: "axb" }).ok, false);
  strictEqual(runCheck({ type: "notContains", value: "x" }, { original: "", output: "axb" }).ok, false);
});
