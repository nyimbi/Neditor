import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  assembleSources,
  sourceFromCitation,
  sourceFromFile,
  sourceFromHit,
  type Source,
} from "../src/lib/grounding/sources.js";
import type { SearchHit } from "../src/lib/ipc/index.js";

function source(hash: string, text = "short text", title = "T"): Source {
  return {
    id: "",
    kind: "note",
    title,
    locator: {},
    text,
    hash,
    trusted: false,
  };
}

test("pinned come first, then retrieved by rank", () => {
  const { used } = assembleSources(
    [source("p1"), source("p2")],
    [source("r1"), source("r2")],
    new Set(),
    10_000,
  );
  deepStrictEqual(
    used.map((s) => s.hash),
    ["p1", "p2", "r1", "r2"],
  );
});

test("ids are sequential over used", () => {
  const { used } = assembleSources([source("a")], [source("b")], new Set(), 10_000);
  deepStrictEqual(
    used.map((s) => s.id),
    ["S1", "S2"],
  );
});

test("excluded never returns", () => {
  const { used, omitted } = assembleSources(
    [source("keep"), source("drop")],
    [source("drop"), source("also")],
    new Set(["drop"]),
    10_000,
  );
  strictEqual(used.some((s) => s.hash === "drop"), false);
  strictEqual(omitted.some((s) => s.hash === "drop"), false);
  deepStrictEqual(
    used.map((s) => s.hash),
    ["keep", "also"],
  );
});

test("duplicates are dropped", () => {
  const { used } = assembleSources([source("dup")], [source("dup"), source("new")], new Set(), 10_000);
  deepStrictEqual(
    used.map((s) => s.hash),
    ["dup", "new"],
  );
});

test("budget stops the list and reports the rest as omitted", () => {
  const big = "x".repeat(300); // 100 tokens
  const { used, omitted } = assembleSources(
    [source("one", big)],
    [source("two", big), source("three", big)],
    new Set(),
    250,
  );
  deepStrictEqual(
    used.map((s) => s.hash),
    ["one", "two"],
  );
  deepStrictEqual(
    omitted.map((s) => s.hash),
    ["three"],
  );
});

test("a search hit maps to chunk or annotation", () => {
  const hit: SearchHit = {
    id: 1,
    path: "notes/a.md",
    title: "A",
    headingPath: "Intro",
    startLine: 1,
    endLine: 2,
    text: "body",
    chunkHash: "h1",
    ranks: { lexical: 1, vector: null, link: null },
  };
  const chunk = sourceFromHit(hit);
  strictEqual(chunk.kind, "chunk");
  strictEqual(chunk.locator.path, "notes/a.md");
  const annotation = sourceFromHit({ ...hit, path: "notes/a.annotations.md" });
  strictEqual(annotation.kind, "annotation");
});

test("citation text carries title, author, issued and the abstract", () => {
  const citation = sourceFromCitation({
    bibKey: "doe2024",
    title: "A Paper",
    author: "Doe",
    issued: "2024",
    abstract: "The abstract.",
  });
  strictEqual(citation.kind, "citation");
  strictEqual(citation.bibKey, "doe2024");
  strictEqual(citation.text, "A Paper, Doe, 2024\n\nThe abstract.");
});

test("a pinned file keeps its path", () => {
  const file = sourceFromFile("docs/a.md", "A", "text", "h");
  strictEqual(file.kind, "file");
  strictEqual(file.locator.path, "docs/a.md");
});
