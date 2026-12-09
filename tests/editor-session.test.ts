import { test } from "node:test";
import { strictEqual } from "node:assert";
import { Window } from "happy-dom";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { history, undo } from "@codemirror/commands";
import { SessionStates, docRevision, transactionFor } from "../src/lib/editor/session.js";

const dom = new Window();
Object.assign(globalThis, {
  window: dom,
  document: dom.document,
  MutationObserver: dom.MutationObserver,
  requestAnimationFrame: dom.requestAnimationFrame.bind(dom),
  cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
});

function makeView(doc: string): EditorView {
  return new EditorView({
    state: EditorState.create({ doc, extensions: [history(), docRevision] }),
    parent: dom.document.body as unknown as HTMLElement,
  });
}

test("undo after switching tabs restores that tab's own text", () => {
  const states = new SessionStates();
  const view = makeView("A text");
  view.dispatch({ changes: { from: view.state.doc.length, insert: " A1" }, userEvent: "input.type" });
  states.put("A", view.state);

  view.setState(states.get("B", () => EditorState.create({ doc: "B text", extensions: [history(), docRevision] })));
  view.dispatch({ changes: { from: view.state.doc.length, insert: " B1" }, userEvent: "input.type" });
  states.put("B", view.state);

  view.setState(states.get("A", () => { throw new Error("A must be stored"); }));
  undo(view);

  strictEqual(view.state.doc.toString(), "A text");
  strictEqual(states.get("B", () => { throw new Error("B must be stored"); }).doc.toString(), "B text B1");
  view.destroy();
});

test("an isolated apply undoes alone", () => {
  const view = makeView("start");
  view.dispatch({ changes: { from: view.state.doc.length, insert: " one" }, userEvent: "input.type" });
  view.dispatch(
    transactionFor({ changes: { from: view.state.doc.length, insert: " two" }, userEvent: "input.type", isolate: true }),
  );

  undo(view);
  strictEqual(view.state.doc.toString(), "start one");
  undo(view);
  strictEqual(view.state.doc.toString(), "start");
  view.destroy();
});

test("revision counts doc changes only", () => {
  const states = new SessionStates();
  const view = makeView("start");
  states.put("A", view.state);
  strictEqual(states.revision("A"), 0);

  view.dispatch({ selection: { anchor: 2 } });
  states.put("A", view.state);
  strictEqual(states.revision("A"), 0);

  view.dispatch({ changes: { from: 0, insert: "x" } });
  states.put("A", view.state);
  strictEqual(states.revision("A"), 1);
  view.destroy();
});
