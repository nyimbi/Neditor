import { ref, watch } from "vue";
import { useDocumentsStore } from "../stores/documents";
import {
  indexCancel,
  indexOpen,
  indexStatus,
  type IndexProgress,
  type IndexStatus,
} from "../lib/ipc/index";

/**
 * Keeps the workspace index up to date.
 *
 * When a workspace root opens, indexing starts in the background (the Rust
 * command returns at once) and `status` is refreshed when it finishes.
 * Editing is never blocked: the index runs on its own job.
 */
export function useWorkspaceIndex() {
  const store = useDocumentsStore();
  const status = ref<IndexStatus | null>(null);
  const progress = ref<IndexProgress | null>(null);

  async function refresh(): Promise<void> {
    const root = store.workspaceRoot;
    if (!root) {
      status.value = null;
      return;
    }
    status.value = await indexStatus(root);
  }

  async function open(root: string = store.workspaceRoot ?? ""): Promise<void> {
    if (!root) return;
    progress.value = null;
    await indexOpen(root, (event) => {
      progress.value = event;
    });
    await refresh();
  }

  async function cancel(): Promise<void> {
    const root = store.workspaceRoot;
    if (!root) return;
    await indexCancel(root);
    await refresh();
  }

  watch(
    () => store.workspaceRoot,
    (root, previous) => {
      // Closing or switching a workspace drops the old watcher.
      if (previous && previous !== root) void indexCancel(previous).catch(() => {});
      if (root) void open(root);
    },
    { immediate: true },
  );

  return { status, progress, open, cancel, refresh };
}
