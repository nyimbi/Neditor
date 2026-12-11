import type { RunRecord } from "./runRecord.js";

export interface UsageSummary {
  runs: number;
  acceptRate: number | null;
  partialRate: number | null;
  undoneWithin60sRate: number | null;
  conflictRate: number | null;
  p50FirstTokenMs: number | null;
  truncationRate: number | null;
  thumbsUp: number;
  thumbsDown: number;
}

function rate(count: number, total: number): number | null {
  return total === 0 ? null : count / total;
}

/** Median of the values, or null when there are none. */
export function p50(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

/** Aggregate locally stored run records. Every rate is null with no data. */
export function summarise(records: RunRecord[]): UsageSummary {
  const total = records.length;
  const firstTokens = records
    .map((record) => record.msToFirstToken)
    .filter((value): value is number => typeof value === "number");
  const measuredUndo = records.filter((record) => record.undoneWithin60s !== null);
  return {
    runs: total,
    acceptRate: rate(records.filter((record) => record.outcome === "applied").length, total),
    partialRate: rate(records.filter((record) => record.outcome === "partial").length, total),
    undoneWithin60sRate: rate(
      measuredUndo.filter((record) => record.undoneWithin60s === true).length,
      measuredUndo.length,
    ),
    conflictRate: rate(
      records.filter((record) => record.hunks.conflicted > 0).length,
      total,
    ),
    p50FirstTokenMs: p50(firstTokens),
    truncationRate: rate(
      records.filter((record) => record.parts.some((part) => part.truncated)).length,
      total,
    ),
    thumbsUp: records.filter((record) => record.feedback === "up").length,
    thumbsDown: records.filter((record) => record.feedback === "down").length,
  };
}

/** A percentage, or an en dash when there is no data. */
export function formatPercent(value: number | null): string {
  return value === null ? "–" : `${Math.round(value * 100)}%`;
}

/** Milliseconds, or an en dash when there is no data. */
export function formatMs(value: number | null): string {
  return value === null ? "–" : `${value} ms`;
}
