import { StateEffect, StateField, type EditorState } from "@codemirror/state";
import { keymap, showTooltip, type Tooltip } from "@codemirror/view";
import { ref } from "vue";
import { useDocumentsStore } from "../../stores/documents.js";

/** The empty div the inline AI bar teleports into, while the bar is open. */
export const barTargetElement = ref<HTMLElement | null>(null);

export const setBarOpen = StateEffect.define<boolean>();

interface BarField {
  open: boolean;
  dom: HTMLElement | null;
}

let currentBarDom: HTMLElement | null = null;

// Stable identity: CodeMirror matches tooltip views by their `create`
// function, so a fresh closure per update would tear down and recreate the
// tooltip (detaching the bar) on every transaction.
function createBarView(): { dom: HTMLElement } {
  return { dom: currentBarDom as HTMLElement };
}

const barField = StateField.define<BarField>({
  create: () => ({ open: false, dom: null }),
  update(value, transaction) {
    let next = value;
    for (const effect of transaction.effects) {
      if (effect.is(setBarOpen)) {
        if (effect.value) {
          const dom = document.createElement("div");
          dom.className = "cm-ai-bar-host";
          next = { open: true, dom };
        } else {
          next = { open: false, dom: null };
        }
      }
    }
    currentBarDom = next.dom;
    barTargetElement.value = next.dom;
    return next;
  },
});

function currentTooltip(state: EditorState): readonly Tooltip[] {
  const bar = state.field(barField, false);
  if (!bar?.open || !bar.dom) return [];
  return [
    {
      pos: state.selection.main.head,
      above: true,
      arrow: true,
      create: createBarView,
    },
  ];
}

const barTooltipField = StateField.define<Tooltip | null>({
  create: (state) => currentTooltip(state)[0] ?? null,
  update: (_tooltip, transaction) => currentTooltip(transaction.state)[0] ?? null,
  provide: (field) => showTooltip.from(field),
});

/**
 * Editor extension hosting the inline AI bar as a tooltip at the selection
 * head. `InlineAiHost` teleports the bar into the field's empty div.
 * `Mod-j` opens the bar when the inline AI setting is on.
 */
export const inlineAiBarExtension = [
  barField,
  barTooltipField,
  keymap.of([
    {
      key: "Mod-j",
      run(view) {
        if (!useDocumentsStore().ai.inline) return false;
        view.dispatch({ effects: setBarOpen.of(true) });
        return true;
      },
    },
  ]),
];
