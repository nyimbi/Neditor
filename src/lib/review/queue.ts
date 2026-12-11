import type { Proposal } from "../ai/runTypes.js";
import type { Section } from "../editor/structure.js";
import type { DocumentDiagnostic } from "../../types.js";
import type { Resolution } from "./anchors.js";
import type { Suggestion } from "./suggestions.js";
import type { Thread } from "./threads.js";

export type ReviewSource =
  | "comment"
  | "proposal"
  | "suggestion"
  | "diagnostic"
  | "citation"
  | "todo"
  | "readiness"
  | "aiPass";

export type ReviewSeverity = "blocker" | "warning" | "info";

export type ReviewAction =
  | "jump"
  | "accept"
  | "reject"
  | "reply"
  | "fix"
  | "resolve"
  | "dismiss";

export interface ReviewItem {
  id: string;
  source: ReviewSource;
  severity: ReviewSeverity;
  title: string;
  sectionId: string | null;
  from?: number;
  to?: number;
  status: "open" | "done" | "dismissed";
  actions: ReviewAction[];
}

/** An AI review finding; the pass that produces them is C06. */
export interface AiFinding {
  id: string;
  severity: ReviewSeverity;
  title: string;
  sectionId?: string | null;
  from?: number;
  to?: number;
}

export interface ReviewInputs {
  doc: string;
  sections: Section[];
  threads: Thread[];
  resolutions: Map<string, Resolution>;
  hunks: Proposal[];
  suggestions: Suggestion[];
  diagnostics: DocumentDiagnostic[];
  aiFindings: AiFinding[];
  dismissed: string[];
}

const SEVERITY_RANK: Record<ReviewSeverity, number> = {
  blocker: 0,
  warning: 1,
  info: 2,
};

function sectionAt(sections: Section[], position: number | undefined): string | null {
  if (position === undefined) return null;
  let best: Section | null = null;
  for (const section of sections) {
    if (position >= section.from && position <= section.to) {
      if (!best || section.from >= best.from) best = section;
    }
  }
  return best?.id ?? null;
}

function lineOffset(doc: string, line: number | null | undefined): number | undefined {
  if (!line || line < 1) return undefined;
  const lines = doc.split("\n");
  if (line > lines.length) return undefined;
  let offset = 0;
  for (let index = 0; index < line - 1; index += 1) offset += lines[index].length + 1;
  return offset;
}

function anchored(thread: Thread, resolutions: Map<string, Resolution>): number | undefined {
  const resolution = resolutions.get(thread.id);
  if (resolution && (resolution.status === "exact" || resolution.status === "recovered")) {
    return resolution.from;
  }
  return thread.anchor.start;
}

function title(text: string): string {
  const firstLine = text.trim().split("\n")[0] ?? "";
  return firstLine.length > 120 ? `${firstLine.slice(0, 117)}...` : firstLine;
}

/** One queue of everything that needs a reader's attention. */
export function collectReviewItems(inputs: ReviewInputs): ReviewItem[] {
  const items: ReviewItem[] = [];

  for (const thread of inputs.threads) {
    if (thread.status !== "open" && thread.status !== "inProgress") continue;
    const from = anchored(thread, inputs.resolutions);
    items.push({
      id: `comment:${thread.id}`,
      source: "comment",
      severity: "warning",
      title: title(thread.messages[0]?.body ?? "Comment"),
      sectionId: sectionAt(inputs.sections, from),
      from,
      to: from,
      status: "open",
      actions: ["jump", "reply", "resolve"],
    });
  }

  for (const proposal of inputs.hunks) {
    for (const hunk of proposal.hunks) {
      if (hunk.status !== "pending") continue;
      const from = proposal.target.from + hunk.from;
      const to = proposal.target.from + hunk.to;
      items.push({
        id: `proposal:${hunk.id}`,
        source: "proposal",
        severity: "warning",
        title: title(hunk.after || "Pending change"),
        sectionId: sectionAt(inputs.sections, from),
        from,
        to,
        status: "open",
        actions: ["jump", "accept", "reject"],
      });
    }
  }

  for (const suggestion of inputs.suggestions) {
    items.push({
      id: `suggestion:${suggestion.id}`,
      source: "suggestion",
      severity: "warning",
      title: title(inputs.doc.slice(suggestion.textFrom, suggestion.textTo) || "Suggestion"),
      sectionId: sectionAt(inputs.sections, suggestion.from),
      from: suggestion.from,
      to: suggestion.to,
      status: "open",
      actions: ["jump", "accept", "reject"],
    });
  }
  if (inputs.suggestions.length > 0) {
    items.push({
      id: "readiness:suggestions",
      source: "readiness",
      severity: "blocker",
      title: "Pending suggestions",
      sectionId: null,
      status: "open",
      actions: ["jump"],
    });
  }

  for (const [index, diagnostic] of inputs.diagnostics.entries()) {
    const severity: ReviewSeverity =
      diagnostic.severity === "error"
        ? "blocker"
        : diagnostic.severity === "warning"
          ? "warning"
          : "info";
    const from = lineOffset(inputs.doc, diagnostic.line);
    const citation = /citation|bibliograph/i.test(diagnostic.message);
    items.push({
      id: `diagnostic:${index}`,
      source: citation ? "citation" : "diagnostic",
      severity,
      title: title(diagnostic.message),
      sectionId: sectionAt(inputs.sections, from),
      from,
      to: from,
      status: "open",
      actions: ["jump", "dismiss"],
    });
  }

  for (const finding of inputs.aiFindings) {
    items.push({
      id: `aiPass:${finding.id}`,
      source: "aiPass",
      severity: finding.severity,
      title: title(finding.title),
      sectionId: finding.sectionId ?? sectionAt(inputs.sections, finding.from),
      from: finding.from,
      to: finding.to,
      status: inputs.dismissed.includes(finding.id) ? "dismissed" : "open",
      actions: ["jump", "dismiss"],
    });
  }

  for (const match of inputs.doc.matchAll(/\{\{todo[^}]*\}\}/g)) {
    const from = match.index ?? 0;
    items.push({
      id: `todo:${from}`,
      source: "todo",
      severity: "warning",
      title: title(match[0]),
      sectionId: sectionAt(inputs.sections, from),
      from,
      to: from + match[0].length,
      status: "open",
      actions: ["jump"],
    });
  }

  // Deduplicate by (source, from, to, title).
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = `${item.source}|${item.from ?? ""}|${item.to ?? ""}|${item.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return unique.sort((a, b) => {
    const severity = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (severity !== 0) return severity;
    if (a.from === undefined && b.from === undefined) return a.id.localeCompare(b.id);
    if (a.from === undefined) return 1;
    if (b.from === undefined) return -1;
    return a.from - b.from || a.id.localeCompare(b.id);
  });
}
