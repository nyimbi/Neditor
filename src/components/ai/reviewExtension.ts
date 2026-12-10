import { StateEffect, StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, keymap, WidgetType, type DecorationSet } from "@codemirror/view";
import { trackedRanges } from "../../lib/editor/trackedRanges.js";
import type { Hunk } from "../../lib/ai/runTypes.js";
import { useAiStore } from "../../stores/ai.js";

/** Actions the host registers so widget buttons and keys can reach `useAiRun`. */
export const reviewActions: {
  accept: ((runId: string, hunkId: string) => void) | null;
  reject: ((runId: string, hunkId: string) => void) | null;
  acceptAll: (() => void) | null;
} = { accept: null, reject: null, acceptAll: null };

export const setReviewRun = StateEffect.define<string | null>();

const reviewRunField = StateField.define<string | null>({
  create: () => null,
  update(value, transaction) {
    let next = value;
    for (const effect of transaction.effects) {
      if (effect.is(setReviewRun)) next = effect.value;
    }
    return next;
  },
});

class HunkWidget extends WidgetType {
  constructor(
    private readonly runId: string,
    private readonly hunk: Hunk,
  ) {
    super();
  }

  override eq(other: HunkWidget): boolean {
    return (
      other.runId === this.runId &&
      other.hunk.id === this.hunk.id &&
      other.hunk.status === this.hunk.status &&
      other.hunk.after === this.hunk.after
    );
  }

  toDOM(): HTMLElement {
    const dom = document.createElement("span");
    dom.className = "cm-ai-hunk-widget";
    if (this.hunk.after) {
      const inserted = document.createElement("span");
      inserted.className = "cm-ai-hunk-insertion";
      inserted.textContent = this.hunk.after;
      dom.appendChild(inserted);
    }
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "cm-ai-hunk-accept";
    accept.textContent = "Accept";
    accept.addEventListener("mousedown", (event) => event.preventDefault());
    accept.addEventListener("click", () => {
      reviewActions.accept?.(this.runId, this.hunk.id);
    });
    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "cm-ai-hunk-reject";
    reject.textContent = "Reject";
    reject.addEventListener("mousedown", (event) => event.preventDefault());
    reject.addEventListener("click", () => {
      reviewActions.reject?.(this.runId, this.hunk.id);
    });
    dom.appendChild(accept);
    dom.appendChild(reject);
    return dom;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function buildDecorations(state: EditorState): DecorationSet {
  const runId = state.field(reviewRunField, false);
  if (!runId) return Decoration.none;
  const record = useAiStore().runs[runId];
  if (!record || record.state.s !== "review") return Decoration.none;
  const proposal = record.state.proposal;
  const tracked = state.field(trackedRanges, false);
  const decorations: { pos: number; range: Range<Decoration> }[] = [];
  for (const hunk of proposal.hunks) {
    if (hunk.status !== "pending" && hunk.status !== "conflicted") continue;
    const range = tracked?.get(hunk.id) ?? {
      from: proposal.target.from + hunk.from,
      to: proposal.target.from + hunk.to,
    };
    if (hunk.before.length > 0 && range.to > range.from) {
      decorations.push({
        pos: range.from,
        range: Decoration.mark({
          class:
            hunk.status === "conflicted"
              ? "cm-ai-hunk-deletion cm-ai-hunk-conflicted"
              : "cm-ai-hunk-deletion",
          attributes: { "data-hunk-id": hunk.id },
        }).range(range.from, range.to),
      });
    }
    const widget = new HunkWidget(runId, hunk);
    decorations.push({
      pos: range.from,
      range: Decoration.widget({
        widget,
        block: hunk.after.includes("\n"),
        side: hunk.before.length > 0 ? -1 : 1,
      }).range(range.from, range.from),
    });
  }
  decorations.sort((a, b) => a.pos - b.pos);
  return Decoration.set(
    decorations.map((entry) => entry.range),
    true,
  );
}

const reviewDecorations = StateField.define<DecorationSet>({
  create: (state) => buildDecorations(state),
  update: (_decorations, transaction) => buildDecorations(transaction.state),
  provide: (field) => EditorView.decorations.from(field),
});

function hunkPositions(state: EditorState): number[] {
  const positions: number[] = [];
  const decorations = state.field(reviewDecorations, false);
  if (!decorations) return positions;
  const cursor = decorations.iter();
  while (cursor.value) {
    positions.push(cursor.from);
    cursor.next();
  }
  return [...new Set(positions)].sort((a, b) => a - b);
}

function moveBetweenHunks(view: EditorView, direction: 1 | -1): boolean {
  const positions = hunkPositions(view.state);
  if (positions.length === 0) return false;
  const head = view.state.selection.main.head;
  const target =
    direction > 0
      ? positions.find((pos) => pos > head) ?? positions[0]
      : [...positions].reverse().find((pos) => pos < head) ??
        positions[positions.length - 1];
  view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
  view.focus();
  return true;
}

/**
 * Inline review decorations for cursor/selection/block scopes: pending
 * deletions are struck through, insertions render as widgets (block widgets
 * when they contain a newline), each with Accept/Reject buttons.
 */
export const reviewExtension = [
  reviewRunField,
  reviewDecorations,
  keymap.of([
    {
      key: "Alt-ArrowDown",
      run: (view) => moveBetweenHunks(view, 1),
    },
    {
      key: "Alt-ArrowUp",
      run: (view) => moveBetweenHunks(view, -1),
    },
    {
      key: "Mod-Shift-Enter",
      run: () => {
        reviewActions.acceptAll?.();
        return true;
      },
    },
  ]),
];
