import { test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { EditorState } from "@codemirror/state";
import { trackRange, trackedRanges, untrackRange, type TrackedRange } from "../src/lib/editor/trackedRanges.js";

function setup(doc: string, from: number, to: number): EditorState {
  const state = EditorState.create({ doc, extensions: [trackedRanges] });
  return state.update({ effects: trackRange.of({ id: "r", from, to }) }).state;
}

function range(state: EditorState): TrackedRange {
  return state.field(trackedRanges).get("r") as TrackedRange;
}

function insert(state: EditorState, pos: number, text: string): EditorState {
  return state.update({ changes: { from: pos, insert: text } }).state;
}

function remove(state: EditorState, from: number, to: number): EditorState {
  return state.update({ changes: { from, to } }).state;
}

test("an insertion before the range moves it and leaves it untouched", () => {
  deepStrictEqual(range(insert(setup("abcdef", 2, 4), 0, "XX")), { from: 4, to: 6, touched: false });
});

test("an insertion at the start moves the start and leaves it untouched", () => {
  deepStrictEqual(range(insert(setup("abcdef", 2, 4), 2, "XX")), { from: 4, to: 6, touched: false });
});

test("an insertion inside the range touches it", () => {
  deepStrictEqual(range(insert(setup("abcdef", 2, 4), 3, "XX")), { from: 2, to: 6, touched: true });
});

test("an insertion at the end leaves the range untouched", () => {
  deepStrictEqual(range(insert(setup("abcdef", 2, 4), 4, "XX")), { from: 2, to: 4, touched: false });
});

test("an insertion after the range leaves it untouched", () => {
  deepStrictEqual(range(insert(setup("abcdef", 2, 4), 5, "XX")), { from: 2, to: 4, touched: false });
});

test("a deletion across a boundary touches the range", () => {
  const state = remove(setup("abcdef", 3, 5), 1, 4);
  const tracked = range(state);
  deepStrictEqual(tracked, { from: 1, to: 2, touched: true });
});

test("an empty range is touched only by a deletion that removes it with text on both sides", () => {
  deepStrictEqual(range(remove(setup("abcdef", 3, 3), 2, 5)), { from: 2, to: 2, touched: true });
  deepStrictEqual(range(remove(setup("abcdef", 3, 3), 3, 5)), { from: 3, to: 3, touched: false });
  deepStrictEqual(range(insert(setup("abcdef", 3, 3), 3, "XX")), { from: 5, to: 5, touched: false });
});

test("touched never returns to false", () => {
  const state = insert(setup("abcdef", 2, 4), 3, "XX");
  deepStrictEqual(range(remove(state, 0, 1)), { from: 1, to: 5, touched: true });
});

test("an untracked id is removed", () => {
  const state = setup("abcdef", 2, 4).update({ effects: untrackRange.of("r") }).state;
  deepStrictEqual(state.field(trackedRanges).get("r"), undefined);
});
