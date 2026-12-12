import { onScopeDispose, watch } from "vue";
import { addCursorAbove, addCursorBelow } from "@codemirror/commands";
import { foldAll, unfoldAll } from "@codemirror/language";
import { findNext, findPrevious, openSearchPanel, replaceAll, replaceNext, selectNextOccurrence } from "@codemirror/search";
import type { EditorView } from "@codemirror/view";
import { registerCommand, type Command } from "../lib/commands/registry";
import type { BrandKitPreset } from "../lib/brandKitPresets";
import type { TransformTemplate } from "../lib/transformTemplates";
import type { BusinessDocumentSnippet, BusinessDocumentTemplate, VersionedBusinessClause } from "../lib/businessDocuments";
import type { CalloutPreset } from "../lib/calloutPresets";
import type { DocumentLayoutPreset, DocumentLayoutPresetId } from "../lib/documentLayout";
import { useDocumentsStore } from "../stores/documents";

export type FigureCropPosition =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface EditorSnippets {
  codeFence: string;
  table: string;
  calc: string;
  equation: string;
  toc: string;
  index: string;
  bibliography: string;
  listOfFigures: string;
  listOfTables: string;
  glossarySection: string;
  glossary: string;
  layout: string;
  comment: string;
  ai: string;
}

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
  runQualityReview: () => void;
  insertQualityImprovementReport: () => void;
  insertAccessibilityQaReport: () => void;
  refreshReviewEvidenceSnapshot: () => void;
  insertReviewEvidenceAudit: () => void;
  insertClaimEvidenceMatrix: () => void;
  openQualityAgent: () => void;
  openBrandKitManager: () => void;
  applyBrandKitPreset: (preset: BrandKitPreset) => void;
  brandKitPresets: ReadonlyArray<BrandKitPreset>;
  openLayoutAdvisor: () => void;
  applyCoverBuilderMetadata: () => void;
  insertCoverBuilderSection: () => void;
  showOutline: () => void;
  planDocumentOutline: () => void;
  openTransformTemplates: () => void;
  openChartDesigner: () => void;
  insertDesignedChart: () => void;
  loadSelectedTableIntoChartDesigner: () => void;
  openDatabaseProfiles: () => void;
  insertActiveDatabaseProfileSqlTransform: () => void;
  insertSqlTransformTemplate: () => void;
  openTransformInstaller: () => void;
  transformTemplates: () => ReadonlyArray<TransformTemplate>;
  insertTransformTemplate: (template: TransformTemplate) => void;
  openFolder: () => Promise<void>;
  saveWorkspace: () => Promise<void>;
  insertActiveDocumentSetManifest: () => void;
  snapshotActive: () => Promise<void>;
  deployCliGlobally: () => Promise<void>;
  openConfigurationSetup: () => void;
  openAccessibilityQaPanel: () => void;
  startGoogleSignIn: () => Promise<void>;
  selectConfigurationSection: (id: string) => void;
  readSelectionAloud: () => Promise<void>;
  readDocumentAloud: () => Promise<void>;
  checkTtsRuntime: () => Promise<void>;
  downloadSelectedTtsModel: () => Promise<void>;
  copyTtsModelDownloadCommand: () => Promise<void>;
  stopReadingAloud: () => Promise<void>;
  hasTtsModelDownload: () => boolean;
  loadTableTextCellAtCursor: () => void;
  importTableFromSpreadsheet: () => Promise<void>;
  exportSelectedTable: (format: "csv" | "xlsx") => Promise<void>;
  openTableEditor: () => void;
  loadTableAtCursor: () => void;
  editSelectedTableInMarkdownText: () => void;
  goToSelectedTableSource: () => void;
  refreshDataSourcesPreview: () => Promise<void>;
  insertDataRefreshAudit: () => void;
  createTableDraft: () => void;
  applyTableDraft: () => void;
  updateTableDraftFromSourceText: () => void;
  applyTableSourceEdit: () => void;
  insertBlock: (block: string) => void;
  snippets: EditorSnippets;
  insertFigureSnippet: (position?: FigureCropPosition) => void;
  openEquationEditor: () => void;
  openIncludeBuilder: () => Promise<void>;
  insertCalloutPreset: (preset: CalloutPreset) => void;
  calloutPresets: ReadonlyArray<CalloutPreset>;
  insertDocumentLayoutPreset: (id: DocumentLayoutPresetId) => void;
  documentLayoutPresets: ReadonlyArray<DocumentLayoutPreset>;
  openTemplatePackManager: () => void;
  copyCurrentTemplatePack: () => Promise<void>;
  insertCurrentTemplatePackManifest: () => void;
  openBusinessProfile: () => void;
  insertBusinessSnippet: (snippet: BusinessDocumentSnippet) => void;
  businessDocumentSnippets: ReadonlyArray<BusinessDocumentSnippet>;
  startBusinessDocumentWizard: (template: BusinessDocumentTemplate) => void;
  businessDocumentTemplates: ReadonlyArray<BusinessDocumentTemplate>;
  allBusinessSnippets: () => ReadonlyArray<BusinessDocumentSnippet>;
  insertVersionedClause: (clause: VersionedBusinessClause) => void;
  allVersionedBusinessClauses: () => ReadonlyArray<VersionedBusinessClause>;
  figureCropPositions: ReadonlyArray<FigureCropPosition>;
  insertRfpSubmissionChecklist: () => void;
  insertMarkdownAtCursor: (markdown: string) => void;
  openTransformPicker: () => void;
}

function defineCommand(command: Omit<Command, "enabled">): Command {
  return { ...command, enabled: () => true };
}

/** Register the File and Edit commands that migrated from App.vue's palette list. */
export function useAppCommands(deps: AppCommandDependencies): void {
  const store = useDocumentsStore();
  const slashCommands: Array<{ id: string; name: string; description: string; icon: string; markdown: string | null; run?: () => void }> = [
    { id: 'table', name: 'Table', description: 'Insert a Markdown table', icon: '⊞', markdown: '\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Cell | Cell | Cell |\n' },
    { id: 'callout', name: 'Callout', description: 'Note, warning, tip, or danger block', icon: '📢', markdown: '\n::: note Title\n\nYour note here.\n:::' },
    { id: 'code', name: 'Code block', description: 'Fenced code or executable transform', icon: '⚙', markdown: '\n```python exec\n# code here\n```' },
    { id: 'figure', name: 'Figure', description: 'Image with caption and ID', icon: '🖼', markdown: '\n![Caption](image.png){#fig:id}' },
    { id: 'toc', name: 'Table of contents', description: 'Auto-generated TOC marker', icon: '📋', markdown: '\n{{ toc }}\n' },
    { id: 'pagebreak', name: 'Page break', description: 'Section or page break directive', icon: '⧉', markdown: '\n{{ section-break }}\n' },
    { id: 'cite', name: 'Citation', description: 'Inline citation reference', icon: '📖', markdown: '[@key]' },
    { id: 'equation', name: 'Equation', description: 'LaTeX display equation', icon: '∑', markdown: '\n$$\nE = mc^2\n$$\n' },
    { id: 'include', name: 'Include', description: 'Embed another Markdown file', icon: '📎', markdown: '\n{{ include: path/to/file.md }}\n' },
    { id: 'ai', name: 'AI Draft', description: 'Open Docs Live AI drafting assistant', icon: '✦', markdown: null, run: () => deps.openDocsLive() },
    { id: 'ai-continue', name: 'AI Continue / Augment', description: 'Augment selection or continue writing from cursor', icon: '✎', markdown: null, run: () => deps.augmentSelectionOrContinueWriting() },
    { id: 'review', name: 'Review comment', description: 'Insert a review annotation', icon: '💬', markdown: '\n<!-- comment: unresolved | author: local | at: TODO | Review note. -->\n' },
    { id: 'change', name: 'Change note', description: 'Document an inline change', icon: '📝', markdown: '\n<!-- change-note: | author: local | at: TODO | Changed because... -->\n' },
    { id: 'variable', name: 'Variable', description: 'Reference a workspace variable', icon: '{}', markdown: '{{variableName}}' },
    { id: 'hr', name: 'Divider', description: 'Horizontal rule', icon: '—', markdown: '\n---\n' },
    { id: 'transforms', name: 'Transform palette', description: 'Open the full transform picker', icon: '⊞', markdown: null, run: () => deps.openTransformPicker() },
  ];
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
    registerCommand(
      defineCommand({
        id: "quality.runRecommendations",
        title: "Run QA recommendations",
        category: "Review",
        description: "Scan the current document for quality assurance and quality improvement recommendations.",
        keywords: ["quality assurance", "quality improvement", "qa", "recommendations"],
        run: () => deps.runQualityReview(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.insertImprovementReport",
        title: "Insert QA improvement report",
        category: "Review",
        description: "Insert a Markdown report of the current quality recommendations.",
        keywords: ["quality report", "qa report", "review"],
        run: () => deps.insertQualityImprovementReport(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.insertExportVisualQaReport",
        title: "Insert export visual QA review report",
        category: "Review",
        description: "Insert target-specific visual QA, readiness, manifest, and output evidence.",
        keywords: ["visual qa", "export qa", "output proof", "delivery evidence"],
        run: () => deps.insertExportVisualQaReport(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.insertAccessibilityQaReport",
        title: "Insert accessibility QA report",
        category: "Review",
        description: "Insert accessibility QA status and manual screen-reader review actions.",
        keywords: ["accessibility", "screen reader", "a11y", "voiceover", "qa report"],
        run: () => deps.insertAccessibilityQaReport(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.refreshEvidenceReview",
        title: "Refresh evidence and approval review",
        category: "Review",
        description: "Build a claim inventory, approval metadata gate, unresolved comment queue, and reviewer-agent action list.",
        keywords: ["claim inventory", "approval metadata", "reviewer agent", "evidence review"],
        run: () => deps.refreshReviewEvidenceSnapshot(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.insertEvidenceAudit",
        title: "Insert evidence and approval audit",
        category: "Review",
        description: "Insert the current claim inventory and approval gate review as Markdown.",
        keywords: ["evidence audit", "approval audit", "claim inventory"],
        run: () => deps.insertReviewEvidenceAudit(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.insertClaimEvidenceMatrix",
        title: "Insert claim-source evidence matrix",
        category: "Review",
        description: "Match extracted claims to saved source-library citations and insert a review matrix.",
        keywords: ["claim source matrix", "claim evidence", "source library"],
        run: () => deps.insertClaimEvidenceMatrix(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "quality.improveWithAgent",
        title: "Improve document with agent",
        category: "Review",
        description: "Open an AI agent workflow seeded with current QA findings.",
        keywords: ["improve", "humanize", "quality", "agent"],
        run: () => deps.openQualityAgent(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "layout.openBrandKit",
        title: "Open brand kit presets",
        category: "View",
        keywords: ["brand", "kit", "presets"],
        run: () => deps.openBrandKitManager(),
      }),
    ),
    ...deps.brandKitPresets.map((preset) =>
      registerCommand(
        defineCommand({
          id: `layout.brandKit.${preset.id}`,
          title: `Apply brand kit: ${preset.label}`,
          category: "View",
          keywords: ["brand kit", "preset", preset.label.toLowerCase()],
          run: () => deps.applyBrandKitPreset(preset),
        }),
      ),
    ),
    registerCommand(
      defineCommand({
        id: "layout.openCoverBuilder",
        title: "Open professional cover builder",
        category: "View",
        keywords: ["cover", "builder"],
        run: () => deps.openLayoutAdvisor(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "layout.applyCoverMetadata",
        title: "Apply cover metadata",
        category: "View",
        keywords: ["cover", "metadata"],
        run: () => deps.applyCoverBuilderMetadata(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "layout.insertCoverSection",
        title: "Insert professional cover section",
        category: "View",
        keywords: ["cover", "section"],
        run: () => deps.insertCoverBuilderSection(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "layout.openAdvisor",
        title: "Open Layout Advisor",
        category: "View",
        keywords: ["layout", "advisor"],
        run: () => deps.openLayoutAdvisor(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "navigate.showOutline",
        title: "Show document outline",
        category: "View",
        keywords: ["outline"],
        run: () => deps.showOutline(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "navigate.openOutlineMode",
        title: "Open outline mode",
        category: "View",
        keywords: ["outline", "mode"],
        run: () => {
          store.mode = "outline";
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "navigate.openOutlineLibrary",
        title: "Open outline library",
        category: "View",
        description: "Browse built-in and custom document outlines, then load one into the planner or Docs Live.",
        keywords: ["outline", "library", "templates"],
        run: () => deps.planDocumentOutline(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "navigate.planFromOutline",
        title: "Plan document from outline",
        category: "View",
        keywords: ["outline", "plan"],
        run: () => deps.planDocumentOutline(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "navigate.foldAll",
        title: "Fold all sections",
        category: "View",
        keywords: ["fold", "collapse"],
        run: () => deps.runEditorCommand(foldAll),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "navigate.unfoldAll",
        title: "Unfold all sections",
        category: "View",
        keywords: ["unfold", "expand"],
        run: () => deps.runEditorCommand(unfoldAll),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.run",
        title: "Run transforms",
        category: "Format",
        keywords: ["transform", "compile"],
        run: () => void store.compileActive(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.installHandlers",
        title: "Install transform handlers",
        category: "Format",
        description: "Open the configurator installer for Graphviz, D2, PlantUML, Pikchr, and SQLite handlers.",
        keywords: ["download", "install", "handlers", "graphviz", "d2", "plantuml", "pikchr", "sqlite"],
        run: () => deps.openTransformInstaller(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.openTemplates",
        title: "Open transform templates",
        category: "Format",
        keywords: ["transform", "templates"],
        run: () => deps.openTransformTemplates(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.openChartDesigner",
        title: "Open chart designer",
        category: "Format",
        keywords: ["chart", "designer"],
        run: () => deps.openChartDesigner(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.insertDesignedChart",
        title: "Insert designed chart",
        category: "Format",
        keywords: ["chart", "insert"],
        run: () => deps.insertDesignedChart(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.loadTableIntoChartDesigner",
        title: "Load selected table into chart designer",
        category: "Format",
        keywords: ["chart", "table"],
        run: () => deps.loadSelectedTableIntoChartDesigner(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.openDatabaseProfiles",
        title: "Open safe database profiles",
        category: "Format",
        keywords: ["database", "profiles", "sql"],
        run: () => deps.openDatabaseProfiles(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.insertDatabaseSql",
        title: "Insert SQL from safe database profile",
        category: "Format",
        keywords: ["database", "sql", "insert"],
        run: () => deps.insertActiveDatabaseProfileSqlTransform(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "transform.insertSqlTemplate",
        title: "Insert SQL transform",
        category: "Format",
        keywords: ["sql", "transform"],
        run: () => deps.insertSqlTransformTemplate(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "workspace.openFolder",
        title: "Open folder",
        category: "File",
        keywords: ["workspace", "folder"],
        run: () => void deps.openFolder(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "workspace.save",
        title: "Save workspace",
        category: "File",
        keywords: ["workspace", "save"],
        run: () => void deps.saveWorkspace(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "workspace.insertDocumentSetManifest",
        title: "Insert document set manifest",
        category: "File",
        keywords: ["document set", "manifest"],
        run: () => deps.insertActiveDocumentSetManifest(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "versioning.createSnapshot",
        title: "Create snapshot",
        category: "File",
        keywords: ["snapshot", "version"],
        run: () => void deps.snapshotActive(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "versioning.refreshGitDiff",
        title: "Refresh Git diff",
        category: "File",
        keywords: ["git", "diff"],
        run: () => void store.refreshGitDiff(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "versioning.commitDocument",
        title: "Commit document",
        category: "File",
        keywords: ["git", "commit"],
        run: () => void store.commitActive(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "versioning.tagRelease",
        title: "Tag release",
        category: "File",
        keywords: ["git", "tag", "release"],
        run: () => void store.tagActiveRelease(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "workflow.zenEnter",
        title: "Zen: Enter",
        category: "View",
        keywords: ["zen", "focus", "distraction-free", "minimalist", "full screen", "writing mode"],
        run: () => {
          store.zenMode = true;
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "workflow.zenExit",
        title: "Zen: Exit",
        category: "View",
        keywords: ["zen", "exit", "focus"],
        run: () => {
          store.zenMode = false;
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "settings.deployCli",
        title: "Deploy CLI Globally",
        category: "View",
        description: "Install the packaged ned command into a user-level command directory so terminal windows can run it.",
        keywords: ["cli", "terminal", "ned", "path", "global", "deploy", "install"],
        run: () => void deps.deployCliGlobally(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "settings.openConfigurationSetup",
        title: "Open configuration setup wizard",
        category: "View",
        description: "Configure business identity, LLM access, local agents, voice runtime, exports, transforms, and release gates.",
        keywords: ["setup", "configuration", "llm", "openai", "claude code", "codex", "google antigravity", "opencode", "api key"],
        run: () => deps.openConfigurationSetup(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "settings.openAccessibilityQa",
        title: "Open accessibility QA",
        category: "View",
        description: "Review keyboard, screen-reader, contrast, motion, hover-help, status, and manual sign-off readiness.",
        keywords: ["accessibility", "screen reader", "voiceover", "keyboard", "contrast", "reduced motion", "a11y"],
        run: () => deps.openAccessibilityQaPanel(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "settings.configureGoogleDocsSignIn",
        title: "Configure Google Docs sign-in",
        category: "View",
        description: "Open Google Docs OAuth setup for browser sign-in and session token handling.",
        keywords: ["google", "docs", "drive", "oauth", "sign in", "token"],
        run: () => {
          store.sidebar = "settings";
          deps.selectConfigurationSection("google-auth");
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "settings.signInWithGoogle",
        title: "Sign in with Google",
        category: "View",
        description: "Start the Google browser authorization flow for Docs and Drive access.",
        keywords: ["google", "login", "oauth", "token", "docs", "drive"],
        run: () => void deps.startGoogleSignIn(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "writing.readSelection",
        title: "Read selected text aloud",
        category: "Format",
        keywords: ["tts", "speech", "supertonic", "macos say", "voice"],
        run: () => void deps.readSelectionAloud(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "writing.readDocument",
        title: "Read document aloud",
        category: "Format",
        keywords: ["tts", "speech", "full document", "supertonic", "macos say"],
        run: () => void deps.readDocumentAloud(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "writing.checkTtsRuntime",
        title: "Check text to speech runtime",
        category: "Format",
        keywords: ["tts", "speech", "supertonic", "macos say", "setup"],
        run: () => void deps.checkTtsRuntime(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "writing.downloadTtsModel",
        title: "Download selected TTS model",
        category: "Format",
        keywords: ["tts", "speech", "supertonic", "model", "download"],
        run: () => {
          if (deps.hasTtsModelDownload()) void deps.downloadSelectedTtsModel();
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "writing.copyTtsModelDownload",
        title: "Copy TTS model download details",
        category: "Format",
        keywords: ["tts", "speech", "supertonic", "model", "storage"],
        run: () => {
          if (deps.hasTtsModelDownload()) void deps.copyTtsModelDownloadCommand();
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "writing.stopReading",
        title: "Stop reading aloud",
        category: "Format",
        keywords: ["tts", "speech", "stop"],
        run: () => void deps.stopReadingAloud(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.editCell",
        title: "Edit table cell at cursor",
        category: "Format",
        keywords: ["table", "cell"],
        run: () => deps.loadTableTextCellAtCursor(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.import",
        title: "Import CSV or XLSX table",
        category: "Insert",
        keywords: ["table", "csv", "xlsx", "import"],
        run: () => void deps.importTableFromSpreadsheet(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.exportCsv",
        title: "Export selected table to CSV",
        category: "Export",
        keywords: ["table", "csv", "export"],
        run: () => void deps.exportSelectedTable("csv"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.exportXlsx",
        title: "Export selected table to XLSX",
        category: "Export",
        keywords: ["table", "xlsx", "export"],
        run: () => void deps.exportSelectedTable("xlsx"),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.openEditor",
        title: "Open table editor",
        category: "Insert",
        keywords: ["table", "editor"],
        run: () => deps.openTableEditor(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.editAtCursor",
        title: "Edit table at cursor",
        category: "Insert",
        description: "Load the Markdown table under the cursor or selection into the visual table editor.",
        keywords: ["table", "edit table", "source table", "markdown table", "spreadsheet"],
        run: () => deps.loadTableAtCursor(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.editMarkdownText",
        title: "Edit table in Markdown text",
        category: "Insert",
        keywords: ["table", "markdown", "text"],
        run: () => deps.editSelectedTableInMarkdownText(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.goToSource",
        title: "Go to source table",
        category: "Insert",
        keywords: ["table", "source"],
        run: () => deps.goToSelectedTableSource(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.refreshDataSources",
        title: "Refresh data sources",
        category: "Insert",
        keywords: ["table", "data source", "refresh"],
        run: () => void deps.refreshDataSourcesPreview(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.insertDataRefreshAudit",
        title: "Insert data refresh audit",
        category: "Insert",
        keywords: ["data source", "audit"],
        run: () => deps.insertDataRefreshAudit(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.createDraft",
        title: "Create new table draft",
        category: "Insert",
        description: "Start a structured table draft in the visual grid before inserting it into Markdown.",
        keywords: ["table", "new table", "visual table", "grid"],
        run: () => {
          store.sidebar = "tables";
          deps.createTableDraft();
        },
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.applyDraft",
        title: "Apply table grid to Markdown text",
        category: "Insert",
        keywords: ["table", "grid", "apply"],
        run: () => deps.applyTableDraft(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.syncTextToGrid",
        title: "Sync Markdown table text to grid",
        category: "Insert",
        keywords: ["table", "sync", "grid"],
        run: () => deps.updateTableDraftFromSourceText(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "table.applySourceText",
        title: "Apply Markdown table source text",
        category: "Insert",
        keywords: ["table", "source", "apply"],
        run: () => deps.applyTableSourceEdit(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.codeFence",
        title: "Insert code fence",
        category: "Insert",
        keywords: ["code", "fence"],
        run: () => deps.insertBlock(deps.snippets.codeFence),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.table",
        title: "Insert table",
        category: "Insert",
        keywords: ["table"],
        run: () => deps.insertBlock(deps.snippets.table),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.coverFigure",
        title: "Insert cover figure",
        category: "Insert",
        keywords: ["figure", "cover"],
        run: () => deps.insertFigureSnippet(),
      }),
    ),
    ...deps.figureCropPositions
      .filter((position) => position !== "center")
      .map((position) =>
        registerCommand(
          defineCommand({
            id: `snippet.figure.${position}`,
            title: `Insert ${position} crop figure`,
            category: "Insert",
            keywords: ["figure", "crop", position],
            run: () => deps.insertFigureSnippet(position),
          }),
        ),
      ),
    registerCommand(
      defineCommand({
        id: "snippet.calculation",
        title: "Insert calculation",
        category: "Insert",
        keywords: ["calc", "calculation"],
        run: () => deps.insertBlock(deps.snippets.calc),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.openEquationEditor",
        title: "Open equation editor",
        category: "Insert",
        keywords: ["equation", "math"],
        run: () => deps.openEquationEditor(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.equation",
        title: "Insert equation",
        category: "Insert",
        keywords: ["equation", "math"],
        run: () => deps.insertBlock(deps.snippets.equation),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.tableOfContents",
        title: "Insert table of contents",
        category: "Insert",
        keywords: ["toc", "contents"],
        run: () => deps.insertBlock(deps.snippets.toc),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.index",
        title: "Insert index",
        category: "Insert",
        keywords: ["index"],
        run: () => deps.insertBlock(deps.snippets.index),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.bibliography",
        title: "Insert bibliography",
        category: "Insert",
        keywords: ["bibliography", "citations"],
        run: () => deps.insertBlock(deps.snippets.bibliography),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.openIncludeBuilder",
        title: "Open include document builder",
        category: "Insert",
        description: "Insert another Markdown document into this one from the References sidebar.",
        keywords: ["include", "document", "builder"],
        run: () => void deps.openIncludeBuilder(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.listOfFigures",
        title: "Insert list of figures",
        category: "Insert",
        keywords: ["figures", "list"],
        run: () => deps.insertBlock(deps.snippets.listOfFigures),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.listOfTables",
        title: "Insert list of tables",
        category: "Insert",
        keywords: ["tables", "list"],
        run: () => deps.insertBlock(deps.snippets.listOfTables),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.glossarySection",
        title: "Insert glossary section",
        category: "Insert",
        keywords: ["glossary", "section"],
        run: () => deps.insertBlock(deps.snippets.glossarySection),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.glossary",
        title: "Insert glossary",
        category: "Insert",
        keywords: ["glossary"],
        run: () => deps.insertBlock(deps.snippets.glossary),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.layoutDirective",
        title: "Insert layout directive",
        category: "Insert",
        keywords: ["layout", "directive"],
        run: () => deps.insertBlock(deps.snippets.layout),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.reviewComment",
        title: "Insert review comment",
        category: "Insert",
        keywords: ["comment", "review"],
        run: () => deps.insertBlock(deps.snippets.comment),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.aiSource",
        title: "Insert AI source",
        category: "Insert",
        keywords: ["ai", "source"],
        run: () => deps.insertBlock(deps.snippets.ai),
      }),
    ),
    ...deps.calloutPresets.map((preset) =>
      registerCommand(
        defineCommand({
          id: `snippet.callout.${preset.id}`,
          title: `Insert ${preset.label} callout`,
          category: "Insert",
          description: preset.summary,
          keywords: ["callout", "admonition", preset.calloutType, preset.tone, ...preset.bestFor],
          run: () => deps.insertCalloutPreset(preset),
        }),
      ),
    ),
    ...deps.documentLayoutPresets.map((preset) =>
      registerCommand(
        defineCommand({
          id: `snippet.layout.${preset.id}`,
          title: preset.commandName,
          category: "Insert",
          description: preset.summary,
          keywords: preset.keywords,
          run: () => deps.insertDocumentLayoutPreset(preset.id),
        }),
      ),
    ),
    registerCommand(
      defineCommand({
        id: "snippet.rfpChecklist",
        title: "Insert RFP submission checklist",
        category: "Insert",
        description: "Insert deadline, page-limit, attachment, annex, language, placeholder, and evidence gates for the analyzed RFP.",
        keywords: ["rfp", "submission checklist", "annex", "attachments", "compliance"],
        run: () => deps.insertRfpSubmissionChecklist(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "template.openMarketplace",
        title: "Open template pack marketplace",
        category: "Insert",
        description: "Copy, inspect, paste, and install portable NEditor template packs with metadata, placeholders, outline rules, examples, and usage guidance.",
        keywords: ["template pack", "marketplace", "portable templates", "install templates", "share templates"],
        run: () => deps.openTemplatePackManager(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "template.copyPack",
        title: "Copy current template pack",
        category: "Insert",
        description: "Copy the current filtered templates as a portable neditor.template-pack.v1 JSON package.",
        keywords: ["template pack", "copy pack", "export templates", "marketplace"],
        run: () => void deps.copyCurrentTemplatePack(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "template.insertPackManifest",
        title: "Insert template pack manifest",
        category: "Insert",
        description: "Insert the current template pack manifest and usage guidance into the document.",
        keywords: ["template pack", "manifest", "usage guidance", "placeholders"],
        run: () => deps.insertCurrentTemplatePackManifest(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "template.setUpBusinessIdentity",
        title: "Set up business identity",
        category: "Insert",
        keywords: ["business", "identity"],
        run: () => deps.openBusinessProfile(),
      }),
    ),
    registerCommand(
      defineCommand({
        id: "template.insertCompanyContact",
        title: "Insert company contact block",
        category: "Insert",
        keywords: ["company", "contact"],
        run: () => deps.insertBusinessSnippet(deps.businessDocumentSnippets[0]),
      }),
    ),
    ...deps.businessDocumentTemplates.map((template) =>
      registerCommand(
        defineCommand({
          id: `template.wizard.${template.id}`,
          title: `Wizard: ${template.label}`,
          category: "Insert",
          description: template.summary,
          keywords: [template.id, template.docsLiveType, ...template.bestFor],
          run: () => deps.startBusinessDocumentWizard(template),
        }),
      ),
    ),
    ...slashCommands.map((entry) =>
      registerCommand(
        defineCommand({
          id: `insert.${entry.id}`,
          title: entry.name,
          category: "Insert",
          keywords: [entry.description, "slash"],
          slash: { name: entry.name, description: entry.description, icon: entry.icon, markdown: entry.markdown },
          run: entry.run ?? (() => deps.insertMarkdownAtCursor(entry.markdown ?? "")),
        }),
      ),
    ),
  ];
  const dynamicUnregisters: Array<() => void> = [];
  watch(
    deps.transformTemplates,
    (templates) => {
      for (const unregister of dynamicUnregisters) unregister();
      dynamicUnregisters.length = 0;
      for (const template of templates) {
        dynamicUnregisters.push(
          registerCommand(
            defineCommand({
              id: `transform.template.${template.id}`,
              title: `Insert ${template.name} template`,
              category: "Format",
              keywords: ["transform", "template", template.name.toLowerCase()],
              run: () => deps.insertTransformTemplate(template),
            }),
          ),
        );
      }
    },
    { immediate: true },
  );
  const partUnregisters: Array<() => void> = [];
  watch(
    deps.allBusinessSnippets,
    (snippets) => {
      for (const unregister of partUnregisters) unregister();
      partUnregisters.length = 0;
      for (const snippet of snippets) {
        partUnregisters.push(
          registerCommand(
            defineCommand({
              id: `template.part.${snippet.id}`,
              title: `Insert part: ${snippet.label}`,
              category: "Insert",
              description: snippet.summary,
              keywords: [snippet.kind, snippet.id],
              run: () => deps.insertBusinessSnippet(snippet),
            }),
          ),
        );
      }
    },
    { immediate: true },
  );
  const clauseUnregisters: Array<() => void> = [];
  watch(
    deps.allVersionedBusinessClauses,
    (clauses) => {
      for (const unregister of clauseUnregisters) unregister();
      clauseUnregisters.length = 0;
      for (const clause of clauses) {
        clauseUnregisters.push(
          registerCommand(
            defineCommand({
              id: `template.clause.${clause.id}`,
              title: `Insert current clause: ${clause.label}`,
              category: "Insert",
              description: `${clause.summary} Current version ${clause.currentVersion}.`,
              keywords: [clause.kind, clause.id, "clause", clause.currentVersion],
              run: () => deps.insertVersionedClause(clause),
            }),
          ),
        );
      }
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    for (const unregister of [...partUnregisters, ...clauseUnregisters]) unregister();
  });
  onScopeDispose(() => {
    for (const unregister of dynamicUnregisters) unregister();
  });
  onScopeDispose(() => {
    for (const unregister of unregisters) unregister();
  });
}
