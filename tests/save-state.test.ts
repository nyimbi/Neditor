import { test } from "node:test";
import { strictEqual } from "node:assert";
import { saveState } from "../src/lib/fileLifecycle.js";
import type { OpenDocument } from "../src/types.js";

function doc(overrides: Partial<OpenDocument> = {}): OpenDocument {
  return {
    id: "doc-1",
    path: "/workspace/note.md",
    title: "note.md",
    text: "body",
    savedHash: "hash-1",
    savedText: "body",
    dirty: false,
    diskHash: "hash-1",
    ...overrides,
  };
}

test("an untitled document is unsaved", () => {
  strictEqual(saveState(doc({ path: null, diskHash: null })), "unsaved");
});

test("edited text is dirty", () => {
  strictEqual(saveState(doc({ dirty: true })), "dirty");
});

test("an in flight write is saving", () => {
  strictEqual(saveState(doc({ saving: true })), "saving");
});

test("a clean written document is saved", () => {
  strictEqual(saveState(doc()), "saved");
});

test("the last write being an autosave is autosaved", () => {
  strictEqual(saveState(doc({ lastSaveWasAuto: true })), "autosaved");
});

test("a failed write is failed", () => {
  strictEqual(saveState(doc({ saveError: "disk full" })), "failed");
});

test("a clean external change is externalChange", () => {
  strictEqual(saveState(doc({ external: "changed" })), "externalChange");
});

test("a conflicting external change is conflict", () => {
  strictEqual(saveState(doc({ external: "conflict" })), "conflict");
});

test("conflict wins over dirty and saving", () => {
  strictEqual(saveState(doc({ external: "conflict", dirty: true, saving: true })), "conflict");
});

test("externalChange wins over dirty", () => {
  strictEqual(saveState(doc({ external: "changed", dirty: true })), "externalChange");
});

test("saving wins over a stale save error", () => {
  strictEqual(saveState(doc({ saving: true, saveError: "old failure" })), "saving");
});
