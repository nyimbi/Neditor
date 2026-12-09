import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { minimalChange } from "../src/lib/editor/sync.js";

test("identical strings give null", () => {
  strictEqual(minimalChange("same text", "same text"), null);
  strictEqual(minimalChange("", ""), null);
});

test("an emoji at a boundary is never split", () => {
  const pairs: Array<[string, string]> = [
    ["\u{1F600}", "x\u{1F600}"],
    ["a\u{1F600}", "a\u{1F601}"],
    ["\u{1F600}b", "\u{1F601}b"],
    ["\u{1F600}", "\u{1F601}"],
  ];
  for (const [a, b] of pairs) {
    const change = minimalChange(a, b);
    if (!change) throw new Error("expected a change");
    const result = a.slice(0, change.from) + change.insert + a.slice(change.to);
    strictEqual(result, b);
  }
});

test("repeated characters shrink to the last differing run", () => {
  deepStrictEqual(minimalChange("aaaa", "aaab"), { from: 3, to: 4, insert: "b" });
  deepStrictEqual(minimalChange("abab", "ababab"), { from: 4, to: 4, insert: "ab" });
  deepStrictEqual(minimalChange("xxyyxx", "xxzzxx"), { from: 2, to: 4, insert: "zz" });
});

test("the change always reconstructs the target", () => {
  const samples: Array<[string, string]> = [
    ["", "hello"],
    ["hello", ""],
    ["hello world", "hello brave world"],
    ["line one\nline two", "line one\nline 2"],
  ];
  for (const [a, b] of samples) {
    const change = minimalChange(a, b);
    if (!change) throw new Error("expected a change");
    strictEqual(a.slice(0, change.from) + change.insert + a.slice(change.to), b);
  }
});
