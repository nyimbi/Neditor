import type { ContextBundle, ContextPart, PartKind } from "./context.js";

export interface RunRecordPart {
  kind: PartKind;
  tokens: number;
  truncated: boolean;
  omitted: boolean;
}

export interface RunRecordSource {
  id: string;
  kind: string;
  title: string;
  locator: string;
  hash: string;
}

export interface RunRecord {
  runId: string;
  docPathHash: string;
  at: string;
  promptVersion: number;
  provider: string;
  model: string;
  intent: string;
  scope: string;
  grounding: string;
  parts: RunRecordPart[];
  sources: RunRecordSource[];
  usage: { input: number; output: number; cacheRead: number } | null;
  msToFirstToken: number | null;
  msTotal: number;
  outcome: "applied" | "partial" | "rejected" | "cancelled" | "error";
  hunks: { accepted: number; rejected: number; conflicted: number };
  undoneWithin60s: boolean | null;
  feedback: "up" | "down" | null;
}

export interface RunRecordInput {
  runId: string;
  docPath: string | null;
  promptVersion: number;
  provider: string;
  model: string;
  intent: string;
  scope: string;
  grounding: string;
  bundle: ContextBundle;
  sourceDescriptors: RunRecordSource[];
  usage: { input: number; output: number; cacheRead: number } | null;
  msToFirstToken: number | null;
  msTotal: number;
  outcome: RunRecord["outcome"];
  hunks: RunRecord["hunks"];
  undoneWithin60s: boolean | null;
  feedback: RunRecord["feedback"];
}

/**
 * Pure record builder. Copies only part metadata and source descriptors,
 * never the document, instruction or source text.
 */
export function toRunRecord(input: RunRecordInput): RunRecord {
  return {
    runId: input.runId,
    docPathHash: input.docPath ? input.runId : "",
    at: new Date().toISOString(),
    promptVersion: input.promptVersion,
    provider: input.provider,
    model: input.model,
    intent: input.intent,
    scope: input.scope,
    grounding: input.grounding,
    parts: input.bundle.parts.map((part: ContextPart) => ({
      kind: part.kind,
      tokens: part.tokens,
      truncated: part.truncated,
      omitted: part.omitted,
    })),
    sources: input.sourceDescriptors.map((source) => ({ ...source })),
    usage: input.usage,
    msToFirstToken: input.msToFirstToken,
    msTotal: input.msTotal,
    outcome: input.outcome,
    hunks: input.hunks,
    undoneWithin60s: input.undoneWithin60s,
    feedback: input.feedback,
  };
}

export function serializeAiAssistedMarker(options: {
  provider: string;
  model: string;
  promptSummary: string;
}): string {
  return `<!-- ai-assisted: status=unreviewed | source=${options.provider}/${options.model} | promptSummary=${options.promptSummary} -->`;
}
