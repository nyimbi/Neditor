import { test } from "node:test";
import { strictEqual } from "node:assert";
import { runDeterministicPasses } from "../src/lib/review/passes.js";

async function passes(doc: string, overrides: { diagnostics?: any[]; pendingSuggestions?: number } = {}) {
  return runDeterministicPasses({
    doc,
    diagnostics: overrides.diagnostics ?? [],
    pendingSuggestions: overrides.pendingSuggestions ?? 0,
  });
}

test("a clean document returns nothing", async () => {
  const findings = await passes("# Title\n\nA normal paragraph with a [named link](https://example.com).\n");
  strictEqual(findings.length, 0);
});

test("a compiler error is a readiness blocker", async () => {
  const findings = await passes("# T\n\nBad line.\n", {
    diagnostics: [{ severity: "error", message: "Broken include", line: 3 }],
  });
  const blocker = findings.find((f) => f.pass === "readiness" && f.severity === "blocker");
  strictEqual(blocker?.problem, "Broken include");
  strictEqual(blocker?.from, 5);
});

test("a broken link diagnostic is a readiness warning", async () => {
  const findings = await passes("# T\n", {
    diagnostics: [{ severity: "warning", message: "Missing image: a.png", line: 1 }],
  });
  strictEqual(findings[0].severity, "warning");
});

test("a TODO is a readiness warning", async () => {
  const findings = await passes("# T\n\nClaim {{todo: source needed}}.\n");
  const todo = findings.find((f) => f.problem.includes("TODO"));
  strictEqual(todo?.severity, "warning");
  strictEqual(todo?.from, 11);
});

test("pending suggestions are a readiness blocker", async () => {
  const findings = await passes("# T\n", { pendingSuggestions: 2 });
  strictEqual(findings[0].severity, "blocker");
  strictEqual(findings[0].problem.includes("2 pending"), true);
});

test("an image with empty alt text is an accessibility warning", async () => {
  const findings = await passes("# T\n\n![](a.png)\n");
  const image = findings.find((f) => f.pass === "accessibility");
  strictEqual(image?.severity, "warning");
  strictEqual(image?.fix, "Describe the image.");
});

test("an image inside a fence is ignored", async () => {
  const findings = await passes("# T\n\n```\n![](a.png)\n```\n");
  strictEqual(findings.length, 0);
});

test("a heading level jump is an accessibility warning", async () => {
  const findings = await passes("# T\n\n### Deep\n");
  strictEqual(findings[0].problem.includes("jumps"), true);
});

test("vague link text is informational", async () => {
  const findings = await passes("# T\n\nSee [here](https://example.com/docs).\n");
  const link = findings.find((f) => f.pass === "accessibility");
  strictEqual(link?.severity, "info");
});

test("the hash is stable across runs", async () => {
  const first = await passes("# T\n\n![](a.png)\n");
  const second = await passes("# T\n\n![](a.png)\n");
  strictEqual(first[0].hash, second[0].hash);
  strictEqual(first[0].hash.length, 64);
});

test("an invented quote is dropped by the model pass parser", async () => {
  const { parsePassFindings } = await import("../src/lib/review/passes.js");
  const result = await parsePassFindings(
    "evidence",
    JSON.stringify({
      findings: [
        { quote: "this text is not in the section", severity: "warning", problem: "p", fix: null, risk: "r" },
        { quote: "The budget", severity: "warning", problem: "p", fix: null, risk: "r" },
      ],
    }),
    "The budget is 100.",
  );
  strictEqual(result.findings.length, 1);
  strictEqual(result.findings[0].from, 0);
  strictEqual(result.findings[0].to, "The budget".length);
});

test("a dismissed finding stays hidden", async () => {
  const { visibleFindings } = await import("../src/lib/review/passes.js");
  const finding = { hash: "abc" } as never;
  strictEqual(visibleFindings([finding], ["abc"]).length, 0);
  strictEqual(visibleFindings([finding], []).length, 1);
});

test("a malformed pass response is an error", async () => {
  const { parsePassFindings } = await import("../src/lib/review/passes.js");
  strictEqual((await parsePassFindings("clarity", "{oops", "text")).error !== undefined, true);
  strictEqual((await parsePassFindings("clarity", "{}", "text")).error !== undefined, true);
});
