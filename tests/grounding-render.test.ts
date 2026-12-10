import { test } from "node:test";
import { strictEqual } from "node:assert";
import { sentenceRanges } from "../src/lib/grounding/capture.js";
import { relativePath, renderCitations, slugifyHeading } from "../src/lib/grounding/render.js";
import type { Source } from "../src/lib/grounding/sources.js";

function source(overrides: Partial<Source> & { id: string }): Source {
  return {
    kind: "chunk",
    title: "Title",
    locator: {},
    text: "text",
    hash: "h",
    trusted: false,
    ...overrides,
  };
}

function cite(clean: string, sourceId: string) {
  return { sourceId, sentence: sentenceRanges(clean)[0], citedText: null };
}

test("slug drops punctuation and joins with hyphens", () => {
  strictEqual(slugifyHeading("My Heading!"), "my-heading");
  strictEqual(slugifyHeading("A/B: c"), "ab-c");
});

test("relative path climbs out of the current directory", () => {
  strictEqual(relativePath("docs/a.md", "docs/sub/b.md"), "sub/b.md");
  strictEqual(relativePath("docs/deep/a.md", "docs/b.md"), "../b.md");
  strictEqual(relativePath("a.md", "b.md"), "b.md");
});

test("a bib key becomes an inline key", () => {
  const clean = "Claim.";
  const { text, footnoteDefs } = renderCitations(
    "",
    clean,
    [cite(clean, "S1")],
    [source({ id: "S1", bibKey: "doe2024" })],
    "docs/a.md",
  );
  strictEqual(text, "Claim.[@doe2024]");
  strictEqual(footnoteDefs, "");
});

test("a chunk becomes a footnote with a relative path and slug", () => {
  const clean = "Claim.";
  const { text, footnoteDefs } = renderCitations(
    "",
    clean,
    [cite(clean, "S1")],
    [
      source({
        id: "S1",
        title: "Chunk title",
        locator: { path: "docs/sub/b.md", headingPath: "My Heading!" },
      }),
    ],
    "docs/a.md",
  );
  strictEqual(text, "Claim.[^ne-S1]");
  strictEqual(footnoteDefs, "[^ne-S1]: [Chunk title](sub/b.md#my-heading)");
});

test("a URL source links to the URL", () => {
  const clean = "Claim.";
  const { footnoteDefs } = renderCitations(
    "",
    clean,
    [cite(clean, "S1")],
    [source({ id: "S1", locator: { url: "https://example.com/page" } })],
    "a.md",
  );
  strictEqual(footnoteDefs, "[^ne-S1]: [Title](https://example.com/page)");
});

test("a label collision gets a suffix", () => {
  const doc = "[^ne-S1]: [Old](other.md)\n";
  const clean = "Claim.";
  const { text, footnoteDefs } = renderCitations(
    doc,
    clean,
    [cite(clean, "S1")],
    [source({ id: "S1", locator: { path: "new.md" } })],
    "a.md",
  );
  strictEqual(text, "Claim.[^ne-S1-2]");
  strictEqual(footnoteDefs, "[^ne-S1-2]: [Title](new.md)");
});

test("the same target reuses the existing definition", () => {
  const doc = "[^ne-S1]: [Old](b.md#intro)\n";
  const clean = "Claim.";
  const { text, footnoteDefs } = renderCitations(
    doc,
    clean,
    [cite(clean, "S1")],
    [source({ id: "S1", title: "New", locator: { path: "b.md", headingPath: "Intro" } })],
    "a.md",
  );
  strictEqual(text, "Claim.[^ne-S1]");
  strictEqual(footnoteDefs, "");
});
