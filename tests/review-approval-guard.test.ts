import { test } from "node:test";
import { strictEqual } from "node:assert";
import { hasApprovalChange, validateOutput } from "../src/lib/ai/validateOutput.js";

const original = "---\ntitle: T\nstatus: draft\n---\nBody.";

test("AI output cannot set approval", () => {
  strictEqual(hasApprovalChange(original, "---\ntitle: T\nstatus: approved\n---\nBody."), true);
  strictEqual(hasApprovalChange(original, "---\ntitle: T\nstatus: signed\n---\nBody."), true);
});

test("ordinary output and existing approval pass", () => {
  strictEqual(hasApprovalChange(original, "---\ntitle: T\nstatus: draft\n---\nBody changed."), false);
  strictEqual(
    hasApprovalChange("---\nstatus: approved\n---\n", "---\nstatus: approved\n---\n"),
    false,
  );
  strictEqual(hasApprovalChange(original, "No front matter at all."), false);
});

test("validateOutput reports a blocked approval warning", () => {
  const result = validateOutput({
    original,
    output: "---\ntitle: T\nstatus: approved\n---\nBody.",
    bundleText: "",
    intent: "rewrite",
    stop: "end",
  });
  const warning = result.warnings.find((entry) => entry.code === "approval");
  strictEqual(warning?.blocked, true);
});

test("validateOutput stays quiet for a normal edit", () => {
  const result = validateOutput({
    original,
    output: "---\ntitle: T\nstatus: draft\n---\nTighter body.",
    bundleText: "",
    intent: "tighten",
    stop: "end",
  });
  strictEqual(result.warnings.some((entry) => entry.code === "approval"), false);
});
