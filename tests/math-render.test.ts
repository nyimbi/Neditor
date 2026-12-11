import { test } from "node:test";
import { strictEqual } from "node:assert";
import { mathMacrosFromMetadata, renderMath } from "../src/lib/math/render.js";

test("a macro expands", () => {
  const plain = renderMath("\\foo", false, {}, "htmlAndMathml");
  strictEqual("error" in plain, true, "an undefined macro must fail");
  const expanded = renderMath("\\foo", false, { "\\foo": "x" }, "htmlAndMathml");
  strictEqual("html" in expanded, true);
  if ("html" in expanded) strictEqual(expanded.html.includes("katex"), true);
});

test("\\href is refused", () => {
  const result = renderMath("\\href{https://example.com}{x}", false, {}, "htmlAndMathml");
  strictEqual("html" in result, true);
  if ("html" in result) {
    strictEqual(result.html.includes("href="), false);
    strictEqual(result.html.includes("<a "), false);
  }
});

test("a recursive macro returns an error", () => {
  const result = renderMath("\\loop", false, { "\\loop": "\\loop" }, "htmlAndMathml");
  strictEqual("error" in result, true);
});

test("MathML output starts with the KaTeX span and a math element", () => {
  const result = renderMath("x^2", false, {}, "mathml");
  strictEqual("html" in result, true);
  if ("html" in result) {
    strictEqual(result.html.startsWith('<span class="katex"><math'), true, result.html.slice(0, 60));
  }
});

test("display mode is honoured", () => {
  const result = renderMath("x", true, {}, "htmlAndMathml");
  if ("html" in result) strictEqual(result.html.includes("katex-display"), true);
});

test("only string macros are read from metadata", () => {
  const macros = mathMacrosFromMetadata({ math: { macros: { "\\R": "\\mathbb{R}", bad: 1 } } });
  strictEqual(macros["\\R"], "\\mathbb{R}");
  strictEqual("bad" in macros, false);
  strictEqual(Object.keys(mathMacrosFromMetadata(undefined)).length, 0);
});
