import type { EditorState } from "@codemirror/state";
import { blockAt, sectionAt } from "../editor/structure.js";
import type { AiIntent, AiScope } from "./runTypes.js";

/**
 * The scope a new inline-AI run starts with: the selection when there is
 * one, a cursor for continue-at-cursor, otherwise the surrounding block.
 * `section` and `document` are only ever chosen by the user.
 */
export function defaultScope(intent: AiIntent, selectionEmpty: boolean): AiScope {
  if (!selectionEmpty) return "selection";
  return intent === "continue" ? "cursor" : "block";
}

export function resolveTarget(
  state: EditorState,
  scope: AiScope,
): { from: number; to: number } {
  const selection = state.selection.main;
  switch (scope) {
    case "cursor":
      return { from: selection.head, to: selection.head };
    case "selection":
      return { from: selection.from, to: selection.to };
    case "block": {
      const block = blockAt(state, selection.head);
      return block
        ? { from: block.from, to: block.to }
        : { from: selection.head, to: selection.head };
    }
    case "section": {
      const section = sectionAt(state, selection.head);
      return section
        ? { from: section.from, to: section.to }
        : { from: 0, to: state.doc.length };
    }
    case "document":
      return { from: 0, to: state.doc.length };
  }
}

interface WordSegmenter {
  segment(text: string): Iterable<{ isWordLike?: boolean }>;
}

function countWords(text: string): number {
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (locale: string | undefined, options: { granularity: string }) => WordSegmenter;
    }
  ).Segmenter;
  if (SegmenterCtor) {
    const segmenter = new SegmenterCtor(undefined, { granularity: "word" });
    let count = 0;
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike) count += 1;
    }
    return count;
  }
  return text.split(/\s+/).filter(Boolean).length;
}

function wordsLabel(count: number): string {
  return count === 1 ? "1 word" : `${count} words`;
}

export function scopeLabel(scope: AiScope, targetText: string): string {
  switch (scope) {
    case "cursor":
      return "Cursor";
    case "selection":
      return `Selection · ${wordsLabel(countWords(targetText))}`;
    case "block":
      return `Paragraph · ${wordsLabel(countWords(targetText))}`;
    case "section":
      return `Section · ${wordsLabel(countWords(targetText))}`;
    case "document":
      return `Document · ${wordsLabel(countWords(targetText))}`;
  }
}
