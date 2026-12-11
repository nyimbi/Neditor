export type DocumentLength = "short" | "medium" | "long";

export interface Brief {
  prompt: string;
  documentType?: string;
  audience?: string;
  goal?: string;
  length?: DocumentLength;
  tone?: string;
  sources: string[];
}

export interface OutlineSection {
  title: string;
  intent: string;
  targetWords: number;
}

export interface Outline {
  sections: OutlineSection[];
}

/** Target document length in words. */
export const LENGTH_WORDS: Record<DocumentLength, number> = {
  short: 600,
  medium: 1500,
  long: 4000,
};

export function targetWordsFor(brief: Brief): number {
  return LENGTH_WORDS[brief.length ?? "medium"];
}

/** The JSON schema for `GenerateRequest.json_schema`. */
export const OUTLINE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sections"],
  properties: {
    sections: {
      type: "array",
      minItems: 1,
      maxItems: 30,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "intent", "targetWords"],
        properties: {
          title: { type: "string" },
          intent: { type: "string" },
          targetWords: { type: "integer", minimum: 1 },
        },
      },
    },
  },
} as const;

function stripOneFence(text: string): string {
  const match = /^\s*```[^\n]*\n([\s\S]*?)\n?```\s*$/.exec(text);
  return match ? match[1] : text;
}

/**
 * Parse a model outline: one surrounding fence is stripped, then the JSON is
 * validated. Empty or duplicate titles are rejected.
 */
export function parseOutline(text: string): Outline | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(stripOneFence(text));
  } catch {
    return { error: "Not JSON." };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { error: "Expected an object." };
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "sections") return { error: `Unexpected key: ${key}.` };
  }
  const sections = record.sections;
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > 30) {
    return { error: "sections must be an array of 1 to 30 items." };
  }
  const seen = new Set<string>();
  const parsed: OutlineSection[] = [];
  for (const section of sections) {
    if (typeof section !== "object" || section === null || Array.isArray(section)) {
      return { error: "A section must be an object." };
    }
    const entry = section as Record<string, unknown>;
    for (const key of Object.keys(entry)) {
      if (!["title", "intent", "targetWords"].includes(key)) {
        return { error: `Unexpected section key: ${key}.` };
      }
    }
    if (typeof entry.title !== "string" || entry.title.trim() === "") {
      return { error: "A section needs a title." };
    }
    if (typeof entry.intent !== "string") {
      return { error: "A section needs an intent." };
    }
    if (typeof entry.targetWords !== "number" || entry.targetWords < 1) {
      return { error: "A section needs a positive targetWords." };
    }
    const key = entry.title.trim().toLowerCase();
    if (seen.has(key)) {
      return { error: `Duplicate section title: ${entry.title}.` };
    }
    seen.add(key);
    parsed.push({ title: entry.title.trim(), intent: entry.intent, targetWords: entry.targetWords });
  }
  return { sections: parsed };
}

/** Ask clarifying questions only for a thin prompt missing type or goal. */
export function needsQuestions(brief: Brief): boolean {
  const words = brief.prompt.split(/\s+/).filter(Boolean).length;
  const missing = !brief.documentType?.trim() || !brief.goal?.trim();
  return words < 15 && missing;
}

/** A Markdown outline: one heading and one intent comment per section. */
export function outlineToMarkdown(outline: Outline): string {
  return outline.sections
    .map((section) => `## ${section.title}\n\n<!-- intent: ${section.intent} -->`)
    .join("\n\n");
}
