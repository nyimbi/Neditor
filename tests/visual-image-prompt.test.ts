import { test } from "node:test";
import { strictEqual } from "node:assert";
import { composeImagePrompt, needsLabels, stripMarkdown } from "../src/lib/visual/imagePrompt.js";

test("Markdown is removed", () => {
  const source = "# Title\n\nSome **bold** and [a link](https://x) with `code`.\n\n```\nfenced\n```\n";
  strictEqual(stripMarkdown(source), "Title Some bold and a link with code.");
});

test("the prompt keeps 600 characters and adds the no-text line", () => {
  const prompt = composeImagePrompt("word ".repeat(300));
  const text = prompt.split(" Illustration")[0];
  strictEqual(text.length <= 600, true);
  strictEqual(prompt.includes("Illustration, no text, no lettering."), true);
});

test("the brand palette is appended when set", () => {
  const prompt = composeImagePrompt("A calm office", { primary: "#275DA8", accent: "#F59E0B" });
  strictEqual(prompt.endsWith("Palette: #275DA8, #F59E0B"), true);
});

test("no brand omits the palette line", () => {
  strictEqual(composeImagePrompt("A calm office").includes("Palette:"), false);
  strictEqual(composeImagePrompt("A calm office", {}).includes("Palette:"), false);
});

test("label words route to diagrams", () => {
  for (const request of [
    "a diagram of the process",
    "flowchart of approvals",
    "a bar chart",
    "org chart",
    "timeline of the project",
    "labeled architecture",
    "labelled map",
    "graph of dependencies",
    "a table of options",
    'a sign that says "Open"',
  ]) {
    strictEqual(needsLabels(request), true, request);
  }
});

test("plain illustration requests do not need labels", () => {
  strictEqual(needsLabels("a calm office with plants"), false);
  strictEqual(needsLabels("a person reading by a window"), false);
});
