import { test } from "node:test";
import { deepStrictEqual, strictEqual, throws } from "node:assert";
import { readFileSync } from "node:fs";
import {
  parseSuggestions,
  resolveChanges,
  suggestionMarkers,
} from "../src/lib/review/suggestions.js";

interface Parsed {
  id: string;
  kind: "delete" | "insert";
  author: string;
  at: string | null;
  text: string;
  line: number;
}

interface Row {
  name: string;
  doc: string;
  ids: string[] | "all";
  accept: boolean;
  parsed: Parsed[];
  resolved: string;
}

const rows: Row[] = JSON.parse(
  readFileSync("tests/fixtures/review/suggestions.json", "utf8"),
).rows;

for (const row of rows) {
  test(row.name, () => {
    const parsed = parseSuggestions(row.doc);
    deepStrictEqual(
      parsed.map((suggestion) => ({
        id: suggestion.id,
        kind: suggestion.kind,
        author: suggestion.author,
        at: suggestion.at,
        text: row.doc.slice(suggestion.textFrom, suggestion.textTo),
      })),
      row.parsed.map(({ id, kind, author, at, text }) => ({ id, kind, author, at, text })),
    );
    for (const suggestion of parsed) {
      strictEqual(row.doc.slice(suggestion.from, suggestion.to).includes("suggest-"), true);
    }
    let result = row.doc;
    for (const change of resolveChanges(row.doc, row.ids, row.accept)) {
      result = result.slice(0, change.from) + change.insert + result.slice(change.to);
    }
    strictEqual(result, row.resolved);
  });
}

test("markers round trip and refuse nested text", () => {
  const marker = suggestionMarkers("insert", "hello", "id-1", "Ada", "2026-01-01");
  const parsed = parseSuggestions(marker);
  strictEqual(parsed.length, 1);
  strictEqual(parsed[0].id, "id-1");
  strictEqual(parsed[0].textTo - parsed[0].textFrom, "hello".length);
  throws(
    () => suggestionMarkers("delete", "x<!--/suggest-insert-->", "id-2", "A", "now"),
    /suggestion\.nested/,
  );
});
