import { parseStructured } from "./structured.js";
void parseStructured;

export interface Issue {
  id: string;
  sectionId: string;
  category: "clarity" | "structure" | "consistency" | "redundancy" | "tone";
  severity: "low" | "medium" | "high";
  summary: string;
}

const CATEGORIES = new Set<Issue["category"]>([
  "clarity",
  "structure",
  "consistency",
  "redundancy",
  "tone",
]);
const SEVERITIES = new Set<Issue["severity"]>(["low", "medium", "high"]);

function validateIssue(value: unknown): Issue | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.sectionId !== "string") return null;
  if (typeof record.category !== "string" || !CATEGORIES.has(record.category as Issue["category"])) return null;
  if (typeof record.severity !== "string" || !SEVERITIES.has(record.severity as Issue["severity"])) return null;
  if (typeof record.summary !== "string") return null;
  return {
    id: `${record.sectionId}:${record.category}:${record.summary.slice(0, 40)}`,
    sectionId: record.sectionId,
    category: record.category as Issue["category"],
    severity: record.severity as Issue["severity"],
    summary: record.summary,
  };
}

export function parseIssues(text: string, sectionIds: Set<string>): Issue[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.includes("```") ? text.replace(/^```[^\n]*\n/, "").replace(/\n```$/, "") : text);
  } catch (error) {
    throw new Error(`ai.badResponse: ${error instanceof Error ? error.message : String(error)}`);
  }
  const record = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  if (!record || !Array.isArray(record.issues)) {
    throw new Error("ai.badResponse: expected an issues array");
  }
  const issues: Issue[] = [];
  for (const entry of record.issues) {
    const issue = validateIssue(entry);
    if (!issue) continue;
    if (!sectionIds.has(issue.sectionId)) continue;
    issues.push(issue);
  }
  return issues;
}

export function groupIssuesBySection(issues: Issue[], sectionIds: string[]): Issue[] {
  const known = new Set(sectionIds);
  return issues
    .filter((issue) => known.has(issue.sectionId))
    .sort((a, b) => sectionIds.indexOf(a.sectionId) - sectionIds.indexOf(b.sectionId));
}

export async function runDocumentIssues(
  initial: () => Promise<string>,
  repair: (message: string) => Promise<string>,
  sectionIds: Set<string>,
): Promise<Issue[]> {
  try {
    return parseIssues(await initial(), sectionIds);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return parseIssues(await repair(message), sectionIds);
  }
}
