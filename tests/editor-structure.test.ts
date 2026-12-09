import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { blockAt, outline, sectionAt } from "../src/lib/editor/structure.js";

function state(doc: string): EditorState {
  return EditorState.create({ doc, extensions: [markdown()] });
}

test("a fenced # is not a heading", () => {
  const sections = outline(
    state(
      [
        "# Real",
        "",
        "```",
        "# not a heading",
        "```",
        "",
        "## Nested",
        "",
      ].join("\n"),
    ),
  );
  deepStrictEqual(
    sections.map((section) => [section.id, section.level]),
    [
      ["real", 1],
      ["real/nested", 2],
    ],
  );
});

test("setext headings are headings", () => {
  const sections = outline(state("Title\n=====\n\nSub\n---\n"));
  deepStrictEqual(
    sections.map((section) => [section.title, section.level]),
    [
      ["Title", 1],
      ["Sub", 2],
    ],
  );
  strictEqual(sections[1].parentId, sections[0].id);
});

test("a nested section ends at the next equal or higher heading", () => {
  const doc = "# A\ntext\n## B\ntext\n# C\ntext\n";
  const sections = outline(state(doc));
  const cStart = doc.indexOf("# C");
  strictEqual(sections[0].to, cStart);
  strictEqual(sections[1].to, cStart);
  strictEqual(sections[2].to, doc.length);
  strictEqual(sections[0].bodyFrom, doc.indexOf("\n") + 1);
});

test("duplicate titles get a numeric suffix", () => {
  const sections = outline(state("# Intro\n\n## X\n\n# Intro\n"));
  deepStrictEqual(
    sections.map((section) => section.id),
    ["intro", "intro/x", "intro~2"],
  );
});

test("front matter is ignored", () => {
  const doc = "---\ntitle: A\n# not a heading\n---\n# Real\n";
  const sections = outline(state(doc));
  deepStrictEqual(
    sections.map((section) => section.id),
    ["real"],
  );
  const block = blockAt(state(doc), 8);
  strictEqual(block?.kind, "frontMatter");
  strictEqual(block?.sectionId, null);
});

test("non-Latin titles keep their letters", () => {
  const sections = outline(state("# Über café\n\n## 日本語 見出し\n"));
  deepStrictEqual(
    sections.map((section) => section.id),
    ["uber-cafe", "uber-cafe/日本語-見出し"],
  );
});

test("sectionAt returns the deepest containing section", () => {
  const doc = "# A\n\n## B\n\nbody\n\n# C\n";
  const position = doc.indexOf("body");
  const sections = outline(state(doc));
  strictEqual(sectionAt(state(doc), position)?.id, "a/b");
  strictEqual(sectionAt(state(doc), 0)?.id, sections[0].id);
});

test("blockAt reports the innermost block kind", () => {
  const doc = "# A\n\nparagraph text\n\n- item one\n\n```\ncode\n```\n";
  strictEqual(blockAt(state(doc), doc.indexOf("paragraph"))?.kind, "paragraph");
  strictEqual(blockAt(state(doc), doc.indexOf("- item one"))?.kind, "list");
  strictEqual(blockAt(state(doc), doc.indexOf("code"))?.kind, "code");
  strictEqual(blockAt(state(doc), 0)?.kind, "heading");
});

test("blockAt reports a table when the parser enables GFM tables", () => {
  const doc = "| a | b |\n| --- | --- |\n| 1 | 2 |\n";
  const gfm = EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage })] });
  strictEqual(blockAt(gfm, doc.indexOf("| 1 |"))?.kind, "table");
});
