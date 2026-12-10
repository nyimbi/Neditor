import { test } from "node:test";
import { deepStrictEqual, strictEqual, throws } from "node:assert";
import { groupIssuesBySection, parseIssues } from "../src/lib/ai/documentIssues.js";

const SECTION_IDS = new Set(["intro", "methods", "results"]);

test("unknown section ids are dropped", () => {
  const issues = parseIssues(
    JSON.stringify({
      issues: [
        { sectionId: "intro", category: "clarity", severity: "low", summary: "tighten" },
        { sectionId: "missing", category: "clarity", severity: "low", summary: "nope" },
      ],
    }),
    SECTION_IDS,
  );
  strictEqual(issues.length, 1);
  strictEqual(issues[0].sectionId, "intro");
});

test("invalid JSON throws ai.badResponse", () => {
  throws(() => parseIssues("not json", SECTION_IDS), /ai\.badResponse/);
  throws(() => parseIssues(JSON.stringify({ issues: "nope" }), SECTION_IDS), /ai\.badResponse/);
});

test("invalid enum values drop the entry", () => {
  const issues = parseIssues(
    JSON.stringify({
      issues: [
        { sectionId: "intro", category: "style", severity: "low", summary: "bad category" },
        { sectionId: "intro", category: "clarity", severity: "urgent", summary: "bad severity" },
        { sectionId: "intro", category: "clarity", severity: "low", summary: 42 },
      ],
    }),
    SECTION_IDS,
  );
  strictEqual(issues.length, 0);
});

test("grouping by section keeps document order", () => {
  const issues = parseIssues(
    JSON.stringify({
      issues: [
        { sectionId: "results", category: "clarity", severity: "low", summary: "r" },
        { sectionId: "intro", category: "clarity", severity: "low", summary: "i" },
        { sectionId: "methods", category: "clarity", severity: "low", summary: "m" },
      ],
    }),
    new Set(["intro", "methods", "results"]),
  );
  deepStrictEqual(
    groupIssuesBySection(issues, ["intro", "methods", "results"]).map((issue) => issue.sectionId),
    ["intro", "methods", "results"],
  );
});
