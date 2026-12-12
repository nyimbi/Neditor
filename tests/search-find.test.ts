import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { findMatches, type FindQuery } from "../src/lib/search/find.js";

const base: FindQuery = {
  text: "",
  replace: "",
  regex: false,
  caseSensitive: true,
  wholeWord: false,
  skipCodeAndUrls: true,
};

const all = (doc: string) => ({ from: 0, to: doc.length });

test("plain text is literal", () => {
  const doc = "a.b a.b axb";
  const matches = findMatches(doc, { ...base, text: "a.b", replace: "X" }, all(doc));
  if (!Array.isArray(matches)) throw new Error(matches.error);
  deepStrictEqual(matches.map((match) => match.from), [0, 4]);
  deepStrictEqual(matches.map((match) => match.insert), ["X", "X"]);
});

test("regex capture groups expand", () => {
  const doc = "Doe, Jane";
  const matches = findMatches(
    doc,
    { ...base, regex: true, text: "(\\w+), (\\w+)", replace: "$2 $1" },
    all(doc),
  );
  if (!Array.isArray(matches)) throw new Error(matches.error);
  strictEqual(matches[0].insert, "Jane Doe");
});

test("named groups, $& and $$ expand", () => {
  const doc = "2026-05";
  const matches = findMatches(
    doc,
    { ...base, regex: true, text: "(?<year>\\d{4})-(?<month>\\d{2})", replace: "$<month>/$<year> ($&) $$" },
    all(doc),
  );
  if (!Array.isArray(matches)) throw new Error(matches.error);
  strictEqual(matches[0].insert, "05/2026 (2026-05) $");
});

test("\\n and \\t expand in the replacement", () => {
  const doc = "a, b";
  const matches = findMatches(doc, { ...base, regex: true, text: ", ", replace: "\\n\\t" }, all(doc));
  if (!Array.isArray(matches)) throw new Error(matches.error);
  strictEqual(matches[0].insert, "\n\t");
});

test("whole word with accented text", () => {
  const doc = "café cafeteria caféine";
  const matches = findMatches(doc, { ...base, text: "café", wholeWord: true }, all(doc));
  if (!Array.isArray(matches)) throw new Error(matches.error);
  deepStrictEqual(matches.map((match) => match.from), [0]);
});

test("case-insensitive by default", () => {
  const doc = "Alpha alpha";
  const insensitive = findMatches(doc, { ...base, caseSensitive: false, text: "alpha" }, all(doc));
  if (!Array.isArray(insensitive)) throw new Error(insensitive.error);
  strictEqual(insensitive.length, 2);
  const sensitive = findMatches(doc, { ...base, caseSensitive: true, text: "alpha" }, all(doc));
  if (!Array.isArray(sensitive)) throw new Error(sensitive.error);
  strictEqual(sensitive.length, 1);
});

test("an excluded range is skipped", () => {
  const doc = "keep drop keep";
  const matches = findMatches(doc, { ...base, text: "keep" }, all(doc), [{ from: 0, to: 4 }]);
  if (!Array.isArray(matches)) throw new Error(matches.error);
  deepStrictEqual(matches.map((match) => match.from), [10]);
});

test("a zero-length pattern terminates", () => {
  const doc = "abc";
  const matches = findMatches(doc, { ...base, regex: true, text: "", replace: "-" }, all(doc));
  // Empty text is "no query" per the contract.
  deepStrictEqual(matches, []);
  const lookahead = findMatches(doc, { ...base, regex: true, text: "(?=b)", replace: "-" }, all(doc));
  if (!Array.isArray(lookahead)) throw new Error(lookahead.error);
  strictEqual(lookahead.length, 1);
});

test("an invalid regex returns an error", () => {
  const result = findMatches("abc", { ...base, regex: true, text: "(" }, { from: 0, to: 3 });
  strictEqual("error" in result, true);
});

test("the range bounds the search and positions stay absolute", () => {
  const doc = "one two one";
  const matches = findMatches(doc, { ...base, text: "one" }, { from: 4, to: doc.length });
  if (!Array.isArray(matches)) throw new Error(matches.error);
  deepStrictEqual(matches.map((match) => match.from), [8]);
});

test("the limit stops the search", () => {
  const doc = "a a a a a";
  const matches = findMatches(doc, { ...base, text: "a" }, all(doc), [], 2);
  if (!Array.isArray(matches)) throw new Error(matches.error);
  strictEqual(matches.length, 2);
});
