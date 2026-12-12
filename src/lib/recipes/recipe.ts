import type { MemoryEntry } from "../review/memory.js";

export interface Recipe {
  version: 1;
  name: string;
  template: string;
  formatProfile: string | null;
  memory: MemoryEntry[];
  instructions: string;
  sources: string[];
  exportTarget: string | null;
}

export interface RecipeParsed {
  recipe: Recipe;
  /** True when memory and instructions were dropped because the folder is untrusted. */
  stripped: boolean;
}

export type RecipeParse = RecipeParsed | { error: string };

const MAX_RECIPE_BYTES = 256 * 1024;
const KEYS = [
  "version",
  "name",
  "template",
  "formatProfile",
  "memory",
  "instructions",
  "sources",
  "exportTarget",
];

function isMemoryEntry(value: unknown): value is MemoryEntry {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.text === "string" &&
    Array.isArray(entry.terms) &&
    ["global", "workspace", "document"].includes(String(entry.scope)) &&
    ["term", "style", "decision", "constraint", "claim", "preference"].includes(String(entry.kind))
  );
}

/**
 * Parse a recipe file. Unknown keys, a non-relative or escaping source path and
 * files over 256 KB are rejected. An untrusted workspace drops memory and
 * instructions (`stripped: true`). Imported memory is unreviewed unless its
 * author is the local user (a `manual` source).
 */
export function parseRecipe(json: string, trusted: boolean): RecipeParse {
  if (new TextEncoder().encode(json).length > MAX_RECIPE_BYTES) {
    return { error: "The recipe is larger than 256 KB." };
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { error: "The recipe is not JSON." };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { error: "The recipe must be an object." };
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!KEYS.includes(key)) return { error: `Unexpected key: ${key}.` };
  }
  if (record.version !== 1) return { error: "Unsupported recipe version." };
  if (typeof record.name !== "string" || !record.name.trim()) {
    return { error: "The recipe needs a name." };
  }
  if (typeof record.template !== "string") return { error: "The recipe needs a template." };
  if (record.formatProfile !== null && typeof record.formatProfile !== "string") {
    return { error: "formatProfile must be a string or null." };
  }
  if (typeof record.instructions !== "string") {
    return { error: "instructions must be a string." };
  }
  if (
    !Array.isArray(record.sources) ||
    record.sources.some((source) => typeof source !== "string")
  ) {
    return { error: "sources must be a list of paths." };
  }
  for (const source of record.sources) {
    const path = source as string;
    if (path.startsWith("/") || /^[a-zA-Z]:/.test(path) || path.split(/[\\/]/).includes("..")) {
      return { error: `Source path is not allowed: ${path}.` };
    }
  }
  if (record.exportTarget !== null && typeof record.exportTarget !== "string") {
    return { error: "exportTarget must be a string or null." };
  }
  const memory = Array.isArray(record.memory) ? record.memory.filter(isMemoryEntry) : [];
  const stripped = !trusted;
  return {
    stripped,
    recipe: {
      version: 1,
      name: record.name.trim(),
      template: record.template,
      formatProfile: (record.formatProfile as string | null) ?? null,
      memory: stripped
        ? []
        : memory.map((entry) => (entry.source === "manual" ? entry : { ...entry, reviewed: false })),
      instructions: stripped ? "" : record.instructions,
      sources: record.sources as string[],
      exportTarget: (record.exportTarget as string | null) ?? null,
    },
  };
}
