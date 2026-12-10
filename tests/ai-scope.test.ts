import { test } from "node:test";
import { deepStrictEqual, strictEqual, throws } from "node:assert";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { createPinia, setActivePinia } from "pinia";
import {
  defaultScope,
  resolveTarget,
  scopeLabel,
} from "../src/lib/ai/scope.js";
import type { AiIntent } from "../src/lib/ai/runTypes.js";
import { useAiStore } from "../src/stores/ai.js";

const DOC = [
  "# Title",
  "",
  "First paragraph here.",
  "",
  "Second paragraph",
  "spans lines.",
  "",
  "## Section",
  "",
  "Section body text.",
].join("\n");

function stateAt(offset: number, selection?: { anchor: number; head: number }): EditorState {
  return EditorState.create({
    doc: DOC,
    selection: selection ?? { anchor: offset },
    extensions: [markdown()],
  });
}

test("default scope picks selection, cursor, or block and never section or document", () => {
  strictEqual(defaultScope("continue", true), "cursor");
  strictEqual(defaultScope("rewrite", true), "block");
  strictEqual(defaultScope("rewrite", false), "selection");
  strictEqual(defaultScope("continue", false), "selection");
  const intents: AiIntent[] = [
    "continue",
    "rewrite",
    "tighten",
    "expand",
    "tone",
    "summarize",
    "augment",
    "custom",
  ];
  for (const intent of intents) {
    strictEqual(defaultScope(intent, true) === "section", false);
    strictEqual(defaultScope(intent, true) === "document", false);
    strictEqual(defaultScope(intent, false) === "section", false);
    strictEqual(defaultScope(intent, false) === "document", false);
  }
});

test("resolveTarget returns a range for every scope", () => {
  const insideSecond = DOC.indexOf("Second paragraph") + 3;
  const state = stateAt(insideSecond);
  deepStrictEqual(resolveTarget(state, "cursor"), { from: insideSecond, to: insideSecond });

  const from = DOC.indexOf("Second");
  const to = DOC.indexOf("spans") + 5;
  const selected = stateAt(0, { anchor: from, head: to });
  deepStrictEqual(resolveTarget(selected, "selection"), { from, to });

  const block = resolveTarget(state, "block");
  strictEqual(
    DOC.slice(block.from, block.to),
    "Second paragraph\nspans lines.",
  );

  const inSection = stateAt(DOC.indexOf("Section body") + 2);
  const section = resolveTarget(inSection, "section");
  strictEqual(DOC.slice(section.from, section.to).startsWith("## Section"), true);
  strictEqual(section.to, DOC.length);

  deepStrictEqual(resolveTarget(state, "document"), { from: 0, to: DOC.length });
});

test("scope labels count words with a segmenter", () => {
  strictEqual(scopeLabel("cursor", "anything here"), "Cursor");
  strictEqual(scopeLabel("selection", "word ".repeat(142)), "Selection · 142 words");
  strictEqual(scopeLabel("selection", "one"), "Selection · 1 word");
  strictEqual(scopeLabel("block", "one two three"), "Paragraph · 3 words");
  strictEqual(scopeLabel("section", "one two"), "Section · 2 words");
  strictEqual(scopeLabel("document", "one two three four"), "Document · 4 words");
  strictEqual(scopeLabel("document", "don't stop believin'"), "Document · 3 words");
});

test("the run store starts, dispatches, and cancels a superseded run", () => {
  setActivePinia(createPinia());
  const store = useAiStore();
  strictEqual(store.start("run-1", "doc-1"), null);
  deepStrictEqual(store.activeFor("doc-1")?.state, { s: "preparing" });
  store.dispatch("run-1", { e: "started" });
  store.dispatch("run-1", { e: "delta", text: "hel" });
  deepStrictEqual(store.activeFor("doc-1")?.state, { s: "streaming", text: "hel" });

  const cancelledId = store.start("run-2", "doc-1");
  strictEqual(cancelledId, "run-1");
  deepStrictEqual(store.runs["run-1"].state, { s: "cancelled" });
  strictEqual(store.activeFor("doc-1")?.runId, "run-2");

  throws(() => store.dispatch("run-1", { e: "delta", text: "x" }), /illegal run transition/);
  throws(() => store.dispatch("missing", { e: "started" }), /unknown run/);
});

test("activeFor clears once a run finishes", () => {
  setActivePinia(createPinia());
  const store = useAiStore();
  store.start("run-1", "doc-1");
  store.dispatch("run-1", { e: "started" });
  store.dispatch("run-1", {
    e: "proposed",
    proposal: {
      id: "proposal-1",
      runId: "run-1",
      docId: "doc-1",
      baseRevision: 1,
      target: { from: 0, to: 3 },
      original: "old",
      replacement: "new",
      hunks: [{ id: "h1", from: 0, to: 3, before: "old", after: "new", status: "accepted" }],
      warnings: [],
    },
  });
  strictEqual(store.activeFor("doc-1")?.runId, "run-1");
  store.dispatch("run-1", { e: "finish" });
  deepStrictEqual(store.runs["run-1"].state, { s: "done", outcome: "applied" });
  strictEqual(store.activeFor("doc-1"), null);
  strictEqual(store.activeFor("other-doc"), null);
});
