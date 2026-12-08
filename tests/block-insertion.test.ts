import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { blockInsertion } from "../src/lib/blockInsertion.js";

const doc = "---\ntitle: A\n---\n\nBody";
const end = "---\ntitle: A\n---".length;

test("a block never lands above or inside front matter", () => {
  for (const cursor of [0, 2, 8, end]) strictEqual(blockInsertion(doc, cursor, "x").from, end);
});

test("a cursor in the body, or a document without front matter, is left alone", () => {
  deepStrictEqual(blockInsertion(doc, doc.length, "x"), { from: doc.length, insert: "\nx\n" });
  strictEqual(blockInsertion("Body\n\n---\n", 0, "x").from, 0);
  strictEqual(blockInsertion("---\nunclosed", 0, "x").from, 0);
});

test("empty front matter is still protected", () => {
  strictEqual(blockInsertion("---\n---\nBody", 0, "x").from, 7);
});
