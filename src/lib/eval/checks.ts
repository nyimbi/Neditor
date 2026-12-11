import type { AiIntent } from "../ai/runTypes.js";

export type CheckType =
  | "lengthRatio"
  | "keepNumbers"
  | "keepCitations"
  | "noPreamble"
  | "contains"
  | "notContains";

export interface EvalCheck {
  type: CheckType;
  min?: number;
  max?: number;
  value?: string;
}

export interface EvalTarget {
  quote?: string;
  after?: string;
}

export interface EvalCase {
  id: string;
  suite: string;
  doc: string;
  target: EvalTarget;
  intent: AiIntent;
  instruction: string;
  checks: EvalCheck[];
  rubric?: string;
  scripted?: string;
}

export type ParseCase =
  | { ok: true; value: EvalCase }
  | { ok: false; error: string };

const CASE_KEYS = [
  "id",
  "suite",
  "doc",
  "target",
  "intent",
  "instruction",
  "checks",
  "rubric",
  "scripted",
];

const TARGET_KEYS = ["quote", "after"];

const CHECK_KEYS = ["type", "min", "max", "value"];

const CHECK_TYPES: CheckType[] = [
  "lengthRatio",
  "keepNumbers",
  "keepCitations",
  "noPreamble",
  "contains",
  "notContains",
];

const INTENTS: AiIntent[] = [
  "continue",
  "rewrite",
  "tighten",
  "expand",
  "tone",
  "summarize",
  "augment",
  "custom",
];

/**
 * Parse one JSONL eval case. Unknown keys and check types are rejected.
 * When `docText` is given, `target.quote` must occur in it exactly once.
 */
export function parseCase(line: string, docText?: string): ParseCase {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return { ok: false, error: "Not JSON." };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "Expected an object." };
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!CASE_KEYS.includes(key)) return { ok: false, error: `Unexpected key: ${key}.` };
  }
  for (const key of ["id", "suite", "doc", "instruction"]) {
    if (typeof record[key] !== "string") {
      return { ok: false, error: `Missing string field: ${key}.` };
    }
  }
  const intent = record.intent as AiIntent;
  if (!INTENTS.includes(intent)) return { ok: false, error: `Unknown intent: ${intent}.` };

  const target = record.target;
  if (typeof target !== "object" || target === null || Array.isArray(target)) {
    return { ok: false, error: "Missing target." };
  }
  const targetRecord = target as Record<string, unknown>;
  for (const key of Object.keys(targetRecord)) {
    if (!TARGET_KEYS.includes(key)) return { ok: false, error: `Unexpected target key: ${key}.` };
  }
  if (intent === "continue") {
    if (typeof targetRecord.after !== "string") {
      return { ok: false, error: "A continue case needs target.after." };
    }
  } else {
    if (typeof targetRecord.quote !== "string" || targetRecord.quote.length === 0) {
      return { ok: false, error: "Missing target.quote." };
    }
    if (docText !== undefined) {
      const occurrences = docText.split(targetRecord.quote as string).length - 1;
      if (occurrences !== 1) {
        return {
          ok: false,
          error: `target.quote occurs ${occurrences} times in the document.`,
        };
      }
    }
  }

  const checks = record.checks;
  if (!Array.isArray(checks) || checks.length === 0) {
    return { ok: false, error: "Missing checks." };
  }
  const parsedChecks: EvalCheck[] = [];
  for (const check of checks) {
    if (typeof check !== "object" || check === null || Array.isArray(check)) {
      return { ok: false, error: "A check must be an object." };
    }
    const checkRecord = check as Record<string, unknown>;
    for (const key of Object.keys(checkRecord)) {
      if (!CHECK_KEYS.includes(key)) {
        return { ok: false, error: `Unexpected check key: ${key}.` };
      }
    }
    const type = checkRecord.type as CheckType;
    if (!CHECK_TYPES.includes(type)) {
      return { ok: false, error: `Unknown check type: ${type}.` };
    }
    if (type === "lengthRatio") {
      if (typeof checkRecord.max !== "number" && typeof checkRecord.min !== "number") {
        return { ok: false, error: "lengthRatio needs min or max." };
      }
    }
    if ((type === "contains" || type === "notContains") && typeof checkRecord.value !== "string") {
      return { ok: false, error: `${type} needs a value.` };
    }
    parsedChecks.push({
      type,
      min: checkRecord.min as number | undefined,
      max: checkRecord.max as number | undefined,
      value: checkRecord.value as string | undefined,
    });
  }

  const parsed: EvalCase = {
    id: record.id as string,
    suite: record.suite as string,
    doc: record.doc as string,
    target: {
      quote: targetRecord.quote as string | undefined,
      after: targetRecord.after as string | undefined,
    },
    intent,
    instruction: record.instruction as string,
    checks: parsedChecks,
  };
  if (typeof record.rubric === "string") parsed.rubric = record.rubric;
  if (typeof record.scripted === "string") parsed.scripted = record.scripted;
  return { ok: true, value: parsed };
}

export interface CheckResult {
  ok: boolean;
  detail: string;
}

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

function numbers(text: string): string[] {
  return Array.from(text.matchAll(/-?\d[\d,]*(?:\.\d+)?/g), (match) =>
    match[0].replace(/,/g, ""),
  );
}

function citations(text: string): string[] {
  const keys: string[] = [];
  for (const match of text.matchAll(/\[[^\]]*\]/g)) {
    for (const key of match[0].matchAll(/@([A-Za-z0-9_][\w:.-]*)/g)) keys.push(key[1]);
  }
  return keys;
}

/** Run one deterministic check against the original and the model output. */
export function runCheck(
  check: EvalCheck,
  input: { original: string; output: string },
): CheckResult {
  switch (check.type) {
    case "lengthRatio": {
      const original = words(input.original).length;
      const output = words(input.output).length;
      const ratio = original === 0 ? 1 : output / original;
      const min = check.min ?? 0;
      const max = check.max ?? Number.POSITIVE_INFINITY;
      return {
        ok: ratio >= min && ratio <= max,
        detail: `length ratio ${ratio.toFixed(2)} (allowed ${min}..${max})`,
      };
    }
    case "keepNumbers": {
      const before = numbers(input.original);
      const after = new Set(numbers(input.output));
      const missing = before.filter((value) => !after.has(value));
      return { ok: missing.length === 0, detail: `missing numbers: ${missing.join(", ")}` };
    }
    case "keepCitations": {
      const before = citations(input.original);
      const after = new Set(citations(input.output));
      const missing = before.filter((value) => !after.has(value));
      return { ok: missing.length === 0, detail: `missing citations: ${missing.join(", ")}` };
    }
    case "noPreamble": {
      const text = input.output.trim();
      const preamble = /^(here|sure|certainly|below)\b/i.test(text);
      const fenced = /^```[\s\S]*```$/.test(text);
      return {
        ok: !preamble && !fenced,
        detail: preamble ? "starts with a preamble" : fenced ? "wrapped in a fence" : "clean",
      };
    }
    case "contains": {
      const value = check.value ?? "";
      return { ok: input.output.includes(value), detail: `contains ${value}` };
    }
    case "notContains": {
      const value = check.value ?? "";
      return { ok: !input.output.includes(value), detail: `does not contain ${value}` };
    }
  }
}
