export type VisualKind =
  | "flowchart"
  | "sequence"
  | "state"
  | "timeline"
  | "gantt"
  | "class"
  | "er"
  | "mindmap"
  | "table"
  | "chart"
  | "none";

export interface VisualSpec {
  kind: VisualKind;
  reason: string;
  code: string;
  alt: string;
  caption: string;
}

export type VisualParse =
  | { ok: true; spec: VisualSpec }
  | { ok: false; error: string };

export const VISUAL_KINDS: readonly VisualKind[] = [
  "flowchart",
  "sequence",
  "state",
  "timeline",
  "gantt",
  "class",
  "er",
  "mindmap",
  "table",
  "chart",
  "none",
];

const KEYS = ["kind", "reason", "code", "alt", "caption"] as const;

/** Parse a model visual spec. All fields are required and no extra keys pass. */
export function parseVisualSpec(text: string): VisualParse {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: "Not JSON." };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "Expected an object." };
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(KEYS as readonly string[]).includes(key)) {
      return { ok: false, error: `Unexpected key: ${key}.` };
    }
  }
  for (const key of KEYS) {
    if (typeof record[key] !== "string") {
      return { ok: false, error: `Missing string field: ${key}.` };
    }
  }
  const kind = record.kind as VisualKind;
  if (!VISUAL_KINDS.includes(kind)) {
    return { ok: false, error: `Unknown kind: ${kind}.` };
  }
  const spec: VisualSpec = {
    kind,
    reason: record.reason as string,
    code: record.code as string,
    alt: record.alt as string,
    caption: record.caption as string,
  };
  if (kind === "none") {
    if (spec.code.trim() !== "") return { ok: false, error: "A none result has no code." };
    return { ok: true, spec };
  }
  if (spec.code.trim() === "") return { ok: false, error: "Empty code." };
  if (kind === "table") {
    const isTable = spec.code
      .split("\n")
      .some((line) => line.trim().startsWith("|") && line.includes("|", line.indexOf("|") + 1));
    if (!isTable) return { ok: false, error: "Table code must be a Markdown table." };
  }
  if (kind === "chart") {
    for (const field of ["type:", "x:", "y:", "data:"]) {
      if (!spec.code.includes(field)) {
        return { ok: false, error: `Chart code lacks ${field}` };
      }
    }
    if (chartItems(spec.code).length === 0) {
      return { ok: false, error: "Chart code has no data items." };
    }
  }
  return { ok: true, spec };
}

interface ChartItem {
  label: string;
  value: number;
}

/** Data items from the chart transform's YAML, line-based or inline. */
export function chartItems(code: string): ChartItem[] {
  const items: ChartItem[] = [];
  for (const match of code.matchAll(
    /\{\s*label:\s*"?([^",}]+)"?\s*,\s*value:\s*(-?[0-9.,]+)\s*\}/g,
  )) {
    items.push({ label: match[1].trim(), value: Number(match[2]) });
  }
  let pendingLabel: string | null = null;
  for (const raw of code.split("\n")) {
    const line = raw.trim();
    const label = /^-\s*label:\s*"?([^"]+?)"?\s*$/.exec(line) ?? /^label:\s*"?([^"]+?)"?\s*$/.exec(line);
    if (label) {
      pendingLabel = label[1].trim();
      continue;
    }
    const value = /(?:-\s*)?value:\s*(-?[0-9.,]+)/.exec(line);
    if (value && pendingLabel !== null) {
      items.push({ label: pendingLabel, value: Number(value[1]) });
      pendingLabel = null;
    }
  }
  return items;
}

/** Numbers in the chart data that do not occur in the source. */
export function unsupportedNumbers(spec: VisualSpec, source: string): string[] {
  if (spec.kind !== "chart" && spec.kind !== "table") return [];
  const sourceWithoutSeparators = source.replace(/,(?=\d{3}\b)/g, "");
  const missing: string[] = [];
  for (const item of chartItems(spec.code)) {
    const text = String(item.value);
    if (!sourceWithoutSeparators.includes(text)) missing.push(text);
  }
  return missing;
}

/** A chart is rejected when any data number is unsupported. */
export function chartRejected(spec: VisualSpec, source: string): boolean {
  return spec.kind === "chart" && unsupportedNumbers(spec, source).length > 0;
}

/** Node and participant labels whose words do not all occur in the source. */
export function unsupportedLabels(spec: VisualSpec, source: string): string[] {
  const lower = source.toLowerCase();
  const labels: string[] = [];
  for (const match of spec.code.matchAll(/[\w-]+\s*[[({]([^\])}]+)[\])}]/g)) {
    labels.push(match[1]);
  }
  for (const match of spec.code.matchAll(/participant\s+[\w-]+\s+as\s+(.+)$/gm)) {
    labels.push(match[1]);
  }
  for (const match of spec.code.matchAll(/state\s+"([^"]+)"/g)) {
    labels.push(match[1]);
  }
  const unsupported: string[] = [];
  for (const label of labels) {
    const words = label
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => word.length > 0);
    if (words.length === 0) continue;
    if (!words.every((word) => lower.includes(word))) unsupported.push(label);
  }
  return unsupported;
}

/** The system and user prompt asking for one visual spec. */
export function visualPrompt(
  selection: string,
  section: string,
  forcedKind?: VisualKind,
): { system: string; user: { type: "text"; text: string } } {
  const system = [
    "You turn document text into one visual spec.",
    'Return only JSON matching {"kind","reason","code","alt","caption"}.',
    `kind is one of ${VISUAL_KINDS.join(", ")}.`,
    "Choose none when nothing in the source is diagrammable.",
    "Use only names and numbers that appear in the source.",
    forcedKind ? `The requested kind is ${forcedKind}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    system,
    user: { type: "text", text: `Selection:\n${selection}\n\nSection:\n${section}` },
  };
}
