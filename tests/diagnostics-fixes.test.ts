import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { computeFix, type FixResult } from "../src/lib/diagnostics/fixes.js";

function edit(result: FixResult) {
  if (result.kind !== "edit") throw new Error(`expected an edit, got ${result.kind}`);
  return result.changes;
}

test("addAltText fills the empty alt", () => {
  const doc = "# T\n\n![](diagram.png)\n";
  const changes = edit(computeFix(doc, { id: "addAltText", args: { line: 3, src: "diagram.png" } }, "A diagram"));
  strictEqual(changes[0].insert, "A diagram");
  const next = doc.slice(0, changes[0].from) + changes[0].insert + doc.slice(changes[0].to);
  strictEqual(next.includes("![A diagram](diagram.png)"), true);
});

test("addAltText on a shifted line is stale", () => {
  deepStrictEqual(computeFix("# T\n", { id: "addAltText", args: { line: 5, src: "x.png" } }), { kind: "stale" });
  deepStrictEqual(
    computeFix("# T\n\nplain text\n", { id: "addAltText", args: { line: 3, src: "x.png" } }),
    { kind: "stale" },
  );
});

test("createFile names the file's heading", () => {
  deepStrictEqual(computeFix("", { id: "createFile", args: { path: "/ws/notes/chapter.md" } }), {
    kind: "createFile",
    path: "/ws/notes/chapter.md",
    content: "# chapter\n",
  });
});

test("addCitation appends a stub to the bibliography file", () => {
  const doc = "---\ntitle: T\nbibliography: refs.bib\n---\n";
  const result = computeFix(doc, { id: "addCitation", args: { key: "doe2024" } });
  if (result.kind !== "appendFile") throw new Error(result.kind);
  strictEqual(result.path, "refs.bib");
  strictEqual(result.content.includes("@misc{doe2024"), true);
});

test("addCitation opens Sources when there is no bibliography", () => {
  deepStrictEqual(computeFix("---\ntitle: T\n---\n", { id: "addCitation", args: { key: "x" } }), {
    kind: "open",
    panel: "references",
  });
});

test("fixHeadingLevel rewrites the heading run", () => {
  const doc = "# A\n\n#### Deep\n";
  const changes = edit(computeFix(doc, { id: "fixHeadingLevel", args: { line: 3, level: 2 } }));
  strictEqual(doc.slice(changes[0].from, changes[0].to), "####");
  strictEqual(changes[0].insert, "##");
});

test("fixHeadingLevel on a non-heading is stale", () => {
  deepStrictEqual(computeFix("text\n", { id: "fixHeadingLevel", args: { line: 1, level: 2 } }), {
    kind: "stale",
  });
});

test("addFrontMatter creates the block when absent", () => {
  const doc = "# Title\n\nBody.\n";
  const changes = edit(computeFix(doc, { id: "addFrontMatter", args: { key: "title" } }, "My title"));
  const next = doc.slice(0, changes[0].from) + changes[0].insert + doc.slice(changes[0].to);
  strictEqual(next.startsWith("---\ntitle: My title\n---\n"), true);
  strictEqual(next.includes("# Title"), true);
});

test("addFrontMatter extends an existing block", () => {
  const doc = "---\ntitle: T\n---\nBody.\n";
  const changes = edit(computeFix(doc, { id: "addFrontMatter", args: { key: "owner" } }, "QA"));
  const next = doc.slice(0, changes[0].from) + changes[0].insert + doc.slice(changes[0].to);
  strictEqual(next.includes("owner: QA"), true);
  strictEqual(next.split("---").length, 3);
});

test("resolveTodo keeps the rest of the line", () => {
  const doc = "First.\n\nTODO: check the number, then publish.\n";
  const changes = edit(computeFix(doc, { id: "resolveTodo", args: { line: 3 } }));
  const next = doc.slice(0, changes[0].from) + changes[0].insert + doc.slice(changes[0].to);
  strictEqual(next.includes("check the number, then publish."), true);
  strictEqual(next.includes("TODO"), false);
});

test("resolveTodo on a line without a TODO is stale", () => {
  deepStrictEqual(computeFix("nothing here\n", { id: "resolveTodo", args: { line: 1 } }), {
    kind: "stale",
  });
});

test("an unknown id is stale", () => {
  deepStrictEqual(computeFix("doc", { id: "not.a.fix", args: {} }), { kind: "stale" });
});
