import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  compareBlocks,
  compareToHtml,
  compareToMarkdown,
  splitBlocks,
} from "../src/lib/share/blockCompare.js";

test("blocks split on blank lines and keep fences whole", () => {
  const text = "# Title\n\n```\ncode\n\nmore code\n```\n\nAfter.";
  deepStrictEqual(splitBlocks(text), ["# Title", "```\ncode\n\nmore code\n```", "After."]);
});

test("an inserted block is added under the heading", () => {
  const entries = compareBlocks("# A\n\none\n", "# A\n\none\n\ntwo\n");
  const added = entries.filter((entry) => entry.kind === "added");
  strictEqual(added.length, 1);
  strictEqual(added[0].after, "two");
  strictEqual(added[0].section, "A");
});

test("a deleted block is removed", () => {
  const entries = compareBlocks("# A\n\none\n\ntwo\n", "# A\n\none\n");
  const removed = entries.filter((entry) => entry.kind === "removed");
  strictEqual(removed.length, 1);
  strictEqual(removed[0].before, "two");
});

test("an edited block is changed with inner character changes", () => {
  const entries = compareBlocks("# A\n\nThe quick brown fox.\n", "# A\n\nThe quick red fox.\n");
  const changed = entries.filter((entry) => entry.kind === "changed");
  strictEqual(changed.length, 1);
  strictEqual(changed[0].before, "The quick brown fox.");
  strictEqual(changed[0].after, "The quick red fox.");
  strictEqual(changed[0].inner.length > 0, true);
  const inserted = changed[0].inner.map((change) => change.insert).join("");
  strictEqual(inserted.length > 0, true);
});

test("a moved block is not lost", () => {
  const before = "# A\n\nfirst\n\nsecond\n";
  const after = "# A\n\nsecond\n\nfirst\n";
  const entries = compareBlocks(before, after);
  const changedText = entries
    .filter((entry) => entry.kind !== "equal")
    .map((entry) => `${entry.before}=>${entry.after}`)
    .join(";");
  strictEqual(changedText.includes("first"), true);
  strictEqual(entries.some((entry) => entry.kind === "equal" && entry.before === "second"), true);
});

test("equal blocks are reported as equal", () => {
  const entries = compareBlocks("same\n", "same\n");
  strictEqual(entries.length, 1);
  strictEqual(entries[0].kind, "equal");
});

test("parity: changed lines match the expected removed and added lines", () => {
  const before = "alpha\n\nbeta\n\nkeep\n";
  const after = "alpha\n\nBETA\n\nkeep\n";
  const entries = compareBlocks(before, after);
  const removedLines = entries.flatMap((entry) =>
    entry.kind === "changed" || entry.kind === "removed" ? entry.before.split("\n") : [],
  );
  const addedLines = entries.flatMap((entry) =>
    entry.kind === "changed" || entry.kind === "added" ? entry.after.split("\n") : [],
  );
  deepStrictEqual(removedLines, ["beta"]);
  deepStrictEqual(addedLines, ["BETA"]);
});

test("the markdown report skips equal blocks and labels sections", () => {
  const entries = compareBlocks("# A\n\none\n", "# A\n\none\n\ntwo\n");
  const report = compareToMarkdown(entries, "Before", "After");
  strictEqual(report.startsWith("# Before vs After"), true);
  strictEqual(report.includes("## A"), true);
  strictEqual(report.includes("```added"), true);
  strictEqual(report.includes("one"), false);
});

test("the HTML report escapes document text", () => {
  const entries = compareBlocks("a < b & c\n", "a < d & c\n");
  const html = compareToHtml(entries, "<A>", "B & C");
  strictEqual(html.includes("&lt;A&gt;"), true);
  strictEqual(html.includes("B &amp; C"), true);
  strictEqual(html.includes("a &lt; b &amp; c"), true);
  strictEqual(html.includes("<script"), false);
});
