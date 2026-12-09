import { Compartment, type EditorState, type Extension, type Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  transactionFor,
  type ApplySpec,
  type EditorSession,
  type EditorSnapshot,
  type SessionStates,
} from "../lib/editor/session";

/** The settings-dependent extensions, rebuilt whenever a setting changes. */
export interface EditorSettingExtensions {
  lineNumbers: Extension;
  folding: Extension;
  wrap: Extension;
  keymap: Extension;
  theme: Extension;
}

export interface EditorCompartments {
  lineNumbers: Compartment;
  folding: Compartment;
  wrap: Compartment;
  keymap: Compartment;
  theme: Compartment;
}

export interface EditorSessionOptions {
  /** Every live view, primary first. */
  views: () => EditorView[];
  states: SessionStates;
  docId: () => string;
  isOpen: (docId: string) => boolean;
  settingExtensions: () => EditorSettingExtensions;
}

export interface EditorSessionHandle extends EditorSession {
  compartments: EditorCompartments;
  /** The settings-dependent extensions, already wrapped in their compartments. */
  settingExtensions(): Extension[];
  /** Forward transactions dispatched outside the session to its listeners. */
  notify(transactions: readonly Transaction[]): void;
  /** Reconfigure every setting compartment on every view and stored state. */
  reconfigureSettings(): void;
  /** Store the outgoing tab's state and restore the incoming one. */
  switchTo(previousDocId: string, create: () => EditorState): void;
}

export function useEditorSession(options: EditorSessionOptions): EditorSessionHandle {
  const compartments: EditorCompartments = {
    lineNumbers: new Compartment(),
    folding: new Compartment(),
    wrap: new Compartment(),
    keymap: new Compartment(),
    theme: new Compartment(),
  };
  const listeners = new Set<(transaction: Transaction) => void>();

  function primary(): EditorView | null {
    return options.views()[0] ?? null;
  }

  function snapshot(): EditorSnapshot {
    const view = primary();
    if (!view) throw new Error("The editor view is not ready.");
    const docId = options.docId();
    options.states.put(docId, view.state);
    return {
      docId,
      revision: options.states.revision(docId),
      state: view.state,
      selection: { from: view.state.selection.main.from, to: view.state.selection.main.to },
    };
  }

  function apply(spec: ApplySpec): void {
    const view = primary();
    if (!view) return;
    const transaction = view.state.update(transactionFor(spec));
    view.dispatch(transaction);
    for (const listener of listeners) listener(transaction);
  }

  function onTransaction(listener: (transaction: Transaction) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function notify(transactions: readonly Transaction[]): void {
    for (const transaction of transactions) {
      for (const listener of listeners) listener(transaction);
    }
  }

  function settingExtensions(): Extension[] {
    const settings = options.settingExtensions();
    return [
      compartments.lineNumbers.of(settings.lineNumbers),
      compartments.folding.of(settings.folding),
      compartments.wrap.of(settings.wrap),
      compartments.keymap.of(settings.keymap),
      compartments.theme.of(settings.theme),
    ];
  }

  function reconfigureSettings(): void {
    const settings = options.settingExtensions();
    const effects = [
      compartments.lineNumbers.reconfigure(settings.lineNumbers),
      compartments.folding.reconfigure(settings.folding),
      compartments.wrap.reconfigure(settings.wrap),
      compartments.keymap.reconfigure(settings.keymap),
      compartments.theme.reconfigure(settings.theme),
    ];
    for (const view of options.views()) view.dispatch({ effects });
    options.states.updateAll((state) => state.update({ effects }).state);
  }

  function switchTo(previousDocId: string, create: () => EditorState): void {
    const view = options.views()[0];
    if (!view) return;
    if (options.isOpen(previousDocId)) options.states.put(previousDocId, view.state);
    options.states.retain(options.isOpen);
    view.setState(options.states.get(options.docId(), create));
  }

  return {
    compartments,
    settingExtensions,
    snapshot,
    apply,
    onTransaction,
    notify,
    reconfigureSettings,
    switchTo,
  };
}
