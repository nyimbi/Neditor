import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { parseRecipe } from "../src/lib/recipes/recipe.js";
import type { MemoryEntry } from "../src/lib/review/memory.js";

function memory(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: "m1",
    scope: "document",
    kind: "style",
    text: "Be concise.",
    source: "aiSuggested",
    createdAt: "2026-01-01",
    enabled: true,
    reviewed: true,
    terms: ["concise"],
    ...overrides,
  };
}

function recipe(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    name: "Board memo",
    template: "# Memo\n\n{{title}}\n",
    formatProfile: "client",
    memory: [memory()],
    instructions: "Use the house style.",
    sources: ["sources/policy.md"],
    exportTarget: "pdf",
    ...overrides,
  });
}

test("a valid recipe parses", () => {
  const parsed = parseRecipe(recipe(), true);
  if ("error" in parsed) throw new Error(parsed.error);
  strictEqual(parsed.recipe.name, "Board memo");
  strictEqual(parsed.recipe.formatProfile, "client");
  strictEqual(parsed.stripped, false);
});

test("an untrusted workspace strips memory and instructions", () => {
  const parsed = parseRecipe(recipe(), false);
  if ("error" in parsed) throw new Error(parsed.error);
  strictEqual(parsed.stripped, true);
  deepStrictEqual(parsed.recipe.memory, []);
  strictEqual(parsed.recipe.instructions, "");
  // The template and sources stay.
  strictEqual(parsed.recipe.template.includes("# Memo"), true);
  strictEqual(parsed.recipe.sources.length, 1);
});

test("foreign memory is marked unreviewed", () => {
  const parsed = parseRecipe(
    recipe({ memory: [memory(), memory({ id: "m2", source: "manual" })] }),
    true,
  );
  if ("error" in parsed) throw new Error(parsed.error);
  strictEqual(parsed.recipe.memory[0].reviewed, false);
  strictEqual(parsed.recipe.memory[1].reviewed, true);
});

test("an unknown key is rejected", () => {
  const parsed = parseRecipe(recipe({ extra: true }), true);
  strictEqual("error" in parsed, true);
});

test("absolute and parent source paths are rejected", () => {
  for (const bad of ["/etc/passwd", "../outside.md", "a/../../b.md", "C:/windows.md"]) {
    const parsed = parseRecipe(recipe({ sources: [bad] }), true);
    strictEqual("error" in parsed, true, bad);
  }
});

test("a file over 256 KB is rejected", () => {
  const parsed = parseRecipe(recipe({ template: "x".repeat(300 * 1024) }), true);
  strictEqual("error" in parsed, true);
});

test("a bad version or missing name is rejected", () => {
  strictEqual("error" in parseRecipe(recipe({ version: 2 }), true), true);
  strictEqual("error" in parseRecipe(recipe({ name: " " }), true), true);
  strictEqual("error" in parseRecipe("not json", true), true);
});
