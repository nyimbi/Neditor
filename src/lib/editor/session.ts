import {
  StateField,
  type ChangeSpec,
  type EditorState,
  type StateEffect,
  type Transaction,
  type TransactionSpec,
} from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";

export interface EditorSnapshot {
  docId: string;
  revision: number;
  state: EditorState;
  selection: { from: number; to: number };
}

export interface ApplySpec {
  changes: ChangeSpec;
  userEvent: string;
  selection?: { anchor: number };
  isolate?: boolean;
  effects?: readonly StateEffect<unknown>[];
}

export interface EditorSession {
  snapshot(): EditorSnapshot;
  apply(spec: ApplySpec): void;
  onTransaction(fn: (tr: Transaction) => void): () => void;
}

/** Counts doc-changing transactions, so every stored state carries its own revision. */
export const docRevision = StateField.define<number>({
  create: () => 0,
  update(value, transaction) {
    return transaction.docChanged ? value + 1 : value;
  },
});

export function transactionFor(spec: ApplySpec): TransactionSpec {
  return {
    changes: spec.changes,
    userEvent: spec.userEvent,
    selection: spec.selection,
    effects: spec.effects,
    annotations: spec.isolate ? isolateHistory.of("full") : undefined,
  };
}

export class SessionStates {
  private states = new Map<string, EditorState>();

  get(docId: string, create: () => EditorState): EditorState {
    const existing = this.states.get(docId);
    if (existing) return existing;
    const state = create();
    this.states.set(docId, state);
    return state;
  }

  put(docId: string, state: EditorState): void {
    this.states.set(docId, state);
  }

  evict(docId: string): void {
    this.states.delete(docId);
  }

  revision(docId: string): number {
    return this.states.get(docId)?.field(docRevision, false) ?? 0;
  }

  updateAll(update: (state: EditorState, docId: string) => EditorState): void {
    for (const [docId, state] of this.states) this.states.set(docId, update(state, docId));
  }

  /** Drop every stored state whose document is no longer open. */
  retain(keep: (docId: string) => boolean): void {
    for (const docId of [...this.states.keys()]) {
      if (!keep(docId)) this.states.delete(docId);
    }
  }
}
