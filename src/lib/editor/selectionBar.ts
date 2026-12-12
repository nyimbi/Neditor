// A floating bar over a non-empty selection, shown 150 ms after the last
// selection change. The App teleports its buttons into `selectionBarTarget`.
import { StateEffect, StateField } from "@codemirror/state";
import {
  EditorView,
  ViewPlugin,
  keymap,
  showTooltip,
  type Tooltip,
  type ViewUpdate,
} from "@codemirror/view";
import { ref } from "vue";
import { registerCommand } from "../commands/registry.js";
import { listCommands, runCommand } from "../commands/registry.js";
import { redact } from "../redaction.js";

export const selectionBarTarget = ref<HTMLElement | null>(null);

const SHOW_DELAY_MS = 150;

interface BarRange {
  from: number;
  to: number;
  head: number;
}

const setSelectionBar = StateEffect.define<BarRange | null>();

let currentDom: HTMLElement | null = null;

function createBarView(): { dom: HTMLElement } {
  return { dom: currentDom as HTMLElement };
}

function tooltips(state: import("@codemirror/state").EditorState): readonly Tooltip[] {
  const range = state.field(selectionField, false);
  if (!range) return [];
  const firstLine = state.doc.lineAt(range.from);
  const lastLine = state.doc.lineAt(range.to);
  const above = range.head === range.from;
  return [
    {
      pos: above ? firstLine.from : lastLine.to,
      above,
      arrow: true,
      create: createBarView,
    },
  ];
}

const selectionField = StateField.define<BarRange | null>({
  create: () => null,
  update(value, transaction) {
    let next = value;
    for (const effect of transaction.effects) {
      if (!effect.is(setSelectionBar)) continue;
      next = effect.value;
      if (next) {
        const dom = document.createElement("div");
        dom.className = "cm-selection-bar-host";
        currentDom = dom;
      } else {
        currentDom = null;
      }
      selectionBarTarget.value = currentDom;
    }
    return next;
  },
});

const selectionTooltipField = StateField.define<Tooltip | null>({
  create: (state) => tooltips(state)[0] ?? null,
  update: (_tooltip, transaction) => tooltips(transaction.state)[0] ?? null,
  provide: (field) => showTooltip.from(field),
});

/** Whether the I05 instruction bar is open; set by the App. */
export const selectionBarSuppressed = ref(false);

const selectionBarPlugin = ViewPlugin.fromClass(
  class {
    private timer: ReturnType<typeof setTimeout> | null = null;
    private pointerDown = false;
    private readonly onPointerDown = () => {
      this.pointerDown = true;
      this.clear();
      this.view.dispatch({ effects: setSelectionBar.of(null) });
    };
    private readonly onPointerUp = () => {
      this.pointerDown = false;
    };
    private readonly onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      this.clear();
      this.view.dispatch({ effects: setSelectionBar.of(null) });
    };

    constructor(private readonly view: EditorView) {
      view.dom.addEventListener("pointerdown", this.onPointerDown, true);
      window.addEventListener("pointerup", this.onPointerUp, true);
      view.dom.addEventListener("keydown", this.onKeydown, true);
    }

    update(update: ViewUpdate): void {
      if (!update.selectionSet && !update.docChanged) return;
      this.schedule(update.view);
    }

    private schedule(view: EditorView): void {
      this.clear();
      this.timer = setTimeout(() => {
        this.timer = null;
        const selection = view.state.selection.main;
        if (
          this.pointerDown ||
          selection.empty ||
          selectionBarSuppressed.value
        ) {
          return;
        }
        view.dispatch({
          effects: setSelectionBar.of({
            from: selection.from,
            to: selection.to,
            head: selection.head,
          }),
        });
      }, SHOW_DELAY_MS);
    }

    private clear(): void {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
    }

    destroy(): void {
      this.clear();
      this.view.dom.removeEventListener("pointerdown", this.onPointerDown, true);
      window.removeEventListener("pointerup", this.onPointerUp, true);
      this.view.dom.removeEventListener("keydown", this.onKeydown, true);
    }
  },
);

const focusKeymap = keymap.of([
  {
    key: "Mod-Alt-k",
    run: () => {
      const button = selectionBarTarget.value?.querySelector<HTMLElement>("button");
      (button ?? selectionBarTarget.value)?.focus();
      return Boolean(button);
    },
  },
]);

const ACTION_IDS: Array<{ id: `${string}.${string}`; label: string }> = [
  { id: "ai.augmentOrContinue", label: "Augment" },
  { id: "ai.rewrite", label: "Rewrite" },
  { id: "ai.tighten", label: "Tighten" },
  { id: "insert.citation", label: "Cite" },
  { id: "insert.comment", label: "Comment" },
  { id: "edit.copyAsPrompt", label: "Copy as prompt" },
];

/** The bar's actions that are registered right now. */
export function selectionActions(): Array<{ id: `${string}.${string}`; label: string }> {
  const available = new Set(listCommands().map((command) => command.id));
  return ACTION_IDS.filter((action) => available.has(action.id));
}

export function runSelectionAction(
  id: `${string}.${string}`,
  ctx: { docId: string; workspaceOpen: boolean },
): void {
  void runCommand(id as `${string}.${string}`, { ...ctx, hasSelection: true });
}

/**
 * The prompt text for `Copy as prompt`: title, heading path and selection,
 * redacted before it leaves the app.
 */
export function promptTextFor(
  title: string,
  headingPath: string,
  selection: string,
): string {
  return redact([title, headingPath, selection].filter(Boolean).join("\n\n"), "remove").text;
}

/** `Copy as prompt` (redacted) and `Comment on selection`. */
export function registerSelectionCommands(deps: {
  promptText: () => string;
  comment: () => void;
}): () => void {
  const disposePrompt = registerCommand({
    id: "edit.copyAsPrompt",
    title: "Copy as prompt",
    category: "Edit",
    keywords: ["copy", "prompt", "selection"],
    enabled: () => true,
    run: async () => {
      await navigator.clipboard.writeText(deps.promptText());
    },
  });
  const disposeComment = registerCommand({
    id: "insert.comment",
    title: "Comment on selection",
    category: "Insert",
    keywords: ["comment", "review", "selection"],
    enabled: () => true,
    run: () => deps.comment(),
  });
  return () => {
    disposePrompt();
    disposeComment();
  };
}

export const selectionBarExtension = [
  selectionField,
  selectionTooltipField,
  selectionBarPlugin,
  focusKeymap,
];
