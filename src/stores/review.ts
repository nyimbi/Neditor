import { defineStore } from "pinia";
import { reviewLoad, reviewMove, reviewSave } from "../lib/ipc/review.js";
import { makeAnchor, type Anchor, type Resolution } from "../lib/review/anchors.js";
import { reconcile, type ReviewFile, type Thread } from "../lib/review/threads.js";
import { outline, type Block, type Section } from "../lib/editor/structure.js";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";

let rangeTracker: ((id: string, from: number, to: number) => void) | null = null;

/** The editor registers how to track an anchor range. */
export function setReviewRangeTracker(
  tracker: ((id: string, from: number, to: number) => void) | null,
): void {
  rangeTracker = tracker;
}

function sectionsOf(text: string): Section[] {
  return outline(EditorState.create({ doc: text, extensions: [markdown()] }));
}

export interface DocumentReview {
  file: ReviewFile;
  hash: string | null;
  resolutions: Record<string, Resolution>;
}

const SAVE_DELAY_MS = 800;

function emptyFile(docPath: string): ReviewFile {
  return { version: 1, docPath, threads: [], memory: [], dismissed: [] };
}

/**
 * Merge a local review file with the one on disk after a conflict:
 * threads and messages are matched by id and the newer `updatedAt` wins.
 */
export function mergeReviewFiles(local: ReviewFile, disk: ReviewFile): ReviewFile {
  const threads = new Map(disk.threads.map((thread) => [thread.id, thread]));
  for (const thread of local.threads) {
    const other = threads.get(thread.id);
    if (!other) {
      threads.set(thread.id, thread);
      continue;
    }
    const [primary, secondary] =
      thread.updatedAt >= other.updatedAt ? [thread, other] : [other, thread];
    const messages = new Map(primary.messages.map((message) => [message.id, message]));
    for (const message of secondary.messages) {
      if (!messages.has(message.id)) messages.set(message.id, message);
    }
    threads.set(thread.id, { ...primary, messages: [...messages.values()] });
  }
  const memory = new Map(disk.memory.map((entry) => [JSON.stringify(entry), entry]));
  for (const entry of local.memory) memory.set(JSON.stringify(entry), entry);
  return {
    version: 1,
    docPath: local.docPath || disk.docPath,
    threads: [...threads.values()],
    memory: [...memory.values()],
    dismissed: [...new Set([...disk.dismissed, ...local.dismissed])],
  };
}

/** Rebuild an anchor from its tracked range, unless the range was emptied. */
export function rebuildAnchor(
  anchor: Anchor,
  tracked: { from: number; to: number; touched: boolean },
  doc: string,
): Anchor {
  if (tracked.touched || tracked.from === tracked.to) return anchor;
  return makeAnchor(doc, tracked.from, tracked.to, anchor.headingPath);
}

export const useReviewStore = defineStore("review", {
  state: () => ({
    byDoc: {} as Record<string, DocumentReview>,
    saveTimers: {} as Record<string, ReturnType<typeof setTimeout>>,
    lastPath: {} as Record<string, string>,
  }),
  actions: {
    /** Load the sidecar and reconcile it with the document's markers. */
    async load(
      docId: string,
      docPath: string,
      workspaceRoot: string,
      docText: string,
      sections: Section[],
      blocks: Block[],
      track: (id: string, from: number, to: number) => void,
    ): Promise<void> {
      const loaded = await reviewLoad({ workspaceRoot, docPath });
      const reconciled = reconcile(docText, sections, blocks, (loaded.file as ReviewFile | null) ?? null);
      const resolutions: Record<string, Resolution> = {};
      for (const [id, resolution] of reconciled.resolutions) {
        resolutions[id] = resolution;
        if (resolution.status === "exact" || resolution.status === "recovered") {
          track(id, resolution.from, resolution.to);
        }
      }
      this.byDoc = {
        ...this.byDoc,
        [docId]: { file: reconciled.file, hash: loaded.hash, resolutions },
      };
    },

    /** Load a document, moving its sidecar when its path changed. */
    async syncActive(
      doc: { id: string; path: string | null; text: string; blocks?: unknown },
      workspaceRoot: string | null,
    ): Promise<void> {
      if (!doc.path) return;
      // A document opened on its own has no workspace root: use its folder.
      const root =
        workspaceRoot ??
        (doc.path.includes("/") ? doc.path.slice(0, doc.path.lastIndexOf("/")) : null);
      if (!root) return;
      const previous = this.lastPath[doc.id];
      if (previous && previous !== doc.path) {
        await this.move(root, previous, doc.path, false);
      }
      this.lastPath = { ...this.lastPath, [doc.id]: doc.path };
      const blocks = (doc.blocks ?? []) as Block[];
      try {
        await this.load(
          doc.id,
          doc.path,
          root,
          doc.text,
          sectionsOf(doc.text),
          blocks,
          (id, from, to) => rangeTracker?.(id, from, to),
        );
      } catch {
        // No backend (preview or browser tests): keep the last state.
      }
    },

    dismissedHashes(docId: string): string[] {
      return this.byDoc[docId]?.file.dismissed ?? [];
    },

    /** Hide a finding for later runs; the hash lives in the sidecar. */
    dismiss(docId: string, hash: string): void {
      const current = this.byDoc[docId];
      if (!current || current.file.dismissed.includes(hash)) return;
      this.byDoc = {
        ...this.byDoc,
        [docId]: {
          ...current,
          file: { ...current.file, dismissed: [...current.file.dismissed, hash] },
        },
      };
    },

    threads(docId: string): Thread[] {
      return this.byDoc[docId]?.file.threads ?? [];
    },

    /** Add a thread for a new marker; the caller inserts the marker. */
    createThread(docId: string, body: string, anchor: Anchor, author = "local"): Thread {
      const current = this.byDoc[docId];
      const now = new Date().toISOString();
      const thread: Thread = {
        id: `thread-${now}-${(current?.file.threads.length ?? 0) + 1}`,
        anchor,
        status: "open",
        tags: [],
        createdAt: now,
        updatedAt: now,
        messages: [
          { id: `${now}-m1`, author: { kind: "human", name: author }, at: now, body, kind: "comment" },
        ],
      };
      if (current) {
        this.byDoc = {
          ...this.byDoc,
          [docId]: { ...current, file: { ...current.file, threads: [...current.file.threads, thread] } },
        };
      }
      return thread;
    },

    reply(docId: string, threadId: string, body: string, author = "local"): void {
      const current = this.byDoc[docId];
      if (!current) return;
      const now = new Date().toISOString();
      this.byDoc = {
        ...this.byDoc,
        [docId]: {
          ...current,
          file: {
            ...current.file,
            threads: current.file.threads.map((thread) =>
              thread.id === threadId
                ? {
                    ...thread,
                    updatedAt: now,
                    messages: [
                      ...thread.messages,
                      {
                        id: `${now}-${thread.messages.length + 1}`,
                        author: { kind: "human", name: author },
                        at: now,
                        body,
                        kind: "comment",
                      },
                    ],
                  }
                : thread,
            ),
          },
        },
      };
    },

    setStatus(docId: string, threadId: string, status: Thread["status"]): void {
      const current = this.byDoc[docId];
      if (!current) return;
      this.byDoc = {
        ...this.byDoc,
        [docId]: {
          ...current,
          file: {
            ...current.file,
            threads: current.file.threads.map((thread) =>
              thread.id === threadId
                ? { ...thread, status, updatedAt: new Date().toISOString() }
                : thread,
            ),
          },
        },
      };
    },

    setAssignee(docId: string, threadId: string, assignee: string): void {
      const current = this.byDoc[docId];
      if (!current) return;
      this.byDoc = {
        ...this.byDoc,
        [docId]: {
          ...current,
          file: {
            ...current.file,
            threads: current.file.threads.map((thread) =>
              thread.id === threadId
                ? { ...thread, assignee, updatedAt: new Date().toISOString() }
                : thread,
            ),
          },
        },
      };
    },

    reattach(docId: string, threadId: string, from: number, to: number, doc: string): void {
      const current = this.byDoc[docId];
      if (!current) return;
      this.byDoc = {
        ...this.byDoc,
        [docId]: {
          ...current,
          file: {
            ...current.file,
            threads: current.file.threads.map((thread) =>
              thread.id === threadId
                ? {
                    ...thread,
                    anchor: makeAnchor(doc, from, to, thread.anchor.headingPath),
                    updatedAt: new Date().toISOString(),
                  }
                : thread,
            ),
          },
        },
      };
    },

    /** Debounced save, 800 ms after the last change. */
    scheduleSave(
      docId: string,
      docPath: string,
      workspaceRoot: string,
      docText: string,
      tracked: Map<string, { from: number; to: number; touched: boolean }>,
    ): void {
      const existing = this.saveTimers[docId];
      if (existing) clearTimeout(existing);
      this.saveTimers = {
        ...this.saveTimers,
        [docId]: setTimeout(() => {
          void this.save(docId, docPath, workspaceRoot, docText, tracked);
        }, SAVE_DELAY_MS),
      };
    },

    /** Save now; on a conflict reload, merge and save once more. */
    async save(
      docId: string,
      docPath: string,
      workspaceRoot: string,
      docText: string,
      tracked: Map<string, { from: number; to: number; touched: boolean }>,
    ): Promise<void> {
      const current = this.byDoc[docId];
      if (!current) return;
      const threads = current.file.threads.map((thread) => ({
        ...thread,
        anchor: rebuildAnchor(thread.anchor, tracked.get(thread.id) ?? { from: thread.anchor.start, to: thread.anchor.end, touched: false }, docText),
      }));
      const file: ReviewFile = { ...current.file, docPath, threads };
      try {
        const saved = await reviewSave({ workspaceRoot, docPath, file, expectedHash: current.hash });
        this.byDoc = { ...this.byDoc, [docId]: { ...current, file, hash: saved.hash } };
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code !== "review.conflict") throw error;
        const disk = await reviewLoad({ workspaceRoot, docPath });
        const merged = mergeReviewFiles(file, (disk.file as ReviewFile | null) ?? emptyFile(docPath));
        const saved = await reviewSave({ workspaceRoot, docPath, file: merged, expectedHash: disk.hash });
        this.byDoc = { ...this.byDoc, [docId]: { ...current, file: merged, hash: saved.hash } };
      }
    },

    /** Rename moves the sidecar; Save As copies it. */
    async move(workspaceRoot: string, fromPath: string, toPath: string, copy: boolean): Promise<void> {
      await reviewMove({ workspaceRoot, fromPath, toPath, copy });
    },
  },
});
