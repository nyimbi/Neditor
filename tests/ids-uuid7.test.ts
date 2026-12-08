import { test } from "node:test";
import { strictEqual, ok } from "node:assert";
import { uuid7 } from "../src/lib/ids.js";

test("the version nibble is 7", () => {
  strictEqual(uuid7()[14], "7");
});

test("the variant bits are 10", () => {
  for (let i = 0; i < 100; i += 1) ok(["8", "9", "a", "b"].includes(uuid7()[19]));
});

test("ids from increasing now sort lexicographically", () => {
  const base = 1_700_000_000_000;
  const ids = [base, base + 1, base + 1_000, base + 2 ** 31].map((now) => uuid7(now));
  const sorted = [...ids].sort();
  strictEqual(sorted.join(), ids.join());
});

test("the timestamp is written big-endian into bytes 0 to 5", () => {
  const now = 0x010203040506;
  strictEqual(uuid7(now).split("-").join("").slice(0, 12), "010203040506");
});
