import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import {
  insertReviewCommentMarker,
  parseReviewCommentMarker,
  reviewCommentMarker,
  setReviewCommentState,
} from "../src/lib/reviewMarkers.js";

interface Row {
  marker: string;
  parsed: {
    state: string;
    id: string | null;
    author: string;
    createdAt: string;
    text: string;
  };
}

const rows: Row[] = JSON.parse(readFileSync("tests/fixtures/review/markers.json", "utf8"));

test("every fixture row parses the same as Rust", () => {
  for (const row of rows) {
    deepStrictEqual(parseReviewCommentMarker(row.marker), row.parsed, row.marker);
  }
});

test("id round trips through the writer and parser", () => {
  const marker = reviewCommentMarker("Tighten this.", "2026-01-02T03:04:05Z", "id-1");
  const parsed = parseReviewCommentMarker(marker);
  strictEqual(parsed?.id, "id-1");
  strictEqual(parsed?.state, "unresolved");
  strictEqual(parsed?.text, "Tighten this.");
});

test("a body containing the word resolved stays unresolved", () => {
  const marker = reviewCommentMarker("the resolved issue is gone", "2026-01-02", "id-2");
  strictEqual(parseReviewCommentMarker(marker)?.state, "unresolved");
});

test("pipes and --> are sanitised in the body", () => {
  const marker = reviewCommentMarker("line one\nline two | a --> b", "2026-01-02", "id-3");
  const parsed = parseReviewCommentMarker(marker);
  strictEqual(parsed?.text, "line one line two / a -> b");
});

test("a legacy marker has no id", () => {
  const parsed = parseReviewCommentMarker(
    "<!-- comment: unresolved | author: local | at: 2026-01-02 | old body -->",
  );
  strictEqual(parsed?.id, null);
  strictEqual(parsed?.text, "old body");
});

test("insertReviewCommentMarker places the marker on its own line", () => {
  const doc = "para";
  const marker = reviewCommentMarker("x", "2026", "id-4");
  const change = insertReviewCommentMarker(doc, doc.length, marker);
  strictEqual(change.from, doc.length);
  strictEqual(change.insert, `\n${marker}\n`);
  const next = doc.slice(0, change.from) + change.insert + doc.slice(change.from);
  strictEqual(next.split("\n")[1], marker);
});

test("setReviewCommentState updates the marker with that id", () => {
  const doc = "text\n<!-- comment: unresolved | id: abc | author: local | at: 2026 | body -->\n";
  const next = setReviewCommentState(doc, "abc", "resolved");
  strictEqual(next?.includes("<!-- comment: resolved | id: abc"), true);
  strictEqual(setReviewCommentState(doc, "missing", "resolved"), null);
});
