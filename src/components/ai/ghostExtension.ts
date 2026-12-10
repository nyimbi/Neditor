import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  keymap,
  type ViewUpdate,
} from "@codemirror/view";
import { Channel, invoke } from "@tauri-apps/api/core";
import { ref } from "vue";
import { nextWord, shouldTrigger } from "../../lib/ai/ghost.js";
import { truncateToTokens } from "../../lib/ai/tokens.js";
import { providerKindForProfile } from "../../composables/useAiProvider.js";
import { providerProfileById } from "../../lib/aiProviderPackages.js";
import { redact } from "../../lib/redaction.js";
import { uuid7 } from "../../lib/ids.js";
import { useDocumentsStore } from "../../stores/documents.js";
import type { StreamEvent } from "../../lib/ipc/ai.js";

const DEBOUNCE_MS = 350;
const PREFIX_TOKENS = 1500;
const LATENCY_WINDOW = 20;
const LATENCY_LIMIT_MS = 800;

/** Copy shown once latency disables ghost text for the session. */
export const ghostNotice = ref<string | null>(null);

let sessionDisabled = false;
const latencies: number[] = [];

interface GhostState {
  suggestion: string | null;
  /** Where the suggestion starts: the cursor when it was requested. */
  pos: number;
  /** Paragraph in which Esc dismissed; suppressed until the next paragraph. */
  suppressed: { from: number; to: number } | null;
}

const emptyGhost: GhostState = { suggestion: null, pos: 0, suppressed: null };

const setGhost = StateEffect.define<{ suggestion: string | null; pos: number }>();
const suppressGhost = StateEffect.define<{ from: number; to: number } | null>();

const ghostField = StateField.define<GhostState>({
  create: () => emptyGhost,
  update(value, tr) {
    let next = value;
    for (const effect of tr.effects) {
      if (effect.is(setGhost)) {
        next = {
          ...next,
          suggestion: effect.value.suggestion,
          pos: effect.value.pos,
          suppressed: effect.value.suggestion ? null : next.suppressed,
        };
      } else if (effect.is(suppressGhost)) {
        next = { ...next, suppressed: effect.value };
      }
    }
    if (tr.docChanged && next.suggestion) {
      const head = tr.state.selection.main.head;
      const typed = tr.state.sliceDoc(next.pos, head);
      if (typed && next.suggestion.startsWith(typed)) {
        next = { ...next, suggestion: next.suggestion.slice(typed.length), pos: head };
      } else {
        next = { ...next, suggestion: null };
      }
    }
    return next;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (value) => {
      if (!value.suggestion) return Decoration.none;
      return Decoration.set([
        Decoration.widget({
          widget: new GhostWidget(value.suggestion),
          side: 1,
        }).range(value.pos),
      ]);
    }),
});

class GhostWidget extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }

  eq(other: GhostWidget): boolean {
    return other.text === this.text;
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-ghost-text";
    span.textContent = this.text;
    return span;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

/** The blank-line-delimited paragraph around `pos`. */
function paragraphRange(state: EditorState, pos: number): { from: number; to: number } {
  const doc = state.doc;
  let start = doc.lineAt(pos).number;
  let end = start;
  while (start > 1 && doc.line(start - 1).text.trim() !== "") start -= 1;
  while (end < doc.lines && doc.line(end + 1).text.trim() !== "") end += 1;
  return { from: doc.line(start).from, to: doc.line(end).to };
}

function isLoopback(endpoint: string | null): boolean {
  if (!endpoint) return false;
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === "localhost" || host === "::1" || host.startsWith("127.");
  } catch {
    return false;
  }
}

function recordLatency(ms: number): void {
  latencies.push(ms);
  if (latencies.length > LATENCY_WINDOW) latencies.shift();
  if (latencies.length < LATENCY_WINDOW || sessionDisabled) return;
  const sorted = [...latencies].sort((a, b) => a - b);
  const mid = Math.floor(LATENCY_WINDOW / 2);
  const p50 = (sorted[mid - 1] + sorted[mid]) / 2;
  if (p50 > LATENCY_LIMIT_MS) {
    sessionDisabled = true;
    ghostNotice.value =
      "Ghost text is off: this model takes more than 800 ms to answer.";
  }
}

const ghostPlugin = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | null = null;
    private runId: string | null = null;
    private startedAt = 0;

    constructor(private readonly view: EditorView) {}

    update(update: ViewUpdate): void {
      const store = useDocumentsStore();
      if (!store.ai.ghostText || sessionDisabled) {
        this.cancel();
        return;
      }
      if (!update.docChanged && !update.selectionSet) return;
      this.cancel();
      const suppressed = update.state.field(ghostField, false)?.suppressed;
      if (suppressed) {
        const paragraph = paragraphRange(update.state, update.state.selection.main.head);
        if (paragraph.from <= suppressed.to && paragraph.to >= suppressed.from) return;
      }
      this.timer = setTimeout(() => void this.request(), DEBOUNCE_MS);
    }

    destroy(): void {
      this.cancel();
    }

    private cancel(): void {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.runId) {
        void invoke("ai_cancel", { runId: this.runId });
        this.runId = null;
      }
    }

    private async request(): Promise<void> {
      this.timer = null;
      const store = useDocumentsStore();
      if (!store.ai.ghostText || sessionDisabled) return;
      const state = this.view.state;
      if (!shouldTrigger(state, this.view.composing)) return;
      const model =
        store.aiProviderDefaults.model.trim() ||
        providerProfileById(store.aiProviderDefaults.profileId).model;
      if (!model.trim()) return;
      const endpoint = store.aiProviderDefaults.endpoint ?? null;
      const provider = providerKindForProfile(store.aiProviderDefaults.profileId) ?? "ollama";
      const head = state.selection.main.head;
      const rawPrefix = truncateToTokens(state.doc.sliceString(0, head), PREFIX_TOKENS, "end").text;
      const prefix = isLoopback(endpoint) ? rawPrefix : redact(rawPrefix, "remove").text;

      const runId = uuid7();
      this.runId = runId;
      this.startedAt = performance.now();
      let collected = "";
      const channel = new Channel<StreamEvent>();
      channel.onmessage = (event) => {
        if (event.type === "text") {
          collected += event.delta;
        } else if (event.type === "done") {
          if (this.runId !== runId) return;
          this.runId = null;
          recordLatency(performance.now() - this.startedAt);
          if (!collected || this.view.state.selection.main.head !== head) return;
          this.view.dispatch({ effects: setGhost.of({ suggestion: collected, pos: head }) });
        }
      };
      try {
        await invoke("ai_complete", {
          request: { runId, provider, endpoint, model, prefix },
          onEvent: channel,
        });
      } catch {
        // Cancelled or failed: no suggestion.
      } finally {
        if (this.runId === runId) this.runId = null;
      }
    }
  },
);

function acceptGhost(view: EditorView, mode: "all" | "word"): boolean {
  const ghost = view.state.field(ghostField, false);
  if (!ghost?.suggestion) return false;
  const insert = mode === "all" ? ghost.suggestion : nextWord(ghost.suggestion);
  if (!insert) return false;
  const rest = ghost.suggestion.slice(insert.length);
  const pos = ghost.pos + insert.length;
  view.dispatch({
    changes: { from: ghost.pos, to: ghost.pos, insert },
    selection: { anchor: pos },
    effects: setGhost.of({ suggestion: rest || null, pos }),
    userEvent: "input.ai",
  });
  return true;
}

function dismissGhost(view: EditorView): boolean {
  const ghost = view.state.field(ghostField, false);
  if (!ghost?.suggestion) return false;
  const paragraph = paragraphRange(view.state, ghost.pos);
  view.dispatch({
    effects: [
      setGhost.of({ suggestion: null, pos: ghost.pos }),
      suppressGhost.of(paragraph),
    ],
  });
  return true;
}

const ghostKeymap = keymap.of([
  { key: "Tab", run: (view) => acceptGhost(view, "all") },
  { key: "Mod-ArrowRight", run: (view) => acceptGhost(view, "word") },
  { key: "Escape", run: (view) => dismissGhost(view) },
]);

const ghostTheme = EditorView.theme({
  ".cm-ghost-text": { color: "#9ca3af", fontStyle: "italic" },
});

/** Ghost text: a suggestion widget, its keymap and its latency guard. */
export const ghostTextExtension: Extension = [
  ghostField,
  ghostPlugin,
  ghostKeymap,
  ghostTheme,
];
