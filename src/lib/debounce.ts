export const PREVIEW_DEBOUNCE_MS = 80;

export interface DebouncedTextCommitScheduler {
  setTimeout(callback: () => void, delayMs: number): number;
  clearTimeout(handle: number): void;
}

export interface DebouncedTextCommit {
  schedule(docId: string, text: string): void;
  flush(): void;
  cancel(): void;
}

interface PendingTextCommit {
  docId: string;
  text: string;
}

export function createDebouncedTextCommit(
  commit: (docId: string, text: string) => void,
  scheduler: DebouncedTextCommitScheduler,
  delayMs = PREVIEW_DEBOUNCE_MS,
): DebouncedTextCommit {
  let currentHandle: number | null = null;
  let pending: PendingTextCommit | null = null;

  function clearPendingTimer() {
    if (currentHandle === null) return;
    scheduler.clearTimeout(currentHandle);
    currentHandle = null;
  }

  function commitPending() {
    const pair = pending;
    pending = null;
    clearPendingTimer();
    if (pair) commit(pair.docId, pair.text);
  }

  return {
    schedule(docId, text) {
      if (pending && pending.docId !== docId) commitPending();
      clearPendingTimer();
      pending = { docId, text };
      const handle = scheduler.setTimeout(() => {
        if (currentHandle !== handle) return;
        commitPending();
      }, delayMs);
      currentHandle = handle;
    },

    flush() {
      commitPending();
    },

    cancel() {
      clearPendingTimer();
      pending = null;
    },
  };
}
