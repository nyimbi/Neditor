import type { RfpRequirement } from "../businessDocuments.js";
import { makeAnchor, resolveAnchor } from "./anchors.js";

export interface RankedSection {
  id: string;
  title: string;
  text: string;
}

export type Coverage = "yes" | "partial" | "no";

export interface MatrixRow {
  requirement: RfpRequirement;
  covered: Coverage;
  sectionId: string | null;
  evidenceQuote: string | null;
  gap: string;
}

export const COMPLIANCE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["covered", "sectionId", "evidenceQuote", "gap"],
  properties: {
    covered: { enum: ["yes", "partial", "no"] },
    sectionId: { type: ["string", "null"] },
    evidenceQuote: { type: ["string", "null"] },
    gap: { type: "string" },
  },
} as const;

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
}

/** The three sections sharing the most 4+ letter words with the requirement. */
export function rankSections(
  requirement: RfpRequirement,
  sections: RankedSection[],
): RankedSection[] {
  const wanted = words(requirement.text);
  return sections
    .map((section) => {
      const shared = [...words(section.text)].filter((word) => wanted.has(word)).length;
      return { section, shared };
    })
    .filter((entry) => entry.shared > 0)
    .sort((a, b) => b.shared - a.shared || a.section.id.localeCompare(b.section.id))
    .slice(0, 3)
    .map((entry) => entry.section);
}

function quoteResolves(sectionText: string, quote: string): boolean {
  const from = sectionText.indexOf(quote);
  if (from < 0) return false;
  const anchor = makeAnchor(sectionText, from, from + quote.length, "");
  const resolution = resolveAnchor(anchor, sectionText, []);
  return resolution.status === "exact" || resolution.status === "recovered";
}

/**
 * Validate one model row. A `yes` or `partial` whose quote does not resolve in
 * the named section becomes `no` with gap `Evidence quote not found`.
 */
export function parseMatrixRow(
  json: string,
  requirement: RfpRequirement,
  sections: RankedSection[],
): MatrixRow | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { error: "The row is not JSON." };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { error: "The row is not an object." };
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!["covered", "sectionId", "evidenceQuote", "gap"].includes(key)) {
      return { error: `Unexpected key: ${key}.` };
    }
  }
  if (!["yes", "partial", "no"].includes(String(record.covered))) {
    return { error: "Invalid covered value." };
  }
  if (record.sectionId !== null && typeof record.sectionId !== "string") {
    return { error: "Invalid sectionId." };
  }
  if (record.evidenceQuote !== null && typeof record.evidenceQuote !== "string") {
    return { error: "Invalid evidenceQuote." };
  }
  if (typeof record.gap !== "string") {
    return { error: "Invalid gap." };
  }
  const row: MatrixRow = {
    requirement,
    covered: record.covered as Coverage,
    sectionId: record.sectionId as string | null,
    evidenceQuote: record.evidenceQuote as string | null,
    gap: record.gap,
  };
  if (row.covered !== "no") {
    const section = sections.find((candidate) => candidate.id === row.sectionId);
    if (
      !section ||
      !row.evidenceQuote ||
      !quoteResolves(section.text, row.evidenceQuote)
    ) {
      return {
        requirement,
        covered: "no",
        sectionId: row.sectionId,
        evidenceQuote: row.evidenceQuote,
        gap: "Evidence quote not found",
      };
    }
  }
  return row;
}

export interface ComplianceItem {
  id: string;
  source: "aiPass";
  severity: "blocker" | "warning";
  title: string;
  sectionId: string | null;
}

/**
 * Queue items: a `no` row with a disqualification risk is a blocker, every
 * other gap is a warning.
 */
export function matrixToReviewItems(rows: MatrixRow[]): ComplianceItem[] {
  return rows
    .filter((row) => row.covered !== "yes")
    .map((row) => ({
      id: `compliance:${row.requirement.id}`,
      source: "aiPass",
      severity:
        row.covered === "no" && row.requirement.disqualificationRisk ? "blocker" : "warning",
      title: `${row.requirement.text}${row.gap ? ` - ${row.gap}` : ""}`,
      sectionId: row.sectionId,
    }));
}
