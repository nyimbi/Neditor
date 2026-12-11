import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  memoryConflicts,
  selectMemory,
  type MemoryEntry,
} from "../src/lib/review/memory.js";

let counter = 0;
function entry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  counter += 1;
  return {
    id: `m${counter}`,
    scope: "document",
    kind: "term",
    text: "text",
    source: "manual",
    createdAt: `2026-01-0${counter % 9}T00:00:00Z`,
    enabled: true,
    reviewed: true,
    terms: ["alpha"],
    ...overrides,
  };
}

test("an unreviewed entry is never selected", () => {
  const entries = [entry({ reviewed: false }), entry({ enabled: false })];
  deepStrictEqual(selectMemory(entries, "alpha", 1000), { used: [], omitted: [] });
});

test("constraints and styles come first, then document before workspace before global, newest first", () => {
  const entries = [
    entry({ id: "global", kind: "term", scope: "global", terms: ["alpha"], createdAt: "2026-01-01" }),
    entry({ id: "doc", kind: "term", scope: "document", terms: ["alpha"], createdAt: "2026-01-01" }),
    entry({ id: "style", kind: "style", scope: "workspace", terms: [], createdAt: "2026-01-01" }),
    entry({ id: "constraint", kind: "constraint", scope: "global", terms: [], createdAt: "2026-01-01" }),
    entry({ id: "doc-new", kind: "term", scope: "document", terms: ["alpha"], createdAt: "2026-02-01" }),
  ];
  const { used } = selectMemory(entries, "alpha appears here", 10_000);
  deepStrictEqual(
    used.map((e) => e.id),
    ["constraint", "style", "doc-new", "doc", "global"],
  );
});

test("only entries whose terms occur in the haystack join the second group", () => {
  const entries = [
    entry({ id: "hit", terms: ["alpha"] }),
    entry({ id: "miss", terms: ["beta"] }),
  ];
  const { used } = selectMemory(entries, "alpha appears here", 10_000);
  deepStrictEqual(used.map((e) => e.id), ["hit"]);
});

test("whole words only", () => {
  const entries = [entry({ id: "hit", terms: ["alpha"] })];
  strictEqual(selectMemory(entries, "alphabet", 10_000).used.length, 0);
});

test("the budget moves the rest to omitted", () => {
  const entries = [
    entry({ id: "first", kind: "constraint", text: "x".repeat(300), createdAt: "2026-01-01" }),
    entry({ id: "second", kind: "constraint", text: "x".repeat(300), createdAt: "2026-01-01" }),
  ];
  const { used, omitted } = selectMemory(entries, "", 150);
  deepStrictEqual(used.map((e) => e.id), ["first"]);
  deepStrictEqual(omitted.map((e) => e.id), ["second"]);
});

test("a shared term with different text is a conflict", () => {
  const a = entry({ id: "a", kind: "term", terms: ["alpha"], text: "Alpha means one." });
  const b = entry({ id: "b", kind: "term", terms: ["alpha"], text: "Alpha means two." });
  const c = entry({ id: "c", kind: "term", terms: ["beta"], text: "Beta means three." });
  deepStrictEqual(memoryConflicts([a, b, c]), [["a", "b"]]);
});

test("the same text is not a conflict and disabled entries are ignored", () => {
  const a = entry({ id: "a", terms: ["alpha"], text: "Same." });
  const b = entry({ id: "b", terms: ["alpha"], text: "Same." });
  const c = entry({ id: "c", terms: ["alpha"], text: "Other.", enabled: false });
  deepStrictEqual(memoryConflicts([a, b, c]), []);
});
