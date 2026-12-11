import { test } from "node:test";
import { strictEqual } from "node:assert";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { outline } from "../src/lib/editor/structure.js";
import { reconcile, type ReviewFile } from "../src/lib/review/threads.js";
import { makeAnchor } from "../src/lib/review/anchors.js";

function sectionsOf(doc: string) {
  return outline(EditorState.create({ doc, extensions: [markdown()] }));
}

function fileWith(threads: ReviewFile["threads"]): ReviewFile {
  return { version: 1, docPath: "", threads, memory: [], dismissed: [] };
}

const MARKER =
  "<!-- comment: unresolved | id: t1 | author: ada | at: 2026-01-02 | First body -->";

test("a marker with no sidecar creates a thread anchored to the preceding block", () => {
  const doc = "Intro paragraph.\n\n" + MARKER + "\n";
  const sections = sectionsOf(doc);
  const blocks = [{ kind: "paragraph" as const, from: 0, to: 16, sectionId: null }];
  const { file, resolutions, markerless } = reconcile(doc, sections, blocks, null);
  strictEqual(file.threads.length, 1);
  strictEqual(file.threads[0].id, "t1");
  strictEqual(file.threads[0].status, "open");
  strictEqual(file.threads[0].anchor.exact, "Intro paragraph.");
  strictEqual(markerless.length, 0);
  strictEqual(resolutions.get("t1")?.status, "exact");
});

test("a sidecar thread with no marker is kept and reported", () => {
  const doc = "Intro paragraph.\n";
  const existing = {
    id: "t9",
    anchor: makeAnchor(doc, 0, 5, ""),
    status: "open" as const,
    tags: [],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    messages: [],
  };
  const { file, markerless } = reconcile(doc, sectionsOf(doc), [], fileWith([existing]));
  strictEqual(file.threads.length, 1);
  strictEqual(markerless[0], "t9");
});

test("a resolved marker resolves the thread", () => {
  const doc = "Para.\n\n<!-- comment: resolved | id: t1 | author: a | at: now | body -->\n";
  const thread = {
    id: "t1",
    anchor: makeAnchor(doc, 0, 5, ""),
    status: "open" as const,
    tags: [],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [{ id: "m1", author: { kind: "human" as const, name: "a" }, at: "2026", body: "body", kind: "comment" as const }],
  };
  const { file } = reconcile(doc, sectionsOf(doc), [], fileWith([thread]));
  strictEqual(file.threads[0].status, "resolved");
});

test("an unresolved marker reopens a resolved thread", () => {
  const doc = "Para.\n\n<!-- comment: unresolved | id: t1 | author: a | at: now | body -->\n";
  const thread = {
    id: "t1",
    anchor: makeAnchor(doc, 0, 5, ""),
    status: "resolved" as const,
    tags: [],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [{ id: "m1", author: { kind: "human" as const, name: "a" }, at: "2026", body: "body", kind: "comment" as const }],
  };
  const { file } = reconcile(doc, sectionsOf(doc), [], fileWith([thread]));
  strictEqual(file.threads[0].status, "open");
});

test("an edited marker body wins", () => {
  const doc = "Para.\n\n<!-- comment: unresolved | id: t1 | author: a | at: now | Edited body -->\n";
  const thread = {
    id: "t1",
    anchor: makeAnchor(doc, 0, 5, ""),
    status: "open" as const,
    tags: ["keep"],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [{ id: "m1", author: { kind: "human" as const, name: "a" }, at: "2026", body: "Old body", kind: "comment" as const }],
  };
  const { file } = reconcile(doc, sectionsOf(doc), [], fileWith([thread]));
  strictEqual(file.threads[0].messages[0].body, "Edited body");
  strictEqual(file.threads[0].tags[0], "keep");
});

test("an equal marker keeps the multi-line sidecar body", () => {
  const doc =
    "Para.\n\n<!-- comment: unresolved | id: t1 | author: a | at: now | line one line two -->\n";
  const thread = {
    id: "t1",
    anchor: makeAnchor(doc, 0, 5, ""),
    status: "open" as const,
    tags: [],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [{ id: "m1", author: { kind: "human" as const, name: "a" }, at: "2026", body: "line one\nline two", kind: "comment" as const }],
  };
  const { file } = reconcile(doc, sectionsOf(doc), [], fileWith([thread]));
  strictEqual(file.threads[0].messages[0].body, "line one\nline two");
});

test("a deferred thread keeps its status when the marker is unresolved", () => {
  const doc = "Para.\n\n<!-- comment: unresolved | id: t1 | author: a | at: now | body -->\n";
  const thread = {
    id: "t1",
    anchor: makeAnchor(doc, 0, 5, ""),
    status: "deferred" as const,
    tags: [],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [],
  };
  const { file } = reconcile(doc, sectionsOf(doc), [], fileWith([thread]));
  strictEqual(file.threads[0].status, "deferred");
});

test("a legacy marker without an id anchors to the preceding block", () => {
  const doc = "Text.\n\n<!-- comment: unresolved | author: a | at: now | body -->\n";
  const blocks = [{ kind: "paragraph" as const, from: 0, to: 5, sectionId: "H1" }];
  const first = reconcile(doc, sectionsOf(doc), blocks, null);
  strictEqual(first.file.threads[0].id, "legacy-3");
  strictEqual(first.file.threads[0].anchor.headingPath, "H1");
  // A second reconcile reuses it instead of duplicating.
  const second = reconcile(doc, sectionsOf(doc), blocks, first.file);
  strictEqual(second.file.threads.length, 1);
});
