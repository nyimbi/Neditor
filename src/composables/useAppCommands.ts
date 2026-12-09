import { onScopeDispose } from "vue";
import { addCursorAbove, addCursorBelow } from "@codemirror/commands";
import { findNext, findPrevious, openSearchPanel, replaceAll, replaceNext, selectNextOccurrence } from "@codemirror/search";
import type { EditorView } from "@codemirror/view";
import { registerCommand, type Command } from "../lib/commands/registry";
import { useDocumentsStore } from "../stores/documents";

export interface AppCommandDependencies {
  openDocument: () => Promise<void>;
  saveDocument: () => Promise<void>;
  saveDocumentAs: () => Promise<void>;
  renameDocument: () => Promise<void>;
  duplicateDocument: () => Promise<void>;
  runEditorCommand: (command: (view: EditorView) => boolean) => void;
  selectAllEditorOccurrences: () => void;
  splitEditorSelectionIntoLineCursors: () => void;
}

function defineCommand(command: Omit<Command, "enabled">): Command {
  return { ...command, enabled: () => true };
}

/** Register the File and Edit commands that migrated from App.vue's palette list. */
export function useAppCommands(deps: AppCommandDependencies): void {
  const store = useDocumentsStore();
  const unregisters = [
    registerCommand(
      defineCommand({
        id: "file.new",
        title: "New document",
        category: "File",
        keywords: ["new"],
        run: () => store.newDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "file.open",
        title: "Open document",
        category: "File",
        keywords: ["open"],
        run: () => void deps.openDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "file.save",
        title: "Save document",
        category: "File",
        keywords: ["save", "write"],
        run: () => void deps.saveDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "file.saveAs",
        title: "Save as",
        category: "File",
        keywords: ["save", "path"],
        run: () => void deps.saveDocumentAs(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "file.revert",
        title: "Revert to saved",
        category: "File",
        keywords: ["reload", "discard"],
        run: () => void store.revertActive(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "file.rename",
        title: "Rename document",
        category: "File",
        keywords: ["name", "title"],
        run: () => void deps.renameDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "file.duplicate",
        title: "Duplicate document",
        category: "File",
        keywords: ["copy"],
        run: () => void deps.duplicateDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.find",
        title: "Find and replace",
        category: "Edit",
        keywords: ["search", "replace"],
        run: () => deps.runEditorCommand(openSearchPanel),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.findNext",
        title: "Find next",
        category: "Edit",
        keywords: ["search"],
        run: () => deps.runEditorCommand(findNext),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.findPrevious",
        title: "Find previous",
        category: "Edit",
        keywords: ["search"],
        run: () => deps.runEditorCommand(findPrevious),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.replaceNext",
        title: "Replace next",
        category: "Edit",
        keywords: ["search"],
        run: () => deps.runEditorCommand(replaceNext),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.replaceAll",
        title: "Replace all",
        category: "Edit",
        keywords: ["search"],
        run: () => deps.runEditorCommand(replaceAll),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.selectNextOccurrence",
        title: "Select next occurrence",
        category: "Edit",
        keywords: ["multi cursor", "multiple cursors", "select match", "same text", "occurrence"],
        description: "Select another matching word or phrase for simultaneous editing.",
        run: () => deps.runEditorCommand(selectNextOccurrence),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.selectAllOccurrences",
        title: "Select all occurrences",
        category: "Edit",
        keywords: ["multi cursor", "multiple cursors", "select all matches", "same text", "all occurrences"],
        description: "Select every exact match of the selected text or current word for simultaneous editing.",
        run: () => deps.selectAllEditorOccurrences(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.splitSelectionIntoLines",
        title: "Split selection into line cursors",
        category: "Edit",
        keywords: ["multi cursor", "multiple cursors", "split lines", "line cursors", "parallel edit"],
        description: "Create one cursor or selected range on every line touched by the current selection.",
        run: () => deps.splitEditorSelectionIntoLineCursors(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.cursorAbove",
        title: "Add cursor above",
        category: "Edit",
        keywords: ["multi cursor", "multiple cursors", "cursor above", "parallel edit"],
        description: "Place another cursor on the line above for parallel edits.",
        run: () => deps.runEditorCommand(addCursorAbove),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "edit.cursorBelow",
        title: "Add cursor below",
        category: "Edit",
        keywords: ["multi cursor", "multiple cursors", "cursor below", "parallel edit"],
        description: "Place another cursor on the line below for parallel edits.",
        run: () => deps.runEditorCommand(addCursorBelow),
      }),
    ),
  ];
  onScopeDispose(() => {
    for (const unregister of unregisters) unregister();
  });
}
