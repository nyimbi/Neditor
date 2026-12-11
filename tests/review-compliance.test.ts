import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  matrixToReviewItems,
  parseMatrixRow,
  rankSections,
} from "../src/lib/review/compliance.js";
import type { RfpRequirement } from "../src/lib/businessDocuments.js";

function requirement(overrides: Partial<RfpRequirement> = {}): RfpRequirement {
  return {
    id: "r1",
    requirementType: "MANDATORY",
    category: "security",
    text: "The vendor must provide encryption at rest for stored records.",
    sourceLine: 1,
    sourceExcerpt: "",
    disqualificationRisk: false,
    confidence: "high",
    responseStrategy: "",
    evidenceNeeded: "",
    owner: "",
    ...overrides,
  };
}

const sections = [
  { id: "intro", title: "Intro", text: "A short introduction about the project." },
  { id: "security", title: "Security", text: "We provide encryption at rest for every stored record." },
  { id: "pricing", title: "Pricing", text: "The pricing table covers records and storage costs." },
  { id: "other", title: "Other", text: "Unrelated content about team size." },
];

test("sections rank by shared 4+ letter words", () => {
  const ranked = rankSections(requirement(), sections);
  strictEqual(ranked[0].id, "security");
  strictEqual(ranked.length <= 3, true);
  strictEqual(ranked.some((section) => section.id === "other"), false);
});

test("a yes whose quote is missing downgrades to no", () => {
  const row = parseMatrixRow(
    JSON.stringify({ covered: "yes", sectionId: "security", evidenceQuote: "not in the section", gap: "" }),
    requirement(),
    sections,
  );
  if ("error" in row) throw new Error(row.error);
  strictEqual(row.covered, "no");
  strictEqual(row.gap, "Evidence quote not found");
});

test("a partial with a resolving quote stays", () => {
  const row = parseMatrixRow(
    JSON.stringify({ covered: "partial", sectionId: "security", evidenceQuote: "encryption at rest", gap: "Only stored records." }),
    requirement(),
    sections,
  );
  if ("error" in row) throw new Error(row.error);
  strictEqual(row.covered, "partial");
});

test("an unknown section downgrades", () => {
  const row = parseMatrixRow(
    JSON.stringify({ covered: "yes", sectionId: "missing", evidenceQuote: "x", gap: "" }),
    requirement(),
    sections,
  );
  if ("error" in row) throw new Error(row.error);
  strictEqual(row.covered, "no");
});

test("a malformed row is an error", () => {
  strictEqual("error" in parseMatrixRow("{}", requirement(), sections), true);
  strictEqual("error" in parseMatrixRow("{oops", requirement(), sections), true);
});

test("a no row with disqualification risk is a blocker, other gaps are warnings", () => {
  const risky = requirement({ id: "risky", disqualificationRisk: true });
  const safe = requirement({ id: "safe" });
  const rows = [
    { requirement: risky, covered: "no" as const, sectionId: null, evidenceQuote: null, gap: "Missing." },
    { requirement: safe, covered: "partial" as const, sectionId: "security", evidenceQuote: "x", gap: "Partial." },
    { requirement: safe, covered: "yes" as const, sectionId: "security", evidenceQuote: "x", gap: "" },
  ];
  const items = matrixToReviewItems(rows);
  strictEqual(items.length, 2);
  strictEqual(items[0].severity, "blocker");
  strictEqual(items[1].severity, "warning");
  deepStrictEqual(items.map((item) => item.source), ["aiPass", "aiPass"]);
});
