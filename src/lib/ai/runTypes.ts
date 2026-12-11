export type AiIntent = "continue" | "rewrite" | "tighten" | "expand" | "tone" | "summarize" | "augment" | "custom";
export type AiScope = "cursor" | "selection" | "block" | "section" | "document";
export type WarningCode = "approval" | "grounding" | "lostCitation" | "lostFootnote" | "lostLink" | "lostDirective" | "lostNumber" | "newUrl" | "unbalancedFence" | "length" | "truncated";
export interface Warning { code: WarningCode; detail: string; blocked: boolean }
export interface Hunk { id: string; from: number; to: number; before: string; after: string; status: "pending" | "accepted" | "rejected" | "conflicted" }
export interface Proposal { id: string; runId: string; docId: string; baseRevision: number; target: { from: number; to: number }; original: string; replacement: string; hunks: Hunk[]; warnings: Warning[] }
export type RunState =
  | { s: "preparing" } | { s: "streaming"; text: string } | { s: "review"; proposal: Proposal }
  | { s: "done"; outcome: "applied" | "partial" | "rejected" } | { s: "cancelled" }
  | { s: "error"; code: string; message: string; retriable: boolean };
export type RunEvent =
  | { e: "started" } | { e: "delta"; text: string } | { e: "proposed"; proposal: Proposal }
  | { e: "hunk"; id: string; status: Hunk["status"] } | { e: "finish" } | { e: "cancel" }
  | { e: "fail"; code: string; message: string; retriable: boolean };
