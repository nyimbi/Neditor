import { test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { pushRecent } from "../src/lib/commands/recent.js";

test("moves an id to the front", () => {
  deepStrictEqual(pushRecent(["a", "b", "c"], "c"), ["c", "a", "b"]);
});

test("adds a new id at the front", () => {
  deepStrictEqual(pushRecent(["a", "b"], "z"), ["z", "a", "b"]);
});

test("caps the list", () => {
  deepStrictEqual(pushRecent(["a", "b", "c", "d", "e"], "f"), ["f", "a", "b", "c", "d"]);
  deepStrictEqual(pushRecent(["a", "b", "c"], "a", 2), ["a", "b"]);
});

test("an empty list starts with the id", () => {
  deepStrictEqual(pushRecent([], "x"), ["x"]);
});
