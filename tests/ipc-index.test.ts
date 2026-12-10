import { test } from "node:test";
import { readFileSync } from "node:fs";
import { deepStrictEqual, strictEqual } from "node:assert";
import type { IndexFixture, IndexPhase } from "../src/lib/ipc/index.js";

const fixture: IndexFixture = JSON.parse(
  readFileSync("tests/fixtures/ipc/index.json", "utf8"),
);

const PHASES: IndexPhase[] = ["scan", "chunk", "embed", "done"];

test("the index fixture satisfies the TypeScript types", () => {
  strictEqual(PHASES.includes(fixture.progress.phase), true);
  strictEqual(typeof fixture.progress.done, "number");
  strictEqual(typeof fixture.progress.total, "number");
  strictEqual(typeof fixture.status.files, "number");
  strictEqual(typeof fixture.status.chunks, "number");
  strictEqual(typeof fixture.status.embedded, "number");
  strictEqual(typeof fixture.status.running, "boolean");
  strictEqual(fixture.status.embeddingModel, null);
  strictEqual(fixture.status.lastError, null);
});

test("the fixture round-trips without losing fields", () => {
  deepStrictEqual(JSON.parse(JSON.stringify(fixture)), fixture);
  deepStrictEqual(Object.keys(fixture.status).sort(), [
    "chunks",
    "embedded",
    "embeddingModel",
    "files",
    "lastError",
    "running",
  ]);
});

test("the search fixture satisfies the TypeScript types", () => {
  const { query, response } = fixture.search;
  strictEqual(typeof query.query, "string");
  strictEqual(query.rerank, false);
  strictEqual(response.mode, "lexical");
  strictEqual(response.reranked, false);
  const hit = response.hits[0];
  strictEqual(typeof hit.id, "number");
  strictEqual(typeof hit.path, "string");
  strictEqual(typeof hit.startLine, "number");
  strictEqual(hit.ranks.lexical, 1);
  strictEqual(hit.ranks.vector, null);
  strictEqual(hit.ranks.link, null);
});
