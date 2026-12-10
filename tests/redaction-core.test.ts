import { test } from "node:test";
import { readFileSync } from "node:fs";
import { strictEqual } from "node:assert";
import { redact } from "../src/lib/redaction.js";

interface RedactionCase {
  name: string;
  input: string;
  remove: string;
  mask: string;
}

const cases: RedactionCase[] = JSON.parse(
  readFileSync("tests/fixtures/redaction/cases.json", "utf8"),
);

test("the shared fixture cases match in both modes", () => {
  strictEqual(cases.length >= 8, true);
  for (const fixtureCase of cases) {
    strictEqual(redact(fixtureCase.input, "remove").text, fixtureCase.remove, `remove: ${fixtureCase.name}`);
    strictEqual(redact(fixtureCase.input, "mask").text, fixtureCase.mask, `mask: ${fixtureCase.name}`);
  }
});

test("spans are UTF-16 ranges including the markers", () => {
  const input = "café <!-- redact:start -->秘密<!-- redact:end --> fin";
  const result = redact(input, "mask");
  strictEqual(result.spans.length, 1);
  const [span] = result.spans;
  strictEqual(input.slice(span.from, span.to), "<!-- redact:start -->秘密<!-- redact:end -->");
  // "café " is 5 UTF-16 code units; the CJK span content counts 2 units.
  strictEqual(span.from, 5);
});

test("nested markers produce one outer span", () => {
  const result = redact("a <!-- redact:start -->x<!-- redact:start -->y<!-- redact:end -->z<!-- redact:end --> b", "remove");
  strictEqual(result.spans.length, 1);
  strictEqual(result.text, "a  b");
});

test("no markers returns the input with no spans", () => {
  const result = redact("plain <!-- comment --> text", "remove");
  strictEqual(result.text, "plain <!-- comment --> text");
  strictEqual(result.spans.length, 0);
});
