import { test } from "node:test";
import { strictEqual } from "node:assert";
import { parser } from "@lezer/markdown";
import { markdownExtensionsFor } from "../src/lib/editor/dialectExtensions.js";

function tree(text: string, dialect: "commonmark" | "gfm" | "neditor"): string {
  const configured = parser.configure(markdownExtensionsFor(dialect));
  return configured.parse(text).toString();
}

test("[[a]] is a WikiLink only in neditor", () => {
  strictEqual(tree("[[a]]", "neditor").includes("WikiLink"), true);
  strictEqual(tree("[[a]]", "gfm").includes("WikiLink"), false);
  strictEqual(tree("[[a]]", "commonmark").includes("WikiLink"), false);
});

test("$x$ is InlineMath only in neditor", () => {
  strictEqual(tree("$x$", "neditor").includes("InlineMath"), true);
  strictEqual(tree("$x$", "gfm").includes("InlineMath"), false);
});

test("`[[a]]` stays code", () => {
  const code = tree("`[[a]]`", "neditor");
  strictEqual(code.includes("InlineCode"), true);
  strictEqual(code.includes("WikiLink"), false);
});

test("GFM tables parse in gfm and neditor", () => {
  const table = "| a |\n| - |\n| b |\n";
  strictEqual(tree(table, "gfm").includes("Table"), true);
  strictEqual(tree(table, "neditor").includes("Table"), true);
  strictEqual(tree(table, "commonmark").includes("Table"), false);
});
