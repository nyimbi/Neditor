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
  setAllCommandToolbarsCollapsed: (collapsed: boolean) => void;
  maximizeWritingSpace: () => void;
  restoreWritingSpace: () => void;
  togglePrintPreview: (force?: boolean) => void;
  showToolbarRow: (id: string) => void;
  toolbarCollapseRows: ReadonlyArray<{ id: string; label: string }>;
  applyReleaseMetadataScaffold: () => void;
  insertReleaseReadinessAudit: () => void;
  insertReleaseEvidenceDashboard: () => void;
  openAgentWorkspace: () => void;
  captureAgentMemoryFromCurrentDocument: () => void;
  insertAgentDocumentMemoryPack: () => void;
  startAiDocumentCreation: () => void;
  openDocumentWizardHub: () => void;
  openDocsLiveFromOutline: () => void;
  openDeepResearch: (topic: string) => void;
  insertDeepResearchConflictReview: () => void;
  insertDeepResearchSourceQualityReview: () => void;
  insertDeepResearchAuditPacket: () => void;
  openAiPaste: () => Promise<void>;
  openDocsLive: () => void;
  augmentSelectionOrContinueWriting: () => void;
  openDocsLiveHistory: () => void;
  appendLatestDocsLiveDraft: () => void;
  copyLatestDocsLiveDraft: () => Promise<void>;
  insertLatestDocsLiveReviewPacket: () => void;
  copyLatestDocsLiveReviewPacket: () => Promise<void>;
  commandQuery: () => string;
  openStartWorkspace: () => void;
  insertStartWorkspaceChecklist: () => void;
  openHelp: (topic?: string) => void;
  openGuidedDemo: () => void;
  openShowcaseDocument: () => Promise<void>;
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
    registerCommand(
      defineCommand({
        id: "view.toolbarBoth",
        title: "Show toolbar icons and text",
        category: "View",
        keywords: ["toolbar", "display"],
        run: () => {
          store.toolbarDisplay = "both";
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.toolbarIcons",
        title: "Show toolbar icons only",
        category: "View",
        keywords: ["toolbar", "display"],
        run: () => {
          store.toolbarDisplay = "icons";
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.toolbarText",
        title: "Show toolbar text only",
        category: "View",
        keywords: ["toolbar", "display"],
        run: () => {
          store.toolbarDisplay = "text";
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.toggleSplitPanes",
        title: "Toggle split source panes",
        category: "View",
        keywords: ["split", "source", "panes"],
        run: () => {
          store.splitSourcePanes = !store.splitSourcePanes;
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.maximizeWritingSpace",
        title: "Maximize writing space",
        category: "View",
        description: "Hide side panels, status, preview, and toolbar rows while preserving visible restore controls.",
        keywords: ["focus", "writing space", "distraction free", "maximize", "hide sidebar", "hide toolbar"],
        run: () => deps.maximizeWritingSpace(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.restoreWritingLayout",
        title: "Restore writing layout",
        category: "View",
        description: "Restore the mode, sidebar, toolbar display, and split source panes used before maximizing writing space.",
        keywords: ["restore", "writing space", "sidebar", "toolbar", "status bar"],
        run: () => deps.restoreWritingSpace(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.showPrintPreview",
        title: "Show print preview",
        category: "View",
        description: "Show approximate final pages, margins, columns, section breaks, and print-flow warnings in the preview.",
        keywords: ["print preview", "pagination", "page breaks", "margins", "columns", "paper"],
        run: () => deps.togglePrintPreview(true),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.hidePrintPreview",
        title: "Hide print preview",
        category: "View",
        description: "Hide the print-preview page geometry overlay.",
        keywords: ["print preview", "pagination", "hide"],
        run: () => deps.togglePrintPreview(false),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.collapseToolbars",
        title: "Collapse all toolbars",
        category: "View",
        keywords: ["toolbar", "collapse"],
        run: () => deps.setAllCommandToolbarsCollapsed(true),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "view.expandToolbars",
        title: "Expand all toolbars",
        category: "View",
        keywords: ["toolbar", "expand"],
        run: () => deps.setAllCommandToolbarsCollapsed(false),
      }),
    ),
    ...deps.toolbarCollapseRows.map((row) =>
      registerCommand(
        defineCommand({
          id: `view.toolbarRow.${row.id}`,
          title: `Show ${row.label} toolbar`,
          category: "View",
          description: `Restore the ${row.label} toolbar row. Hidden rows are listed in the Toolbars hidden menu, titlebar tray, and floating restore button.`,
          keywords: ["toolbar", "hidden", "restore", "unhide", row.label.toLowerCase()],
          run: () => deps.showToolbarRow(row.id),
        }),
      ),
    ),
    registerCommand(
      defineCommand({
        id: "review.addComment",
        title: "Add review comment",
        category: "Review",
        keywords: ["comment", "review"],
        run: () => {
          store.sidebar = "review";
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "review.prepareReleaseMetadata",
        title: "Prepare release metadata",
        category: "Review",
        keywords: ["release", "metadata"],
        run: () => deps.applyReleaseMetadataScaffold(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "review.insertReleaseReadinessAudit",
        title: "Insert release readiness audit",
        category: "Review",
        keywords: ["release", "audit", "readiness"],
        run: () => deps.insertReleaseReadinessAudit(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "review.insertReleaseEvidenceDashboard",
        title: "Insert release evidence dashboard",
        category: "Review",
        description: "Insert complete, blocked, manual, credentialed, cross-platform, stale, and ready-to-send release evidence lanes.",
        keywords: ["release evidence", "release dashboard", "homebrew", "signing", "notarization", "cross platform", "ready to send"],
        run: () => deps.insertReleaseEvidenceDashboard(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.openAgentWorkspace",
        title: "Open AI agent workspace",
        category: "AI",
        keywords: ["agent", "workspace"],
        run: () => deps.openAgentWorkspace(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.openDocumentMemory",
        title: "Open document memory manager",
        category: "AI",
        description: "Capture reusable terminology, style, accepted decisions, rejected directions, reviewer preferences, and distribution preferences.",
        keywords: ["document memory", "terminology", "style", "review preferences", "accepted decisions", "rejected directions"],
        run: () => deps.openAgentWorkspace(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.captureDocumentMemory",
        title: "Capture document memory",
        category: "AI",
        description: "Derive reusable document memory from current document and agent context signals.",
        keywords: ["document memory", "capture memory", "terminology", "style", "decisions"],
        run: () => deps.captureAgentMemoryFromCurrentDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.insertDocumentMemoryPack",
        title: "Insert document memory pack",
        category: "AI",
        description: "Insert reusable document memory as a reviewable Markdown pack.",
        keywords: ["document memory", "memory pack", "insert memory"],
        run: () => deps.insertAgentDocumentMemoryPack(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.createDocument",
        title: "AI: Create document",
        category: "AI",
        keywords: ["create", "document"],
        run: () => deps.startAiDocumentCreation(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.documentCreationWizard",
        title: "AI: Document creation wizard",
        category: "AI",
        keywords: ["wizard", "create"],
        run: () => deps.openDocumentWizardHub(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.composeFromOutline",
        title: "AI: Compose from outline",
        category: "AI",
        keywords: ["compose", "outline"],
        run: () => deps.openDocsLiveFromOutline(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.deepResearchReport",
        title: "AI: Create deep research report",
        category: "AI",
        description: "Open source search, report length, and iterative sourced drafting controls.",
        keywords: ["deep research", "research report", "sources", "local source library", "duckduckgo", "searxng", "tavily", "ollama", "200 pages"],
        run: () => deps.openDeepResearch(deps.commandQuery()),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.insertDeepResearchConflictReview",
        title: "AI: Insert deep research conflict review",
        category: "AI",
        description: "Insert a review table for source snippets that appear to disagree.",
        keywords: ["deep research", "evidence conflict", "source disagreement", "citation review"],
        run: () => deps.insertDeepResearchConflictReview(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.insertDeepResearchSourceQualityReview",
        title: "AI: Insert deep research source quality review",
        category: "AI",
        description: "Insert fit scores, source-quality reasons, and citation review actions for every Deep Research source candidate.",
        keywords: ["deep research", "source quality", "fit score", "citation quality", "evidence strength"],
        run: () => deps.insertDeepResearchSourceQualityReview(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.insertDeepResearchAuditPacket",
        title: "AI: Insert deep research audit packet",
        category: "AI",
        description: "Insert search queries, source quality, conflicts, bibliography state, and saved-source audit for reviewers.",
        keywords: ["deep research", "audit packet", "source audit", "research evidence", "bibliography"],
        run: () => deps.insertDeepResearchAuditPacket(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.reviewPastedText",
        title: "AI: Review and clean pasted text",
        category: "AI",
        keywords: ["paste", "clean", "review"],
        run: () => void deps.openAiPaste(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.openDocsLive",
        title: "Open Docs Live",
        category: "AI",
        keywords: ["docs live", "draft"],
        run: () => deps.openDocsLive(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.augmentOrContinue",
        title: "Augment selection / Continue writing",
        category: "AI",
        description: "One-click: use the current selection (or cursor context) to augment or continue the document in Agent Workspace.",
        keywords: ["augment", "continue", "selection", "agent"],
        run: () => deps.augmentSelectionOrContinueWriting(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.docsLiveHistory",
        title: "Open Docs Live draft history",
        category: "AI",
        keywords: ["docs live", "history"],
        run: () => deps.openDocsLiveHistory(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.appendLatestDocsLiveDraft",
        title: "Append latest Docs Live draft",
        category: "AI",
        keywords: ["docs live", "draft", "append"],
        run: () => deps.appendLatestDocsLiveDraft(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.copyLatestDocsLiveDraft",
        title: "Copy latest Docs Live draft",
        category: "AI",
        keywords: ["docs live", "draft", "copy"],
        run: () => void deps.copyLatestDocsLiveDraft(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.insertLatestDocsLiveReviewPacket",
        title: "Insert latest Docs Live review packet",
        category: "AI",
        keywords: ["docs live", "review", "packet"],
        run: () => deps.insertLatestDocsLiveReviewPacket(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.copyLatestDocsLiveReviewPacket",
        title: "Copy latest Docs Live review packet",
        category: "AI",
        keywords: ["docs live", "review", "packet", "copy"],
        run: () => void deps.copyLatestDocsLiveReviewPacket(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "ai.pasteFromChat",
        title: "Paste from AI chat",
        category: "AI",
        keywords: ["paste", "chat"],
        run: () => void deps.openAiPaste(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.openStartWorkspace",
        title: "Open Start Workspace",
        category: "View",
        description: "Open setup, identity, wizards, Docs Live, templates, export, and CLI launch controls.",
        keywords: ["start", "onboarding", "setup", "launch", "workspace"],
        run: () => deps.openStartWorkspace(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.insertStartChecklist",
        title: "Insert Start Workspace checklist",
        category: "View",
        description: "Insert the current onboarding and readiness checklist into the document.",
        keywords: ["start", "checklist", "onboarding", "readiness"],
        run: () => deps.insertStartWorkspaceChecklist(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.openCenter",
        title: "Open Help Center",
        category: "View",
        keywords: ["help", "documentation"],
        run: () => deps.openHelp(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.startGuidedDemo",
        title: "Start guided demo",
        category: "View",
        keywords: ["demo", "tour"],
        run: () => deps.openGuidedDemo(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.openShowcase",
        title: "Open capability showcase",
        category: "View",
        description: "Open the packaged showcase document with real tables, equations, images, citations, and export-ready structure.",
        keywords: ["showcase", "demo document", "example document", "capability showcase", "screenshots"],
        run: () => void deps.openShowcaseDocument(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.aiFirstComposition",
        title: "Help: AI-first composition",
        category: "View",
        keywords: ["help", "ai"],
        run: () => deps.openHelp("ai-first-composition"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.gettingStarted",
        title: "Help: Getting started",
        category: "View",
        keywords: ["help", "start"],
        run: () => deps.openHelp("getting-started"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.docsLive",
        title: "Help: Docs Live",
        category: "View",
        keywords: ["help", "docs live"],
        run: () => deps.openHelp("docs-live"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.exportPublishing",
        title: "Help: Export and publishing",
        category: "View",
        keywords: ["help", "export", "publishing"],
        run: () => deps.openHelp("export-publishing"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "help.keyboardShortcuts",
        title: "Help: Keyboard shortcuts",
        category: "View",
        keywords: ["help", "keyboard", "shortcuts"],
        run: () => deps.openHelp("keyboard-shortcuts"),
      }),
    ),
  ];
  onScopeDispose(() => {
    for (const unregister of unregisters) unregister();
  });
}
