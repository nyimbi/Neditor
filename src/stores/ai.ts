import { defineStore } from "pinia";
import { reduceRun } from "../lib/ai/runReducer.js";
import type { RunEvent, RunState } from "../lib/ai/runTypes.js";

export interface AiRunRecord {
  runId: string;
  docId: string;
  state: RunState;
}

/**
 * Inline-AI run state, keyed by run id. Kept out of the documents store:
 * runs are ephemeral UI state, not document state.
 */
export const useAiStore = defineStore("ai", {
  state: (): { runs: Record<string, AiRunRecord> } => ({ runs: {} }),
  actions: {
    /**
     * Register a new run in `preparing`. If the document already has a run
     * that is preparing or streaming, cancel it first and return its id so
     * the caller can send `ai_cancel` for it; otherwise return `null`.
     */
    start(runId: string, docId: string): string | null {
      const previous = Object.values(this.runs).find(
        (record) =>
          record.docId === docId &&
          (record.state.s === "preparing" || record.state.s === "streaming"),
      );
      let cancelledId: string | null = null;
      if (previous) {
        this.dispatch(previous.runId, { e: "cancel" });
        cancelledId = previous.runId;
      }
      this.runs = {
        ...this.runs,
        [runId]: { runId, docId, state: { s: "preparing" } },
      };
      return cancelledId;
    },
    dispatch(runId: string, event: RunEvent): RunState {
      const record = this.runs[runId];
      if (!record) throw new Error(`unknown run: ${runId}`);
      const state = reduceRun(record.state, event);
      this.runs = { ...this.runs, [runId]: { ...record, state } };
      return state;
    },
    activeFor(docId: string): AiRunRecord | null {
      return (
        Object.values(this.runs).find(
          (record) =>
            record.docId === docId &&
            (record.state.s === "preparing" ||
              record.state.s === "streaming" ||
              record.state.s === "review"),
        ) ?? null
      );
    },
  },
});
