import { getCurrentScope, onScopeDispose, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import {
  compareBlocks,
  compareToHtml,
  compareToMarkdown,
  type BlockDiff,
} from "../lib/share/blockCompare.js";
import { registerCommand } from "../lib/commands/registry.js";
import { useDocumentsStore } from "../stores/documents.js";

export interface CompareSide {
  label: string;
  text: string;
}

export interface CompareChoice {
  id: string;
  label: string;
  kind: "release" | "git";
}

function directoryOf(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

/** Releases and git revisions for the active document, and the compare model. */
export function useCompare() {
  const store = useDocumentsStore();
  const open = ref(false);
  const left = ref<CompareSide>({ label: "Left", text: "" });
  const right = ref<CompareSide>({ label: "Right", text: "" });
  const choices = ref<CompareChoice[]>([]);
  const differences = ref<BlockDiff[]>([]);
  const busy = ref(false);
  let docPath: string | null = null;

  async function show() {
    open.value = true;
    await loadChoices();
  }

  function close() {
    open.value = false;
  }

  async function loadChoices() {
    docPath = store.activeDocument?.path ?? null;
    const list: CompareChoice[] = [];
    if (!docPath) {
      choices.value = list;
      return;
    }
    try {
      const snapshots = await invoke<
        Array<{ snapshot_path: string; release?: { name?: string } | null }>
      >("list_snapshots", { request: { file_path: docPath, storage: null } });
      for (const item of snapshots) {
        if (item.release) {
          list.push({ id: item.snapshot_path, label: item.release.name ?? "Release", kind: "release" });
        }
      }
    } catch {
      // No snapshot store for this document.
    }
    try {
      const history = await invoke<Array<{ revision: string; subject: string }>>("git_history", {
        request: { path: docPath },
      });
      for (const item of history) {
        list.push({ id: item.revision, label: `${item.revision.slice(0, 7)} ${item.subject}`, kind: "git" });
      }
    } catch {
      // Not a git repository.
    }
    choices.value = list;
  }

  async function select(side: "left" | "right", id: string) {
    const choice = choices.value.find((item) => item.id === id);
    if (!choice || !docPath) return;
    busy.value = true;
    try {
      let text = "";
      if (choice.kind === "release") {
        const file = await invoke<{ text: string }>("read_file", { path: id, workspaceRoot: null });
        text = file.text;
      } else {
        text = await invoke<string>("git_show_file", {
          request: { path: docPath, revision: id },
        });
      }
      const target = side === "left" ? left : right;
      target.value = { label: choice.label, text };
      differences.value = compareBlocks(left.value.text, right.value.text);
    } finally {
      busy.value = false;
    }
  }

  /** Write the report next to the document. */
  async function exportReport(format: "md" | "html") {
    const content =
      format === "md"
        ? compareToMarkdown(differences.value, left.value.label, right.value.label)
        : compareToHtml(differences.value, left.value.label, right.value.label);
    const directory = docPath ? directoryOf(docPath) : "";
    const path = `${directory ? `${directory}/` : ""}compare.${format === "md" ? "md" : "html"}`;
    await invoke("save_file_as", {
      request: { path, text: content, workspace_root: null, expected_hash: null },
    });
  }

  /** Snapshot the active document as a release. */
  async function createRelease(name: string, kind: string) {
    const active = store.activeDocument;
    if (!active) return;
    const metadata = (active.compile?.metadata ?? {}) as Record<string, unknown>;
    await invoke("create_release", {
      request: {
        text: active.text,
        file_path: active.path,
        name: name.trim() || "Release",
        kind,
        front_matter: metadata,
        format_profile: null,
        export_manifest: active.compile?.export_manifest ?? null,
      },
    });
    await loadChoices();
  }

  const disposeCompare = registerCommand({
    id: "share.compare",
    title: "Compare versions",
    category: "Export",
    keywords: ["compare", "diff", "release", "git"],
    enabled: () => Boolean(store.activeDocument),
    run: () => void show(),
  });
  const disposeRelease = registerCommand({
    id: "share.createRelease",
    title: "Create release",
    category: "File",
    keywords: ["release", "snapshot", "version"],
    enabled: () => Boolean(store.activeDocument),
    run: () => void show(),
  });
  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposeCompare();
      disposeRelease();
    });
  }

  return { open, left, right, choices, differences, busy, show, close, select, exportReport, createRelease };
}
