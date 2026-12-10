import { sentenceRanges, type CapturedCite, type SentenceRange } from "./capture.js";
import type { Source } from "./sources.js";

export type GroundingMode = "free" | "prefer" | "strict";

export type VerifyIssueKind =
  | "unknownSource"
  | "citedTextMissing"
  | "unsupportedDetail"
  | "uncited";

export interface VerifyIssue {
  severity: "blocker" | "warning";
  kind: VerifyIssueKind;
  sentence: string;
  detail: string;
}

export interface VerifyResult {
  text: string;
  issues: VerifyIssue[];
}

const MONTHS =
  /(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)/i;

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

interface Detail {
  value: string;
  numeric: boolean;
}

/** Numbers, quoted strings and capitalised multiword names in a sentence. */
function details(sentence: string): Detail[] {
  const out: Detail[] = [];
  const push = (value: string, numeric: boolean) => {
    const trimmed = value.trim();
    if (trimmed) out.push({ value: trimmed, numeric });
  };
  for (const match of sentence.matchAll(/\d+(?:[.,]\d+)*/g)) push(match[0], true);
  for (const match of sentence.matchAll(/"([^"]+)"|“([^”]+)”/g)) {
    push(match[1] ?? match[2] ?? "", false);
  }
  for (const match of sentence.matchAll(/\b[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+)+/g)) {
    push(match[0], false);
  }
  return out;
}

/** Whether a sentence carries something a source would have to support. */
function hasDetail(sentence: string): boolean {
  return /\d/.test(sentence) || /"[^"]+"|“[^”]+”/.test(sentence) || MONTHS.test(sentence);
}

/** Case and whitespace insensitive; numbers also ignore thousands separators. */
function occurs(detail: Detail, text: string): boolean {
  if (detail.numeric) {
    return text
      .replace(/[,\s]/g, "")
      .includes(detail.value.replace(/[,\s]/g, ""));
  }
  return normalize(text).includes(normalize(detail.value));
}

function sentenceText(clean: string, sentence: SentenceRange): string {
  return clean.slice(sentence.from, sentence.to).trim();
}

/**
 * Check the surface details of the cited text, not logical entailment.
 *
 * An unknown source id drops its citation (blocker). An API citation whose
 * text does not occur in its source is a blocker. For tag citations, every
 * number, quoted string and capitalised name must occur in a cited source;
 * a miss is `unsupportedDetail` (a blocker in strict, a warning otherwise).
 * In strict, a sentence with a number, date or quotation and no citation gets
 * `{{todo: source needed}}` appended.
 */
export function verify(
  clean: string,
  cites: CapturedCite[],
  sources: Source[],
  mode: GroundingMode,
): VerifyResult {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const issues: VerifyIssue[] = [];
  const valid: CapturedCite[] = [];
  for (const cite of cites) {
    const source = byId.get(cite.sourceId);
    if (!source) {
      issues.push({
        severity: "blocker",
        kind: "unknownSource",
        sentence: sentenceText(clean, cite.sentence),
        detail: cite.sourceId,
      });
      continue;
    }
    if (cite.citedText !== null) {
      if (!occurs({ value: cite.citedText, numeric: false }, source.text)) {
        issues.push({
          severity: "blocker",
          kind: "citedTextMissing",
          sentence: sentenceText(clean, cite.sentence),
          detail: cite.citedText,
        });
      }
    }
    valid.push(cite);
  }

  const bySentence = new Map<number, CapturedCite[]>();
  for (const cite of valid) {
    const list = bySentence.get(cite.sentence.from) ?? [];
    list.push(cite);
    bySentence.set(cite.sentence.from, list);
  }

  const sentences = sentenceRanges(clean);
  for (const sentence of sentences) {
    const text = clean.slice(sentence.from, sentence.to);
    const cited = bySentence.get(sentence.from) ?? [];
    if (cited.length === 0) {
      if (mode === "strict" && hasDetail(text)) {
        issues.push({
          severity: "warning",
          kind: "uncited",
          sentence: text.trim(),
          detail: "No citation for a number, date or quotation.",
        });
      }
      continue;
    }
    const sourceTexts = cited.map((cite) => byId.get(cite.sourceId)?.text ?? "");
    for (const detail of details(text)) {
      if (!sourceTexts.some((sourceText) => occurs(detail, sourceText))) {
        issues.push({
          severity: mode === "strict" ? "blocker" : "warning",
          kind: "unsupportedDetail",
          sentence: text.trim(),
          detail: detail.value,
        });
      }
    }
  }

  let text = clean;
  if (mode === "strict") {
    const insertions = sentences
      .filter(
        (sentence) =>
          hasDetail(clean.slice(sentence.from, sentence.to)) &&
          (bySentence.get(sentence.from) ?? []).length === 0,
      )
      .map((sentence) => sentence.to)
      .sort((a, b) => b - a);
    for (const at of insertions) {
      text = `${text.slice(0, at)} {{todo: source needed}}${text.slice(at)}`;
    }
  }
  return { text, issues };
}
