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
  prepareForExport: () => Promise<void>;
  openExportVisualQaDashboard: () => void;
  insertExportVisualQaReport: () => void;
  openPublishingHandoff: () => void;
  preparePublishingHandoff: () => Promise<void>;
  copyPublishingPayload: () => Promise<void>;
  copyPublishingContent: () => Promise<void>;
  insertPublishingPreflightAudit: () => void;
  copyPublishingPreflightAudit: () => Promise<void>;
  savePublishingDestinationProfile: () => void;
  exportDocument: () => Promise<void>;
  exportDocumentAs: (target: "html" | "epub") => Promise<void>;
  copyExportAsHtml: () => Promise<void>;
  copyExportAsRichText: () => Promise<void>;
  importCurrentDocumentToGoogleDocs: () => Promise<void>;
  wrapSelection: (prefix: string, suffix?: string) => void;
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
    registerCommand(
      defineCommand({
        id: "format.bold",
        title: "Bold selection",
        category: "Format",
        keywords: ["markdown", "strong"],
        run: () => deps.wrapSelection("**"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "format.italic",
        title: "Italic selection",
        category: "Format",
        keywords: ["markdown", "emphasis"],
        run: () => deps.wrapSelection("*"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "format.inlineCode",
        title: "Inline code selection",
        category: "Format",
        keywords: ["markdown", "code"],
        run: () => deps.wrapSelection("`"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.prepare",
        title: "Prepare for export",
        category: "Export",
        keywords: ["export"],
        run: () => void deps.prepareForExport(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.visualQaDashboard",
        title: "Open export visual QA dashboard",
        category: "Export",
        description: "Inspect target-by-target visual QA status, readiness proof, output evidence, print-flow warnings, and next actions.",
        keywords: ["visual qa", "export proof", "rendered export", "review", "signoff", "delivery evidence"],
        run: () => deps.openExportVisualQaDashboard(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.insertVisualQaReport",
        title: "Insert export visual QA report",
        category: "Export",
        description: "Insert the current visual QA dashboard as a Markdown handoff for reviewers.",
        keywords: ["visual qa", "qa report", "export evidence", "review handoff", "signoff"],
        run: () => deps.insertExportVisualQaReport(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.publishingHandoff",
        title: "Open publishing handoff",
        category: "Export",
        keywords: ["publish", "blog", "substack", "webhook", "wordpress", "ghost", "cms"],
        run: () => deps.openPublishingHandoff(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.preparePublishingPacket",
        title: "Prepare publishing packet",
        category: "Export",
        keywords: ["publish", "payload", "cms", "webhook", "substack"],
        run: () => void deps.preparePublishingHandoff(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.copyPublishingPayload",
        title: "Copy publishing payload",
        category: "Export",
        keywords: ["publish", "json", "webhook", "cms"],
        run: () => void deps.copyPublishingPayload(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.copyPublishingContent",
        title: "Copy publishing content",
        category: "Export",
        keywords: ["publish", "html", "markdown", "substack"],
        run: () => void deps.copyPublishingContent(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.insertPreflightAudit",
        title: "Insert publishing preflight audit",
        category: "Export",
        keywords: ["publish", "preflight", "audit", "cms", "webhook", "substack"],
        run: () => deps.insertPublishingPreflightAudit(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.copyPreflightAudit",
        title: "Copy publishing preflight audit",
        category: "Export",
        keywords: ["publish", "preflight", "audit", "copy"],
        run: () => void deps.copyPublishingPreflightAudit(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.saveDestination",
        title: "Save publishing destination",
        category: "Export",
        keywords: ["publish", "destination", "profile", "webhook", "cms"],
        run: () => deps.savePublishingDestinationProfile(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.html",
        title: "Export HTML",
        category: "Export",
        keywords: ["html"],
        run: () => void deps.exportDocumentAs("html"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.epub",
        title: "Export EPUB",
        category: "Export",
        keywords: ["epub", "ebook"],
        run: () => void deps.exportDocumentAs("epub"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.document",
        title: "Export document",
        category: "Export",
        keywords: ["export"],
        run: () => void deps.exportDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.copyHtml",
        title: "Copy as HTML",
        category: "Export",
        keywords: ["copy", "html", "clipboard", "copy as html"],
        run: () => void deps.copyExportAsHtml(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.copyRichText",
        title: "Copy as Rich Text",
        category: "Export",
        keywords: ["copy", "rtf", "rich text", "clipboard", "rtf"],
        run: () => void deps.copyExportAsRichText(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "export.importGoogleDocs",
        title: "Import current document to Google Docs",
        category: "Export",
        description: "Upload the current document as a Google Docs file using the active session token.",
        keywords: ["google", "docs", "drive", "import", "upload", "readback"],
        run: () => void deps.importCurrentDocumentToGoogleDocs(),
      }),
    ),
  ];
  onScopeDispose(() => {
    for (const unregister of unregisters) unregister();
  });
}
