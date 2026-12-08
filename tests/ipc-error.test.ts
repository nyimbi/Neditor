import { test } from "node:test";
import { readFileSync } from "node:fs";
import { deepStrictEqual } from "node:assert";
import { toIpcError } from "../src/lib/ipc/error.js";

test("the shared fixture passes through", () => {
  const fixture = JSON.parse(readFileSync("tests/fixtures/ipc/error.json", "utf8"));
  deepStrictEqual(toIpcError(fixture), {
    code: "save.conflict",
    message: "File changed on disk.",
    retriable: false,
  });
});

test("a plain string becomes unknown", () => {
  deepStrictEqual(toIpcError("boom"), { code: "unknown", message: "boom", retriable: false });
});
