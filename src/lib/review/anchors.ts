// Anchoring and quote matching.
//
// The scoring follows the Hypothesis client's `match-quote.ts`, which is
// distributed under the BSD-2-Clause license:
//
//   Copyright (c) 2013, Hypothesis
//   All rights reserved.
//   Redistribution and use in source and binary forms, with or without
//   modification, are permitted provided that the following conditions are
//   met: redistributions of source code must retain the above copyright
//   notice, this list of conditions and the following disclaimer;
//   redistributions in binary form must reproduce the above copyright notice,
//   this list of conditions and the following disclaimer in the documentation
//   and/or other materials provided with the distribution.
//   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS
//   IS" AND ANY EXPRESS OR IMPLIED WARRANTIES ARE DISCLAIMED.
import search from "approx-string-match";
import type { Section } from "../editor/structure.js";

export interface Anchor {
  /** TextQuoteSelector, at most 1000 chars. */
  exact: string;
  /** 32 chars, 64 when the quote is under 8 chars. */
  prefix: string;
  suffix: string;
  /** TextPositionSelector hint, UTF-16. */
  start: number;
  end: number;
  /** Section id at creation; "" before the first heading. */
  headingPath: string;
}

export interface Candidate {
  from: number;
  to: number;
  score: number;
}

export type Resolution =
  | { status: "exact" | "recovered"; from: number; to: number; score: number }
  | { status: "ambiguous"; candidates: Candidate[] }
  | { status: "orphaned" };

const MAX_QUOTE = 1000;
const CONTEXT = 32;
const SHORT_CONTEXT = 64;
const SHORT_QUOTE = 8;
const ACCEPT_SCORE = 0.8;
const ACCEPT_MARGIN = 0.02;
const AMBIGUOUS_SCORE = 0.5;

function contextLength(quote: string): number {
  return quote.length < SHORT_QUOTE ? SHORT_CONTEXT : CONTEXT;
}

/** Build an anchor for a selection; a long quote keeps its first and last 500 chars. */
export function makeAnchor(
  doc: string,
  from: number,
  to: number,
  headingPath: string,
): Anchor {
  let exact = doc.slice(from, to);
  if (exact.length > MAX_QUOTE) exact = exact.slice(0, 500) + exact.slice(-500);
  const context = contextLength(exact);
  return {
    exact,
    prefix: doc.slice(Math.max(0, from - context), from),
    suffix: doc.slice(to, to + context),
    start: from,
    end: to,
    headingPath,
  };
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

/** 1 for identical context, falling to 0 as edits accumulate. Empty context is 1. */
function similarity(stored: string, actual: string): number {
  if (stored.length === 0) return 1;
  return Math.max(0, 1 - editDistance(stored, actual) / stored.length);
}

interface Scored extends Candidate {
  quote: number;
  prefix: number;
  suffix: number;
  position: number;
  errors: number;
}

function scoreCandidates(
  exact: string,
  prefix: string,
  suffix: string,
  start: number,
  doc: string,
): Scored[] {
  const found: Scored[] = [];
  const push = (from: number, to: number, errors: number) => {
    const quote = exact.length === 0 ? 0 : Math.max(0, 1 - errors / exact.length);
    const prefixScore = similarity(prefix, doc.slice(Math.max(0, from - prefix.length), from));
    const suffixScore = similarity(suffix, doc.slice(to, to + suffix.length));
    const position =
      doc.length === 0 ? 1 : 1 - Math.min(1, Math.abs(from - start) / doc.length);
    const score = (50 * quote + 20 * prefixScore + 20 * suffixScore + 2 * position) / 92;
    found.push({ from, to, quote, prefix: prefixScore, suffix: suffixScore, position, score, errors });
  };
  let index = doc.indexOf(exact);
  while (index >= 0) {
    push(index, index + exact.length, 0);
    index = doc.indexOf(exact, index + 1);
  }
  if (found.length === 0) {
    const maxErrors = Math.min(256, Math.floor(exact.length / 2));
    for (const match of search(doc, exact, maxErrors)) {
      push(match.start, match.end, match.errors);
    }
  }
  return found;
}

/** Collapse overlapping candidates, keeping the highest score in each cluster. */
function collapse(candidates: Scored[]): Scored[] {
  const sorted = [...candidates].sort((a, b) => a.from - b.from);
  const out: Scored[] = [];
  let cluster: Scored[] = [];
  const flush = () => {
    if (cluster.length === 0) return;
    cluster.sort((a, b) => b.score - a.score);
    out.push(cluster[0]);
    cluster = [];
  };
  for (const candidate of sorted) {
    if (cluster.length > 0 && candidate.from >= cluster[0].to) flush();
    cluster.push(candidate);
  }
  flush();
  return out;
}

function resolveOne(anchor: Anchor, doc: string, sections: Section[]): Resolution {
  let candidates = collapse(
    scoreCandidates(anchor.exact, anchor.prefix, anchor.suffix, anchor.start, doc),
  );
  if (candidates.length === 0) return { status: "orphaned" };
  candidates.sort((a, b) => b.score - a.score || a.from - b.from);

  // The heading path adds no score; it only breaks an exact tie.
  const tied = candidates.filter((candidate) => candidate.score === candidates[0].score);
  let tieBroken = false;
  if (tied.length > 1 && anchor.headingPath) {
    const section = sections.find((candidate) => candidate.id === anchor.headingPath);
    const preferred = section
      ? tied.find((candidate) => candidate.from >= section.from && candidate.to <= section.to)
      : undefined;
    if (preferred) {
      candidates = [preferred, ...candidates.filter((candidate) => candidate !== preferred)];
      tieBroken = true;
    }
  }

  const best = candidates[0];
  const second = candidates[1]?.score ?? 0;
  if (best.score >= ACCEPT_SCORE && (tieBroken || best.score - second >= ACCEPT_MARGIN)) {
    const exact = best.errors === 0 && best.prefix === 1 && best.suffix === 1;
    return { status: exact ? "exact" : "recovered", from: best.from, to: best.to, score: best.score };
  }
  if (best.score >= AMBIGUOUS_SCORE) {
    return {
      status: "ambiguous",
      candidates: candidates.slice(0, 5).map(({ from, to, score }) => ({ from, to, score })),
    };
  }
  return { status: "orphaned" };
}

/**
 * Resolve an anchor against the current document. Quotes over 1000 characters
 * resolve their first and last 500 characters separately and require both, in
 * order. Stored values are never rewritten or dropped here.
 */
export function resolveAnchor(anchor: Anchor, doc: string, sections: Section[]): Resolution {
  if (anchor.end - anchor.start > MAX_QUOTE) {
    const first: Anchor = { ...anchor, exact: anchor.exact.slice(0, 500), suffix: "" };
    const last: Anchor = { ...anchor, exact: anchor.exact.slice(-500), prefix: "" };
    const head = resolveOne(first, doc, sections);
    const tail = resolveOne(last, doc, sections);
    if (
      head.status === "ambiguous" ||
      head.status === "orphaned" ||
      tail.status === "ambiguous" ||
      tail.status === "orphaned"
    ) {
      const ambiguous = [head, tail].find((resolution) => resolution.status === "ambiguous");
      return ambiguous ?? { status: "orphaned" };
    }
    if (head.from >= tail.from) return { status: "orphaned" };
    return {
      status: "recovered",
      from: head.from,
      to: tail.to,
      score: Math.min(head.score, tail.score),
    };
  }
  return resolveOne(anchor, doc, sections);
}
