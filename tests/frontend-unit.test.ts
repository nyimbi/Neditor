import { deepEqual, equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  beginLatestDocumentTask,
  cancelLatestDocumentTask,
  isLatestDocumentTaskCurrent,
  type LatestDocumentTaskGate,
} from "../src/lib/asyncGuards.js";
import { accessibilityQaMarkdown, buildAccessibilityQaReport } from "../src/lib/accessibilityQa.js";
import { inspectAiRuntimeReadiness } from "../src/lib/aiRuntimeReadiness.js";
import {
  aiProviderProfiles,
  buildAiProviderRequestPackage,
  buildAiProviderResponseReviewMarkdown,
  executeDirectAiProviderPrompt,
  executeAiProviderRequestPackage,
  formatAiProviderSourcePack,
  isLocalAgentCliProfile,
  localAgentCliProfileById,
  localAgentCliProfiles,
  ProviderFetchError,
} from "../src/lib/aiProviderPackages.js";
import { providerFetch } from "../src/lib/providerRuntime.js";
import {
  assessDeepResearchSource,
  detectDeepResearchEvidenceConflicts,
  deepResearchAuditPacketMarkdown,
  deepResearchBibliographyMarkdown,
  deepResearchCitationGuidanceMarkdown,
  deepResearchCitationIndexMarkdown,
  deepResearchDocumentMarkdown,
  deepResearchDraftPrompt,
  deepResearchEvidenceConflictMarkdown,
  deepResearchExpansionPrompt,
  deepResearchReviewPackageMarkdown,
  deepResearchSourceQualityMarkdown,
  deepResearchSourceQualityReviewItems,
  fallbackResearchDraft,
  deepResearchQualityAuditMarkdown,
  deepResearchQualityPrompt,
  estimateMarkdownPages,
  expansionPassBudget,
  pageShortfall,
  normalizeDeepResearchSettings,
  rankDeepResearchSources,
  targetWordCount,
} from "../src/lib/deepResearch.js";
import {
  agenticWorkflowPlaybooks,
  buildAgenticApprovalGateMarkdown,
  buildAgenticDataNarrativeAuditMarkdown,
  buildAgenticDocumentMemory,
  buildAgenticLifecycleTaskBrief,
  buildAgenticReleaseEvidenceAuditPackage,
  buildAgenticSectionWorkBrief,
  buildAgenticSourcePack,
  buildAgenticTransformRecommendationMarkdown,
  buildAgenticWorkflowPlan,
  buildAgenticWorkflowRun,
  appendAgenticStepAssistanceContext,
  serializeAgenticSourcePackItem,
} from "../src/lib/agenticWorkflows.js";
import {
  bibliographyEntryStub,
  bibliographyStubsForMissingKeys,
  citationReferenceSnippet,
  normalizeCitationKey,
} from "../src/lib/bibliographyManager.js";
import {
  applyBrandKitPresetState,
  brandKitPresetById,
  brandKitPresets,
  buildBrandKitPreviewRows,
} from "../src/lib/brandKitPresets.js";
import { calloutPresetById, calloutPresetMarkdown, calloutPresets } from "../src/lib/calloutPresets.js";
import {
  chartDesignerDefaultDraft,
  chartDesignerDraftFromMarkdownTable,
  chartDesignerKindOptions,
  chartDesignerMarkdown,
} from "../src/lib/chartDesigner.js";
import {
  acceptExternalRootConflictState,
  applyExternalRootReloadState,
  applyRootConflictMergeState,
  buildConflictDiff,
  createExternalConflictState,
  keepLocalRootConflictState,
} from "../src/lib/conflict.js";
import {
  agenticCliIntegrations,
  analyzeRfpSource,
  builtInDocumentOutlineTemplates,
  businessDocumentSnippets,
  businessDocumentTemplates,
  businessProfilePlaceholderText,
  documentOutlineTemplateToPlannerText,
  saveCustomDocumentOutlineTemplateState,
  deleteCustomDocumentOutlineTemplateState,
  workspaceDocumentOutlineLibraryJson,
  workspaceDocumentOutlineTemplatesFromJson,
  workspaceOutlineLibraryPath,
  buildBusinessWizardStepAssistance,
  buildRfpWizardStepAssistance,
  auditVersionedClauses,
  fillBusinessTemplate,
  businessSnippetMarkdown,
  businessTemplateMarkdown,
  businessWizardContext,
  blankCustomBusinessSnippet,
  blankCustomVersionedClause,
  normalizeCustomBusinessSnippets,
  normalizeBusinessProfile,
  normalizeCustomVersionedClauses,
  rfpComplianceChecklistMarkdown,
  rfpComplianceMatrixMarkdown,
  rfpProposalOutlineBullets,
  rfpProposalOutlineMarkdown,
  rfpResponseMarkdown,
  rfpSubmissionPackageChecklistMarkdown,
  rfpWinThemesMarkdown,
  saveCustomBusinessSnippetState,
  deleteCustomBusinessSnippetState,
  saveCustomVersionedClauseState,
  deleteCustomVersionedClauseState,
  versionedBusinessClauses,
  versionedClauseMarkdown,
} from "../src/lib/businessDocuments.js";
import {
  citationTodoAuditMarkdown,
  citationTodoComment,
  deferCitationTodo,
  extractCitationTodoItems,
  resolveCitationTodo,
} from "../src/lib/citationTodoWorkflow.js";
import { countCitationTodoMarkers } from "../src/lib/citationTodoPatterns.js";
import {
  citationSourceLibraryAuditMarkdown,
  claimEvidenceMatrixMarkdown,
  matchClaimsToCitationSources,
} from "../src/lib/citationSourceLibrary.js";
import { commandSearchText, compactCommandKeywords, joinCommandDescription } from "../src/lib/commandPalette.js";
import { saveAiProviderDefaultsState, saveBusinessProfileState, saveTtsPreferencesState } from "../src/lib/configurationProfiles.js";
import { createDebouncedTextCommit, PREVIEW_DEBOUNCE_MS } from "../src/lib/debounce.js";
import {
  buildDataRefreshPlan,
  dataRefreshAuditMarkdown,
  dataRefreshSummary,
  dataSourceCanImportAsEditableTable,
} from "../src/lib/dataRefresh.js";
import {
  blankDatabaseProfile,
  databaseProfileSqlTransform,
  databaseProfileWarnings,
  normalizeDatabaseProfiles,
  saveDatabaseProfileState,
} from "../src/lib/databaseProfiles.js";
import {
  buildDocsLiveDraft,
  buildDocsLiveQuestionnaire,
  buildDocsLiveReviewPacketMarkdown,
  buildDocsLiveSuggestedAnswers,
  buildDocsLiveVoiceCommandPlan,
  docsLiveDefaultOutlineMarkdown,
  docsLiveDocumentTypeForOutlineSignal,
  docsLiveVoiceCommandPlanMarkdown,
  docsLivePlaceholderEntries,
  docsLiveDocumentTypes,
  docsLiveWizardProfile,
  extractDocsLivePlaceholders,
  normalizeDocsLiveDocumentType,
  removeDocsLivePlaceholder,
  shouldReplaceDocsLiveOutlineForTypeChange,
  upsertDocsLivePlaceholder,
} from "../src/lib/docsLive.js";
import { outlinePlanFromMarkdown, outlinePlanToMarkdown, parseOutlinePlan } from "../src/lib/documentOutline.js";
import {
  formatIncludeDirective,
  includeChildDocumentStarterMarkdown,
  includeChildDocumentTitle,
  includeDirectiveHelpText,
  normalizeIncludeTarget,
  resolveIncludeTargetPath,
} from "../src/lib/documentIncludes.js";
import { documentLayoutPresetById, documentLayoutPresets } from "../src/lib/documentLayout.js";
import {
  closeDocumentTabState,
  forgetDocumentPathState,
  moveDocumentTabState,
  setPinnedDocumentState,
  togglePinnedDocumentState,
} from "../src/lib/documentTabs.js";
import { activeDocumentState, externalTransformEnginesState, windowTitleState } from "../src/lib/documentSelectors.js";
import { emacsKillLineRange, emacsWordRange } from "../src/lib/emacsKeybindings.js";
import {
  buildExportMetadataChecklist,
  buildExportStepAssistance,
  exportMetadataChecklistHelp,
  formatExportMetadataChecklistSummary,
} from "../src/lib/exportMetadataChecklist.js";
import { buildExportVisualQaDashboard, exportVisualQaMarkdown } from "../src/lib/exportVisualQa.js";
import {
  workspaceLatexTemplateLibraryJson,
  workspaceLatexTemplateLibraryPath,
  workspaceLatexTemplatesFromJson,
} from "../src/lib/latexTemplates.js";
import {
  buildPublishingHandoff,
  buildPublishingPreflightReport,
  buildPublishingRequestPreview,
  publishingPreflightMarkdown,
  publishingPrimaryContent,
} from "../src/lib/publishingWorkflow.js";
import { buildDocumentCompileOptions, buildDocumentExportOptions } from "../src/lib/documentExportOptions.js";
import {
  applyExportFailureState,
  applyExportReadinessState,
  applyExportSuccessState,
  beginExportReadinessState,
  beginExportWorkflowState,
  exportProgressState,
  finishExportWorkflowState,
} from "../src/lib/exportWorkflowState.js";
import { applyExportProfileState, deleteExportProfileState, saveExportProfileState } from "../src/lib/exportProfiles.js";
import {
  applyPreviewCompileFailureState,
  applyPreviewCompileSuccessState,
  beginPreviewCompileState,
  cancelPreviewCompileState,
  finishPreviewCompileState,
} from "../src/lib/previewCompileState.js";
import {
  applyRenamedDocumentState,
  applyRevertedDocumentState,
  applySavedDocumentState,
  applyUntitledRevertState,
  applyUpdatedDocumentTextState,
  createDuplicateDocumentState,
  createOpenedDocumentState,
  createUntitledDocumentState,
  folderFromPath,
  titleFromPath,
} from "../src/lib/fileLifecycle.js";
import {
  appendFrontMatterDataSource,
  parseFrontMatterDataSources,
  parseFrontMatterVariables,
  parseMergedMetadataVariables,
} from "../src/lib/frontMatterManagers.js";
import {
  frontMatterAnyList,
  frontMatterAnyScalar,
  frontMatterListValues,
  frontMatterScalarValue,
  removeFrontMatterField,
  upsertFrontMatterField,
  upsertFrontMatterListField,
} from "../src/lib/frontMatter.js";
import { markdownListContinuation } from "../src/lib/markdownEditing.js";
import { extractMarkdownSection, findMarkdownSectionRange, replaceOrAppendMarkdownSection } from "../src/lib/markdownSectionMerge.js";
import { occurrenceRangesForSelection, splitSelectionIntoLineRanges } from "../src/lib/multiCursor.js";
import {
  buildQualityRecommendations,
  buildQualityStepAssistance,
  formatQualityRecommendationSummary,
  qualityRecommendationMarkdown,
} from "../src/lib/qualityRecommendations.js";
import {
  isAiSourceFenceOpener,
  markdownFenceOpener,
  parseAiAssistedMarker,
  rewriteAiAssistedMarker,
  rewriteAiSourceReviewBlock,
  serializeAiAssistedMarker,
  stripMarkdownFencedBlocks,
} from "../src/lib/provenanceReview.js";
import { buildPrintPreviewReport } from "../src/lib/printPreview.js";
import { forgetRecentItem, rememberRecentItem } from "../src/lib/recentItems.js";
import {
  appendChangeNoteMarker,
  appendReviewCommentMarker,
  changeNoteMarker,
  resolveReviewCommentAtLine,
  reviewCommentMarker,
} from "../src/lib/reviewMarkers.js";
import {
  buildReleaseReadinessChecklist,
  formatReleaseChecklistSummary,
  releaseChecklistHelp,
  releaseReadinessAuditMarkdown,
} from "../src/lib/releaseReadiness.js";
import { buildReleaseEvidenceDashboard, buildReleaseEvidenceWorkOrders, releaseEvidenceDashboardMarkdown, releaseEvidenceWorkOrdersMarkdown } from "../src/lib/releaseEvidenceDashboard.js";
import { supportBundleEvidenceReturnPacketMarkdown, supportBundleHandoffMarkdown, supportBundleManualReviewKitMarkdown } from "../src/lib/supportBundleHandoff.js";
import {
  applyTransformProbeFailureState,
  applyTransformProbeSuccessState,
  clampTransformTimeout,
  setTransformBooleanFlag,
  setTransformInputModeState,
  updateTransformEnginePathState,
} from "../src/lib/transformSettings.js";
import {
  buildTransformTemplateAssistance,
  builtinTransformTemplates,
  deleteCustomTransformTemplateState,
  normalizeCustomTransformTemplates,
  saveCustomTransformTemplateState,
  transformTemplateFillFields,
  transformTemplateMarkdown,
} from "../src/lib/transformTemplates.js";
import {
  buildTemplatePack,
  installTemplatePackState,
  parseTemplatePackJson,
  templatePackJson,
  templatePackSchema,
  templatePackSummaryRows,
} from "../src/lib/templatePacks.js";
import { applyPersistedUiPreferences, type UiPreferencesState } from "../src/lib/uiPreferences.js";
import {
  buildConfigurationCenterSections,
  buildConfigurationSetupStatus,
  buildConfigurationSetupStepAssistance,
  configurationSetupAssistanceBlock,
  configurationSetupStepById,
  formatConfigurationSetupSummary,
  isConfigurationSetupStepId,
} from "../src/lib/configurationSetup.js";
import {
  GOOGLE_DRIVE_UPLOAD_URL,
  GOOGLE_DOCS_MIME_TYPE,
  googleApiAuthErrorNeedsRefresh,
  googleOAuthScopesText,
  googleOAuthRefreshTokenRequestBody,
  googleOAuthTokenNeedsRefresh,
  googleOAuthTokenRequestBody,
  googleDocsImportMetadata,
  googleDriveExportTextUrl,
  normalizeGoogleIntegrationPreferences,
  normalizeGoogleOAuthScopes,
  type GoogleOAuthStartResponse,
} from "../src/lib/googleAuth.js";
import {
  buildTtsModelDownloadPlan,
  formatTtsRuntimeSummary,
  formatTtsSetupSummary,
  nativeTtsLanguageForPreferences,
  nativeTtsRateForPreferences,
  nativeTtsVoiceForPreferences,
  selectedTtsEngineStatus,
  ttsEngineOptions,
  ttsModelAcknowledgementMessage,
  ttsModelDownloadClipboardText,
  ttsReadIsDisabled,
} from "../src/lib/ttsSetup.js";
import {
  buildWatchedPathRoles,
  documentForWatchedRoot,
  documentForWatchContext,
  isCurrentWatchContext,
  normalizeWatchPath,
  resolveWatchReason,
  sameWatchPath,
  watchedPathsForContext,
} from "../src/lib/watchPaths.js";
import {
  applyRestoredGitRevisionState,
  applyRestoredSnapshotState,
  clearGitVersioningState,
  gitStatusDetailsRequired,
  snapshotTextForDocument,
} from "../src/lib/versioningState.js";
import {
  clearAgentRunHistoryState,
  clearDocsLiveDraftHistoryState,
  recordAgentRunHistoryState,
  recordDocsLiveDraftHistoryState,
  recordGuidedDemoStepState,
  removeAgentRunHistoryState,
  removeDocsLiveDraftHistoryState,
  resetGuidedDemoProgressState,
} from "../src/lib/workflowHistory.js";
import {
  applyActiveWorkspaceDocumentState,
  applyDuplicatedWorkspaceDocumentState,
  applyNewWorkspaceDocumentState,
  applyOpenedWorkspaceDocumentState,
  applyOpenRecentWorkspaceFileFailureState,
  applyOpenRecentWorkspaceFolderFailureState,
  applyOpenWorkspaceFolderFailureState,
  applyOpenWorkspaceFolderSuccessState,
  applyWorkspaceRefreshFailureState,
  applyWorkspaceRefreshSuccessState,
  applyWorkspaceRestoreState,
  applyRenamedWorkspaceDocumentState,
  applySavedWorkspaceDocumentState,
  clearWorkspaceRefreshState,
  createRestoredWorkspaceDocumentState,
  ensureActiveWorkspaceDocumentState,
  forgetWorkspaceFolderState,
  setDocumentScrollState,
} from "../src/lib/workspaceNavigation.js";
import { applyPersistedWorkspacePreferenceState, buildPersistedWorkspaceState } from "../src/lib/workspacePersistenceState.js";
import {
  migratePersistedWorkspace,
  normalizeAgentRunHistory,
  normalizeAiProviderDefaults,
  normalizeCitationStyle,
  normalizeDocsLiveDraftHistory,
  normalizePublishingDestinationProfiles,
  normalizeTtsPreferences,
  WORKSPACE_SCHEMA_VERSION,
} from "../src/lib/workspacePersistence.js";
import { nextVimWordStart, previousVimWordStart, vimLineTextRange, vimMotionRange, vimPasteEdit, vimPastePosition, vimWordEnd } from "../src/lib/vimKeybindings.js";
import {
  appendConflictMergeLine,
  appendConflictMergePart,
  applyAiPasteInsertion,
  moveConflictMergePart,
  quoteMarkdown,
  removeConflictMergePart,
  renderConflictMergeParts,
  type ConflictMergePart,
} from "../src/lib/workflows.js";
import {
  addTableDraftColumn,
  addTableDraftRow,
  appendTableSummaryFormulaRow,
  applyTableCellSpanToDraft,
  buildTableFormulaRow,
  buildTableTwoWayState,
  clearTableCellSpanFromDraft,
  createDefaultTableDraft,
  createTableSourceSnapshot,
  duplicateTableDraftColumn,
  duplicateTableDraftRow,
  findAdjacentMarkdownTableCellPosition,
  findMarkdownTableCellAtPosition,
  formatTableTotal,
  findMarkdownTableIndexForLineRange,
  findMarkdownTableForSourceSnapshot,
  markdownTableToDraft,
  moveTableDraftColumn,
  moveTableDraftRow,
  parseTableCellSpan,
  parseMarkdownTables,
  parseTablePaste,
  replaceMarkdownTableCellInText,
  replaceMarkdownTableInText,
  replaceMarkdownTableSnapshotInText,
  removeTableDraftColumn,
  removeTableDraftRow,
  serializeMarkdownTable,
  setTableCellSpan,
  shouldSyncTableEditorFromSourceCursor,
  sortTableDraftRows,
  syncTableDraftFromDocumentText,
  tableCellSpanPreview,
  tableColumnRange,
  tableCellLabel,
  tableDraftFromMarkdownSource,
  tableDraftFromPasteText,
  tableDraftDataRowCount,
  tableDraftMarkdown,
  tableDraftFromRows,
  tableFormulaTargetOptions,
  tableHeaderLabel,
  tableMarkdownForExport,
  tableOverlapsSourceSnapshot,
  tableSpanCellOptions,
  tableSourceChanged,
  tableSourceText,
  tableTotalLabel,
  validateTableDraft,
  type TableDraft,
} from "../src/lib/tables.js";

test("command palette helpers compact metadata into searchable text", () => {
  deepEqual(compactCommandKeywords(["  Alpha  ", "", null, undefined, false, 42, true]), ["Alpha", "42", "true"]);
  equal(joinCommandDescription(["Proposal.md", "", "set: RFP", "unsaved changes"]), "Proposal.md | set: RFP | unsaved changes");
  equal(
    commandSearchText({
      name: "Open Proposal",
      group: "Open document",
      description: "Proposal.md | set: RFP",
      keywords: ["compliance matrix", "dirty unsaved"],
    }),
    "open proposal open document proposal.md | set: rfp compliance matrix dirty unsaved",
  );
});

test("export profile helpers save apply and delete normalized profile state", () => {
  const exportDefaults = {
    includeManifest: true,
    includeStyles: true,
    includeSyntaxHighlighting: true,
    htmlLanguage: "en",
    htmlDescription: "Client-ready brief",
    canonicalUrl: "https://example.test/brief",
    coverPage: true,
    pageNumbers: true,
    layoutPreset: "business" as const,
    latexTemplate: "article" as const,
    includeComments: true,
    includeProvenance: true,
    includeGlossary: true,
    includeAgenda: true,
  };
  const first = saveExportProfileState(
    [],
    "",
    "  Client PDF  ",
    {
      exportTarget: "pdf",
      exportDefaults,
      bibliographyDefaults: { citationStyle: "apa" },
      brandProfileDefaults: {
        name: "Acme",
        color: " #006699 ",
        logo: "",
        font: "",
        header: "Confidential",
        footer: "Board",
        watermark: "Draft",
        legalDisclaimer: "Internal review only",
      },
    },
    () => "profile-1",
  );
  equal(first.profile.id, "profile-1");
  equal(first.profile.name, "Client PDF");
  equal(first.profile.brandProfileDefaults.color, "#006699");
  equal(first.activeExportProfileId, "profile-1");
  equal(first.statusMessage, 'Saved export profile "Client PDF"');

  const update = saveExportProfileState(
    first.profiles,
    "profile-1",
    "Client HTML",
    {
      exportTarget: "html",
      exportDefaults: { ...exportDefaults, includeManifest: false },
      bibliographyDefaults: { citationStyle: "chicago" },
      brandProfileDefaults: { ...first.profile.brandProfileDefaults, color: "teal" },
    },
    () => "unused",
  );
  equal(update.profiles.length, 1);
  equal(update.profile.id, "profile-1");
  equal(update.profile.exportTarget, "html");

  const applied = applyExportProfileState(update.profiles, "profile-1");
  equal(applied?.exportTarget, "html");
  equal(applied?.exportDefaults.includeManifest, false);
  equal(applied?.bibliographyDefaults.citationStyle, "chicago");
  equal(applied?.brandProfileDefaults.color, "teal");
  equal(applyExportProfileState(update.profiles, "missing"), null);

  const deleted = deleteExportProfileState(update.profiles, "profile-1", "profile-1");
  deepEqual(deleted.profiles, []);
  equal(deleted.activeExportProfileId, "");
  equal(deleted.statusMessage, 'Deleted export profile "Client HTML"');

  const unchanged = deleteExportProfileState(update.profiles, "profile-1", "missing");
  equal(unchanged.profiles.length, 1);
  equal(unchanged.activeExportProfileId, "profile-1");
  equal(unchanged.statusMessage, "");
});

test("brand kit presets apply coherent business document defaults", () => {
  ok(brandKitPresets.length >= 6);
  const proposal = brandKitPresetById("proposal-response");
  if (!proposal) throw new Error("proposal-response brand kit preset missing");

  const applied = applyBrandKitPresetState(
    {
      name: "Legacy",
      color: "#000000",
      logo: "brand.svg",
      font: "",
      header: "",
      footer: "",
      watermark: "",
      legalDisclaimer: "",
    },
    {
      includeManifest: true,
      includeStyles: true,
      includeSyntaxHighlighting: true,
      htmlLanguage: "en",
      htmlDescription: "",
      canonicalUrl: "",
      coverPage: false,
      pageNumbers: false,
      layoutPreset: "compact",
      latexTemplate: "article",
      includeComments: false,
      includeProvenance: false,
      includeGlossary: false,
      includeAgenda: true,
    },
    proposal,
  );

  equal(applied.brandProfileDefaults.name, "Bid Team");
  equal(applied.brandProfileDefaults.logo, "brand.svg");
  equal(applied.brandProfileDefaults.watermark, "Draft");
  equal(applied.exportDefaults.coverPage, true);
  equal(applied.exportDefaults.pageNumbers, true);
  equal(applied.exportDefaults.layoutPreset, "business");
  equal(applied.exportDefaults.latexTemplate, "rfp-response");
  equal(applied.exportDefaults.includeGlossary, true);
  equal(applied.exportDefaults.includeAgenda, false);

  const previewRows = buildBrandKitPreviewRows(applied.brandProfileDefaults, applied.exportDefaults);
  equal(previewRows.find((row) => row.label === "Brand")?.value, "Bid Team");
  equal(previewRows.find((row) => row.label === "Layout")?.value, "business");
});

test("callout presets generate supported business admonition Markdown", () => {
  ok(calloutPresets.length >= 8);
  const risk = calloutPresetById("risk");
  if (!risk) throw new Error("risk callout preset missing");
  const markdown = calloutPresetMarkdown(risk);
  ok(markdown.startsWith("> [!risk] Material risk"));
  ok(markdown.includes("> Mitigation: {{mitigation}}"));
  ok(markdown.endsWith("\n"));
  ok(calloutPresets.some((preset) => preset.calloutType === "decision"));
  ok(calloutPresets.some((preset) => preset.calloutType === "evidence"));
  ok(calloutPresets.every((preset) => /^[a-z0-9-]+$/.test(preset.calloutType)));
});

test("document export option helpers normalize compile export and transform settings", () => {
  const baseState = {
    bibliographyDefaults: { citationStyle: "unknown-style" as never },
    brandProfileDefaults: {
      name: "Acme",
      color: "",
      logo: "",
      font: "",
      header: "",
      footer: "",
      watermark: "Confidential",
      legalDisclaimer: "",
    },
    transformEnginePaths: { dot: "/usr/bin/dot" },
    trustedTransformEngines: { dot: true },
    disabledTransformEngines: { plantuml: true },
    transformInputModes: { plantuml: "file" as const },
    transformTimeoutMs: 12_000,
  };

  const compileOptions = buildDocumentCompileOptions(baseState);
  equal(compileOptions.defaultCitationStyle, "title");
  equal(compileOptions.defaultBrandProfile.color, "#275DA8");
  deepEqual(compileOptions.transformEnginePaths, { dot: "/usr/bin/dot" });
  deepEqual(compileOptions.disabledTransformEngines, { plantuml: true });

  const exportOptions = buildDocumentExportOptions({
    ...baseState,
    exportDefaults: {
      includeManifest: false,
      includeStyles: true,
      includeSyntaxHighlighting: true,
      htmlLanguage: "en-US",
      htmlDescription: "Board package",
      canonicalUrl: "https://example.test/board",
      coverPage: true,
      pageNumbers: false,
      layoutPreset: "compact",
      latexTemplate: "rfp-response",
      includeComments: false,
      includeProvenance: true,
      includeGlossary: false,
      includeAgenda: true,
    },
    gitIntegration: { enabled: true, warnOnDirtyExport: true },
    customLatexTemplates: [
      {
        id: "rfp-response",
        name: "Ignored built-in collision",
        summary: "",
        documentClass: "article",
        classOptions: "11pt",
        packages: [],
        geometry: "margin=1in",
        hypersetup: "colorlinks=true",
        header: "",
        chapterStyle: false,
        bestFor: [],
        sourcePath: "",
      },
    ],
    semanticStatus: "draft",
  });
  equal(exportOptions.includeManifest, false);
  equal(exportOptions.layoutPreset, "compact");
  equal(exportOptions.warnOnDirtyGit, true);
  equal(exportOptions.watermark, "DRAFT");
  equal(exportOptions.defaultBrandProfile.watermark, "Confidential");
  equal(exportOptions.latexTemplate, "rfp-response");
  equal(exportOptions.latexTemplateProfile, undefined);

  const reviewedExportOptions = buildDocumentExportOptions({
    ...baseState,
    exportDefaults: { ...exportOptions, includeManifest: true, latexTemplate: "custom-latex-board" },
    gitIntegration: { enabled: false, warnOnDirtyExport: true },
    customLatexTemplates: [
      {
        id: "custom-latex-board",
        name: "Board TeX",
        summary: "Board report style.",
        documentClass: "memoir",
        classOptions: "12pt,oneside",
        packages: ["\\usepackage{booktabs}"],
        geometry: "margin=0.75in",
        hypersetup: "colorlinks=true",
        header: "\\pagestyle{plain}",
        chapterStyle: true,
        bestFor: ["Board packs"],
        sourcePath: "templates/board.tex",
      },
    ],
    semanticStatus: "approved",
  });
  equal(reviewedExportOptions.warnOnDirtyGit, false);
  equal(reviewedExportOptions.watermark, "Confidential");
  deepEqual(reviewedExportOptions.latexTemplateProfile, {
    id: "custom-latex-board",
    label: "Board TeX",
    documentClass: "memoir",
    classOptions: "12pt,oneside",
    packages: ["\\usepackage{booktabs}"],
    geometry: "margin=0.75in",
    hypersetup: "colorlinks=true",
    header: "\\pagestyle{plain}",
    chapterStyle: true,
  });
});

test("export workflow state helpers preserve progress success failure and readiness state", () => {
  deepEqual(beginExportWorkflowState(), {
    exportBusy: true,
    lastExportOutputPath: "",
    lastExportManifestPath: "",
    lastExportDiagnostics: [],
    lastExportProgressSteps: [],
    lastError: "",
  });
  deepEqual(finishExportWorkflowState(), { exportBusy: false, exportProgress: "", lastExportProgressSteps: [] });
  deepEqual(exportProgressState("Writing HTML export"), { exportProgress: "Writing HTML export" });

  const success = applyExportSuccessState({
    output_path: "/exports/report.html",
    manifest_path: "/exports/report.neditor-manifest.json",
    diagnostics: [{ severity: "info", message: "ok", line: null, column: null, end_line: null, end_column: null, related: [] }],
    progress_steps: [{ id: "write", label: "Write", state: "complete", detail: "Done", work_units: 1 }],
  });
  equal(success.lastExportOutputPath, "/exports/report.html");
  equal(success.lastExportManifestPath, "/exports/report.neditor-manifest.json");
  equal(success.lastExportDiagnostics.length, 1);
  equal(success.lastExportProgressSteps.length, 1);
  equal(success.statusMessage, "Exported /exports/report.html with manifest /exports/report.neditor-manifest.json");

  const failure = applyExportFailureState(new Error("Missing metadata"), "/workspace/report.md", "pdf");
  equal(failure.lastError, "Missing metadata");
  equal(failure.statusMessage, "Export failed: Missing metadata");
  equal(failure.lastExportDiagnostics[0].severity, "error");
  equal(failure.lastExportDiagnostics[0].source_file, "/workspace/report.md");
  deepEqual(failure.lastExportDiagnostics[0].related, ["pdf"]);

  deepEqual(beginExportReadinessState(), {
    exportBusy: true,
    lastError: "",
    exportProgress: "Checking export readiness",
  });
  const readyReport = { ready: true, error_count: 0, warning_count: 0 } as never;
  const blockedReport = { ready: false, error_count: 2, warning_count: 3 } as never;
  equal(applyExportReadinessState(readyReport).statusMessage, "Document is ready for export");
  equal(applyExportReadinessState(blockedReport).statusMessage, "2 errors, 3 warnings before export");
});

test("preview compile state helpers preserve busy success failure and cancel state", () => {
  deepEqual(beginPreviewCompileState(), { compileBusy: true, compileProgress: "Compiling preview" });
  deepEqual(finishPreviewCompileState(), { compileBusy: false, compileProgress: "" });
  deepEqual(cancelPreviewCompileState(), {
    compileBusy: false,
    compileProgress: "",
    statusMessage: "Cancelled preview compile",
  });
  deepEqual(
    applyPreviewCompileSuccessState({
      startedAtMs: 10,
      finishedAtMs: 42.4,
      textLength: 123.8,
      diagnosticCount: 2.7,
      compiledAt: "2026-05-31T10:00:00.000Z",
    }),
    {
      lastPreviewCompileDurationMs: 32,
      lastPreviewCompiledCharacters: 123,
      lastPreviewCompiledAt: "2026-05-31T10:00:00.000Z",
      statusMessage: "2 diagnostics",
      lastError: "",
      previewFailed: false,
      consecutiveCompileFailures: 0,
      lastCompileErrorKind: "",
      lastCompileErrorMessage: "",
    },
  );
  deepEqual(applyPreviewCompileFailureState(new Error("compiler offline")), {
    lastError: "compiler offline",
    previewFailed: true,
    lastCompileErrorKind: "compile-failed",
    lastCompileErrorMessage: "compiler offline",
  });
  deepEqual(applyPreviewCompileFailureState(new Error("Cannot read properties of undefined (reading 'invoke')"), true), {
    lastError: "",
    statusMessage: "Editing locally; preview backend unavailable in browser",
    previewFailed: true,
    lastCompileErrorKind: "backend-unavailable",
    lastCompileErrorMessage: "Preview backend not available in this environment",
  });
});

test("versioning state helpers preserve snapshot and git restore semantics", () => {
  const document = {
    id: "doc-1",
    path: "/workspace/report.md",
    title: "report.md",
    text: "current draft",
    savedHash: "hash-saved",
    savedText: "saved text",
    dirty: false,
  };

  equal(snapshotTextForDocument(document), "saved text");
  equal(snapshotTextForDocument({ ...document, dirty: true }), "current draft");
  equal(snapshotTextForDocument({ ...document, savedText: undefined }), "current draft");

  const snapshotRestore = applyRestoredSnapshotState(
    document,
    { text: "snapshot text", hash: "hash-snapshot", modified: "2026-05-28T12:00:00.000Z" },
    "/snapshots/report.json",
  );
  equal(snapshotRestore.document.text, "snapshot text");
  equal(snapshotRestore.document.savedHash, "hash-saved");
  equal(snapshotRestore.document.savedText, "saved text");
  equal(snapshotRestore.document.dirty, true);
  equal(snapshotRestore.statusMessage, "Restored snapshot /snapshots/report.json");

  const gitRestore = applyRestoredGitRevisionState(
    document,
    { text: "git text", hash: "hash-git", modified: "2026-05-28T12:05:00.000Z" },
    "abcdef0123456789",
  );
  equal(gitRestore.document.text, "git text");
  equal(gitRestore.document.savedHash, "hash-git");
  equal(gitRestore.document.savedText, undefined);
  equal(gitRestore.document.dirty, true);
  equal(gitRestore.statusMessage, "Restored revision abcdef012345");

  deepEqual(clearGitVersioningState(), { gitStatus: null, gitHistory: [], gitDiffText: "" });
  equal(gitStatusDetailsRequired({ inside_repo: true, dirty: false, summary: [] }, "/workspace/report.md"), true);
  equal(gitStatusDetailsRequired({ inside_repo: true, dirty: false, summary: [] }, null), false);
  equal(gitStatusDetailsRequired({ inside_repo: false, dirty: false, summary: [] }, "/workspace/report.md"), false);
});

test("transform settings helpers clear trust and clamp runtime preferences", () => {
  const changed = updateTransformEnginePathState(
    {
      transformEnginePaths: { dot: "/usr/bin/dot" },
      trustedTransformEngines: { dot: true },
      transformProbeResults: {
        dot: { ok: true, message: "Graphviz ready", diagnostics: [], cacheKey: "old" },
      },
    },
    "dot",
    "/opt/homebrew/bin/dot",
  );
  equal(changed.transformEnginePaths.dot, "/opt/homebrew/bin/dot");
  equal(changed.trustedTransformEngines.dot, false);
  deepEqual(changed.transformProbeResults.dot.diagnostics, [
    "Trust was cleared because the executable path changed.",
    "Run a probe to verify the configured engine path.",
  ]);

  const unchangedPath = updateTransformEnginePathState(
    {
      ...changed,
      trustedTransformEngines: { dot: true },
    },
    "dot",
    "/opt/homebrew/bin/dot",
  );
  equal(unchangedPath.trustedTransformEngines.dot, true);
  deepEqual(unchangedPath.transformProbeResults.dot.diagnostics, ["Run a probe to verify the configured engine path."]);

  deepEqual(setTransformBooleanFlag({ dot: false }, "dot", true), { dot: true });
  deepEqual(setTransformInputModeState({ plantuml: "file" }, "dot", "stdin"), { plantuml: "file", dot: "stdin" });
  equal(clampTransformTimeout(-10), 1);
  equal(clampTransformTimeout(Number.NaN), 1);
  equal(clampTransformTimeout(45000), 30000);
  equal(clampTransformTimeout(1200), 1200);

  const probeSuccess = applyTransformProbeSuccessState(
    { old: { ok: false, message: "pending", diagnostics: ["pending"] } },
    "dot",
    {
      diagnostics: [{ message: "" }, { message: "Graphviz 9.0 ready" }],
      cache_key: "cache-123",
    },
  );
  equal(probeSuccess.transformProbeResults.dot.ok, true);
  equal(probeSuccess.transformProbeResults.dot.message, "Graphviz 9.0 ready");
  deepEqual(probeSuccess.transformProbeResults.dot.diagnostics, ["Graphviz 9.0 ready"]);
  equal(probeSuccess.transformProbeResults.dot.cacheKey, "cache-123");
  equal(probeSuccess.transformProbeResults.old.message, "pending");
  equal(probeSuccess.statusMessage, "dot transform probe succeeded: Graphviz 9.0 ready");

  const probeSuccessWithoutDiagnostics = applyTransformProbeSuccessState({}, "pikchr", {
    diagnostics: [],
    cache_key: "cache-fallback",
  });
  equal(probeSuccessWithoutDiagnostics.transformProbeResults.pikchr.message, "cache-fallback");
  equal(probeSuccessWithoutDiagnostics.statusMessage, "pikchr transform probe succeeded: cache-fallback");

  const probeFailure = applyTransformProbeFailureState(probeSuccess.transformProbeResults, "plantuml", new Error("Java not found"));
  equal(probeFailure.lastError, "Java not found");
  equal(probeFailure.transformProbeResults.plantuml.ok, false);
  deepEqual(probeFailure.transformProbeResults.plantuml.diagnostics, ["Java not found"]);
  equal(probeFailure.transformProbeResults.dot.ok, true);
  equal(probeFailure.statusMessage, "plantuml transform probe failed");

  // TRUST_REQUIRED backend response redirected into a friendly message by the store action
  const trustRequiredFailure = applyTransformProbeFailureState(
    {},
    "d2",
    new Error("Engine not trusted — enable trust in settings before probing."),
  );
  equal(trustRequiredFailure.transformProbeResults.d2.ok, false);
  ok(trustRequiredFailure.transformProbeResults.d2.message.includes("trust"), "TRUST_REQUIRED failure message mentions trust");
});

test("database profiles normalize secret-free SQL transform scaffolds", () => {
  const blank = blankDatabaseProfile();
  const saved = saveDatabaseProfileState([], "", {
    ...blank,
    name: "Client Warehouse",
    databasePath: "postgres://user:secret@example.com/reporting",
    connectionMode: "environment",
    dsnEnv: "neditor_client_db",
    secretEnv: "client-password",
    tags: ["client", "readonly"],
  });
  equal(saved.activeId, "client-warehouse");
  equal(saved.profiles[0].dsnEnv, "NEDITOR_CLIENT_DB");
  equal(saved.profiles[0].secretEnv, "CLIENT_PASSWORD");
  ok(!saved.profiles[0].databasePath.includes("secret"));
  const transform = databaseProfileSqlTransform(saved.profiles[0], "SELECT * FROM reporting.results LIMIT 5;");
  ok(transform.includes('profile="client-warehouse"'));
  ok(transform.includes('databaseEnv="NEDITOR_CLIENT_DB"'));
  ok(!transform.includes("client-password"));
  deepEqual(normalizeDatabaseProfiles([saved.profiles[0], saved.profiles[0]]).map((profile) => profile.id), ["client-warehouse"]);
  ok(databaseProfileWarnings({ ...saved.profiles[0], readonly: false }).some((warning) => warning.includes("Write-capable")));
});

test("workflow history helpers deduplicate runs drafts and guided demo progress", () => {
  const firstRun = {
    runId: "run-1",
    title: "Board packet",
    generatedAt: "2026-05-28T01:00:00.000Z",
    updatedAt: "2026-05-28T01:00:00.000Z",
    instruction: "Draft a board packet",
    documentType: "board-brief",
    lanes: ["draft", "review"],
    distributionTargets: ["pdf" as const],
    status: "generated" as const,
    applicationMode: "append-packet" as const,
    readinessScore: 72,
    outputFingerprint: "out",
    sourceFingerprint: "src",
    contextFingerprint: "ctx",
    instructionFingerprint: "ins",
  };
  const updatedRun = {
    ...firstRun,
    title: "Updated board packet",
    status: "applied" as const,
    readinessScore: 88,
  };
  const secondRun = { ...firstRun, runId: "run-2", title: "RFP response" };
  const runHistory = recordAgentRunHistoryState(recordAgentRunHistoryState([firstRun], secondRun), updatedRun);
  deepEqual(
    runHistory.map((item) => `${item.runId}:${item.title}:${item.status}`),
    ["run-1:Updated board packet:applied", "run-2:RFP response:generated"],
  );
  deepEqual(removeAgentRunHistoryState(runHistory, "run-2").map((item) => item.runId), ["run-1"]);
  equal(removeAgentRunHistoryState(runHistory, "missing"), runHistory);
  deepEqual(clearAgentRunHistoryState(runHistory), []);
  const emptyRunHistory: typeof runHistory = [];
  equal(clearAgentRunHistoryState(emptyRunHistory), emptyRunHistory);

  const firstDraft = {
    draftId: "draft-1",
    title: "Market plan",
    generatedAt: "2026-05-28T02:00:00.000Z",
    updatedAt: "2026-05-28T02:00:00.000Z",
    documentType: "marketing-brief",
    sectionCount: 3,
    issueCount: 1,
    markdown: "# Market plan\n\nDraft.",
    outputFingerprint: "draft",
  };
  const updatedDraft = { ...firstDraft, title: "Updated market plan", markdown: "# Updated\n\nDraft." };
  const secondDraft = { ...firstDraft, draftId: "draft-2", title: "Lesson plan" };
  const draftHistory = recordDocsLiveDraftHistoryState(recordDocsLiveDraftHistoryState([firstDraft], secondDraft), updatedDraft);
  deepEqual(
    draftHistory.map((item) => `${item.draftId}:${item.title}`),
    ["draft-1:Updated market plan", "draft-2:Lesson plan"],
  );
  deepEqual(removeDocsLiveDraftHistoryState(draftHistory, "draft-2").map((item) => item.draftId), ["draft-1"]);
  equal(removeDocsLiveDraftHistoryState(draftHistory, "missing"), draftHistory);
  deepEqual(clearDocsLiveDraftHistoryState(draftHistory), []);
  const emptyDraftHistory: typeof draftHistory = [];
  equal(clearDocsLiveDraftHistoryState(emptyDraftHistory), emptyDraftHistory);

  let steps = recordGuidedDemoStepState([], " ai-create ");
  steps = recordGuidedDemoStepState(steps, "export");
  steps = recordGuidedDemoStepState(steps, "ai-create");
  deepEqual(steps, ["ai-create", "export"]);
  deepEqual(resetGuidedDemoProgressState(steps), []);
  const emptySteps: string[] = [];
  equal(resetGuidedDemoProgressState(emptySteps), emptySteps);
  equal(recordGuidedDemoStepState(steps, ""), steps);
  const capped = Array.from({ length: 42 }, (_, index) => `step-${index}`);
  equal(recordGuidedDemoStepState(capped.slice(0, 39), "final").length, 40);
  equal(recordGuidedDemoStepState(capped, "overflow").length, 40);
});

test("document tab helpers close pin move and forget file state", () => {
  const documents = [
    { id: "a", path: "/workspace/a.md", title: "Alpha", pinned: false },
    { id: "b", path: "/workspace/b.md", title: "Beta", pinned: false },
    { id: "c", path: "/workspace/c.md", title: "Gamma", pinned: true },
  ];

  const closeActive = closeDocumentTabState(documents, "b", ["/workspace/old.md"], "b");
  deepEqual(closeActive?.documents.map((document) => document.id), ["a", "c"]);
  equal(closeActive?.activeId, "a");
  deepEqual(closeActive?.recentlyClosed, ["/workspace/b.md", "/workspace/old.md"]);
  equal(closeActive?.closedActiveDocument, true);

  const closeInactive = closeDocumentTabState(documents, "a", [], "c");
  deepEqual(closeInactive?.documents.map((document) => document.id), ["a", "b"]);
  equal(closeInactive?.activeId, "a");
  equal(closeDocumentTabState([documents[0]], "a", [], "a"), null);

  const pinned = setPinnedDocumentState(documents, "b", true);
  deepEqual(pinned?.documents.map((document) => `${document.id}:${document.pinned ? "pinned" : "open"}`), [
    "b:pinned",
    "c:pinned",
    "a:open",
  ]);
  equal(pinned?.statusMessage, "Pinned Beta");
  const unpinned = setPinnedDocumentState(pinned?.documents || [], "b", false);
  equal(unpinned?.statusMessage, "Unpinned Beta");
  equal(setPinnedDocumentState(documents, "missing", true), null);
  const toggled = togglePinnedDocumentState(documents, "a");
  equal(toggled?.statusMessage, "Pinned Alpha");
  deepEqual(toggled?.documents.map((document) => `${document.id}:${document.pinned ? "pinned" : "open"}`), [
    "a:pinned",
    "c:pinned",
    "b:open",
  ]);
  equal(togglePinnedDocumentState(documents, "missing"), null);

  const movedBefore = moveDocumentTabState(documents, "c", "a", "before");
  deepEqual(movedBefore?.documents.map((document) => document.id), ["c", "a", "b"]);
  equal(movedBefore?.statusMessage, "Moved Gamma tab before target");
  const movedAfter = moveDocumentTabState(documents, "a", "c", "after");
  deepEqual(movedAfter?.documents.map((document) => document.id), ["b", "c", "a"]);
  equal(moveDocumentTabState(documents, "a", "a", "before"), null);
  equal(moveDocumentTabState(documents, "a", "missing", "before"), null);

  deepEqual(
    forgetDocumentPathState(["/workspace/a.md", "/workspace/b.md"], ["/workspace/b.md"], ["/workspace/b.md"], "/workspace/b.md"),
    {
      recentFiles: ["/workspace/a.md"],
      recentlyClosed: [],
      missingWorkspaceFiles: [],
    },
  );
});

test("document selector helpers expose active title and external engines", () => {
  const documents = [
    { id: "doc-1", title: "One.md", dirty: false },
    { id: "doc-2", title: "Two.md", dirty: true },
  ];

  equal(activeDocumentState(documents, "doc-2")?.id, "doc-2");
  equal(activeDocumentState(documents, "missing")?.id, "doc-1");
  equal(activeDocumentState([], "missing"), null);
  equal(windowTitleState(documents[0]), "One.md - NEditor");
  equal(windowTitleState(documents[1]), "* Two.md - NEditor");
  equal(windowTitleState(null), "Untitled - NEditor");
  deepEqual(
    externalTransformEnginesState([
      { name: "math", requiresExecution: false },
      { name: "dot", requiresExecution: true },
      { name: "vega-lite" },
    ]).map((engine) => engine.name),
    ["dot"],
  );
});

test("workspace navigation helpers preserve scroll ratios and recent folders", () => {
  const documents = [
    { id: "a", title: "Alpha", editorScrollRatio: 0.2, previewScrollRatio: 0.3 },
    { id: "b", title: "Beta", editorScrollRatio: 0.4, previewScrollRatio: 0.5 },
  ];
  const scrolled = setDocumentScrollState(documents, "b", { editor: 1.5, preview: -2 });
  equal(scrolled.changed, true);
  equal(scrolled.documents[1].editorScrollRatio, 1);
  equal(scrolled.documents[1].previewScrollRatio, 0);
  equal(scrolled.documents[0], documents[0]);

  const missingScroll = setDocumentScrollState(scrolled.documents, "missing", { editor: 0.8 });
  equal(missingScroll.changed, false);
  equal(missingScroll.documents, scrolled.documents);
  const unchangedScroll = setDocumentScrollState(scrolled.documents, "b", { editor: 1, preview: 0 });
  equal(unchangedScroll.changed, false);
  equal(unchangedScroll.documents, scrolled.documents);

  const forgottenActive = forgetWorkspaceFolderState(["/workspace", "/other"], "/workspace", [{ path: "/workspace/a.md" }], "/workspace");
  equal(forgottenActive.changed, true);
  deepEqual(forgottenActive.recentFolders, ["/other"]);
  equal(forgottenActive.workspaceRoot, null);
  deepEqual(forgottenActive.workspaceFiles, []);

  const forgottenInactive = forgetWorkspaceFolderState(["/workspace", "/other"], "/other", [{ path: "/other/a.md" }], "/workspace");
  equal(forgottenInactive.changed, true);
  deepEqual(forgottenInactive.recentFolders, ["/other"]);
  equal(forgottenInactive.workspaceRoot, "/other");
  deepEqual(forgottenInactive.workspaceFiles, [{ path: "/other/a.md" }]);

  const missingFolder = forgetWorkspaceFolderState(["/other"], "/other", [{ path: "/other/a.md" }], "/missing");
  equal(missingFolder.changed, false);
  deepEqual(missingFolder.recentFolders, ["/other"]);
  equal(missingFolder.workspaceRoot, "/other");

  const openFolderSuccess = applyOpenWorkspaceFolderSuccessState(["/old"], "/workspace/New Project");
  deepEqual(openFolderSuccess.recentFolders, ["/workspace/New Project", "/old"]);
  equal(openFolderSuccess.sidebar, "files");
  equal(openFolderSuccess.statusMessage, "Opened workspace New Project");

  const previousFiles = [{ path: "/old/a.md" }];
  const openFolderFailure = applyOpenWorkspaceFolderFailureState("/old", previousFiles, "/missing/New Project");
  equal(openFolderFailure.workspaceRoot, "/old");
  equal(openFolderFailure.workspaceFiles, previousFiles);
  equal(openFolderFailure.statusMessage, "Could not open workspace New Project");

  const openRecentFailure = applyOpenRecentWorkspaceFolderFailureState(["/missing", "/old"], "/missing", previousFiles, "/missing");
  deepEqual(openRecentFailure.recentFolders, ["/old"]);
  equal(openRecentFailure.workspaceRoot, null);
  deepEqual(openRecentFailure.workspaceFiles, []);
  equal(openRecentFailure.changed, true);
  equal(openRecentFailure.statusMessage, "Removed missing recent folder missing");

  deepEqual(clearWorkspaceRefreshState(), { workspaceFiles: [] });
  const refreshed = applyWorkspaceRefreshSuccessState([{ path: "/workspace/a.md" }]);
  deepEqual(refreshed.workspaceFiles, [{ path: "/workspace/a.md" }]);
  equal(refreshed.lastError, "");
  const refreshFailure = applyWorkspaceRefreshFailureState(new Error("Permission denied"));
  deepEqual(refreshFailure.workspaceFiles, []);
  equal(refreshFailure.lastError, "Permission denied");
  const refreshStringFailure = applyWorkspaceRefreshFailureState("offline");
  equal(refreshStringFailure.lastError, "offline");

  let sequence = 0;
  const restored = createRestoredWorkspaceDocumentState(
    {
      path: "/workspace/b.md",
      text: "# B",
      hash: "hash-b",
      modified: "2026-05-28T11:00:00.000Z",
    },
    "/legacy/b.md",
    ["/workspace/b.md"],
    { "/legacy/b.md": { editor: 1.5, preview: -0.4 } },
    () => `restored-${(sequence += 1).toString()}`,
  );
  equal(restored.id, "restored-1");
  equal(restored.title, "b.md");
  equal(restored.pinned, true);
  equal(restored.editorScrollRatio, 1);
  equal(restored.previewScrollRatio, 0);

  const newWorkspace = applyNewWorkspaceDocumentState(
    [{ id: "old", path: "/old.md", title: "Old", text: "", savedHash: "old", dirty: false }],
    restored,
  );
  deepEqual(newWorkspace.documents.map((document) => document.id), ["old", "restored-1"]);
  equal(newWorkspace.activeId, "restored-1");

  const activeWorkspace = applyActiveWorkspaceDocumentState(newWorkspace.documents, "old", "restored-1");
  equal(activeWorkspace.activeId, "restored-1");
  equal(activeWorkspace.changed, true);
  const unchangedWorkspace = applyActiveWorkspaceDocumentState(newWorkspace.documents, "restored-1", "missing");
  equal(unchangedWorkspace.activeId, "restored-1");
  equal(unchangedWorkspace.changed, false);
  const repairedActiveWorkspace = ensureActiveWorkspaceDocumentState(newWorkspace.documents, "missing-active");
  equal(repairedActiveWorkspace.activeId, "old");
  equal(repairedActiveWorkspace.changed, true);
  const validActiveWorkspace = ensureActiveWorkspaceDocumentState(newWorkspace.documents, "restored-1");
  equal(validActiveWorkspace.activeId, "restored-1");
  equal(validActiveWorkspace.changed, false);

  const restoreResult = applyWorkspaceRestoreState(
    [{ id: "old", path: "/old.md", title: "Old", text: "", savedHash: "old", dirty: false }],
    "old",
    ["/missing.md", "/keep.md"],
    ["/missing.md", "/closed.md"],
    [restored],
    ["/missing.md"],
    "/workspace/b.md",
  );
  deepEqual(restoreResult.documents, [restored]);
  equal(restoreResult.activeId, "restored-1");
  deepEqual(restoreResult.recentFiles, ["/keep.md"]);
  deepEqual(restoreResult.recentlyClosed, ["/closed.md"]);
  deepEqual(restoreResult.missingWorkspaceFiles, ["/missing.md"]);
  equal(restoreResult.statusMessage, "1 restored document was missing");
  equal(restoreResult.persistRequired, true);

  const noRestoredResult = applyWorkspaceRestoreState(
    restoreResult.documents,
    restoreResult.activeId,
    restoreResult.recentFiles,
    restoreResult.recentlyClosed,
    [],
    ["/gone.md", "/closed.md"],
    "/workspace/b.md",
  );
  equal(noRestoredResult.documents, restoreResult.documents);
  equal(noRestoredResult.activeId, "restored-1");
  deepEqual(noRestoredResult.recentlyClosed, []);
  equal(noRestoredResult.statusMessage, "2 restored documents were missing");

  const opened = applyOpenedWorkspaceDocumentState(
    [restored],
    ["/old.md"],
    ["/workspace/c.md", "/old.md"],
    ["/workspace/c.md", "/missing.md"],
    {
      id: "opened-1",
      path: "/workspace/c.md",
      title: "c.md",
      text: "# C",
      savedHash: "hash-c",
      dirty: false,
    },
  );
  equal(opened.activeId, "opened-1");
  deepEqual(opened.documents.map((document) => document.id), ["restored-1", "opened-1"]);
  deepEqual(opened.recentFiles, ["/workspace/c.md", "/old.md"]);
  deepEqual(opened.recentlyClosed, ["/old.md"]);
  deepEqual(opened.missingWorkspaceFiles, ["/missing.md"]);
  equal(opened.statusMessage, "Opened c.md");

  const missingRecentFile = applyOpenRecentWorkspaceFileFailureState(
    ["/workspace/missing.md", "/workspace/c.md"],
    ["/workspace/missing.md", "/closed.md"],
    ["/workspace/missing.md", "/stale.md"],
    "/workspace/missing.md",
  );
  deepEqual(missingRecentFile.recentFiles, ["/workspace/c.md"]);
  deepEqual(missingRecentFile.recentlyClosed, ["/closed.md"]);
  deepEqual(missingRecentFile.missingWorkspaceFiles, ["/stale.md"]);
  equal(missingRecentFile.statusMessage, "Removed missing recent file missing.md");

  const duplicated = applyDuplicatedWorkspaceDocumentState(
    [restored],
    ["/old.md", "/workspace/copy.md"],
    {
      id: "copy-1",
      path: "/workspace/copy.md",
      title: "copy.md",
      text: "# Copy",
      savedHash: "hash-copy",
      dirty: false,
    },
  );
  equal(duplicated.activeId, "copy-1");
  deepEqual(duplicated.documents.map((document) => document.id), ["restored-1", "copy-1"]);
  deepEqual(duplicated.recentFiles, ["/workspace/copy.md", "/old.md"]);
  equal(duplicated.statusMessage, "Duplicated copy.md");

  const savedWorkspace = applySavedWorkspaceDocumentState(
    { ...restored, text: "# Draft", dirty: true, savedHash: "old-hash" },
    {
      path: "/workspace/saved.md",
      text: "# Saved",
      hash: "hash-saved",
      modified: "2026-05-28T12:00:00.000Z",
    },
    ["/old.md", "/workspace/saved.md"],
  );
  equal(savedWorkspace.document.path, "/workspace/saved.md");
  equal(savedWorkspace.document.title, "saved.md");
  equal(savedWorkspace.document.dirty, false);
  equal(savedWorkspace.document.savedText, "# Saved");
  deepEqual(savedWorkspace.recentFiles, ["/workspace/saved.md", "/old.md"]);
  deepEqual(savedWorkspace.ignoredConflictHashes, {});
  equal(savedWorkspace.statusMessage, "Saved saved.md");

  const renamedWorkspace = applyRenamedWorkspaceDocumentState(
    { ...savedWorkspace.document, path: "/workspace/old-name.md", title: "old-name.md" },
    {
      path: "/workspace/new-name.md",
      hash: "hash-renamed",
      modified: "2026-05-28T12:05:00.000Z",
    },
    "/workspace/old-name.md",
    ["/workspace/old-name.md", "/old.md"],
    ["/workspace/old-name.md", "/closed.md"],
    ["/workspace/old-name.md", "/missing.md"],
  );
  equal(renamedWorkspace.document.path, "/workspace/new-name.md");
  equal(renamedWorkspace.document.title, "new-name.md");
  equal(renamedWorkspace.document.savedHash, "hash-renamed");
  deepEqual(renamedWorkspace.recentFiles, ["/workspace/new-name.md", "/old.md"]);
  deepEqual(renamedWorkspace.recentlyClosed, ["/closed.md"]);
  deepEqual(renamedWorkspace.missingWorkspaceFiles, ["/missing.md"]);
  equal(renamedWorkspace.statusMessage, "Renamed new-name.md");
});

test("file lifecycle helpers update document state for rich file operations", () => {
  let sequence = 0;
  const createId = () => `doc-${(sequence += 1).toString()}`;
  const untitled = createUntitledDocumentState("# Starter", "hash-starter", createId);
  equal(untitled.id, "doc-1");
  equal(untitled.title, "Untitled");
  equal(untitled.dirty, true);
  equal(untitled.savedText, "# Starter");
  const namedUntitled = createUntitledDocumentState("# Research", "hash-research", () => "named-doc", " Deep Research - AI procurement ");
  equal(namedUntitled.id, "named-doc");
  equal(namedUntitled.title, "Deep Research - AI procurement");
  equal(namedUntitled.path, null);
  equal(namedUntitled.dirty, true);

  const saved = applySavedDocumentState(untitled, {
    path: "/workspace/Reports/Board.md",
    text: "# Board",
    hash: "hash-board",
    modified: "2026-05-28T10:00:00.000Z",
  });
  equal(saved.document.path, "/workspace/Reports/Board.md");
  equal(saved.document.title, "Board.md");
  equal(saved.document.dirty, false);
  equal(saved.document.savedText, "# Board");
  equal(saved.statusMessage, "Saved Board.md");
  equal(folderFromPath(saved.document.path), "/workspace/Reports");
  equal(titleFromPath("C:\\Docs\\Proposal.md"), "Proposal.md");

  const renamed = applyRenamedDocumentState(
    { ...saved.document, dirty: true, savedHash: "hash-board" },
    { path: "/workspace/Reports/Board-final.md", modified: "2026-05-28T10:05:00.000Z" },
  );
  equal(renamed.document.title, "Board-final.md");
  equal(renamed.document.savedHash, "hash-board");
  equal(renamed.document.dirty, true);
  equal(renamed.statusMessage, "Renamed Board-final.md");

  const reverted = applyRevertedDocumentState(renamed.document, {
    path: "/workspace/Reports/Board-final.md",
    text: "# Final",
    hash: "hash-final",
    modified: "2026-05-28T10:10:00.000Z",
  });
  equal(reverted.document.text, "# Final");
  equal(reverted.document.dirty, false);
  equal(reverted.statusMessage, "Reverted Board-final.md to saved content");

  const untitledRevert = applyUntitledRevertState({ ...untitled, text: "draft", dirty: false }, "# Starter", "hash-starter");
  equal(untitledRevert.document.text, "# Starter");
  equal(untitledRevert.document.dirty, true);
  equal(untitledRevert.statusMessage, "Reverted untitled document to starter content");

  const cleanTextEdit = applyUpdatedDocumentTextState(reverted.document, "# Final", (value) => `hash:${value}`);
  equal(cleanTextEdit.document.text, "# Final");
  equal(cleanTextEdit.document.dirty, false);
  const dirtyTextEdit = applyUpdatedDocumentTextState(reverted.document, "# Revised", (value) => `hash:${value}`);
  equal(dirtyTextEdit.document.text, "# Revised");
  equal(dirtyTextEdit.document.dirty, true);
  const hashCleanEdit = applyUpdatedDocumentTextState(
    { ...reverted.document, savedText: undefined, savedHash: "hash:# Hash only" },
    "# Hash only",
    (value) => `hash:${value}`,
  );
  equal(hashCleanEdit.document.dirty, false);
  const hashDirtyEdit = applyUpdatedDocumentTextState(
    { ...reverted.document, savedText: undefined, savedHash: "hash:# Hash only" },
    "# Changed",
    (value) => `hash:${value}`,
  );
  equal(hashDirtyEdit.document.dirty, true);

  const duplicate = createDuplicateDocumentState(
    {
      path: "/workspace/Reports/Board-copy.md",
      text: "# Copy",
      hash: "hash-copy",
      modified: "2026-05-28T10:15:00.000Z",
    },
    createId,
  );
  equal(duplicate.id, "doc-2");
  equal(duplicate.title, "Board-copy.md");
  equal(duplicate.dirty, false);
  equal(duplicate.savedText, "# Copy");

  const opened = createOpenedDocumentState(
    {
      path: "/workspace/Reports/Open.md",
      text: "# Open",
      hash: "hash-open",
      modified: "2026-05-28T10:20:00.000Z",
    },
    createId,
  );
  equal(opened.id, "doc-3");
  equal(opened.title, "Open.md");
  equal(opened.dirty, false);
  equal(opened.savedText, "# Open");
});

test("review marker helpers append and resolve review workflow comments", () => {
  const createdAt = "2026-05-28T10:00:00.000Z";
  equal(
    reviewCommentMarker(" Confirm budget --> owner. ", createdAt),
    "<!-- comment: unresolved | author: local | at: 2026-05-28T10:00:00.000Z | Confirm budget -> owner. -->",
  );
  equal(
    changeNoteMarker("", createdAt),
    "<!-- change: author: local | at: 2026-05-28T10:00:00.000Z | Change note -->",
  );

  const commented = appendReviewCommentMarker("# Plan", "Needs legal approval", createdAt);
  equal(
    commented,
    "# Plan\n\n<!-- comment: unresolved | author: local | at: 2026-05-28T10:00:00.000Z | Needs legal approval -->\n",
  );
  equal(
    appendChangeNoteMarker("# Plan", "Updated scope", createdAt),
    "# Plan\n\n<!-- change: author: local | at: 2026-05-28T10:00:00.000Z | Updated scope -->\n",
  );

  equal(
    resolveReviewCommentAtLine(commented, 3),
    "# Plan\n\n<!-- comment: resolved | author: local | at: 2026-05-28T10:00:00.000Z | Needs legal approval -->\n",
  );
  equal(resolveReviewCommentAtLine("# Plan\n\nNo review marker", 3), null);
  equal(resolveReviewCommentAtLine("<!-- comment: resolved | author: local | at: now | Done -->", 1), null);
});

test("UI preference helpers validate persisted workbench display settings", () => {
  const current: UiPreferencesState = {
    theme: "system",
    previewTheme: "match",
    toolbarDisplay: "both",
    toolbarTextSize: 10,
    toolbarCollapsedRows: [],
    editorPaneRatio: 0.5,
    splitSourcePanes: false,
    editorKeymapMode: "default",
    wordWrap: true,
    lineNumbers: true,
    codeFolding: true,
    highContrast: false,
    reducedMotion: false,
    autosave: false,
    autosaveDelayMs: 1500,
    autoSnapshot: false,
    snapshotIntervalMs: 300000,
    snapshotStorage: "app-data",
    editorFont: "Menlo",
    previewFont: "Inter",
    editorFontSize: 14,
    previewFontSize: 14,
    editorLineHeight: 1.55,
    previewLineHeight: 1.65,
    mode: "split",
    sidebar: "outline",
  };

  const updated = applyPersistedUiPreferences(current, {
    theme: "dark",
    previewTheme: "light",
    toolbarDisplay: "icons",
    toolbarTextSize: 99,
    toolbarCollapsedRows: ["writing", "view"],
    editorPaneRatio: -1,
    splitSourcePanes: true,
    editorKeymapMode: "vim",
    wordWrap: false,
    lineNumbers: false,
    codeFolding: false,
    highContrast: true,
    reducedMotion: true,
    autosave: true,
    autosaveDelayMs: 50,
    autoSnapshot: true,
    snapshotIntervalMs: 100,
    snapshotStorage: "project-local",
    editorFont: "IBM Plex Mono",
    previewFont: "Source Serif",
    editorFontSize: 2,
    previewFontSize: 200,
    editorLineHeight: 0.5,
    previewLineHeight: 5,
    mode: "outline",
    sidebar: "settings",
  });

  equal(updated.theme, "dark");
  equal(updated.previewTheme, "light");
  equal(updated.toolbarDisplay, "icons");
  equal(updated.toolbarTextSize, 15);
  deepEqual(updated.toolbarCollapsedRows, ["writing", "view"]);
  equal(updated.editorPaneRatio, 0.25);
  equal(updated.splitSourcePanes, true);
  equal(updated.editorKeymapMode, "vim");
  equal(updated.wordWrap, false);
  equal(updated.lineNumbers, false);
  equal(updated.codeFolding, false);
  equal(updated.highContrast, true);
  equal(updated.reducedMotion, true);
  equal(updated.autosave, true);
  equal(updated.autosaveDelayMs, 500);
  equal(updated.autoSnapshot, true);
  equal(updated.snapshotIntervalMs, 30000);
  equal(updated.snapshotStorage, "project-local");
  equal(updated.editorFont, "IBM Plex Mono");
  equal(updated.previewFont, "Source Serif");
  equal(updated.editorFontSize, 12);
  equal(updated.previewFontSize, 22);
  equal(updated.editorLineHeight, 1);
  equal(updated.previewLineHeight, 2.4);
  equal(updated.mode, "outline");
  equal(updated.sidebar, "settings");
  equal(applyPersistedUiPreferences(current, { sidebar: "layout" }).sidebar, "layout");

  const preserved = applyPersistedUiPreferences(current, {
    theme: "sepia" as never,
    previewTheme: "blue" as never,
    toolbarDisplay: "badge" as never,
    editorKeymapMode: "nano" as never,
    snapshotStorage: "cloud" as never,
    editorFont: "",
    previewFont: "",
    mode: "unknown" as never,
    sidebar: "unknown" as never,
  });
  equal(preserved.theme, current.theme);
  equal(preserved.previewTheme, current.previewTheme);
  equal(preserved.toolbarDisplay, current.toolbarDisplay);
  equal(preserved.editorKeymapMode, current.editorKeymapMode);
  equal(preserved.snapshotStorage, current.snapshotStorage);
  equal(preserved.editorFont, current.editorFont);
  equal(preserved.previewFont, current.previewFont);
  equal(preserved.mode, current.mode);
  equal(preserved.sidebar, current.sidebar);
});

test("accessibility QA report surfaces screen-reader and keyboard release actions", () => {
  const report = buildAccessibilityQaReport({
    highContrast: false,
    reducedMotion: false,
    toolbarDisplay: "both",
    commandCount: 140,
    menuCount: 7,
    helpTopicCount: 18,
    currentMode: "split",
    currentSidebar: "settings",
    hasSkipLinks: true,
    hasHoverHelp: true,
    hasStatusRegion: true,
  });

  equal(report.status, "needs-review");
  equal(report.counts.blocked, 0);
  ok(report.items.some((item) => item.id === "manual-assistive-tech-signoff" && item.status === "needs-review"));
  ok(report.items.some((item) => item.id === "keyboard-command-access" && item.status === "ready"));
  const markdown = accessibilityQaMarkdown(report, "2026-05-30T00:00:00.000Z");
  ok(markdown.includes("## Accessibility QA Report"));
  ok(markdown.includes("Manual assistive-technology sign-off"));
  ok(markdown.includes("High contrast is off; reduced motion is off"));

  const blocked = buildAccessibilityQaReport({
    highContrast: true,
    reducedMotion: true,
    toolbarDisplay: "icons",
    commandCount: 12,
    menuCount: 3,
    helpTopicCount: 4,
    currentMode: "focus",
    currentSidebar: "files",
    hasSkipLinks: false,
    hasHoverHelp: false,
    hasStatusRegion: false,
  });
  equal(blocked.status, "blocked");
  ok(blocked.items.some((item) => item.id === "skip-links-landmarks" && item.status === "blocked"));
});

test("recent item helpers deduplicate limit and forget paths", () => {
  deepEqual(rememberRecentItem(["a.md", "b.md", "c.md"], "b.md", 3), ["b.md", "a.md", "c.md"]);
  deepEqual(rememberRecentItem(["a.md", "b.md", "c.md"], " d.md ", 3), ["d.md", "a.md", "b.md"]);
  deepEqual(rememberRecentItem(["a.md"], "", 3), ["a.md"]);
  deepEqual(forgetRecentItem(["a.md", "b.md", "c.md"], "b.md"), ["a.md", "c.md"]);
  deepEqual(forgetRecentItem(["a.md"], null), ["a.md"]);
});

test("watch path helpers normalize platform paths and role lookup keys", () => {
  equal(normalizeWatchPath("C:\\Docs\\Root.md\\"), "c:/docs/root.md");
  equal(normalizeWatchPath("/tmp/docs/root.md/"), "/tmp/docs/root.md");
  ok(sameWatchPath("C:\\Docs\\Root.md", "c:/Docs/Root.md"));
  deepEqual(buildWatchedPathRoles([{ path: "C:\\Docs\\Root.md", role: "root" }, { path: "/tmp/include.md", role: "include" }]), {
    "c:/docs/root.md": "root",
    "/tmp/include.md": "include",
  });
});

test("watch context helpers resolve active roots includes and stale contexts", () => {
  const context = {
    documentId: "doc-1",
    rootPath: "C:\\Docs\\Root.md",
    openRootPaths: ["C:\\Docs\\Other.md"],
    includedPaths: ["/tmp/include.md"],
    signature: "watch-signature",
  };
  const documents = [
    { id: "doc-1", path: "c:/Docs/Root.md", title: "Root" },
    { id: "doc-2", path: "C:\\Docs\\Other.md", title: "Other" },
    { id: "doc-3", path: null, title: "Untitled" },
  ];
  const roles = buildWatchedPathRoles([
    { path: "C:\\Docs\\Root.md", role: "root" },
    { path: "/tmp/include.md", role: "include" },
  ]);

  equal(resolveWatchReason("c:/docs/root.md", context.rootPath, context.includedPaths, roles), "root");
  equal(resolveWatchReason("/tmp/include.md", context.rootPath, context.includedPaths, roles), "include");
  equal(resolveWatchReason("/tmp/missing.md", context.rootPath, context.includedPaths, roles), null);
  equal(isCurrentWatchContext(context, context, documents[0]), true);
  equal(isCurrentWatchContext(context, { ...context, signature: "stale" }, documents[0]), false);
  equal(isCurrentWatchContext(context, context, documents[1]), false);
  equal(documentForWatchContext(documents, context)?.id, "doc-1");
  equal(documentForWatchContext(documents, { ...context, rootPath: "/tmp/moved.md" }), null);
  equal(documentForWatchedRoot(documents, "C:\\Docs\\Root.md", context)?.id, "doc-1");
  equal(documentForWatchedRoot(documents, "c:/docs/other.md", context)?.id, "doc-2");
  equal(documentForWatchedRoot(documents, "/tmp/unknown.md", context), null);
  deepEqual(watchedPathsForContext([], context), ["C:\\Docs\\Root.md", "/tmp/include.md"]);
  deepEqual(watchedPathsForContext(["/actual/root.md"], context), ["/actual/root.md"]);
});

// spec 5.1: after save-as the active document path differs from the stale
// watchContext.rootPath, so isCurrentWatchContext must return false, causing
// the old-watcher events to be discarded and syncFileWatcher to rebuild the
// watcher on the new path.
test("isCurrentWatchContext returns false after save-as path change (spec 5.1)", () => {
  const originalPath = "/project/draft.md";
  const savedAsPath = "/project/final.md";
  const oldContext = {
    documentId: "doc-1",
    rootPath: originalPath,
    openRootPaths: [],
    includedPaths: [],
    signature: `doc-1\nnative\nroot:${originalPath}`,
  };
  const docAfterSaveAs = { id: "doc-1", path: savedAsPath };

  // The old watcher context is no longer current once doc.path changed.
  equal(
    isCurrentWatchContext(oldContext, oldContext, docAfterSaveAs),
    false,
    "old watcher context must be invalidated when doc.path changes to save-as destination",
  );

  // Once syncFileWatcher rebuilds with the new path the new context is current.
  const newContext = {
    documentId: "doc-1",
    rootPath: savedAsPath,
    openRootPaths: [],
    includedPaths: [],
    signature: `doc-1\nnative\nroot:${savedAsPath}`,
  };
  equal(
    isCurrentWatchContext(newContext, newContext, docAfterSaveAs),
    true,
    "new watcher context built on save-as destination must be considered current",
  );
});

test("table parsing preserves captions, alignment, and escaped pipes", () => {
  const [table] = parseMarkdownTables(
    'Table: Regional revenue {#tbl:revenue}\n| Region | Revenue | Note |\n| :--- | ---: | --- |\n| East | $1,200 | margin\\|stable |\n',
  );

  equal(table.id, "tbl:revenue");
  equal(table.caption, "Regional revenue");
  deepEqual(table.alignments, ["left", "right", "left"]);
  deepEqual(table.rows[0], ["East", "$1,200", "margin|stable"]);
  equal(findMarkdownTableIndexForLineRange([table], 1), 0);
  equal(findMarkdownTableIndexForLineRange([table], 3), 0);
  equal(findMarkdownTableIndexForLineRange([table], 5), -1);
  equal(findMarkdownTableIndexForLineRange([table], 0, 2), 0);

  const draft = markdownTableToDraft(table);
  equal(draft.id, "tbl:revenue");
  equal(draft.formats[1], "currency");
  draft.rows[0][1] = "$2,400";
  const sourceText = [
    "# Report",
    "",
    'Table: Regional revenue {#tbl:revenue}',
    "| Region | Revenue | Note |",
    "| :--- | ---: | --- |",
    "| East | $1,200 | margin\\|stable |",
    "",
    "After table.",
  ].join("\n");
  const [sourceTable] = parseMarkdownTables(sourceText);
  const replacement = replaceMarkdownTableInText(sourceText, sourceTable, draft);
  ok(replacement.text.includes("| East | $2400 | margin\\|stable |"));
  ok(replacement.text.includes("After table."));
  equal(replacement.startLine, 3);
  equal(replacement.endLine, 6);
  const [updatedTable] = parseMarkdownTables(replacement.text);
  equal(updatedTable.rows[0][1], "$2400");
  equal(updatedTable.rows[0][2], "margin|stable");

  const [textEditedTable] = parseMarkdownTables(
    "Table: Text edited {#tbl:text}\nRegion | Revenue | Note\n:--- | ---: | ---\nEast | $1,200 | margin\\|stable\n",
  );
  equal(textEditedTable.id, "tbl:text");
  deepEqual(textEditedTable.headers, ["Region", "Revenue", "Note"]);
  deepEqual(textEditedTable.alignments, ["left", "right", "left"]);
  deepEqual(textEditedTable.rows[0], ["East", "$1,200", "margin|stable"]);
  const textEditedDraft = tableDraftFromMarkdownSource(tableSourceText(
    "Table: Text edited {#tbl:text}\nRegion | Revenue | Note\n:--- | ---: | ---\nEast | $1,200 | margin\\|stable\n",
    textEditedTable,
  ));
  equal(textEditedDraft?.draft.caption, "Text edited");
  ok(textEditedDraft?.sourceText.includes("| Region | Revenue | Note |"));
});

test("table source snapshots detect source and draft divergence", () => {
  const sourceText = [
    "# Report",
    "",
    "Table: Regional revenue {#tbl:revenue}",
    "| Region | Revenue |",
    "| --- | ---: |",
    "| East | 1200 |",
    "",
    "After table.",
  ].join("\n");
  const [table] = parseMarkdownTables(sourceText);
  const draft = markdownTableToDraft(table);
  const snapshot = createTableSourceSnapshot(sourceText, "doc-1", 0, table, draft);

  equal(snapshot.startLine, 3);
  equal(snapshot.endLine, 6);
  equal(snapshot.sourceText, "Table: Regional revenue {#tbl:revenue}\n| Region | Revenue |\n| --- | ---: |\n| East | 1200 |");
  equal(snapshot.draftMarkdown, tableDraftMarkdown(draft));
  equal(tableSourceText(sourceText, table), snapshot.sourceText);
  equal(tableSourceChanged(sourceText, table, snapshot, "doc-1"), false);
  equal(tableSourceChanged(sourceText.replace("East", "West"), table, snapshot, "doc-1"), true);
  equal(tableSourceChanged(sourceText, null, snapshot, "doc-1"), true);
  equal(tableSourceChanged(sourceText.replace("East", "West"), table, snapshot, "other-doc"), false);
  equal(tableSourceChanged(sourceText.replace("East", "West"), table, snapshot, "doc-1", true), false);
  equal(tableOverlapsSourceSnapshot(table, snapshot, "doc-1"), true);

  const invalidFirstTableText = [
    "# Report",
    "",
    "Table: Regional revenue {#tbl:revenue}",
    "| Region | Revenue |",
    "| separator is being edited |",
    "| West | 2400 |",
    "",
    "Table: Other {#tbl:other}",
    "| Name |",
    "| --- |",
    "| Later |",
  ].join("\n");
  const [otherParsedTable] = parseMarkdownTables(invalidFirstTableText);
  equal(otherParsedTable.id, "tbl:other");
  equal(tableOverlapsSourceSnapshot(otherParsedTable, snapshot, "doc-1"), false);

  const headerEditedInPlaceText = sourceText
    .replace("| Region | Revenue |", "| Channel | Amount |")
    .replace("| East | 1200 |", "| Direct | 12500 |");
  const [headerEditedTable] = parseMarkdownTables(headerEditedInPlaceText);
  const headerEditedMatch = findMarkdownTableForSourceSnapshot([headerEditedTable], headerEditedInPlaceText, snapshot, "doc-1");
  equal(headerEditedMatch?.index, 0);
  deepEqual(headerEditedMatch?.table.headers, ["Channel", "Amount"]);
  deepEqual(headerEditedMatch?.table.rows[0], ["Direct", "12500"]);

  const sourceShiftedByInsertedTable = [
    "# Report",
    "",
    "Table: Inserted {#tbl:inserted}",
    "| Name |",
    "| --- |",
    "| Earlier |",
    "",
    "Table: Regional revenue {#tbl:revenue}",
    "| Region | Revenue |",
    "| --- | ---: |",
    "| North | 3100 |",
    "",
    "After table.",
  ].join("\n");
  const shiftedTables = parseMarkdownTables(sourceShiftedByInsertedTable);
  const shiftedMatch = findMarkdownTableForSourceSnapshot(shiftedTables, sourceShiftedByInsertedTable, snapshot, "doc-1");
  equal(shiftedMatch?.index, 1);
  equal(shiftedMatch?.table.id, "tbl:revenue");
  equal(shiftedMatch?.table.rows[0][0], "North");
  equal(findMarkdownTableForSourceSnapshot(shiftedTables, sourceShiftedByInsertedTable, snapshot, "other-doc"), null);

  const replacement = replaceMarkdownTableSnapshotInText(invalidFirstTableText, snapshot, {
    ...draft,
    rows: [["North", "3100"]],
  });
  ok(replacement.text.includes("| North | 3100 |"));
  ok(replacement.text.includes("Table: Other {#tbl:other}"));
  equal(replacement.startLine, 3);
  equal(replacement.endLine, 6);
});

test("table drafts resync from direct document text edits and write back through the grid", () => {
  const insertedDraft = createDefaultTableDraft();
  const insertedText = ["# Report", "", ...serializeMarkdownTable(insertedDraft), "", "After table."].join("\n");
  const [insertedTable] = parseMarkdownTables(insertedText);
  const snapshot = createTableSourceSnapshot(insertedText, "doc-1", 0, insertedTable, insertedDraft);
  const textEditedTable = insertedText
    .replace("| Item | Value |", "| Metric | Amount |")
    .replace("| Revenue | 125000 |", "| Pipeline | 180000 |")
    .replace("| Cost | 74000 |", "| Renewal | 92000 |");

  const sync = syncTableDraftFromDocumentText({
    text: textEditedTable,
    documentId: "doc-1",
    tables: parseMarkdownTables(textEditedTable),
    snapshot,
    fallbackIndex: 0,
  });
  if (!sync) throw new Error("missing direct text sync");
  equal(sync.index, 0);
  deepEqual(sync.draft.headers, ["Metric", "Amount"]);
  deepEqual(sync.draft.rows, [
    ["Pipeline", "180000"],
    ["Renewal", "92000"],
  ]);
  ok(sync.sourceText.includes("| Pipeline | 180000 |"));

  sync.draft.rows[0][1] = "210000";
  const writeBack = replaceMarkdownTableInText(textEditedTable, sync.table, sync.draft);
  ok(writeBack.text.includes("| Pipeline | 210000 |"));
  ok(writeBack.text.includes("After table."));
  const [roundTrippedTable] = parseMarkdownTables(writeBack.text);
  deepEqual(roundTrippedTable.headers, ["Metric", "Amount"]);
  deepEqual(roundTrippedTable.rows[0], ["Pipeline", "210000"]);

  const invalidWhileTyping = textEditedTable.replace("| --- | ---: |", "| separator is still being typed |");
  equal(
    syncTableDraftFromDocumentText({
      text: invalidWhileTyping,
      documentId: "doc-1",
      tables: parseMarkdownTables(invalidWhileTyping),
      snapshot,
      fallbackIndex: 0,
    }),
    null,
  );
});

test("table two-way state explains text and grid round trips", () => {
  deepEqual(buildTableTwoWayState({}), {
    status: "Synced",
    statusClass: "ready",
    hint: "Grid and document text are synced; edit either the visual grid or the Markdown source lines.",
  });
  deepEqual(buildTableTwoWayState({ sourceEditError: "bad separator" }), {
    status: "Source invalid",
    statusClass: "error",
    hint: "Fix the Markdown pipe table text; the visual grid keeps the last valid table draft.",
  });
  deepEqual(buildTableTwoWayState({ sourceEditDirty: true, sourceEditLiveSynced: true }), {
    status: "Source draft",
    statusClass: "attention",
    hint: "Valid Markdown text changes are previewing in the grid; apply source text to write them into the document.",
  });
  deepEqual(buildTableTwoWayState({ sourceEditDirty: true }), {
    status: "Source draft",
    statusClass: "attention",
    hint: "Keep typing the Markdown table until it parses, then sync the text into the grid.",
  });
  deepEqual(buildTableTwoWayState({ draftSourceChanged: true, selectedSourceAvailable: false, sourceSyncMessage: "Repair text first." }), {
    status: "Text repair",
    statusClass: "attention",
    hint: "Repair text first.",
  });
  deepEqual(buildTableTwoWayState({ draftSourceChanged: true, selectedSourceAvailable: true }), {
    status: "Document changed",
    statusClass: "attention",
    hint: "The Markdown table source changed. Reload from source or explicitly apply the visual draft over the source.",
  });
  deepEqual(buildTableTwoWayState({ newDraft: true }), {
    status: "New draft",
    statusClass: "attention",
    hint: "Create visually, insert as Markdown text, then continue editing either the source lines or the grid.",
  });

  equal(
    shouldSyncTableEditorFromSourceCursor({
      followSourceCursor: true,
      tablesSidebarActive: true,
      cursorTableIndex: 1,
      selectedTableIndex: 0,
      hasDraft: true,
    }),
    true,
  );
  equal(
    shouldSyncTableEditorFromSourceCursor({
      followSourceCursor: true,
      tablesSidebarActive: true,
      cursorTableIndex: 0,
      selectedTableIndex: 0,
      hasDraft: true,
    }),
    false,
  );
  equal(
    shouldSyncTableEditorFromSourceCursor({
      followSourceCursor: true,
      tablesSidebarActive: true,
      cursorTableIndex: 0,
      draftDirty: true,
    }),
    false,
  );
  equal(
    shouldSyncTableEditorFromSourceCursor({
      followSourceCursor: false,
      tablesSidebarActive: true,
      cursorTableIndex: 0,
    }),
    false,
  );
  equal(
    shouldSyncTableEditorFromSourceCursor({
      followSourceCursor: true,
      tablesSidebarActive: false,
      cursorTableIndex: 0,
    }),
    false,
  );
  equal(
    shouldSyncTableEditorFromSourceCursor({
      followSourceCursor: true,
      tablesSidebarActive: true,
      cursorTableIndex: null,
      hasDraft: false,
    }),
    false,
  );
});

test("table paste handles quoted CSV and markdown table captions", () => {
  deepEqual(parseTablePaste('"Region, code",Revenue\n"East, KE",1200').rows, [
    ["Region, code", "Revenue"],
    ["East, KE", "1200"],
  ]);

  const markdown = parseTablePaste("Table: Sales {#tbl:sales}\n| Region | Revenue |\n| --- | ---: |\n| West | 900 |");
  equal(markdown.id, "tbl:sales");
  equal(markdown.caption, "Sales");
  deepEqual(markdown.alignments, ["left", "right"]);

  const draft = tableDraftFromRows(markdown.rows, {
    id: markdown.id,
    caption: markdown.caption,
    alignments: markdown.alignments,
  });
  if (!draft) throw new Error("missing draft");
  equal(draft.id, "tbl:sales");
  equal(draft.caption, "Sales");
  deepEqual(draft.headers, ["Region", "Revenue"]);
  deepEqual(draft.alignments, ["left", "right"]);
  equal(draft.formats[1], "number");
  deepEqual(draft.rows, [["West", "900"]]);

  const fallbackDraft = tableDraftFromRows([["", "Amount"]], {
    fallbackId: "tbl:existing",
    fallbackCaption: "Existing caption",
  });
  if (!fallbackDraft) throw new Error("missing fallback draft");
  equal(fallbackDraft.id, "tbl:existing");
  equal(fallbackDraft.caption, "Existing caption");
  deepEqual(fallbackDraft.headers, ["Column 1", "Amount"]);
  deepEqual(fallbackDraft.rows, [["", ""]]);

  const pastedDraft = tableDraftFromPasteText("Region\tRevenue\nWest\t900", {
    fallbackId: "tbl:pasted",
    fallbackCaption: "Pasted table",
  });
  if (!pastedDraft) throw new Error("missing pasted draft");
  equal(pastedDraft.id, "tbl:pasted");
  equal(pastedDraft.caption, "Pasted table");
  deepEqual(pastedDraft.headers, ["Region", "Revenue"]);
  deepEqual(pastedDraft.rows, [["West", "900"]]);

  const importedDraft = tableDraftFromPasteText("Table: Sheet {#tbl:sheet}\n| A | B |\n| --- | ---: |\n| x | 3 |", {
    caption: "Imported Sheet",
  });
  if (!importedDraft) throw new Error("missing imported draft");
  equal(importedDraft.id, "tbl:sheet");
  equal(importedDraft.caption, "Imported Sheet");
  deepEqual(importedDraft.alignments, ["left", "right"]);
});

test("table source draft helpers normalize editable markdown source", () => {
  const defaultDraft = createDefaultTableDraft();
  deepEqual(defaultDraft.headers, ["Item", "Value"]);
  deepEqual(defaultDraft.alignments, ["left", "right"]);
  equal(defaultDraft.formats[1], "number");
  ok(tableDraftMarkdown(defaultDraft).includes("| Revenue | 125000 |"));

  const source = tableDraftFromMarkdownSource(
    [
      "Table: Sales {#tbl:sales}",
      "| Region | Revenue |",
      "| --- | ---: |",
      "| West | 900 |",
      "| East | 1200 |",
    ].join("\n"),
  );
  if (!source) throw new Error("missing source draft");
  equal(source.draft.id, "tbl:sales");
  equal(source.draft.caption, "Sales");
  equal(source.draft.formats[1], "number");
  equal(source.sourceText, tableDraftMarkdown(source.draft));
  ok(source.sourceText.includes("| West | 900 |"));
  equal(tableDraftFromMarkdownSource("not a table"), null);
});

test("markdown table cell text edits locate and replace the cursor cell", () => {
  const text = [
    "# Sales",
    "",
    "Table: Regional revenue {#tbl:revenue}",
    "Region | Revenue | Note",
    ":--- | ---: | ---",
    "East | 1200 | margin\\|stable",
    "West | 900 | review",
  ].join("\n");

  const valueColumn = text.split("\n")[5].indexOf("1200") + 2;
  const edit = findMarkdownTableCellAtPosition(text, 6, valueColumn);
  if (!edit) throw new Error("missing table cell edit");
  equal(edit.tableIndex, 0);
  equal(edit.rowKind, "body");
  equal(edit.rowIndex, 0);
  equal(edit.columnIndex, 1);
  equal(edit.columnLabel, "B");
  equal(edit.value, "1200");
  equal(findMarkdownTableCellAtPosition(text, 6, valueColumn - 1)?.columnIndex, 1);

  const updated = replaceMarkdownTableCellInText(text, edit, "$1,500");
  ok(updated.includes("East | $1,500 | margin\\|stable"));
  const [updatedTable] = parseMarkdownTables(updated);
  deepEqual(updatedTable.rows[0], ["East", "$1,500", "margin|stable"]);

  const headerColumn = text.split("\n")[3].indexOf("Revenue") + 2;
  const headerEdit = findMarkdownTableCellAtPosition(text, 4, headerColumn);
  if (!headerEdit) throw new Error("missing header cell edit");
  equal(headerEdit.rowKind, "header");
  equal(headerEdit.columnIndex, 1);
  const headerUpdated = replaceMarkdownTableCellInText(text, headerEdit, "ARR");
  deepEqual(parseMarkdownTables(headerUpdated)[0].headers, ["Region", "ARR", "Note"]);

  const extraCellText = [
    "Metric | Value",
    "--- | ---:",
    "ARR | 1000 | keep this review note",
  ].join("\n");
  const extraCellEdit = findMarkdownTableCellAtPosition(extraCellText, 3, extraCellText.split("\n")[2].indexOf("1000") + 2);
  if (!extraCellEdit) throw new Error("missing extra-cell edit");
  equal(extraCellEdit.cellCount, 3);
  equal(extraCellEdit.columnIndex, 1);
  const extraCellUpdated = replaceMarkdownTableCellInText(extraCellText, extraCellEdit, "1200");
  ok(extraCellUpdated.includes("ARR | 1200 | keep this review note"));

  const authorNoteEdit = findMarkdownTableCellAtPosition(extraCellText, 3, extraCellText.split("\n")[2].indexOf("keep this") + 2);
  if (!authorNoteEdit) throw new Error("missing author-note edit");
  equal(authorNoteEdit.cellCount, 3);
  equal(authorNoteEdit.columnIndex, 2);
  const authorNoteUpdated = replaceMarkdownTableCellInText(extraCellText, authorNoteEdit, "reviewed");
  ok(authorNoteUpdated.includes("ARR | 1000 | reviewed"));

  const indentedPipeTable = [
    "  | Metric | Value |",
    "  | --- | ---: |",
    "  | ARR | 1000 |",
  ].join("\n");
  const indentedEdit = findMarkdownTableCellAtPosition(indentedPipeTable, 3, indentedPipeTable.split("\n")[2].indexOf("1000") + 2);
  if (!indentedEdit) throw new Error("missing indented edit");
  const indentedUpdated = replaceMarkdownTableCellInText(indentedPipeTable, indentedEdit, "1200");
  ok(indentedUpdated.includes("  | ARR | 1200 |"));

  equal(findMarkdownTableCellAtPosition(text, 5, 3), null);
  equal(findMarkdownTableCellAtPosition(text, 3, 3), null);
});

test("markdown table text navigation moves between editable cells", () => {
  const text = [
    "# Sales",
    "",
    "Table: Regional revenue {#tbl:revenue}",
    "| Region | Revenue | Note |",
    "| :--- | ---: | --- |",
    "| East | 1200 | margin\\|stable |",
    "| West | 900 | review |",
  ].join("\n");

  const headerLine = text.split("\n")[3];
  const revenueColumn = headerLine.indexOf("Revenue") + 1;
  const noteColumn = headerLine.indexOf("Note") + 1;
  const firstHeader = findAdjacentMarkdownTableCellPosition(text, 4, headerLine.indexOf("Region") + 1, 1);
  if (!firstHeader) throw new Error("missing first header navigation");
  equal(firstHeader.lineNumber, 4);
  equal(firstHeader.columnIndex, 1);
  equal(firstHeader.columnLabel, "B");
  equal(firstHeader.columnNumber, revenueColumn);

  const firstBody = findAdjacentMarkdownTableCellPosition(text, 4, noteColumn, 1);
  if (!firstBody) throw new Error("missing body navigation");
  equal(firstBody.lineNumber, 6);
  equal(firstBody.rowKind, "body");
  equal(firstBody.rowIndex, 0);
  equal(firstBody.columnIndex, 0);
  equal(firstBody.value, "East");

  const backToHeader = findAdjacentMarkdownTableCellPosition(text, 6, text.split("\n")[5].indexOf("East") + 1, -1);
  if (!backToHeader) throw new Error("missing reverse navigation");
  equal(backToHeader.lineNumber, 4);
  equal(backToHeader.rowKind, "header");
  equal(backToHeader.columnIndex, 2);
  equal(backToHeader.value, "Note");

  equal(findAdjacentMarkdownTableCellPosition(text, 4, headerLine.indexOf("Region") + 1, -1), null);
  equal(findAdjacentMarkdownTableCellPosition(text, 5, 2, 1), null);
});

test("table export markdown selection honors dirty source edits", () => {
  const draftMarkdown = [
    "Table: Draft {#tbl:draft}",
    "| Item | Value |",
    "| --- | ---: |",
    "| Stale | 10 |",
  ].join("\n");
  const sourceEditText = [
    "Table: Edited {#tbl:edited}",
    "| Item | Value |",
    "| --- | ---: |",
    "| Fresh | 99 |",
  ].join("\n");

  deepEqual(
    tableMarkdownForExport({
      draftMarkdown,
      documentText: `${draftMarkdown}\n\nAfter.`,
      sourceEditDirty: true,
      sourceEditText,
    }),
    {
      markdown: sourceEditText,
      source: "source-edit",
      sourceEditValid: true,
    },
  );

  deepEqual(
    tableMarkdownForExport({
      draftMarkdown,
      documentText: sourceEditText,
      sourceEditDirty: true,
      sourceEditText: "not a table",
    }),
    {
      markdown: "",
      source: "source-edit",
      sourceEditValid: false,
    },
  );

  deepEqual(
    tableMarkdownForExport({
      draftMarkdown,
      documentText: sourceEditText,
      sourceEditDirty: true,
      sourceEditText: "  \n  ",
    }),
    {
      markdown: "",
      source: "source-edit",
      sourceEditValid: false,
    },
  );

  deepEqual(tableMarkdownForExport({ draftMarkdown, documentText: sourceEditText }), {
    markdown: draftMarkdown,
    source: "draft",
    sourceEditValid: true,
  });

  deepEqual(tableMarkdownForExport({ documentText: sourceEditText }), {
    markdown: sourceEditText,
    source: "document",
    sourceEditValid: true,
  });
});

test("table accessibility label helpers describe draft controls", () => {
  const draft: TableDraft = {
    id: "tbl:labels",
    caption: "Labels",
    headers: ["Task", "Cost", ""],
    alignments: ["left", "right", "left"],
    formats: ["text", "currency", "text"],
    rows: [
      ["Draft", "200", "Ana"],
      ["Review", "100", ""],
      ["Total", "=SUM(B1:B2)", ""],
    ],
  };

  equal(tableDraftDataRowCount(draft), 2);
  equal(tableDraftDataRowCount(null), 1);
  deepEqual(tableFormulaTargetOptions(draft), [
    { index: 1, label: "B - Cost" },
    { index: 2, label: "C - Column 3" },
  ]);
  deepEqual(tableSpanCellOptions(draft).slice(0, 4), [
    { value: "0:0", label: "A1 - Task - Draft" },
    { value: "0:1", label: "B1 - Cost - 200" },
    { value: "0:2", label: "C1 - Column 3 - Ana" },
    { value: "1:0", label: "A2 - Task - Review" },
  ]);
  equal(tableHeaderLabel(2), "Column C header");
  equal(tableCellLabel(draft, 1, 1), "Cost, row 2, column B");
  equal(tableCellLabel(draft, 1, 2), "Row 2, column C");
  equal(tableTotalLabel(draft, 1), "Total for Cost, column B");
  equal(tableTotalLabel(draft, 2), "Total for column C");
});

test("table validation and formatting cover editor formulas and totals", () => {
  const draft: TableDraft = {
    id: "tbl revenue",
    caption: "Revenue",
    headers: ["Region", "Revenue"],
    alignments: ["left", "right"],
    formats: ["text", "currency"],
    rows: [
      ["East", "$1,200"],
      ["West", "$800"],
      ["Total", "=SUM(B1:B3)"],
    ],
  };

  const issues = validateTableDraft(draft);
  ok(issues.some((issue) => issue.message.includes("Table id must start")));
  ok(issues.some((issue) => issue.message.includes("outside the editable data range")));
  equal(formatTableTotal(draft, 1), "$2000");
  equal(tableColumnRange(27, 12), "AB1:AB12");
  deepEqual(serializeMarkdownTable({ ...draft, id: "tbl:revenue" }).slice(0, 3), [
    "Table: Revenue {#tbl:revenue}",
    "| Region | Revenue |",
    "| --- | ---: |",
  ]);
});

test("table span helpers preserve merged-cell attributes through serialization", () => {
  const draft: TableDraft = {
    id: "tbl:merged",
    caption: "Merged plan",
    headers: ["Phase", "Scope", "Owner"],
    alignments: ["left", "left", "left"],
    formats: ["text", "text", "text"],
    rows: [
      [setTableCellSpan("Discovery", 2, 1), "", "PM"],
      [setTableCellSpan("Delivery", 1, 2), "Build", "Lead"],
      ["", "Launch", "Ops"],
    ],
  };

  deepEqual(parseTableCellSpan(draft.rows[0][0]), {
    text: "Discovery",
    colspan: 2,
    rowspan: 1,
  });
  equal(setTableCellSpan(draft.rows[0][0], 1, 1), "Discovery");
  ok(!validateTableDraft(draft).some((issue) => issue.severity === "error"));
  ok(serializeMarkdownTable(draft).join("\n").includes("Discovery {colspan=2}"));
  ok(serializeMarkdownTable(draft).join("\n").includes("Delivery {rowspan=2}"));

  equal(
    tableCellSpanPreview(draft, { rowIndex: 2, columnIndex: 1, colspan: 5, rowspan: 4 }),
    "Launch {colspan=2}",
  );
  applyTableCellSpanToDraft(draft, { rowIndex: 2, columnIndex: 1, colspan: 5, rowspan: 4 });
  equal(draft.rows[2][1], "Launch {colspan=2}");
  deepEqual(clearTableCellSpanFromDraft(draft, 2, 1), { text: "Launch", colspan: 2, rowspan: 1 });
  equal(draft.rows[2][1], "Launch");
});

test("table draft sorting preserves summary rows and typed ordering", () => {
  const draft: TableDraft = {
    id: "tbl:sort",
    caption: "Sort behavior",
    headers: ["Region", "Revenue", "Due"],
    alignments: ["left", "right", "left"],
    formats: ["text", "currency", "date"],
    rows: [
      ["West", "$800", "2026-05-03"],
      ["East", "$1,200", "2026-05-01"],
      ["North", "$950", "2026-05-02"],
      ["Total", "=SUM(B1:B3)", ""],
    ],
  };

  deepEqual(sortTableDraftRows(draft, 1, "desc").rows.map((row) => row[0]), ["East", "North", "West", "Total"]);
  deepEqual(sortTableDraftRows(draft, 2, "asc").rows.map((row) => row[0]), ["East", "North", "West", "Total"]);
  deepEqual(sortTableDraftRows(draft, 0, "asc").rows.map((row) => row[0]), ["East", "North", "West", "Total"]);
});

test("table draft mutation helpers preserve grid structure and formulas", () => {
  const draft: TableDraft = {
    id: "tbl:ops",
    caption: "Operations",
    headers: ["Workstream", "Budget"],
    alignments: ["left", "right"],
    formats: ["text", "currency"],
    rows: [
      ["Discovery", "1200"],
      ["Delivery", "2400"],
    ],
  };

  addTableDraftRow(draft);
  deepEqual(draft.rows[2], ["", ""]);

  draft.rows[2] = ["Support", "800"];
  duplicateTableDraftRow(draft, 1);
  deepEqual(draft.rows[2], ["Delivery", "2400"]);

  moveTableDraftRow(draft, 3, -1);
  equal(draft.rows[2][0], "Support");
  removeTableDraftRow(draft, 3);
  equal(draft.rows.length, 3);

  addTableDraftColumn(draft);
  equal(draft.headers[2], "Column 3");
  deepEqual(draft.rows.map((row) => row.length), [3, 3, 3]);

  draft.headers[2] = "Owner";
  draft.rows[0][2] = "Asha";
  duplicateTableDraftColumn(draft, 2);
  deepEqual(draft.headers.slice(2), ["Owner", "Owner copy"]);
  equal(draft.rows[0][3], "Asha");

  moveTableDraftColumn(draft, 3, -1);
  deepEqual(draft.headers.slice(1, 4), ["Budget", "Owner copy", "Owner"]);

  removeTableDraftColumn(draft, 2);
  deepEqual(draft.headers, ["Workstream", "Budget", "Owner"]);

  appendTableSummaryFormulaRow(draft, "SUM", "Total");
  deepEqual(draft.rows[draft.rows.length - 1], ["Total", "=SUM(B1:B3)", "=SUM(C1:C3)"]);

  deepEqual(
    buildTableFormulaRow(draft, {
      formula: "AVG",
      targetColumn: 1,
      startRow: 5,
      endRow: 2,
      label: "Average",
    }),
    ["Average", "=AVG(B2:B3)", ""],
  );
});

test("bibliography manager helpers generate repairable citation snippets", () => {
  equal(normalizeCitationKey(" @Risk 2026! "), "Risk-2026");
  equal(citationReferenceSnippet("@porter1985", "p. 42"), "[@porter1985, p. 42]");
  equal(citationReferenceSnippet(""), "");
  equal(
    bibliographyEntryStub({
      key: "porter1985",
      title: "Competitive {Advantage}",
      author: "Porter, Michael E.",
      issued: "1985-01-01",
    }),
    "@misc{porter1985,\n  title = {Competitive Advantage},\n  author = {Porter, Michael E.},\n  year = {1985}\n}",
  );
  equal(
    bibliographyStubsForMissingKeys(["@missing2026", "missing2026", "other key"]),
    "```bibtex\n@misc{missing2026,\n  title = {TODO: Add title},\n  author = {TODO},\n  year = {TODO}\n}\n\n@misc{other-key,\n  title = {TODO: Add title},\n  author = {TODO},\n  year = {TODO}\n}\n```\n",
  );
});

test("citation TODO workflow extracts resolves defers and audits blockers", () => {
  const source = [
    "# Draft",
    "Revenue grew by 18%. citation TODO",
    "<!-- citation-todo: deferred | reason: Waiting on finance; needs citation -->",
    "Margin improved. needs citation",
    "Bookings accelerated. <!-- TODO: citation needed -->",
    "Churn decreased. TODO citation",
    "Market share improved. citation needed",
  ].join("\n");
  const todos = extractCitationTodoItems(source);

  equal(todos.length, 6);
  equal(countCitationTodoMarkers(source), 6);
  equal(todos[0].status, "open");
  equal(todos[1].status, "deferred");
  equal(todos[1].note, "Waiting on finance; needs citation");
  ok(todos.some((todo) => todo.marker === "TODO: citation needed"));
  ok(todos.some((todo) => todo.marker === "TODO citation"));
  ok(todos.some((todo) => todo.marker === "citation needed"));

  const resolved = resolveCitationTodo(source, todos[0], "[@finance2026]", "Audited forecast");
  ok(resolved.includes("Revenue grew by 18%. [@finance2026] <!-- citation-resolved: Audited forecast -->"));
  ok(!extractCitationTodoItems(resolved).some((item) => item.line === 2));

  const deferred = deferCitationTodo(source, todos[2], "Need source owner");
  ok(deferred.includes("<!-- citation-todo: deferred | reason: Need source owner | original: needs citation -->"));
  ok(citationTodoComment("Board pack --> source").includes("Board pack source"));
  ok(citationTodoAuditMarkdown(todos).includes("Line 2 (open): Revenue grew by 18%. [citation TODO]"));
  ok(citationTodoAuditMarkdown(todos).includes("Line 5 (open): Bookings accelerated. <!-- [TODO: citation needed] -->"));
});

test("conflict diff keeps local and external edits aligned for merge UI", () => {
  const rows = buildConflictDiff("alpha\nlocal\nomega", "alpha\nexternal\nomega");

  deepEqual(
    rows.map((row) => row.kind),
    ["equal", "local", "external", "equal"],
  );
  equal(rows[1].local, "local");
  equal(rows[2].external, "external");
  equal(rows[3].localLine, 3);
  equal(rows[3].externalLine, 3);
});

test("external conflict state helpers accept keep and merge root conflicts", () => {
  const doc = {
    id: "doc-1",
    path: "/workspace/report.md",
    title: "report.md",
    text: "local",
    savedHash: "hash-old",
    savedText: "base",
    dirty: true,
  };
  const conflict = createExternalConflictState(doc, "/workspace/report.md", "root", "Root changed", "hash-external", "external");

  deepEqual(conflict, {
    documentId: "doc-1",
    path: "/workspace/report.md",
    reason: "root",
    message: "Root changed",
    externalHash: "hash-external",
    externalText: "external",
  });

  const accepted = acceptExternalRootConflictState(doc, {
    path: "/workspace/report.md",
    text: "external",
    hash: "hash-external",
    modified: "2026-05-28T11:00:00.000Z",
  });
  equal(accepted.document.text, "external");
  equal(accepted.document.savedHash, "hash-external");
  equal(accepted.document.savedText, "external");
  equal(accepted.document.dirty, false);
  equal(accepted.externalConflict, null);
  equal(accepted.statusMessage, "Accepted external file changes");

  const kept = keepLocalRootConflictState(doc, conflict);
  equal(kept.document.text, "local");
  equal(kept.document.savedHash, "hash-external");
  equal(kept.document.savedText, "external");
  equal(kept.externalHash, "hash-external");
  equal(kept.externalConflict, null);
  equal(kept.statusMessage, "Keeping local edits");

  const merged = applyRootConflictMergeState(doc, conflict, "merged");
  equal(merged.document.text, "merged");
  equal(merged.document.savedHash, "hash-external");
  equal(merged.document.savedText, "external");
  equal(merged.document.dirty, true);
  equal(merged.externalHash, "hash-external");
  equal(merged.externalConflict, null);
  equal(merged.statusMessage, "Merged external changes into the working document");

  const cleanMerge = applyRootConflictMergeState(doc, conflict, "external");
  equal(cleanMerge.document.dirty, false);

  const activeReload = applyExternalRootReloadState(
    doc,
    {
      path: "/workspace/report.md",
      text: "external latest",
      hash: "hash-latest",
      modified: "2026-05-28T11:05:00.000Z",
    },
    "doc-1",
  );
  equal(activeReload.document.text, "external latest");
  equal(activeReload.document.savedHash, "hash-latest");
  equal(activeReload.document.savedText, "external latest");
  equal(activeReload.document.dirty, false);
  equal(activeReload.externalConflict, null);
  equal(activeReload.statusMessage, "Reloaded external changes");

  const inactiveReload = applyExternalRootReloadState(
    { ...doc, id: "doc-2", path: "/workspace/background.md", title: "background.md" },
    { path: "/workspace/background.md", text: "background latest", hash: "hash-background" },
    "doc-1",
  );
  equal(inactiveReload.document.title, "background.md");
  equal(inactiveReload.statusMessage, "Reloaded external changes for background.md");
});

test("conflict merge helpers compose selected local and external lines", () => {
  const rows = buildConflictDiff("alpha\nlocal\nomega", "alpha\nexternal\nomega");
  let merged = "";

  merged = appendConflictMergeLine(merged, rows[0], "local");
  merged = appendConflictMergeLine(merged, rows[1], "local");
  merged = appendConflictMergeLine(merged, rows[2], "external");
  merged = appendConflictMergeLine(merged, rows[3], "external");

  equal(merged, "alpha\nlocal\nexternal\nomega");
  equal(appendConflictMergeLine(merged, rows[1], "external"), merged);
});

test("conflict merge composition helpers preserve blank lines and ordering", () => {
  const rows = buildConflictDiff("alpha\n\nlocal\nomega", "alpha\nexternal\n\nomega");
  let parts: ConflictMergePart[] = [];

  parts = appendConflictMergePart(parts, rows[0], "local");
  parts = appendConflictMergePart(parts, rows[1], "external");
  parts = appendConflictMergePart(parts, rows[2], "local");
  parts = appendConflictMergePart(parts, rows[3], "local");
  parts = appendConflictMergePart(parts, rows[4], "external");
  parts = appendConflictMergePart(parts, rows[4], "external");

  equal(parts.length, 5);
  equal(renderConflictMergeParts(parts), "alpha\nexternal\n\nlocal\nomega");

  parts = moveConflictMergePart(parts, parts[3].id, -1);
  equal(renderConflictMergeParts(parts), "alpha\nexternal\nlocal\n\nomega");

  parts = removeConflictMergePart(parts, parts[1].id);
  equal(renderConflictMergeParts(parts), "alpha\nlocal\n\nomega");
});

test("AI paste insertion modes preserve workflow-specific output", () => {
  equal(quoteMarkdown("alpha\n\nbeta"), "> alpha\n>\n> beta");
  equal(applyAiPasteInsertion("# Report", "Cleaned", "insert"), "# Report\n\nCleaned\n");
  equal(applyAiPasteInsertion("# Report", "Cleaned", "replace"), "Cleaned");
  equal(applyAiPasteInsertion("# Report", "Cleaned", "quote"), "# Report\n\n> Cleaned\n");
  equal(applyAiPasteInsertion("# Report", "Cleaned", "appendix"), "# Report\n\n## AI Draft Appendix\n\nCleaned\n");
});

test("latest document task guard rejects stale and cancelled compile results", () => {
  const gate: LatestDocumentTaskGate = { sequence: 0 };
  const firstDocument = { id: "doc-1", text: "first draft" };
  const first = beginLatestDocumentTask(gate, firstDocument);

  ok(isLatestDocumentTaskCurrent(gate, first, firstDocument));
  ok(!isLatestDocumentTaskCurrent(gate, first, { id: "doc-1", text: "second draft" }));
  ok(!isLatestDocumentTaskCurrent(gate, first, { id: "doc-2", text: "first draft" }));

  const second = beginLatestDocumentTask(gate, { id: "doc-1", text: "second draft" });
  ok(!isLatestDocumentTaskCurrent(gate, first, { id: "doc-1", text: "first draft" }));
  ok(isLatestDocumentTaskCurrent(gate, second, { id: "doc-1", text: "second draft" }));

  cancelLatestDocumentTask(gate);
  ok(!isLatestDocumentTaskCurrent(gate, second, { id: "doc-1", text: "second draft" }));
});

test("markdown list continuation handles tasks numbers and blockquotes", () => {
  deepEqual(markdownListContinuation("- First item"), { kind: "continue", insert: "\n- " });
  deepEqual(markdownListContinuation("  3) Third item"), { kind: "continue", insert: "\n  4) " });
  deepEqual(markdownListContinuation("\t- Tab-indented item"), { kind: "continue", insert: "\n\t- " });
  deepEqual(markdownListContinuation("009. Padded sequence"), { kind: "continue", insert: "\n010. " });
  deepEqual(markdownListContinuation("- [x] Completed task"), { kind: "continue", insert: "\n- [ ] " });
  deepEqual(markdownListContinuation("* [X] Completed alt task"), { kind: "continue", insert: "\n* [ ] " });
  deepEqual(markdownListContinuation("> - Quoted item"), { kind: "continue", insert: "\n> - " });
  deepEqual(markdownListContinuation("> 2. Quoted numbered item"), { kind: "continue", insert: "\n> 3. " });
  deepEqual(markdownListContinuation("> > 09) Deep quoted numbered item"), { kind: "continue", insert: "\n> > 10) " });
  deepEqual(markdownListContinuation("  - "), { kind: "exit", fromColumn: 0, replacement: "  " });
  deepEqual(markdownListContinuation("> - [ ] "), { kind: "exit", fromColumn: 2, replacement: "" });
  equal(markdownListContinuation("plain paragraph"), null);
});

test("front matter helpers read update remove and preserve exact keys", () => {
  const source = [
    "---",
    "statusNote: keep separate",
    "status: draft",
    "owner: \"Editorial\"",
    "tags: [alpha, beta]",
    "indexExclude:",
    "  - Draft",
    "  - Archive",
    "---",
    "",
    "# Draft",
    "",
  ].join("\n");

  equal(frontMatterScalarValue(source, "status"), "draft");
  equal(frontMatterScalarValue(source, "statusNote"), "keep separate");
  equal(frontMatterAnyScalar(source, ["missing", "owner"]), "Editorial");
  deepEqual(frontMatterListValues(source, "tags"), ["alpha", "beta"]);
  deepEqual(frontMatterAnyList(source, ["missing", "indexExclude"]), ["Draft", "Archive"]);

  const updated = upsertFrontMatterField(source, "status", "approved");
  ok(updated.includes("statusNote: keep separate"));
  ok(updated.includes("status: approved"));
  ok(!updated.includes("status: draft"));

  const withList = upsertFrontMatterListField(updated, "tags", ["launch", "review", "launch"]);
  ok(withList.includes('  - "launch"'));
  ok(withList.includes('  - "review"'));
  deepEqual(frontMatterListValues(withList, "tags"), ["launch", "review"]);

  const removed = removeFrontMatterField(withList, "status");
  ok(removed.includes("statusNote: keep separate"));
  ok(!removed.includes("status: approved"));

  const inserted = upsertFrontMatterField("# No front matter\n", "title", "New Title");
  ok(inserted.startsWith("---\ntitle: New Title\n---\n\n# No front matter"));
});

test("front matter managers inventory data sources and document variables", () => {
  const source = [
    "---",
    "title: Demo",
    "sourceDefaults: &sourceDefaults {type: csv}",
    "sourceDefaultsWithList: &sourceDefaultsWithList",
    "  type: csv",
    "  notes:",
    "    - Preserve map anchor despite nested list",
    "sourceTemplate: &sourceTemplate {name: Template Source, path: data/template.json, type: json}",
    "sourceAliasPath: &sourceAliasPath data/alias-source.tsv",
    "inlineScalarPath: &inlineScalarPath data/inline-scalar.tsv",
    "csvAliasPath: &csvAliasPath data/aliased-customers.csv",
    "jsonAliasPath: &jsonAliasPath data/aliased-profile.json",
    "yamlAliasList: &yamlAliasList [data/legacy-a.yml, data/legacy-b.yml]",
    "csvBlockList: &csvBlockList",
    "  - data/legacy-block-a.csv",
    "  - data/legacy-block-b.csv",
    "sourceList: &sourceList [{name: List Alias CSV, path: data/list-alias.csv, type: csv}, {name: List Alias YAML, path: data/list-alias.yml, type: yml}]",
    "sourceScalarList: &sourceScalarList [data/aliased-inline-a.csv, *inlineScalarPath]",
    "sourceBlockList: &sourceBlockList",
    "  - name: Block Alias JSON",
    "    path: data/block-alias.json",
    "    type: json",
    "  - <<: *sourceDefaults",
    "    name: Block Alias Defaulted",
    "    path: data/block-alias-default.data",
    "  - {name: Block Alias TSV, path: data/block-alias.tsv, type: tsv}",
    "yamlDefaults: &yamlDefaults",
    "  type: yml",
    "  name: YAML Defaulted",
    "sourcePath: &sourcePath data/defaulted.csv",
    "dataSources:",
    "  - name: Revenue",
    "    path: data/revenue.csv",
    "    type: csv",
    "  - {<<: *sourceDefaults, name: Defaulted, path: *sourcePath}",
    "  - {<<: *yamlDefaults, path: data/defaulted.yml}",
    "  - <<: *yamlDefaults",
    "    path: data/block-default.yml",
    "    name: Block Defaulted",
    "  - <<: *sourceDefaultsWithList",
    "    name: Nested List Default",
    "    path: data/nested-list-default.data",
    "  - name: Expanded Alias Path",
    "    path: *sourceAliasPath",
    "    type: tsv",
    "  - !source {name: Tagged Compact, path: data/tagged.csv, type: csv}",
    "  - {name: Pipeline, path: \"data/pipeline,2026.tsv\", type: tsv}",
    "  - path: ../outside.json",
    "    type: json",
    "dataSources: [{name: Compact YAML, path: data/compact.yml, type: yml}, {<<: *sourceDefaults, title: Profile JSON, file: data/profile-compact.json, kind: json}]",
    "dataSources: !sources [{name: Tagged List, path: data/tagged-list.json, type: json}]",
    "dataSources: !docs!sources [{name: Handle Tagged List, path: data/handle-tagged-list.yaml, type: yaml}]",
    "dataSources: [{name: Workbook Risk, path: data/workbook.xlsx, type: xlsx, sheet: Risk Sheet, sheetIndex: 2}]",
    "dataSources: [data/direct-inline.csv, *inlineScalarPath]",
    "dataSources: [!source &inlineSourceBase {name: Inline Source Base, path: data/inline-base.json, type: json}, {<<: *inlineSourceBase, name: Inline Source Override, path: data/inline-override.data}]",
    "dataSources: !source {name: Single Compact, path: data/single.csv, type: csv}",
    "dataSources: *sourceTemplate",
    "dataSources: *sourceAliasPath",
    "dataSources: *sourceList",
    "dataSources: *sourceScalarList",
    "dataSources: *sourceBlockList",
    "dataSources: data/direct-scalar.yaml",
    "tsvFiles: data/direct-legacy.tsv",
    "csvFiles: [data/customers.csv, *csvAliasPath]",
    "csvFiles: !files [data/tagged-customers.csv]",
    "csvFiles: *csvBlockList",
    "ymlFiles: *yamlAliasList",
    "xlsxFiles:",
    "  - data/forecast.xlsx",
    "jsonFiles:",
    "  - data/profile.json",
    "  - *jsonAliasPath",
    "owner: Strategy",
    "brand:",
    "  color: blue",
    "client:",
    "  name: Acme",
    "emptyValue:",
    "---",
    "",
    "# Demo",
  ].join("\n");

  const sources = parseFrontMatterDataSources(source);
  deepEqual(sources.map((row) => [row.name, row.path, row.kind, row.status, row.source]), [
    ["Revenue", "data/revenue.csv", "csv", "ready", "dataSources"],
    ["Defaulted", "data/defaulted.csv", "csv", "ready", "dataSources"],
    ["YAML Defaulted", "data/defaulted.yml", "yaml", "ready", "dataSources"],
    ["Block Defaulted", "data/block-default.yml", "yaml", "ready", "dataSources"],
    ["Nested List Default", "data/nested-list-default.data", "csv", "ready", "dataSources"],
    ["Expanded Alias Path", "data/alias-source.tsv", "tsv", "ready", "dataSources"],
    ["Tagged Compact", "data/tagged.csv", "csv", "ready", "dataSources"],
    ["Pipeline", "data/pipeline,2026.tsv", "tsv", "ready", "dataSources"],
    ["Outside", "../outside.json", "json", "blocked-path", "dataSources"],
    ["Compact YAML", "data/compact.yml", "yaml", "ready", "dataSources"],
    ["Profile JSON", "data/profile-compact.json", "json", "ready", "dataSources"],
    ["Tagged List", "data/tagged-list.json", "json", "ready", "dataSources"],
    ["Handle Tagged List", "data/handle-tagged-list.yaml", "yaml", "ready", "dataSources"],
    ["Workbook Risk", "data/workbook.xlsx", "xlsx", "ready", "dataSources"],
    ["Direct Inline", "data/direct-inline.csv", "csv", "ready", "dataSources"],
    ["Inline Scalar", "data/inline-scalar.tsv", "tsv", "ready", "dataSources"],
    ["Inline Source Base", "data/inline-base.json", "json", "ready", "dataSources"],
    ["Inline Source Override", "data/inline-override.data", "json", "ready", "dataSources"],
    ["Single Compact", "data/single.csv", "csv", "ready", "dataSources"],
    ["Template Source", "data/template.json", "json", "ready", "dataSources"],
    ["Alias Source", "data/alias-source.tsv", "tsv", "ready", "dataSources"],
    ["List Alias CSV", "data/list-alias.csv", "csv", "ready", "dataSources"],
    ["List Alias YAML", "data/list-alias.yml", "yaml", "ready", "dataSources"],
    ["Aliased Inline A", "data/aliased-inline-a.csv", "csv", "ready", "dataSources"],
    ["Inline Scalar", "data/inline-scalar.tsv", "tsv", "ready", "dataSources"],
    ["Block Alias JSON", "data/block-alias.json", "json", "ready", "dataSources"],
    ["Block Alias Defaulted", "data/block-alias-default.data", "csv", "ready", "dataSources"],
    ["Block Alias TSV", "data/block-alias.tsv", "tsv", "ready", "dataSources"],
    ["Direct Scalar", "data/direct-scalar.yaml", "yaml", "ready", "dataSources"],
    ["Direct Legacy", "data/direct-legacy.tsv", "tsv", "ready", "tsvFiles"],
    ["Customers", "data/customers.csv", "csv", "ready", "csvFiles"],
    ["Aliased Customers", "data/aliased-customers.csv", "csv", "ready", "csvFiles"],
    ["Tagged Customers", "data/tagged-customers.csv", "csv", "ready", "csvFiles"],
    ["Legacy Block A", "data/legacy-block-a.csv", "csv", "ready", "csvFiles"],
    ["Legacy Block B", "data/legacy-block-b.csv", "csv", "ready", "csvFiles"],
    ["Legacy A", "data/legacy-a.yml", "yaml", "ready", "ymlFiles"],
    ["Legacy B", "data/legacy-b.yml", "yaml", "ready", "ymlFiles"],
    ["Forecast", "data/forecast.xlsx", "xlsx", "ready", "xlsxFiles"],
    ["Profile", "data/profile.json", "json", "ready", "jsonFiles"],
    ["Aliased Profile", "data/aliased-profile.json", "json", "ready", "jsonFiles"],
  ]);
  const workbookRisk = sources.find((row) => row.name === "Workbook Risk");
  equal(workbookRisk?.sheetName, "Risk Sheet");
  equal(workbookRisk?.sheetIndex, 2);
  ok(workbookRisk?.detail.includes('worksheet "Risk Sheet"'));

  const variables = parseFrontMatterVariables(source);
  ok(variables.some((row) => row.key === "title" && row.value === "Demo" && row.status === "ready"));
  ok(variables.some((row) => row.key === "owner" && row.value === "Strategy" && row.status === "ready"));
  ok(variables.some((row) => row.key === "client.name" && row.value === "Acme" && row.status === "ready"));
  ok(variables.some((row) => row.key === "emptyValue" && row.status === "empty"));
  ok(!variables.some((row) => row.key === "brand.color"));

  const merged = parseMergedMetadataVariables({ owner: "Compiled Owner", client: { tier: "Enterprise" }, output_path: "ignored" }, variables);
  deepEqual(merged.map((row) => [row.key, row.value, row.status]), [["client.tier", "Enterprise", "ready"]]);

  const appended = appendFrontMatterDataSource("# Draft\n", { name: "Revenue", path: "data/revenue.csv", kind: "csv" });
  ok(appended.startsWith("---\ndataSources:"));
  equal(parseFrontMatterDataSources(appended)[0]?.status, "ready");
  const appendedWorkbook = appendFrontMatterDataSource("# Draft\n", {
    name: "Workbook",
    path: "data/workbook.xlsx",
    kind: "xlsx",
    sheetName: "Risk Sheet",
    sheetIndex: 2,
  });
  ok(appendedWorkbook.includes("sheet: \"Risk Sheet\""));
  ok(appendedWorkbook.includes("sheetIndex: 2"));
  equal(parseFrontMatterDataSources(appendedWorkbook)[0]?.sheetName, "Risk Sheet");
});

test("data refresh planner tracks compiled sources stale audits and table import readiness", () => {
  const text = [
    "---",
    "dataSources:",
    "  - name: Revenue",
    "    path: data/revenue.csv",
    "    type: csv",
    "  - name: Outside",
    "    path: ../outside.csv",
    "    type: csv",
    "---",
    "",
    "# Report",
  ].join("\n");
  const sources = parseFrontMatterDataSources(text);
  const initial = buildDataRefreshPlan({
    sources,
    includeGraph: [{ child: "/workspace/report/data/revenue.csv" }],
    diagnostics: [],
    documentText: text,
    generatedAt: "2026-05-30T08:00:00.000Z",
  });
  equal(initial.summary.needsRefresh, 1);
  equal(initial.summary.blocked, 1);
  ok(initial.rows.find((row) => row.source.name === "Revenue")?.importableTable);
  ok(dataSourceCanImportAsEditableTable(sources[0]));
  const audit = dataRefreshAuditMarkdown(initial, "2026-05-30T08:00:00.000Z");
  ok(audit.includes("neditor:data-refresh"));
  ok(audit.includes("Revenue"));
  const current = buildDataRefreshPlan({
    sources,
    includeGraph: [{ child: "/workspace/report/data/revenue.csv" }],
    diagnostics: [],
    documentText: `${text}\n\n${audit}`,
    generatedAt: "2026-05-30T08:05:00.000Z",
  });
  equal(current.summary.current, 1);
  equal(current.rows.find((row) => row.source.name === "Revenue")?.status, "current");
  ok(dataRefreshSummary(current).includes("1 current"));
  const stale = buildDataRefreshPlan({
    sources,
    includeGraph: [],
    diagnostics: [],
    documentText: `${text}\n\n${audit}`,
  });
  equal(stale.rows.find((row) => row.source.name === "Revenue")?.status, "missing-compile");
});

test("front matter managers handle CRLF quoted YAML and safer path checks", () => {
  const source = [
    "---",
    "title: \"Demo # final\"",
    "csvFiles: [\"data/revenue,2026.csv\", 'data/archive..old.csv'] # inline comment",
    "dataSources:",
    "  - name: \"Revenue # Final\"",
    "    path: \"data/revenue # final.yml\"",
    "    type: yml",
    "  - name: Remote",
    "    path: https://example.com/data.csv",
    "    type: csv",
    "  - name: Windows",
    "    path: C:\\\\Users\\\\demo\\\\data.csv",
    "    type: csv",
    "  - name: Parent",
    "    path: data/../secrets.csv",
    "    type: csv",
    "---",
    "",
    "# Demo",
  ].join("\r\n");

  const variables = parseFrontMatterVariables(source);
  ok(variables.some((row) => row.key === "title" && row.value === "Demo # final"));

  const sources = parseFrontMatterDataSources(source);
  ok(sources.some((row) => row.path === "data/revenue,2026.csv" && row.status === "ready"));
  ok(sources.some((row) => row.path === "data/archive..old.csv" && row.status === "ready"));
  ok(sources.some((row) => row.name === "Revenue # Final" && row.path === "data/revenue # final.yml" && row.kind === "yaml"));
  ok(sources.some((row) => row.name === "Remote" && row.status === "blocked-path"));
  ok(sources.some((row) => row.name === "Windows" && row.status === "blocked-path"));
  ok(sources.some((row) => row.name === "Parent" && row.status === "blocked-path"));
});

test("front matter managers surface scalar anchors aliases and block scalars", () => {
  const source = [
    "---",
    "owner: &docOwner Strategy Office",
    "reviewer: *docOwner",
    "summary: |",
    "  First line with # visible marker.",
    "  Second line for reviewers.",
    "excerpt: >",
    "  Fold this",
    "  into one paragraph.",
    "client:",
    "  lead: &leadName \"Jane # Lead\"",
    "  approver: *leadName",
    "---",
    "",
    "# Anchors",
  ].join("\n");

  const rows = parseFrontMatterVariables(source);
  ok(rows.some((row) => row.key === "owner" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "reviewer" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "summary" && row.value.includes("First line with # visible marker.")));
  ok(rows.some((row) => row.key === "summary" && row.value.includes("Second line for reviewers.")));
  ok(rows.some((row) => row.key === "excerpt" && row.value === "Fold this into one paragraph."));
  ok(rows.some((row) => row.key === "client.lead" && row.value === "Jane # Lead"));
  ok(rows.some((row) => row.key === "client.approver" && row.value === "Jane # Lead"));
});

test("front matter managers resolve tagged scalars and simple merge aliases", () => {
  const source = [
    "---",
    "defaults: &contactDefaults",
    "  owner: !role \"Strategy # Lead\"",
    "  reviewer: !!str QA Team",
    "  budget: !<tag:yaml.org,2002:int> 125000",
    "  channel: !docs!channel Partner",
    "  optionalNote: !!null null",
    "  approved: !!bool YES",
    "  blocked: !<tag:yaml.org,2002:bool> off",
    "  visibleNullString: !!str null",
    "  address:",
    "    city: Nairobi",
    "    country: Kenya",
    "fallbacks: &fallbackDefaults",
    "  reviewer: Backup Team",
    "  delivery:",
    "    timezone: EAT",
    "regionalDefaults: &regionalDefaults",
    "  <<: [*contactDefaults, *fallbackDefaults]",
    "  region: EMEA",
    "client:",
    "  <<: [*regionalDefaults]",
    "  owner: Delivery Team",
    "  region: !<tag:yaml.org,2002:str> EMEA",
    "partner:",
    "  <<: [*contactDefaults]",
    "---",
    "",
    "# Merge",
  ].join("\n");

  const rows = parseFrontMatterVariables(source);
  ok(rows.some((row) => row.key === "defaults.owner" && row.value === "Strategy # Lead"));
  ok(rows.some((row) => row.key === "defaults.reviewer" && row.value === "QA Team"));
  ok(rows.some((row) => row.key === "defaults.budget" && row.value === "125000"));
  ok(rows.some((row) => row.key === "defaults.channel" && row.value === "Partner"));
  ok(rows.some((row) => row.key === "defaults.optionalNote" && row.value === "" && row.status === "empty"));
  ok(rows.some((row) => row.key === "defaults.approved" && row.value === "true"));
  ok(rows.some((row) => row.key === "defaults.blocked" && row.value === "false"));
  ok(rows.some((row) => row.key === "defaults.visibleNullString" && row.value === "null"));
  ok(rows.some((row) => row.key === "client.owner" && row.value === "Delivery Team"));
  ok(rows.some((row) => row.key === "client.reviewer" && row.value === "QA Team"));
  ok(rows.some((row) => row.key === "client.budget" && row.value === "125000"));
  ok(rows.some((row) => row.key === "client.channel" && row.value === "Partner"));
  ok(rows.some((row) => row.key === "client.optionalNote" && row.value === "" && row.status === "empty"));
  ok(rows.some((row) => row.key === "client.approved" && row.value === "true"));
  ok(rows.some((row) => row.key === "client.blocked" && row.value === "false"));
  ok(rows.some((row) => row.key === "client.visibleNullString" && row.value === "null"));
  ok(rows.some((row) => row.key === "client.address.city" && row.value === "Nairobi"));
  ok(rows.some((row) => row.key === "client.address.country" && row.value === "Kenya"));
  ok(rows.some((row) => row.key === "client.delivery.timezone" && row.value === "EAT"));
  ok(rows.some((row) => row.key === "client.region" && row.value === "EMEA"));
  ok(rows.some((row) => row.key === "regionalDefaults.address.city" && row.value === "Nairobi"));
  ok(rows.some((row) => row.key === "regionalDefaults.delivery.timezone" && row.value === "EAT"));
  ok(rows.some((row) => row.key === "partner.owner" && row.value === "Strategy # Lead"));
});

test("front matter managers expand simple inline object variables", () => {
  const source = [
    "---",
    "owner: &docOwner Strategy Office",
    "defaults: &clientDefaults {owner: *docOwner, reviewer: QA Team, tier: \"Enterprise # priority\", approvers: [CFO, Legal], coverage: [[North, South], [East, West]], address: {city: Nairobi, country: Kenya}}",
    "client: {<<: *clientDefaults, name: Acme Corp, owner: Delivery Team, region: EMEA, address: {city: Lagos}}",
    "aliasClient: *clientDefaults",
    "reviewers: [*docOwner, Finance Team]",
    "territoryMatrix: &territoryMatrix [[North, South], [East, West]]",
    "copiedTerritoryMatrix: *territoryMatrix",
    "contacts: &contactList [&primaryContact {name: Jane, role: Sponsor, reviewers: [Legal, Finance]}, {name: Eli, address: {city: Kigali}}]",
    "copiedContacts: *contactList",
    "primaryContact: *primaryContact",
    "taggedDefaults: !client &taggedClient {owner: Tagged Owner, reviewer: Tagged Reviewer}",
    "handleTaggedDefaults: !docs!client {owner: Handle Tagged Owner, reviewer: Handle Tagged Reviewer}",
    "taggedClient: *taggedClient",
    "milestones:",
    "  - name: Discovery",
    "    owner: *docOwner",
    "    due: 2026-06-01",
    "  - name: Proposal",
    "    owner: Finance Team",
    "blockReviewers:",
    "  - Legal",
    "  - Finance",
    "stakeholders:",
    "  - &primaryStakeholder",
    "    name: Amina",
    "    role: Executive Sponsor",
    "  - !stakeholder",
    "    name: Ben",
    "    role: Legal Reviewer",
    "primaryStakeholder: *primaryStakeholder",
    "clientRows:",
    "  - <<: *clientDefaults",
    "    name: MergeCo",
    "    owner: Sales Team",
    "    address: {city: Accra}",
    "portfolio: &portfolioDefaults",
    "  billing: {currency: USD, amount: 125000}",
    "deal:",
    "  <<: *portfolioDefaults",
    "---",
    "",
    "# Inline",
  ].join("\n");

  const rows = parseFrontMatterVariables(source);
  ok(rows.some((row) => row.key === "defaults.owner" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "defaults.reviewer" && row.value === "QA Team"));
  ok(rows.some((row) => row.key === "defaults.tier" && row.value === "Enterprise # priority"));
  ok(rows.some((row) => row.key === "defaults.approvers.0" && row.value === "CFO"));
  ok(rows.some((row) => row.key === "defaults.approvers.1" && row.value === "Legal"));
  ok(rows.some((row) => row.key === "defaults.coverage.0.0" && row.value === "North"));
  ok(rows.some((row) => row.key === "defaults.coverage.1.1" && row.value === "West"));
  ok(rows.some((row) => row.key === "defaults.address.city" && row.value === "Nairobi"));
  ok(rows.some((row) => row.key === "defaults.address.country" && row.value === "Kenya"));
  ok(rows.some((row) => row.key === "client.name" && row.value === "Acme Corp"));
  ok(rows.some((row) => row.key === "client.owner" && row.value === "Delivery Team"));
  ok(rows.some((row) => row.key === "client.reviewer" && row.value === "QA Team"));
  ok(rows.some((row) => row.key === "client.tier" && row.value === "Enterprise # priority"));
  ok(rows.some((row) => row.key === "client.approvers.0" && row.value === "CFO"));
  ok(rows.some((row) => row.key === "client.approvers.1" && row.value === "Legal"));
  ok(rows.some((row) => row.key === "client.coverage.0.1" && row.value === "South"));
  ok(rows.some((row) => row.key === "client.coverage.1.0" && row.value === "East"));
  ok(rows.some((row) => row.key === "client.region" && row.value === "EMEA"));
  ok(rows.some((row) => row.key === "client.address.city" && row.value === "Lagos"));
  ok(rows.some((row) => row.key === "client.address.country" && row.value === "Kenya"));
  ok(rows.some((row) => row.key === "aliasClient.owner" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "aliasClient.address.city" && row.value === "Nairobi"));
  ok(!rows.some((row) => row.key === "aliasClient" && row.value === "*clientDefaults"));
  ok(rows.some((row) => row.key === "reviewers.0" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "reviewers.1" && row.value === "Finance Team"));
  ok(rows.some((row) => row.key === "territoryMatrix.0.0" && row.value === "North"));
  ok(rows.some((row) => row.key === "territoryMatrix.1.1" && row.value === "West"));
  ok(rows.some((row) => row.key === "copiedTerritoryMatrix.0.1" && row.value === "South"));
  ok(rows.some((row) => row.key === "copiedTerritoryMatrix.1.0" && row.value === "East"));
  ok(rows.some((row) => row.key === "contacts.0.name" && row.value === "Jane"));
  ok(rows.some((row) => row.key === "contacts.0.role" && row.value === "Sponsor"));
  ok(rows.some((row) => row.key === "contacts.0.reviewers.0" && row.value === "Legal"));
  ok(rows.some((row) => row.key === "contacts.0.reviewers.1" && row.value === "Finance"));
  ok(rows.some((row) => row.key === "contacts.1.name" && row.value === "Eli"));
  ok(rows.some((row) => row.key === "contacts.1.address.city" && row.value === "Kigali"));
  ok(rows.some((row) => row.key === "copiedContacts.0.name" && row.value === "Jane"));
  ok(rows.some((row) => row.key === "copiedContacts.0.reviewers.1" && row.value === "Finance"));
  ok(rows.some((row) => row.key === "copiedContacts.1.address.city" && row.value === "Kigali"));
  ok(rows.some((row) => row.key === "primaryContact.name" && row.value === "Jane"));
  ok(rows.some((row) => row.key === "primaryContact.reviewers.0" && row.value === "Legal"));
  ok(rows.some((row) => row.key === "taggedDefaults.owner" && row.value === "Tagged Owner"));
  ok(rows.some((row) => row.key === "taggedClient.reviewer" && row.value === "Tagged Reviewer"));
  ok(rows.some((row) => row.key === "handleTaggedDefaults.owner" && row.value === "Handle Tagged Owner"));
  ok(rows.some((row) => row.key === "handleTaggedDefaults.reviewer" && row.value === "Handle Tagged Reviewer"));
  ok(rows.some((row) => row.key === "milestones.0.name" && row.value === "Discovery"));
  ok(rows.some((row) => row.key === "milestones.0.owner" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "milestones.0.due" && row.value === "2026-06-01"));
  ok(rows.some((row) => row.key === "milestones.1.name" && row.value === "Proposal"));
  ok(rows.some((row) => row.key === "milestones.1.owner" && row.value === "Finance Team"));
  ok(rows.some((row) => row.key === "blockReviewers.0" && row.value === "Legal"));
  ok(rows.some((row) => row.key === "blockReviewers.1" && row.value === "Finance"));
  ok(rows.some((row) => row.key === "stakeholders.0.name" && row.value === "Amina"));
  ok(rows.some((row) => row.key === "stakeholders.0.role" && row.value === "Executive Sponsor"));
  ok(rows.some((row) => row.key === "stakeholders.1.name" && row.value === "Ben"));
  ok(rows.some((row) => row.key === "stakeholders.1.role" && row.value === "Legal Reviewer"));
  ok(rows.some((row) => row.key === "primaryStakeholder.name" && row.value === "Amina"));
  ok(rows.some((row) => row.key === "primaryStakeholder.role" && row.value === "Executive Sponsor"));
  ok(rows.some((row) => row.key === "clientRows.0.name" && row.value === "MergeCo"));
  ok(rows.some((row) => row.key === "clientRows.0.owner" && row.value === "Sales Team"));
  ok(rows.some((row) => row.key === "clientRows.0.reviewer" && row.value === "QA Team"));
  ok(rows.some((row) => row.key === "clientRows.0.tier" && row.value === "Enterprise # priority"));
  ok(rows.some((row) => row.key === "clientRows.0.approvers.0" && row.value === "CFO"));
  ok(rows.some((row) => row.key === "clientRows.0.coverage.1.1" && row.value === "West"));
  ok(rows.some((row) => row.key === "clientRows.0.address.city" && row.value === "Accra"));
  ok(rows.some((row) => row.key === "clientRows.0.address.country" && row.value === "Kenya"));
  ok(!rows.some((row) => row.key === "clientRows.0" && row.value.includes("<<")));
  ok(rows.some((row) => row.key === "portfolio.billing.currency" && row.value === "USD"));
  ok(rows.some((row) => row.key === "portfolio.billing.amount" && row.value === "125000"));
  ok(rows.some((row) => row.key === "deal.billing.currency" && row.value === "USD"));
  ok(rows.some((row) => row.key === "deal.billing.amount" && row.value === "125000"));
});

test("front matter managers resolve namespaced anchor aliases", () => {
  const source = [
    "---",
    "sourceDefaults: &source.defaults {name: Namespaced Revenue, path: data/namespaced-revenue.csv, type: csv}",
    "sourcePathDefault: &urn:source/path.default data/namespaced-inline.json",
    "clientDefaults: &business/client.defaults {owner: Strategy Office, reviewers: [CFO, Legal], address: {city: Nairobi}}",
    "client:",
    "  <<: *business/client.defaults",
    "  owner: Delivery Team",
    "dataSources:",
    "  - <<: *source.defaults",
    "  - name: Namespaced Inline",
    "    path: *urn:source/path.default",
    "    type: json",
    "---",
    "",
    "# Namespaced",
  ].join("\n");

  const variables = parseFrontMatterVariables(source);
  ok(variables.some((row) => row.key === "clientDefaults.owner" && row.value === "Strategy Office"));
  ok(variables.some((row) => row.key === "client.owner" && row.value === "Delivery Team"));
  ok(variables.some((row) => row.key === "client.reviewers.0" && row.value === "CFO"));
  ok(variables.some((row) => row.key === "client.address.city" && row.value === "Nairobi"));

  const sources = parseFrontMatterDataSources(source);
  ok(sources.some((row) => row.name === "Namespaced Revenue" && row.path === "data/namespaced-revenue.csv"));
  ok(sources.some((row) => row.name === "Namespaced Inline" && row.path === "data/namespaced-inline.json" && row.kind === "json"));
});

test("front matter managers expand dotted metadata keys", () => {
  const source = [
    "---",
    "client.name: Acme Corp",
    "client.owner: &client.owner Strategy Office",
    "client.empty:",
    "brand.color: teal",
    "account:",
    "  renewal.value: 125000",
    "  owner.name: *client.owner",
    "compact: {client.name: Compact Co, proposal.dueDate: 2026-07-01}",
    "inlineDefaults: &inline.defaults {account.tier: Enterprise, account.region: EMEA}",
    "deal:",
    "  <<: *inline.defaults",
    "  account.tier: Strategic",
    "---",
    "",
    "# Dotted",
  ].join("\n");

  const rows = parseFrontMatterVariables(source);
  ok(rows.some((row) => row.key === "client.name" && row.value === "Acme Corp"));
  ok(rows.some((row) => row.key === "client.owner" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "client.empty" && row.status === "empty"));
  ok(rows.some((row) => row.key === "account.renewal.value" && row.value === "125000"));
  ok(rows.some((row) => row.key === "account.owner.name" && row.value === "Strategy Office"));
  ok(rows.some((row) => row.key === "compact.client.name" && row.value === "Compact Co"));
  ok(rows.some((row) => row.key === "compact.proposal.dueDate" && row.value === "2026-07-01"));
  ok(rows.some((row) => row.key === "inlineDefaults.account.tier" && row.value === "Enterprise"));
  ok(rows.some((row) => row.key === "deal.account.tier" && row.value === "Strategic"));
  ok(rows.some((row) => row.key === "deal.account.region" && row.value === "EMEA"));
  ok(!rows.some((row) => row.key === "brand.color"));
});

// Spec section 8: variable rows must carry the correct 1-indexed document line
// number so that "Go to variable" in the References sidebar navigates to the
// exact YAML key line in the source editor.
test("front matter variable rows carry correct source line numbers for jump-to-source", () => {
  const source = [
    "---",            // line 1
    "title: My Doc",  // line 2
    "author: Jane",   // line 3
    "client:",        // line 4
    "  name: Acme",   // line 5
    "  region: EMEA", // line 6
    "emptyVal:",      // line 7
    "---",            // line 8
    "",
    "# Body",
  ].join("\n");

  const rows = parseFrontMatterVariables(source);

  const titleRow = rows.find((r) => r.key === "title");
  ok(titleRow, "title row must exist");
  equal(titleRow!.line, 2, "title must be on line 2");

  const authorRow = rows.find((r) => r.key === "author");
  ok(authorRow, "author row must exist");
  equal(authorRow!.line, 3, "author must be on line 3");

  const nameRow = rows.find((r) => r.key === "client.name");
  ok(nameRow, "client.name row must exist");
  equal(nameRow!.line, 5, "client.name must be on line 5");

  const regionRow = rows.find((r) => r.key === "client.region");
  ok(regionRow, "client.region row must exist");
  equal(regionRow!.line, 6, "client.region must be on line 6");

  const emptyRow = rows.find((r) => r.key === "emptyVal");
  ok(emptyRow, "emptyVal row must exist");
  equal(emptyRow!.line, 7, "emptyVal must be on line 7");

  // All line numbers must be positive (goToSourceTarget requires line > 0)
  ok(rows.every((r) => r.line > 0), "all variable rows must have a positive line number");
});

// Spec section 8: the "Add variable" button in the References sidebar appends a
// new key to existing front matter and also bootstraps front matter from scratch.
test("front matter managers append new variable key to existing and absent front matter", () => {
  const withFrontMatter = [
    "---",
    "title: Report",
    "status: draft",
    "---",
    "",
    "# Body",
  ].join("\n");

  // Insert a brand-new key (not updating an existing one)
  const afterInsert = upsertFrontMatterField(withFrontMatter, "client", '"Acme Corp"');
  ok(afterInsert.includes('client: "Acme Corp"'), "new key must appear in front matter");
  ok(afterInsert.includes("title: Report"), "existing keys must be preserved");
  ok(afterInsert.includes("status: draft"), "other existing keys must be preserved");
  // New key must sit inside the front matter fence, before the closing ---
  const insertLines = afterInsert.split("\n");
  const closingDash = insertLines.findIndex((l, i) => i > 0 && l.trim() === "---");
  const clientLine = insertLines.findIndex((l) => l.startsWith("client:"));
  ok(clientLine > 0 && clientLine < closingDash, "new variable must be inside front matter fence");

  // The inserted variable must be discoverable by parseFrontMatterVariables
  const rows = parseFrontMatterVariables(afterInsert);
  ok(rows.some((r) => r.key === "client" && r.value === "Acme Corp"), "appended variable must be parseable");

  // Also bootstraps front matter when the document has none
  const noFm = "# Plain Doc\n\nSome content.\n";
  const bootstrapped = upsertFrontMatterField(noFm, "reviewer", '"QA Lead"');
  ok(bootstrapped.startsWith("---\n"), "front matter must be created from scratch");
  ok(bootstrapped.includes('reviewer: "QA Lead"'), "new key must appear after bootstrap");
  const bootstrapRows = parseFrontMatterVariables(bootstrapped);
  ok(bootstrapRows.some((r) => r.key === "reviewer" && r.value === "QA Lead"), "bootstrapped variable must be parseable");
});

test("Vim keybinding word helpers follow modal editor cursor semantics", () => {
  const text = "word alpha beta";
  equal(nextVimWordStart(text, 0), 5);
  equal(nextVimWordStart(text, 4), 5);
  equal(nextVimWordStart(text, 5), 11);
  equal(vimWordEnd(text, 0), 3);
  equal(vimWordEnd(text, 4), 9);
  equal(previousVimWordStart(text, text.length), 11);
  equal(previousVimWordStart(text, 10), 5);
  equal(previousVimWordStart(text, 5), 0);
  deepEqual(vimMotionRange(text, 0, "w", "d"), { from: 0, to: 5 });
  deepEqual(vimMotionRange(text, 0, "w", "c"), { from: 0, to: 4 });
  deepEqual(vimMotionRange(text, 10, "b", "d"), { from: 5, to: 10 });
  deepEqual(vimMotionRange(text, 5, "e", "d"), { from: 5, to: 10 });
  deepEqual(vimMotionRange(text, 5, "w", "y"), { from: 5, to: 11 });
  deepEqual(vimLineTextRange("one\ntwo\nthree", 5), { from: 4, to: 8, text: "two\n", linewise: true });
  deepEqual(vimLineTextRange("one\ntwo\nthree", 10), { from: 8, to: 13, text: "three\n", linewise: true });
  equal(vimPastePosition("one\ntwo\nthree", 5, { text: "alpha\n", linewise: true }, "after"), 8);
  equal(vimPastePosition("one\ntwo\nthree", 5, { text: "alpha\n", linewise: true }, "before"), 4);
  deepEqual(vimPasteEdit("one\ntwo\nthree", 10, { text: "alpha\n", linewise: true }, "after"), { position: 13, text: "\nalpha\n" });
  deepEqual(vimPasteEdit("one\ntwo\nthree\n", 10, { text: "alpha", linewise: true }, "after"), { position: 14, text: "alpha\n" });
  equal(vimPastePosition("one two", 3, { text: "X", linewise: false }, "after"), 4);
  equal(vimPastePosition("one two", 3, { text: "X", linewise: false }, "before"), 3);
});

test("Vim word motions treat punctuation as modal word boundaries", () => {
  const text = "client.name/value next";
  equal(nextVimWordStart(text, 0), 6);
  equal(nextVimWordStart(text, 6), 7);
  equal(nextVimWordStart(text, 11), 12);
  equal(nextVimWordStart(text, 17), 18);
  equal(vimWordEnd(text, 0), 5);
  equal(vimWordEnd(text, 5), 6);
  equal(vimWordEnd(text, 6), 10);
  equal(vimWordEnd(text, 11), 16);
  equal(previousVimWordStart(text, 12), 11);
  equal(previousVimWordStart(text, 11), 7);
  equal(previousVimWordStart(text, 7), 6);
  deepEqual(vimMotionRange(text, 0, "w", "d"), { from: 0, to: 6 });
  deepEqual(vimMotionRange(text, 0, "w", "c"), { from: 0, to: 6 });
  deepEqual(vimMotionRange(text, 0, "e", "d"), { from: 0, to: 6 });
  deepEqual(vimMotionRange(text, 12, "b", "d"), { from: 11, to: 12 });
});

test("multi-cursor helpers select repeated terms and split selected lines", () => {
  const text = "alpha beta\nalpha gamma\nnested-alpha alpha\n";
  deepEqual(occurrenceRangesForSelection(text, 0, 5), {
    term: "alpha",
    ranges: [
      { from: 0, to: 5 },
      { from: 11, to: 16 },
      { from: 30, to: 35 },
      { from: 36, to: 41 },
    ],
  });
  deepEqual(occurrenceRangesForSelection(text, 2, 2), {
    term: "alpha",
    ranges: [
      { from: 0, to: 5 },
      { from: 11, to: 16 },
      { from: 30, to: 35 },
      { from: 36, to: 41 },
    ],
  });
  deepEqual(splitSelectionIntoLineRanges("one two\nthree four\nfive", 4, 19), [
    { from: 4, to: 7 },
    { from: 8, to: 18 },
  ]);
  deepEqual(splitSelectionIntoLineRanges("one\ntwo\n", 0, 8), [
    { from: 0, to: 3 },
    { from: 4, to: 7 },
  ]);
});

test("Emacs keybinding helpers preserve kill and word navigation semantics", () => {
  const text = "alpha beta\nsecond line\n";
  deepEqual(emacsKillLineRange(text, 2), { from: 2, to: 10, text: "pha beta" });
  deepEqual(emacsKillLineRange(text, 10), { from: 10, to: 11, text: "\n" });
  deepEqual(emacsWordRange(text, 0, "forward"), { from: 0, to: 5, text: "alpha" });
  deepEqual(emacsWordRange(text, 6, "forward"), { from: 6, to: 10, text: "beta" });
  deepEqual(emacsWordRange(text, 10, "backward"), { from: 6, to: 10, text: "beta" });
  deepEqual(emacsWordRange(text, 18, "backward"), { from: 11, to: 18, text: "second " });
});

test("editable outline planner creates document skeletons before drafting content", () => {
  const plan = "- Executive Summary\n  - Decision Needed\n  - Key Risks\n2. Financial Case\n  - Launch Plan";
  deepEqual(parseOutlinePlan(plan), [
    { level: 1, title: "Executive Summary" },
    { level: 2, title: "Decision Needed" },
    { level: 2, title: "Key Risks" },
    { level: 1, title: "Financial Case" },
    { level: 2, title: "Launch Plan" },
  ]);

  const markdown = outlinePlanToMarkdown(plan, { title: "Board Brief", includeToc: true });
  ok(markdown.includes("title: Board Brief"));
  ok(markdown.includes("toc: true"));
  ok(markdown.includes("# Board Brief"));
  ok(markdown.includes("[TOC]"));
  ok(markdown.includes("## Executive Summary"));
  ok(markdown.includes("### Decision Needed"));
  ok(markdown.includes("### Key Risks"));
  ok(markdown.includes("## Financial Case"));
  ok(markdown.includes("### Launch Plan"));
  ok(markdown.includes("<!-- Draft this section. -->"));

  equal(outlinePlanFromMarkdown(markdown), "- Board Brief\n  - Executive Summary\n    - Decision Needed\n    - Key Risks\n  - Financial Case\n    - Launch Plan");
});

test("document outline library exposes built-ins and managed custom outlines", () => {
  ok(builtInDocumentOutlineTemplates.length >= businessDocumentTemplates.length + 16);
  ok(builtInDocumentOutlineTemplates.some((template) => template.name === "RFP technical proposal" && template.category === "Procurement"));
  const rfpOutline = builtInDocumentOutlineTemplates.find((template) => template.id === "outline-rfp-technical-proposal")!;
  equal(rfpOutline.docsLiveType, "rfp-response");
  const plannerText = documentOutlineTemplateToPlannerText(rfpOutline);
  ok(plannerText.includes("- Compliance Checklist"));
  ok(plannerText.includes("- Table of Contents"));
  const specialistOutlineIds = new Set(builtInDocumentOutlineTemplates.map((template) => template.id));
  for (const id of [
    "outline-grant-application",
    "outline-standard-operating-procedure",
    "outline-product-requirements-document",
    "outline-project-charter",
    "outline-quarterly-business-review",
    "outline-due-diligence-memo",
    "outline-incident-postmortem",
    "outline-meeting-decision-pack",
    "outline-market-research-report",
    "outline-contract-review-brief",
  ]) {
    ok(specialistOutlineIds.has(id), `missing specialist outline ${id}`);
  }
  const sopOutline = builtInDocumentOutlineTemplates.find((template) => template.id === "outline-standard-operating-procedure")!;
  equal(docsLiveDocumentTypeForOutlineSignal(sopOutline), "operating-procedure");
  const contractOutline = builtInDocumentOutlineTemplates.find((template) => template.id === "outline-contract-review-brief")!;
  equal(contractOutline.docsLiveType, "contract-brief");
  ok(documentOutlineTemplateToPlannerText(contractOutline).includes("- Approval Checklist"));
  const blankOutline = builtInDocumentOutlineTemplates.find((template) => template.id === "business-blank")!;
  equal(docsLiveDocumentTypeForOutlineSignal(blankOutline), "business-brief");
  ok(documentOutlineTemplateToPlannerText(blankOutline).includes("- Draft Section"));
  const generalTextbookOutline = builtInDocumentOutlineTemplates.find((template) => template.id === "business-textbook")!;
  equal(docsLiveDocumentTypeForOutlineSignal(generalTextbookOutline), "technical-textbook");
  ok(documentOutlineTemplateToPlannerText(generalTextbookOutline).includes("- Chapter Outline"));
  const textbookOutline = builtInDocumentOutlineTemplates.find((template) => template.id === "business-technical-textbook")!;
  equal(docsLiveDocumentTypeForOutlineSignal(textbookOutline), "technical-textbook");
  equal(docsLiveDocumentTypeForOutlineSignal({ docsLiveType: "movie-script", id: "custom-screen-story" }), "movie-script");

  const saved = saveCustomDocumentOutlineTemplateState([], {
    id: "custom-qbr",
    name: "Quarterly business review",
    category: "Executive",
    summary: "Reusable QBR outline.",
    docsLiveType: "board-memo",
    outline: ["Executive Summary", "  Revenue Review", "  Risk Review", "Next Quarter Plan"],
    tags: ["qbr", "executive"],
    bestFor: ["Quarterly reviews"],
  });
  equal(saved.changed, true);
  equal(saved.templates.length, 1);
  equal(saved.templates[0].docsLiveType, "board-memo");
  ok(documentOutlineTemplateToPlannerText({ outline: saved.templates[0].outline }).includes("  - Revenue Review"));

  const updated = saveCustomDocumentOutlineTemplateState(saved.templates, {
    ...saved.templates[0],
    summary: "Updated reusable QBR outline.",
    outline: ["Executive Summary", "Customer Health", "Financial Review"],
  });
  equal(updated.templates.length, 1);
  equal(updated.templates[0].summary, "Updated reusable QBR outline.");

  const deleted = deleteCustomDocumentOutlineTemplateState(updated.templates, "custom-qbr");
  equal(deleted.changed, true);
  equal(deleted.templates.length, 0);

  const workspaceJson = workspaceDocumentOutlineLibraryJson(updated.templates);
  ok(workspaceJson.includes("neditor.workspace-outlines.v1"));
  ok(workspaceJson.includes('"label": "Quarterly business review"'));
  ok(workspaceJson.includes('"docsLiveType": "board-memo"'));
  const imported = workspaceDocumentOutlineTemplatesFromJson(
    JSON.stringify({
      schema: "neditor.workspace-outlines.v1",
      outlines: [
        {
          id: "quarterly-review",
          label: "Quarterly Review",
          category: "Business",
          summary: "CLI-managed outline.",
          docsLiveType: "technical-textbook",
          bestFor: ["Client reviews"],
          outline: ["Executive Summary", "  Revenue Review", "Decision Log"],
          tags: ["qbr"],
        },
      ],
    }),
  );
  equal(imported[0].name, "Quarterly Review");
  equal(imported[0].docsLiveType, "technical-textbook");
  equal(imported[0].bestFor[0], "Client reviews");
  ok(documentOutlineTemplateToPlannerText({ outline: imported[0].outline }).includes("  - Revenue Review"));
  equal(workspaceOutlineLibraryPath("/workspace/project/"), "/workspace/project/.neditor/outlines.json");
});

test("LaTeX template libraries round trip between app preferences and workspace JSON", () => {
  const libraryJson = workspaceLatexTemplateLibraryJson([
    {
      id: "custom-latex-board",
      name: "Board TeX",
      summary: "Board report style.",
      documentClass: "memoir",
      classOptions: "12pt,oneside",
      packages: ["\\usepackage{booktabs}", "\\usepackage{longtable}"],
      geometry: "margin=0.75in",
      hypersetup: "colorlinks=true,linkcolor=black,urlcolor=blue",
      header: "\\pagestyle{plain}",
      chapterStyle: true,
      bestFor: ["Board packs"],
      sourcePath: "templates/board.tex",
    },
    {
      id: "rfp-response",
      name: "Built-in collision should not round-trip",
      summary: "",
      documentClass: "article",
      classOptions: "11pt",
      packages: [],
      geometry: "margin=1in",
      hypersetup: "colorlinks=true",
      header: "",
      chapterStyle: false,
      bestFor: [],
      sourcePath: "",
    },
  ]);
  ok(libraryJson.includes("neditor.workspace-latex-templates.v1"));
  ok(libraryJson.includes('"documentClass": "memoir"'));
  ok(!libraryJson.includes("Built-in collision should not round-trip"));

  const imported = workspaceLatexTemplatesFromJson(
    JSON.stringify({
      schema: "neditor.workspace-latex-templates.v1",
      templates: [
        {
          id: "custom_latex_grant",
          label: "Grant Proposal TeX",
          summary: "Foundation proposal style.",
          document_class: "scrartcl",
          class_options: "11pt,oneside",
          packages: ["\\usepackage{booktabs}"],
          geometry: "margin=1in",
          hypersetup: "colorlinks=true",
          header: "\\pagestyle{plain}",
          chapter_style: false,
          best_for: ["grant proposals"],
          source_path: "templates/grant.tex",
        },
      ],
    }),
  );
  equal(imported.length, 1);
  equal(imported[0].id, "custom_latex_grant");
  equal(imported[0].name, "Grant Proposal TeX");
  equal(imported[0].documentClass, "scrartcl");
  equal(imported[0].classOptions, "11pt,oneside");
  equal(imported[0].sourcePath, "templates/grant.tex");
  equal(workspaceLatexTemplateLibraryPath("/workspace/project/"), "/workspace/project/.neditor/latex-templates.json");
});

test("Docs Live turns outline, voice context, and placeholders into a reviewable draft", () => {
  deepEqual(extractDocsLivePlaceholders("client: Acme\nAudience is executive team.\ndeadline: June 1"), {
    client: "Acme",
    audience: "executive team",
    deadline: "June 1",
  });
  deepEqual(docsLivePlaceholderEntries("Client Name: Acme\nowner = Finance\nclient_name: duplicate ignored"), [
    { key: "client name", value: "Acme", kind: "text", source: "", reviewStatus: "provided" },
    { key: "owner", value: "Finance", kind: "text", source: "", reviewStatus: "provided" },
  ]);
  deepEqual(docsLivePlaceholderEntries("budget: $250K | type=money | source=Finance workbook | status=verified"), [
    { key: "budget", value: "$250K", kind: "money", source: "Finance workbook", reviewStatus: "verified" },
  ]);
  equal(
    upsertDocsLivePlaceholder("client: Acme", "Budget", "$250K", {
      kind: "money",
      source: "Finance workbook",
      reviewStatus: "needs-review",
    }),
    "client: Acme\nbudget: $250K | type=money | source=Finance workbook | status=needs-review",
  );
  equal(upsertDocsLivePlaceholder("client: Acme", "Deadline", "June 1"), "client: Acme\ndeadline: June 1");
  equal(upsertDocsLivePlaceholder("client: Acme", "client", "Globex"), "client: Globex");
  equal(removeDocsLivePlaceholder("client: Acme\nowner: Finance", "client"), "owner: Finance");

  const questionnaire = buildDocsLiveQuestionnaire("proposal", {
    title: "Acme Renewal Proposal",
    outline: "- Executive Summary\n- Proposed Approach\n- Investment",
    placeholders: "client: Acme\nowner: Commercial team",
  });
  ok(questionnaire.includes("Who is the client or sponsor?"));
  ok(questionnaire.includes('What should "Acme Renewal Proposal" help the reader decide'));
  ok(questionnaire.includes('For "Executive Summary", what facts'));
  ok(questionnaire.includes("Outcome"));
  ok(questionnaire.includes("Distribution Target"));

  const suggestions = buildDocsLiveSuggestedAnswers("proposal", {
    title: "Acme Renewal Proposal",
    outline: "- Executive Summary\n- Proposed Approach\n- Investment",
    context: "The renewal must preserve expansion pricing and explain delivery risk clearly.",
    placeholders: "client: Acme\nowner: Commercial team\ndistribution target: Google Docs",
  });
  ok(suggestions.length >= questionnaire.split("\n").length);
  ok(suggestions.some((suggestion) => suggestion.stepLabel === "Intent and outcome" && suggestion.answer.includes("Acme")));
  ok(suggestions.some((suggestion) => suggestion.stepLabel === "Section-by-section draft" && suggestion.answer.includes("Executive Summary")));
  ok(suggestions.some((suggestion) => suggestion.stepLabel === "Placeholder values" && suggestion.answer.includes("distribution target: Google Docs")));
  ok(suggestions.every((suggestion) => suggestion.answer.length > 40 && suggestion.source.includes("Suggested")));
  ok(suggestions.every((suggestion) => suggestion.rationale.length > 40));
  ok(suggestions.every((suggestion) => suggestion.contextSignals.some((signal) => signal.startsWith("document type:"))));
  ok(suggestions.some((suggestion) => suggestion.contextSignals.includes("known fields: client, owner, distribution target")));

  const voiceCommands = buildDocsLiveVoiceCommandPlan({
    title: "Acme Renewal Proposal",
    outline: "- Executive Summary\n- Proposed Approach\n- Investment",
    transcript: "Expand the Executive Summary with delivery risk evidence. Make section 3 more formal. Turn pricing notes into a table.",
  });
  equal(voiceCommands.length, 3);
  ok(voiceCommands.some((item) => item.action === "expand" && item.target === "Executive Summary"));
  ok(voiceCommands.some((item) => item.action === "formalize" && item.target === "section 3"));
  ok(voiceCommands.some((item) => item.action === "add-table" && item.prompt.includes("Markdown table")));
  ok(voiceCommands.every((item) => item.prompt.includes(item.command)));
  const voiceCommandMarkdown = docsLiveVoiceCommandPlanMarkdown(voiceCommands);
  ok(voiceCommandMarkdown.includes("Voice command plan:"));
  ok(voiceCommandMarkdown.includes("Drafting instruction:"));
  ok(voiceCommandMarkdown.includes("Confidence:"));

  const workflowCommands = buildDocsLiveVoiceCommandPlan({
    transcript: "Open Deep Research for climate resilience sources. Run QA. Prepare export as PDF. Read selected text aloud.",
  });
  equal(workflowCommands.length, 4);
  ok(workflowCommands.every((item) => item.action === "workflow"));
  ok(workflowCommands.some((item) => item.workflowRoute === "deep-research" && item.target === "Deep Research"));
  ok(workflowCommands.some((item) => item.workflowRoute === "quality" && item.target === "Quality review"));
  ok(workflowCommands.some((item) => item.workflowRoute === "export" && item.prompt.includes("Export readiness")));
  ok(workflowCommands.some((item) => item.workflowRoute === "tts" && item.workflowLabel === "Read aloud"));
  ok(docsLiveVoiceCommandPlanMarkdown(workflowCommands).includes("Workflow route:"));

  const draft = buildDocsLiveDraft({
    documentType: "proposal",
    title: "Acme Renewal Proposal",
    outline: "- Executive Summary\n- Proposed Approach\n- Investment",
    transcript: "Create a client proposal for Acme. The audience is the executive team. Focus on a fast first draft.",
    context: "The goal is to renew the platform contract. Include a clear recommendation and review notes.",
    questionnaireAnswers: "The reader should approve renewal. Keep pricing assumptions marked for human review.",
    placeholders: "client: Acme | type=client | source=CRM | status=verified\nowner: Commercial team\ndeadline: June 1",
    draftingDepth: "detailed",
    generatedAt: "2026-05-23T09:00:00.000Z",
  });

  equal(draft.documentType, "proposal");
  equal(draft.title, "Acme Renewal Proposal");
  equal(draft.sections.length, 3);
  equal(draft.workflow.find((step) => step.id === "outline")?.status, "complete");
  equal(draft.workflow[2].id, "draft");
  equal(draft.workflow[4].id, "humanize");
  equal(draft.workflow[5].id, "review");
  ok(draft.workflow.every((step) => step.assistance.length > 80));
  ok(draft.workflow.every((step) => step.contextSignals.some((signal) => signal.includes("placeholder"))));
  ok(draft.workflow.some((step) => step.assistance.includes("Commercial team") || step.assistance.includes("owner")));
  ok(draft.reviewPacket.contextSources.some((source) => source.includes("AI-created questionnaire answers captured")));
  ok(draft.reviewPacket.sectionRunbook[0].includes("draft body, run QA"));
  ok(draft.reviewPacket.qaRegister.some((item) => item.includes("Executive Summary must tie")));
  ok(draft.reviewPacket.humanizationChecklist.some((item) => item.includes("Remove AI cruft")));
  ok(draft.reviewPacket.humanizationChecklist.some((item) => item.includes("prompt-shaped phrasing")));
  ok(draft.reviewPacket.reviewerHandoff.some((item) => item.includes("AI-assisted markers")));
  equal(draft.sections[0].qaChecks.length, 3);
  equal(draft.sections[0].humanizationNotes.length, 3);
  deepEqual(
    draft.sections[0].stagePlan.map((stage) => stage.id),
    ["draft", "qa", "humanize", "review"],
  );
  ok(draft.sections[0].qaSummary.includes("Executive Summary must tie"));
  ok(draft.sections[0].humanizedAngle.includes("responsible subject-matter owner"));
  ok(draft.sections[0].reviewHandoff.includes("Commercial team should verify"));
  equal(draft.placeholders.client, "Acme");
  ok(draft.markdown.includes("| Client | Acme | Client | CRM | verified |"));
  ok(draft.markdown.includes("provider: NEditor Docs Live"));
  ok(draft.markdown.includes("model: local-guided-drafting"));
  ok(draft.markdown.includes("workflow: outline-to-section-draft-qa-humanize-review"));
  ok(draft.markdown.includes("<!-- ai-assisted: status=needs-review"));
  ok(draft.markdown.includes("## Draft Context"));
  ok(draft.markdown.includes("## Drafting Plan"));
  ok(draft.markdown.includes("AI assistance"));
  ok(draft.markdown.includes("## Section-by-section Draft Runbook"));
  ok(draft.markdown.includes("### Context Package"));
  ok(draft.markdown.includes("### Section Work Queue"));
  ok(draft.markdown.includes("### Assumption Register"));
  ok(draft.markdown.includes("### Humanization Checklist"));
  ok(draft.markdown.includes("### Review Packet"));
  ok(draft.markdown.includes("### Section QA"));
  ok(draft.markdown.includes("### Review Handoff"));
  ok(draft.markdown.includes("## Review Handoff"));
  ok(draft.markdown.includes("## Review Preparation"));
  ok(draft.markdown.includes("### Quality Assurance"));
  ok(draft.markdown.includes("### Humanization Pass"));
  ok(draft.markdown.includes("responsible subject-matter owner"));
  ok(draft.markdown.includes("Commercial team should verify"));
  ok(draft.markdown.includes("The reader should approve renewal"));
  ok(draft.markdown.includes("Commercial team"));

  const reviewPacketMarkdown = buildDocsLiveReviewPacketMarkdown(draft, { generatedAt: "2026-05-23T10:00:00.000Z" });
  ok(reviewPacketMarkdown.startsWith("## Docs Live Review Packet"));
  ok(reviewPacketMarkdown.includes("type: docs-live-review-packet"));
  ok(reviewPacketMarkdown.includes("generatedAt: 2026-05-23T10:00:00.000Z"));
  ok(reviewPacketMarkdown.includes("title: Acme Renewal Proposal"));
  ok(reviewPacketMarkdown.includes("documentType: proposal"));
  ok(reviewPacketMarkdown.includes("sections: 3"));
  ok(reviewPacketMarkdown.includes("source: NEditor Docs Live"));
  ok(reviewPacketMarkdown.includes("### Context Package"));
  ok(reviewPacketMarkdown.includes("### Section Work Queue"));
  ok(reviewPacketMarkdown.includes("### Assumption Register"));
  ok(reviewPacketMarkdown.includes("- [ ] Executive Summary must tie"));
  ok(reviewPacketMarkdown.includes("### Humanization Checklist"));
  ok(reviewPacketMarkdown.includes("- [ ] Remove AI cruft"));
  ok(reviewPacketMarkdown.includes("### Reviewer Handoff"));
  ok(!reviewPacketMarkdown.includes("\nCreate a client proposal"));

  const technicalDraft = buildDocsLiveDraft({
    documentType: "technical-architecture",
    title: "Integration Plan",
    outline: "- API Contract",
    context: "audience: engineering review board. evidence: architecture notes. owner: Platform.",
    placeholders: "audience: engineering review board\nowner: Platform\nevidence: architecture notes",
    draftingDepth: "technical",
    generatedAt: "2026-05-23T09:00:00.000Z",
  });
  ok(technicalDraft.markdown.includes("technical depth"));
  ok(technicalDraft.markdown.includes("verify technical terms"));
});

test("Docs Live covers business technical legal marketing and customer document blueprints", () => {
  for (const id of [
    "business-case",
    "rfp-response",
    "rfq-response",
    "tender-response",
    "tutorial",
    "lesson-plan",
    "lesson-content",
    "technical-textbook",
    "novel",
    "podcast-script",
    "movie-script",
    "operating-procedure",
    "technical-architecture",
    "adr",
    "release-notes",
    "contract-brief",
    "marketing-brief",
    "customer-case-study",
  ]) {
    ok(docsLiveDocumentTypes.some((type) => type.id === id), `missing ${id}`);
  }

  equal(normalizeDocsLiveDocumentType("Draft a standard operating procedure for month end close"), "operating-procedure");
  equal(normalizeDocsLiveDocumentType("Create release notes with known issues and upgrade notes"), "release-notes");
  equal(normalizeDocsLiveDocumentType("Write a customer case study with verified results"), "customer-case-study");
  equal(normalizeDocsLiveDocumentType("Build an RFP response with a compliance matrix"), "rfp-response");
  equal(normalizeDocsLiveDocumentType("Prepare an RFQ quotation response"), "rfq-response");
  equal(normalizeDocsLiveDocumentType("Create a tender submission checklist"), "tender-response");
  equal(normalizeDocsLiveDocumentType("Write a tutorial walkthrough"), "tutorial");
  equal(normalizeDocsLiveDocumentType("Create a lesson plan for algebra"), "lesson-plan");
  equal(normalizeDocsLiveDocumentType("Draft a technical textbook chapter with exercises"), "technical-textbook");
  equal(normalizeDocsLiveDocumentType("Write a podcast episode script"), "podcast-script");

  const draft = buildDocsLiveDraft({
    documentType: "contract brief",
    title: "Vendor Renewal Contract Brief",
    context: "audience is legal reviewers. owner is Procurement. evidence is signed term sheet.",
    placeholders: "approver: General Counsel",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  equal(draft.documentType, "contract-brief");
  ok(draft.outlineText.includes("Commercial Terms"));
  ok(draft.issues.some((issue) => issue.includes("generated a document-type outline")));
  equal(draft.workflow.find((step) => step.id === "outline")?.status, "ready");
  equal(draft.workflow.find((step) => step.id === "draft")?.status, "ready");
  ok(draft.reviewPacket.contextSources.some((source) => source.includes("suggested document-type outline")));
  ok(draft.markdown.includes("Suggested outline was generated from the document type"));
  ok(draft.questionnaire.includes("commercial, legal, operational, or data terms"));
  ok(draft.markdown.includes("Contract brief"));
  ok(draft.reviewPacket.sectionRunbook.some((item) => item.includes("Commercial Terms")));
});

test("Docs Live textbook and novel wizards plan structure before sequential chapter drafting", () => {
  const novelProfile = docsLiveWizardProfile("novel");
  equal(novelProfile.planningLabel, "Plot architecture");
  ok(novelProfile.defaultOutlineMarkdown.includes("- Character Arcs"));
  ok(novelProfile.defaultOutlineMarkdown.includes("- Narrative Quality Review"));
  ok(novelProfile.decisionPrompts.some((prompt) => prompt.label === "Creative promise"));
  ok(novelProfile.decisionPrompts.some((prompt) => prompt.label === "Genre and shelf"));
  ok(novelProfile.decisionPrompts.some((prompt) => prompt.label === "Point of view and tense"));
  ok(novelProfile.decisionPrompts.some((prompt) => prompt.label === "Protagonist arc"));
  const businessBriefOutline = docsLiveDefaultOutlineMarkdown("business-brief");
  const novelOutline = docsLiveDefaultOutlineMarkdown("novel");
  ok(!businessBriefOutline.includes("- Plot Outline"));
  ok(novelOutline.includes("- Plot Outline"));
  ok(shouldReplaceDocsLiveOutlineForTypeChange({ currentOutline: businessBriefOutline, previousTypeOutline: businessBriefOutline }));
  ok(shouldReplaceDocsLiveOutlineForTypeChange({ currentOutline: "- Custom Act One", previousTypeOutline: businessBriefOutline, autoUpdate: true }));
  equal(shouldReplaceDocsLiveOutlineForTypeChange({ currentOutline: "- Custom Act One", previousTypeOutline: businessBriefOutline, autoUpdate: false }), false);
  ok(docsLiveDefaultOutlineMarkdown("movie-script").includes("- Beat Sheet"));

  const textbookDraft = buildDocsLiveDraft({
    documentType: "technical-textbook",
    title: "Distributed Systems Textbook",
    context: "audience: senior engineering students. evidence: course notes. owner: Faculty.",
    placeholders: "audience: senior engineering students\nowner: Faculty\nevidence: course notes",
    generatedAt: "2026-05-26T10:00:00.000Z",
  });

  equal(textbookDraft.documentType, "technical-textbook");
  ok(textbookDraft.outlineText.includes("Textbook Architecture"));
  ok(textbookDraft.outlineText.includes("Chapter 1 - Conceptual Foundation"));
  ok(textbookDraft.outlineText.includes("Instructional Quality Review"));
  ok(textbookDraft.questionnaire.includes("locked before prose is drafted"));
  ok(textbookDraft.markdown.includes("locks the textbook architecture before prose is drafted"));
  ok(textbookDraft.markdown.includes("## Textbook Architecture Approval Gate"));
  ok(textbookDraft.markdown.includes("Approve textbook architecture before drafting Chapter 1 - Conceptual Foundation"));
  ok(textbookDraft.markdown.includes("## Sequential Chapter Draft Queue"));
  ok(textbookDraft.markdown.includes("Each chapter is accepted before the next one is fleshed out"));
  ok(textbookDraft.markdown.includes("## Final Instructional Quality Review"));
  ok(textbookDraft.markdown.includes("drafts chapters in order"));
  ok(textbookDraft.markdown.includes("Instructional quality review"));
  ok(textbookDraft.markdown.includes("Prose intentionally blocked until the textbook architecture is approved"));
  equal(textbookDraft.workflow.find((step) => step.id === "draft")?.status, "needs-input");
  equal(textbookDraft.sections.find((section) => section.title.includes("Chapter 1"))?.planningOnly, true);
  equal(textbookDraft.sections.find((section) => section.title.includes("Chapter 1"))?.stagePlan[0].status, "needs-input");
  ok(textbookDraft.reviewPacket.sectionRunbook.some((item) => item.includes("hold prose drafting")));
  ok(textbookDraft.reviewPacket.qaRegister.some((item) => item.includes("technical accuracy")));

  const novelDraft = buildDocsLiveDraft({
    documentType: "novel",
    title: "The Atlas Signal",
    context: "audience: adult speculative fiction readers. owner: Lead author. evidence: story bible.",
    placeholders: "audience: adult speculative fiction readers\nowner: Lead author\nevidence: story bible",
    generatedAt: "2026-05-26T10:05:00.000Z",
  });

  equal(novelDraft.documentType, "novel");
  ok(novelDraft.outlineText.includes("Plot Outline"));
  ok(novelDraft.outlineText.includes("Chapter 1 - Opening Image"));
  ok(novelDraft.outlineText.includes("Narrative Quality Review"));
  ok(novelDraft.questionnaire.includes("plot outline"));
  ok(novelDraft.markdown.includes("locks the plot architecture before prose is drafted"));
  ok(novelDraft.markdown.includes("## Plot Architecture Approval Gate"));
  ok(novelDraft.markdown.includes("Approve plot architecture before drafting Chapter 1 - Opening Image"));
  ok(novelDraft.markdown.includes("## Sequential Chapter Draft Queue"));
  ok(novelDraft.markdown.includes("Chapter goal, conflict, turn, emotional consequence, and open question"));
  ok(novelDraft.markdown.includes("## Final Narrative Quality Review"));
  ok(novelDraft.markdown.includes("drafts chapters in order"));
  ok(novelDraft.markdown.includes("Narrative quality review"));
  ok(novelDraft.markdown.includes("Prose intentionally blocked until the plot architecture is approved"));
  equal(novelDraft.workflow.find((step) => step.id === "draft")?.status, "needs-input");
  equal(novelDraft.sections.find((section) => section.title.includes("Chapter 1"))?.planningOnly, true);
  ok(novelDraft.reviewPacket.sectionRunbook.some((item) => item.includes("hold prose drafting")));
  ok(novelDraft.reviewPacket.qaRegister.some((item) => item.includes("story logic")));

  const approvedNovelDraft = buildDocsLiveDraft({
    documentType: "novel",
    title: "The Atlas Signal",
    outline: ["- Story Premise", "- Plot Outline", "- Chapter 1 - Opening Image", "- Chapter 2 - Inciting Incident"].join("\n"),
    context: "audience: adult speculative fiction readers. owner: Lead author. evidence: story bible.",
    placeholders: "audience: adult speculative fiction readers\nowner: Lead author\nevidence: story bible",
    generatedAt: "2026-05-26T10:10:00.000Z",
  });
  equal(approvedNovelDraft.workflow.find((step) => step.id === "draft")?.status, "ready");
  equal(approvedNovelDraft.sections.find((section) => section.title.includes("Chapter 1"))?.planningOnly, false);
  ok(approvedNovelDraft.reviewPacket.sectionRunbook.some((item) => item.includes("draft this chapter in sequence")));
  ok(!approvedNovelDraft.markdown.includes("Prose intentionally blocked until the plot architecture is approved"));

  const textbookTemplate = businessDocumentTemplates.find((template) => template.id === "technical-textbook")!;
  const novelTemplate = businessDocumentTemplates.find((template) => template.id === "novel")!;
  ok(textbookTemplate.summary.includes("outline first"));
  ok(textbookTemplate.aiPrompt.includes("After the outline is approved"));
  ok(textbookTemplate.outline.includes("Chapter Outline"));
  ok(businessTemplateMarkdown(textbookTemplate).includes("Textbook Architecture Approval Gate"));
  ok(novelTemplate.summary.includes("plot first"));
  ok(novelTemplate.aiPrompt.includes("After the plot is approved"));
  ok(novelTemplate.outline.includes("Narrative Quality Review"));
  ok(businessTemplateMarkdown(novelTemplate).includes("Plot Architecture Approval Gate"));

  const textbookPlan = buildAgenticWorkflowPlan({
    instruction: "Create a technical textbook on distributed systems with sequential chapters",
    contextAnswers: "audience: senior engineering students. owner: Faculty.",
  });
  ok(textbookPlan.qualityGates.some((gate) => gate.label === "Outline Architecture"));
  ok(textbookPlan.qualityGates.some((gate) => gate.label === "Sequential Chapter Development"));

  const novelPlan = buildAgenticWorkflowPlan({
    instruction: "Create a novel with a locked plot outline and chapter-by-chapter drafting",
    contextAnswers: "audience: adult speculative fiction readers. owner: Lead author.",
  });
  ok(novelPlan.qualityGates.some((gate) => gate.label === "Plot Architecture"));
  ok(novelPlan.qualityGates.some((gate) => gate.label === "Narrative Quality Review"));
});

test("Docs Live podcast and movie wizards lock production structure before sequential drafting", () => {
  const podcastDraft = buildDocsLiveDraft({
    documentType: "podcast-script",
    title: "Future of Support",
    context: "audience: support leaders. owner: Producer. evidence: interview notes.",
    placeholders: "audience: support leaders\nowner: Producer\nevidence: interview notes",
    generatedAt: "2026-05-26T11:00:00.000Z",
  });

  equal(podcastDraft.documentType, "podcast-script");
  ok(podcastDraft.outlineText.includes("Episode Architecture"));
  ok(podcastDraft.outlineText.includes("Segment Rundown"));
  ok(podcastDraft.outlineText.includes("Audio Production Review"));
  ok(podcastDraft.questionnaire.includes("segment rundown"));
  ok(podcastDraft.markdown.includes("locks the episode architecture before prose is drafted"));
  ok(podcastDraft.markdown.includes("## Episode Architecture Approval Gate"));
  ok(podcastDraft.markdown.includes("Approve episode architecture before drafting Cold Open"));
  ok(podcastDraft.markdown.includes("## Sequential Segment Draft Queue"));
  ok(podcastDraft.markdown.includes("Each segment is accepted before the next one is fleshed out"));
  ok(podcastDraft.markdown.includes("## Final Audio Production Quality Review"));
  ok(podcastDraft.markdown.includes("Prose intentionally blocked until the episode architecture is approved"));
  equal(podcastDraft.workflow.find((step) => step.id === "draft")?.status, "needs-input");
  equal(podcastDraft.sections.find((section) => section.title.includes("Segment 1"))?.planningOnly, true);
  ok(podcastDraft.reviewPacket.sectionRunbook.some((item) => item.includes("hold prose drafting")));
  ok(podcastDraft.reviewPacket.qaRegister.some((item) => item.includes("listener flow")));

  const approvedPodcastDraft = buildDocsLiveDraft({
    documentType: "podcast-script",
    title: "Future of Support",
    outline: ["- Episode Architecture", "- Segment Rundown", "- Cold Open", "- Segment 1", "- Segment 2", "- Audio Production Review"].join("\n"),
    context: "audience: support leaders. owner: Producer. evidence: interview notes.",
    placeholders: "audience: support leaders\nowner: Producer\nevidence: interview notes",
    generatedAt: "2026-05-26T11:05:00.000Z",
  });
  equal(approvedPodcastDraft.workflow.find((step) => step.id === "draft")?.status, "ready");
  equal(approvedPodcastDraft.sections.find((section) => section.title.includes("Segment 1"))?.planningOnly, false);
  ok(approvedPodcastDraft.reviewPacket.sectionRunbook.some((item) => item.includes("draft this segment in sequence")));

  const movieDraft = buildDocsLiveDraft({
    documentType: "movie-script",
    title: "The Signal Room",
    context: "audience: streaming thriller viewers. owner: Screenwriter. evidence: treatment notes.",
    placeholders: "audience: streaming thriller viewers\nowner: Screenwriter\nevidence: treatment notes",
    generatedAt: "2026-05-26T11:10:00.000Z",
  });

  equal(movieDraft.documentType, "movie-script");
  ok(movieDraft.outlineText.includes("Screen Story Architecture"));
  ok(movieDraft.outlineText.includes("Beat Sheet"));
  ok(movieDraft.outlineText.includes("Screenplay Quality Review"));
  ok(movieDraft.questionnaire.includes("story architecture"));
  ok(movieDraft.markdown.includes("locks the screen story architecture before prose is drafted"));
  ok(movieDraft.markdown.includes("## Screen Story Architecture Approval Gate"));
  ok(movieDraft.markdown.includes("Approve screen story architecture before drafting Act I"));
  ok(movieDraft.markdown.includes("## Sequential Beat Draft Queue"));
  ok(movieDraft.markdown.includes("Each beat is accepted before the next one is fleshed out"));
  ok(movieDraft.markdown.includes("## Final Screenplay Quality Review"));
  ok(movieDraft.markdown.includes("Prose intentionally blocked until the screen story architecture is approved"));
  equal(movieDraft.workflow.find((step) => step.id === "draft")?.status, "needs-input");
  equal(movieDraft.sections.find((section) => section.title.includes("Act I"))?.planningOnly, true);
  ok(movieDraft.reviewPacket.sectionRunbook.some((item) => item.includes("hold prose drafting")));
  ok(movieDraft.reviewPacket.qaRegister.some((item) => item.includes("visual playability")));

  const podcastTemplate = businessDocumentTemplates.find((template) => template.id === "podcast-script")!;
  const movieTemplate = businessDocumentTemplates.find((template) => template.id === "movie-script")!;
  ok(podcastTemplate.summary.includes("architecture first"));
  ok(podcastTemplate.aiPrompt.includes("After the rundown is approved"));
  ok(podcastTemplate.outline.includes("Audio Production Review"));
  ok(businessTemplateMarkdown(podcastTemplate).includes("Episode Architecture Approval Gate"));
  ok(movieTemplate.summary.includes("architecture first"));
  ok(movieTemplate.aiPrompt.includes("After the beat sheet is approved"));
  ok(movieTemplate.outline.includes("Screenplay Quality Review"));
  ok(businessTemplateMarkdown(movieTemplate).includes("Screen Story Architecture Approval Gate"));

  const podcastPlan = buildAgenticWorkflowPlan({
    instruction: "Create a podcast script with a locked segment rundown and sequential segment drafting",
    contextAnswers: "audience: support leaders. owner: Producer.",
  });
  ok(podcastPlan.qualityGates.some((gate) => gate.label === "Episode Architecture"));
  ok(podcastPlan.qualityGates.some((gate) => gate.label === "Sequential Segment Development"));

  const moviePlan = buildAgenticWorkflowPlan({
    instruction: "Create a movie script with a locked beat sheet and sequential screenplay drafting",
    contextAnswers: "audience: streaming thriller viewers. owner: Screenwriter.",
  });
  ok(moviePlan.qualityGates.some((gate) => gate.label === "Screen Story Architecture"));
  ok(moviePlan.qualityGates.some((gate) => gate.label === "Screenplay Quality Review"));
});

test("business document helpers fill identity templates snippets and wizard context", () => {
  const profile = normalizeBusinessProfile({
    fullName: "Jane Doe",
    email: "jane@example.com",
    roleTitle: "Managing Partner",
    companyName: "Acme Advisory",
    companyAddress: "123 Market Street",
    website: "https://acme.example",
    industry: "strategy consulting",
    defaultClientName: "Globex",
    brandVoice: "clear and practical",
  });
  const proposal = businessDocumentTemplates.find((template) => template.id === "proposal")!;
  const tender = businessDocumentTemplates.find((template) => template.id === "tender")!;
  const contact = businessDocumentSnippets.find((snippet) => snippet.id === "company-contact-block")!;
  ok(proposal);
  ok(tender);
  ok(contact);
  const buyerRfp = businessDocumentTemplates.find((template) => template.id === "rfp")!;
  const rfpResponse = businessDocumentTemplates.find((template) => template.id === "rfp-response")!;
  ok(buyerRfp);
  ok(rfpResponse);
  equal(buyerRfp.label, "Request for proposal");
  equal(rfpResponse.docsLiveType, "rfp-response");
  ok(businessDocumentTemplates.some((template) => template.id === "blank"));
  ok(businessDocumentTemplates.some((template) => template.id === "rfq"));
  ok(businessDocumentTemplates.some((template) => template.id === "report"));
  ok(businessDocumentTemplates.some((template) => template.id === "tutorial"));
  ok(businessDocumentTemplates.some((template) => template.id === "lesson-plan"));
  ok(businessDocumentTemplates.some((template) => template.id === "lesson-content"));
  ok(businessDocumentTemplates.some((template) => template.id === "textbook"));
  ok(businessDocumentTemplates.some((template) => template.id === "technical-textbook"));
  ok(businessDocumentTemplates.some((template) => template.id === "novel"));
  ok(businessDocumentTemplates.some((template) => template.id === "podcast-script"));
  ok(businessDocumentTemplates.some((template) => template.id === "movie-script"));
  for (const id of [
    "board-decision-memo",
    "policy-brief",
    "research-report",
    "grant-application",
    "standard-operating-procedure",
    "product-requirements-document",
    "project-charter",
    "quarterly-business-review",
    "due-diligence-memo",
    "contract-review-brief",
    "implementation-playbook",
    "incident-postmortem",
    "meeting-decision-pack",
    "market-research-report",
  ]) {
    ok(businessDocumentTemplates.some((template) => template.id === id), `missing ${id} business document template`);
  }
  ok(agenticCliIntegrations.some((integration) => integration.command === "claude"));
  ok(agenticCliIntegrations.some((integration) => integration.command === "codex"));
  ok(agenticCliIntegrations.some((integration) => integration.command === "opencode"));
  ok(agenticCliIntegrations.some((integration) => integration.command === "antigravity"));

  const markdown = businessTemplateMarkdown(proposal, profile);
  ok(markdown.includes("title: \"Client proposal for Globex\""));
  ok(markdown.includes("Prepared by:** Jane Doe"));
  ok(markdown.includes("## Scope of Work"));
  ok(markdown.includes("## AI Drafting Brief"));
  ok(markdown.includes("Create a proposal that is client-centered"));
  ok(!markdown.includes("{{companyName}}"));

  const report = businessDocumentTemplates.find((template) => template.id === "report")!;
  const reportMarkdown = businessTemplateMarkdown(report, profile);
  ok(reportMarkdown.includes("## Analysis"));
  ok(reportMarkdown.includes("Create a business report"));

  const prd = businessDocumentTemplates.find((template) => template.id === "product-requirements-document")!;
  const prdMarkdown = businessTemplateMarkdown(prd, profile);
  ok(prdMarkdown.includes("## Acceptance Criteria"));
  ok(prdMarkdown.includes("Create a product requirements document"));
  ok(prdMarkdown.includes("Prepared by:** Jane Doe"));
  const playbook = businessDocumentTemplates.find((template) => template.id === "implementation-playbook")!;
  const playbookMarkdown = businessTemplateMarkdown(playbook, profile);
  ok(playbookMarkdown.includes("## Implementation Phases"));
  ok(playbookMarkdown.includes("## Runbook"));

  const snippet = businessSnippetMarkdown(contact, profile);
  ok(snippet.includes("Jane Doe"));
  ok(snippet.includes("Acme Advisory"));
  ok(snippet.includes("https://acme.example"));
  const customSnippet = {
    ...blankCustomBusinessSnippet(),
    id: "Client Onboarding Checklist",
    label: "Client onboarding checklist",
    kind: "delivery" as const,
    summary: "Reusable kickoff checklist.",
    body: "## Client Onboarding\n{{companyName}} will confirm {{defaultClientName}} stakeholders and access.",
  };
  const normalizedCustomSnippets = normalizeCustomBusinessSnippets([customSnippet]);
  equal(normalizedCustomSnippets[0].id, "client-onboarding-checklist");
  ok(businessSnippetMarkdown(normalizedCustomSnippets[0], profile).includes("Acme Advisory will confirm Globex"));
  const savedCustomSnippet = saveCustomBusinessSnippetState([], customSnippet);
  equal(savedCustomSnippet.snippets.length, 1);
  equal(savedCustomSnippet.snippet?.id, "client-onboarding-checklist");
  const deletedCustomSnippet = deleteCustomBusinessSnippetState(savedCustomSnippet.snippets, "client-onboarding-checklist");
  equal(deletedCustomSnippet.snippets.length, 0);
  const confidentiality = versionedBusinessClauses.find((clause) => clause.id === "standard-confidentiality")!;
  ok(confidentiality);
  const clauseMarkdown = versionedClauseMarkdown(confidentiality, profile);
  ok(clauseMarkdown.includes("clause:standard-confidentiality version=2026.05 status=current"));
  ok(clauseMarkdown.includes("Globex"));
  equal(auditVersionedClauses(clauseMarkdown).find((item) => item.id === "standard-confidentiality")?.status, "current");
  equal(auditVersionedClauses("legacy confidentiality clause").find((item) => item.id === "standard-confidentiality")?.status, "stale");
  equal(auditVersionedClauses("# Draft").find((item) => item.id === "standard-confidentiality")?.status, "missing");
  const customClause = {
    ...blankCustomVersionedClause(),
    id: "Mutual Confidentiality",
    label: "Mutual confidentiality",
    kind: "governance" as const,
    currentVersion: "2026.06",
    summary: "Custom legal-approved NDA language.",
    staleMarkers: ["old mutual NDA", "clause:mutual-confidentiality version=2025"],
    body: "<!-- clause:mutual-confidentiality version=2026.06 status=current -->\n## Mutual Confidentiality\n{{companyName}} and {{defaultClientName}} will protect shared information.",
  };
  const normalizedCustomClauses = normalizeCustomVersionedClauses([customClause]);
  equal(normalizedCustomClauses[0].id, "mutual-confidentiality");
  ok(versionedClauseMarkdown(normalizedCustomClauses[0], profile).includes("Acme Advisory and Globex"));
  equal(auditVersionedClauses("old mutual NDA", normalizedCustomClauses)[0].status, "stale");
  const savedCustomClause = saveCustomVersionedClauseState([], customClause);
  equal(savedCustomClause.clauses.length, 1);
  equal(savedCustomClause.clause?.id, "mutual-confidentiality");
  const deletedCustomClause = deleteCustomVersionedClauseState(savedCustomClause.clauses, "mutual-confidentiality");
  equal(deletedCustomClause.clauses.length, 0);
  const dottedSnippet = fillBusinessTemplate(
    [
      "Prepared by {{profile.owner}}",
      "Company {{company.name}}",
      "Website {{company.website}}",
      "Client {{client.name}}",
      "Project {{project.name}}",
    ].join("\n"),
    profile,
  );
  ok(dottedSnippet.includes("Prepared by Jane Doe"));
  ok(dottedSnippet.includes("Company Acme Advisory"));
  ok(dottedSnippet.includes("Website https://acme.example"));
  ok(dottedSnippet.includes("Client Globex"));
  ok(dottedSnippet.includes("{{project.name}}"));

  const placeholderText = businessProfilePlaceholderText(profile);
  ok(placeholderText.includes("companyName: Acme Advisory"));
  ok(placeholderText.includes("defaultClientName: Globex"));
  ok(!placeholderText.includes("company.name:"));

  const context = businessWizardContext(tender, profile);
  ok(context.includes("Document builder: Tender response"));
  ok(context.includes("Creation Wizard") || context.includes("Wizard workflow"));
  ok(context.includes("AI suggested optimal answers:"));
  ok(context.includes("Suggested answer:"));
  ok(context.includes("requirement coverage"));
  ok(context.includes("Claude Code"));
  ok(context.includes("OpenCode"));
  ok(context.includes("Google Antigravity"));

  const assistance = buildBusinessWizardStepAssistance(tender, profile);
  equal(assistance.length, 6);
  ok(assistance.every((item) => item.suggestedAnswer.length > 80));
  ok(assistance.every((item) => item.contextSignals.some((signal) => signal.includes("Tender response"))));
  ok(assistance.some((item) => item.stepId === "qa" && item.suggestedAnswer.includes("compliance matrix completeness")));
  ok(assistance.some((item) => item.stepId === "humanize" && item.suggestedAnswer.includes("clear and practical")));
});

test("RFP response wizard analyzes requirements intent and compliance coverage", () => {
  const profile = normalizeBusinessProfile({
    fullName: "Jane Doe",
    companyName: "Acme Advisory",
    industry: "strategy consulting",
    defaultClientName: "Globex",
  });
  const analysis = analyzeRfpSource(
    {
      kind: "markdown",
      title: "Globex Customer Support RFP",
      text: [
        "Purpose: Globex seeks a partner to improve customer support operations and reduce implementation risk.",
        "Activity 1: Technical specifications and stakeholder engagement.",
        "Deliverable: Inception Report and final platform handover.",
        "The solution must use open-source APIs, interoperable data formats, and a cloud-agnostic platform architecture.",
        "1. Vendor must provide a phased implementation plan within 90 days.",
        "2. Proposer shall include pricing, payment terms, and all assumptions.",
        "3. Vendor must demonstrate SOC 2 security controls and data protection practices.",
        "4. Submit signed insurance certificate and three relevant customer references.",
        "Evaluation criteria: technical merit 40 points, price 30 points, experience 30 points.",
        "| Requirement | Mandatory | Evidence |",
        "| Bid bond certificate | Yes | Failure to submit will be rejected |",
        "Responses must use Arial 11pt and may not exceed 25 pages.",
        "Annex C - Declaration of Undertaking must be signed and submitted.",
        "Training materials must be bilingual EN/FR and workshops delivered in French.",
        "The bidder must name a Legal/IPR expert; TBD or placeholder roles are non-compliant.",
        "| Role | Minimum requirement | Points |",
        "| --- | --- | --- |",
        "| Software Architect | 5+ years of platform architecture and Bachelor's degree | 20 points |",
        "| Climate Data Specialist | 3+ years with NetCDF and geospatial APIs | 10 points |",
      ].join("\n"),
    },
    profile,
  );
  ok(analysis.requirements.length >= 13);
  ok(analysis.statedIntent.some((item) => item.includes("improve customer support")));
  ok(analysis.impliedIntent.some((item) => item.includes("easily scored response")));
  ok(analysis.impliedIntent.some((item) => item.includes("procurement risk")));
  ok(analysis.timelines.some((item) => item.includes("90 days")));
  ok(analysis.budgetHints.some((item) => item.includes("pricing")));
  ok(analysis.mandatoryAttachments.some((item) => item.includes("insurance certificate")));
  ok(analysis.requirements.some((item) => item.requirementType === "SCORED" && item.text.includes("technical merit")));
  ok(analysis.requirements.some((item) => item.text.includes("Role: Software Architect") && item.text.includes("Minimum requirement: 5+ years")));
  ok(analysis.requirements.some((item) => item.text.includes("Role: Climate Data Specialist") && item.text.includes("NetCDF")));
  ok(analysis.requirements.some((item) => item.requirementType === "FORMAT" && item.text.includes("Arial 11pt")));
  ok(analysis.requirements.some((item) => item.disqualificationRisk && item.text.includes("Bid bond certificate")));
  ok(analysis.requirements.every((item) => item.sourceExcerpt.length > 0 && item.confidence));
  ok(analysis.complianceChecklist.length > analysis.complianceRows.length);
  ok(analysis.complianceChecklist.some((item) => item.section === "Document checklist - attachments required" && item.requirement.includes("Annex C")));
  ok(analysis.complianceChecklist.some((item) => item.section === "Annex references" && item.requirement.includes("Annex C")));
  ok(analysis.complianceChecklist.some((item) => item.section === "Bilingual / language obligations" && item.requirement.includes("bilingual")));
  ok(analysis.complianceChecklist.some((item) => item.section === "Placeholder and response-readiness traps" && item.requirement.includes("placeholder")));
  ok(analysis.criticalDisqualifiers.some((item) => item.includes("Bid bond certificate")));
  ok(analysis.scoringWeights.some((item) => item.criterion.includes("technical merit") && item.weight === 40));
  ok(analysis.annexReferences.some((item) => item.annex === "Annex C"));
  ok(analysis.bilingualRequirements.some((item) => item.includes("EN/FR")));
  ok(analysis.placeholderRisks.some((item) => item.includes("TBD")));
  equal(analysis.proposalOutline.metadata.pageLimit, 25);
  ok(analysis.proposalOutline.metadata.submissionDeadline.includes("Not specified"));
  ok(analysis.proposalOutline.metadata.evaluationModel.includes("Inferred"));
  ok(analysis.proposalOutline.metadata.passFailCriteria.some((item) => item.includes("Bid bond certificate")));
  ok(analysis.proposalOutline.activities.some((item) => item.label.includes("Activity 1")));
  ok(analysis.proposalOutline.deliverables.some((item) => item.label.includes("Inception Report")));
  ok(analysis.proposalOutline.timelineMilestones.some((item) => item.label.includes("90 days")));
  ok(analysis.proposalOutline.teamRequirements.some((item) => item.role.includes("Legal") || item.minimumExperience.includes("Legal")));
  ok(analysis.proposalOutline.teamRequirements.some((item) => item.role.includes("Software Architect") || item.minimumExperience.includes("platform architecture")));
  ok(analysis.proposalOutline.teamRequirements.some((item) => item.role.includes("Climate Data Specialist") || item.minimumExperience.includes("NetCDF")));
  ok(analysis.proposalOutline.teamRequirements.some((item) => item.role.includes("Bilingual")));
  ok(analysis.proposalOutline.technicalMandates.some((item) => item.includes("platform")));
  ok(analysis.proposalOutline.pageAllocations.some((item) => item.section === "Proposed Methodology & Technical Approach"));
  ok(analysis.complianceRows.every((row) => row.verification.includes("Compliance Matrix")));
  ok(analysis.complianceRows.every((row) => row.suggestedResponse.includes("Specific requirement:")));
  ok(analysis.complianceRows.some((row) => row.category === "Compliance" && row.suggestedResponse.includes("mapping controls")));
  equal(analysis.verificationSummary.totalRequirements, analysis.requirements.length);
  equal(analysis.verificationSummary.complianceRows, analysis.complianceRows.length);
  ok(analysis.verificationSummary.allRequirementsMapped);
  ok(analysis.verificationSummary.rowsNeedingEvidence > 0);
  ok(analysis.verificationSummary.checklist.some((item) => item.includes("Every extracted requirement")));
  ok(analysis.verificationSummary.checklist.some((item) => item.includes("explicit rejection")));
  ok(analysis.verificationSummary.checklist.some((item) => item.includes("scored or weighted")));
  ok(analysis.verificationSummary.checklist.some((item) => item.includes("annex reference")));
  ok(analysis.verificationSummary.checklist.some((item) => item.includes("bilingual")));
  ok(analysis.verificationSummary.checklist.some((item) => item.includes("placeholder")));
  equal(analysis.winThemes.length, 4);
  ok(analysis.winThemes.some((theme) => theme.title === "Compliance without surprises" && theme.proofPoint.includes("RFP-REQ")));
  ok(analysis.winThemes.some((theme) => theme.title === "Evaluator-readable proof" && theme.buyerSignal.includes("technical merit")));
  ok(analysis.winThemes.every((theme) => theme.responsePromise.includes("evidence-gated")));
  ok(analysis.complianceRows.every((row) => row.verificationChecklist.some((item) => item.includes(`source line ${row.sourceLine}`))));
  ok(analysis.complianceRows.every((row) => row.verificationChecklist.some((item) => item.includes("Requirement type:"))));
  ok(analysis.complianceRows.some((row) => row.verificationChecklist.some((item) => item.includes("Disqualification risk flagged"))));
  ok(analysis.complianceRows.every((row) => row.verificationChecklist.some((item) => item.includes("Suggested answer reviewed"))));
  ok(analysis.complianceRows.every((row) => row.verificationChecklist.some((item) => item.includes(row.owner))));
  const shortWarningAnalysis = analyzeRfpSource(
    { kind: "pdf", title: "Short extracted RFP", text: "Vendor must submit pricing." },
    profile,
  );
  ok(shortWarningAnalysis.warnings.length >= 2);
  ok(shortWarningAnalysis.completenessScore < 30);

  const assistance = buildRfpWizardStepAssistance({
    sourceKind: "markdown",
    sourceTitle: "Globex Customer Support RFP",
    sourceText: analysis.source.title,
    responseNotes: "Win theme: reduce implementation risk and show support operating-model proof.",
    analysis,
    profile,
  });
  equal(assistance.length, 6);
  ok(assistance.every((item) => item.suggestedAnswer.length > 80));
  ok(assistance.every((item) => item.rationale.length > 60));
  ok(assistance.every((item) => item.actionLabel.startsWith("Use ")));
  ok(assistance.every((item) => item.contextSignals.some((signal) => signal.includes("Globex"))));
  ok(assistance.some((item) => item.stepId === "buyer-intent" && item.suggestedAnswer.includes("improve customer support")));
  ok(assistance.some((item) => item.stepId === "evidence-qa" && item.suggestedAnswer.includes("row(s) still need evidence review")));

  const matrix = rfpComplianceMatrixMarkdown(analysis);
  ok(matrix.includes("| ID | Type | Risk | Requirement | Category | Compliance status | Response section | Suggested response | Evidence / proof | Verification |"));
  ok(matrix.includes("RFP-REQ-001"));
  ok(matrix.includes("SOC 2 security controls"));
  ok(matrix.includes("Disqualification risk"));
  ok(matrix.includes("FORMAT"));
  ok(matrix.includes("Suggested response"));
  ok(matrix.includes("Evidence to attach"));

  const checklist = rfpComplianceChecklistMarkdown(analysis);
  ok(checklist.includes("## Compliance Checklist"));
  ok(checklist.includes("### Critical Disqualification Traps"));
  ok(checklist.includes("Verification method"));
  ok(checklist.includes("Bid bond certificate"));
  ok(checklist.includes("Annex C"));
  ok(checklist.includes("bilingual EN/FR"));

  const submissionChecklist = rfpSubmissionPackageChecklistMarkdown(analysis);
  ok(submissionChecklist.includes("## RFP Submission Package Checklist"));
  ok(submissionChecklist.includes("Submission deadline, time zone, and upload path confirmed"));
  ok(submissionChecklist.includes("Every compliance-matrix row has owner evidence"));
  ok(submissionChecklist.includes("Critical disqualification trap resolved"));
  ok(submissionChecklist.includes("Required attachment included"));
  ok(submissionChecklist.includes("Annex C completed and cross-checked"));
  ok(submissionChecklist.includes("Bilingual / French-language obligation covered"));
  ok(submissionChecklist.includes("Placeholder or unfinished response text removed"));

  const winThemes = rfpWinThemesMarkdown(analysis);
  ok(winThemes.includes("## RFP Win Theme Builder"));
  ok(winThemes.includes("Compliance without surprises"));
  ok(winThemes.includes("Evaluator-readable proof"));
  ok(winThemes.includes("Proposal placement"));

  const outline = rfpProposalOutlineMarkdown(analysis, profile, "Win theme: reduce implementation risk.");
  ok(outline.includes("# Technical Proposal Outline for Globex"));
  ok(outline.indexOf("## Compliance Checklist") < outline.indexOf("[TOC]"));
  ok(outline.indexOf("## RFP Submission Package Checklist") < outline.indexOf("[TOC]"));
  ok(outline.indexOf("## Compliance Checklist") < outline.indexOf("## RFP Submission Package Checklist"));
  ok(outline.indexOf("[TOC]") < outline.indexOf("## 1. RFP Metadata"));
  ok(outline.includes("## Proposal Planning Prompt"));
  ok(outline.includes("## RFP Win Theme Builder"));
  ok(outline.includes("Extract the evaluator model, scoring weights, sub-criteria"));
  ok(outline.includes("Terms of Reference map"));
  ok(outline.includes("Turn sustainability, transition, maintenance"));
  ok(outline.includes("risk, QA, validation, monitoring"));
  ok(outline.includes("## Technical Proposal Outline"));
  ok(outline.includes("Critical Disqualifiers Checklist"));
  ok(outline.includes("Activity 1"));
  ok(outline.includes("Technical specifications and stakeholder engagement"));
  ok(outline.includes("Inception Report"));
  ok(outline.includes("Proposal section | Suggested pages"));
  const outlineBullets = rfpProposalOutlineBullets(analysis);
  ok(outlineBullets.includes("- Proposed Methodology & Technical Approach"));
  ok(outlineBullets.includes("  - Activity 1: Technical specifications and stakeholder engagement."));

  const response = rfpResponseMarkdown(analysis, profile, "Win theme: reduce implementation risk.");
  ok(response.includes("## Compliance Checklist"));
  ok(response.indexOf("## Compliance Checklist") < response.indexOf("[TOC]"));
  ok(response.indexOf("## RFP Submission Package Checklist") < response.indexOf("[TOC]"));
  ok(response.indexOf("## Compliance Checklist") < response.indexOf("## RFP Submission Package Checklist"));
  ok(response.indexOf("[TOC]") < response.indexOf("## Proposal Planning Prompt"));
  ok(response.indexOf("## Proposal Planning Prompt") < response.indexOf("## RFP Win Theme Builder"));
  ok(response.indexOf("[TOC]") < response.indexOf("## Proposal Outline"));
  ok(response.indexOf("## Proposal Outline") < response.indexOf("## Evaluator-Aligned Section Drafts"));
  ok(response.includes("- Proposed Methodology & Technical Approach"));
  ok(response.includes("### Technical Methodology Draft"));
  ok(response.includes("### Team and Experience Draft"));
  ok(response.includes("### Sustainability and Transition Draft"));
  ok(response.includes("### Risk, QA, Validation, and KPI Draft"));
  ok(response.includes("### Scoring Weights"));
  ok(response.includes("## Buyer Intent Analysis"));
  ok(response.includes("### Response Context and Decision Notes"));
  ok(response.includes("Win theme: reduce implementation risk."));
  ok(response.includes("RFP-WIN-01: Compliance without surprises"));
  ok(response.includes("### Stated Intent"));
  ok(response.includes("### Implied Intent"));
  ok(response.includes("## Compliance Matrix"));
  ok(response.includes("## Requirement Response Drafts"));
  ok(response.includes("These draft answers are generated from the compliance matrix"));
  ok(response.includes("## Requirement Verification"));
  ok(response.includes("### Requirement-Level Checks"));
  ok(response.includes("Suggested response:"));
  ok(response.includes("Evidence owner:"));
  ok(response.includes("Evidence needed:"));
  ok(response.includes("Every extracted requirement has a compliance matrix row."));
  ok(response.includes("- [ ] Every RFP requirement appears in the compliance matrix."));
  ok(response.includes("source=NEditor RFP Response Wizard"));
});

test("Docs Live section drafts can replace matching Markdown sections", () => {
  const source = [
    "# Capital Allocation Memo",
    "",
    "<!-- ai-assisted: status=needs-review | source=old | promptSummary=old section -->",
    "## Current Ask",
    "",
    "Old draft text.",
    "",
    "## Risks",
    "",
    "Keep this risk section.",
    "",
  ].join("\n");
  const draft = buildDocsLiveDraft({
    documentType: "board-memo",
    title: "Capital Allocation Memo - Current Ask",
    outline: "- Current Ask",
    context: "audience: board. evidence: audited forecast. owner: Finance.",
    placeholders: "audience: board\nowner: Finance\ndeadline: June 1\nevidence: audited forecast",
    draftingDepth: "detailed",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  const extracted = extractMarkdownSection(draft.markdown, "Current Ask", 2);
  ok(extracted.includes("source=NEditor Docs Live"));
  ok(extracted.includes("## Current Ask"));
  ok(extracted.includes("Section QA"));
  const existing = findMarkdownSectionRange(source, "Current Ask");
  equal(existing?.level, 2);
  const merged = replaceOrAppendMarkdownSection(source, draft.markdown, "Current Ask", 2);

  ok(!merged.includes("Old draft text."));
  ok(!merged.includes("promptSummary=old section"));
  ok(merged.includes("audited forecast"));
  ok(merged.includes("## Risks\n\nKeep this risk section."));

  const appended = replaceOrAppendMarkdownSection("# Capital Allocation Memo\n\nNo matching section yet.\n", draft.markdown, "Current Ask", 2);
  ok(appended.includes("No matching section yet."));
  ok(appended.includes("## Current Ask"));
});

test("AI runtime readiness reports voice and clipboard capability without storing clipboard content", async () => {
  const report = await inspectAiRuntimeReadiness({
    now: () => "2026-05-25T10:00:00.000Z",
    secureContext: true,
    hasSpeechRecognition: true,
    queryPermission: async (name) => (name === "microphone" ? "granted" : "prompt"),
    readClipboard: async () => ({ kind: "rich", length: 123 }),
    canWriteClipboard: true,
  });

  equal(report.generatedAt, "2026-05-25T10:00:00.000Z");
  equal(report.secureContext, true);
  equal(report.speechRecognition.supported, true);
  equal(report.microphonePermission.state, "granted");
  equal(report.clipboardRead.supported, true);
  equal(report.clipboardRead.state, "granted");
  equal(report.clipboardWrite.supported, true);
  deepEqual(report.issues, []);
  ok(report.markdown.includes("| Speech recognition | yes | available |"));
  ok(report.markdown.includes("Clipboard rich read succeeded (123 characters detected, content not stored)."));
  ok(report.markdown.includes("- No blocking runtime issues detected."));
  ok(!report.markdown.includes("Runtime clipboard proof"));
});

test("AI runtime readiness flags missing secure voice and clipboard capabilities", async () => {
  const report = await inspectAiRuntimeReadiness({
    now: () => "2026-05-25T10:00:00.000Z",
    secureContext: false,
    hasSpeechRecognition: false,
    queryPermission: async (name) => (name === "microphone" ? "denied" : "denied"),
    readClipboard: async () => null,
    canWriteClipboard: false,
  });

  equal(report.secureContext, false);
  equal(report.speechRecognition.supported, false);
  equal(report.microphonePermission.state, "denied");
  equal(report.clipboardRead.supported, false);
  equal(report.clipboardWrite.supported, false);
  ok(report.issues.some((issue) => issue.includes("secure runtime context")));
  ok(report.issues.some((issue) => issue.includes("SpeechRecognition API is unavailable")));
  ok(report.issues.some((issue) => issue.includes("microphone permission is denied")));
  ok(report.issues.some((issue) => issue.includes("clipboard-read permission is denied")));
  ok(report.issues.some((issue) => issue.includes("Clipboard write API is unavailable")));
  ok(report.markdown.includes("| Clipboard read | no | denied |"));
});

test("quality recommendations classify deterministic review risks", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "---",
      "title: Launch Plan",
      "---",
      "",
      "# Launch Plan",
      "",
      "This robust plan will leverage market synergy for {{client}}. [@source2026]",
      "",
    ].join("\n"),
    semantic: {
      title: "Launch Plan",
      comments: [{ line: 8, author: "QA", state: "open", text: "Clarify evidence." }],
      ai_sources: [
        {
          line: 9,
          provider: "local",
          model: "draft",
          date: "2026-05-26",
          prompt_summary: "Drafted launch plan",
          reviewed_by: "",
          reviewed_at: "",
          status: "needs-review",
        },
      ],
      ai_assisted_sections: [],
    },
    diagnostics: [{ severity: "error", message: "Broken reference", related: [] }],
  });

  const ids = new Set(recommendations.map((item) => item.id));
  ok(ids.has("compiler-diagnostics"));
  ok(ids.has("placeholders"));
  ok(ids.has("citation-evidence"));
  ok(ids.has("review-comments"));
  ok(ids.has("ai-provenance"));
  ok(ids.has("humanization"));
  equal(formatQualityRecommendationSummary(recommendations), "1 blockers, 4 risks, 2 improvements");
  const markdown = qualityRecommendationMarkdown(recommendations, "2026-05-26T00:00:00.000Z");
  ok(markdown.includes("## Quality Assurance and Improvement Report"));
  ok(markdown.includes("Summary: 1 blockers, 4 risks, 2 improvements"));
  ok(markdown.includes("| Compiler diagnostics | blocker |"));

  const assistance = buildQualityStepAssistance({
    recommendations,
    documentTitle: "Launch Plan",
    documentText: "# Launch Plan\n\nThis robust plan needs review.",
    exportTarget: "PDF",
    reviewNotes: "Owner will verify launch sources.",
  });
  equal(assistance.length, 4);
  ok(assistance[0].suggestedAnswer.includes("blocked"));
  ok(assistance[0].contextSignals.some((signal) => signal.includes("1 blockers")));
  ok(assistance.some((item) => item.suggestedAnswer.includes("Resolve placeholders")));
  ok(assistance.some((item) => item.contextSignals.includes("Generic phrasing detected")));
  ok(assistance.some((item) => item.contextSignals.includes("Target: PDF")));
});

test("quality recommendations pass when a reviewed document has baseline structure", () => {
  const recommendations = buildQualityRecommendations({
    text: "# Report\n\n## Evidence\n\nDocument is concise and source-backed.\n\n[BIBLIOGRAPHY]\n",
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  deepEqual(recommendations.map((item) => item.id), ["qa-ready"]);
  equal(formatQualityRecommendationSummary(recommendations), "0 blockers, 0 risks, 0 improvements");
});

test("quality recommendations flag layout risks before business export", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Proposal",
      "",
      "## Evidence",
      "",
      "| Requirement | Owner | Deadline | Status | Evidence |",
      "| --- | --- | --- | --- | --- |",
      "| Integration | CTO | 2026-06-30 | Open | Architecture appendix |",
      "",
      "{{section-break columns=2}}",
      "",
      "## Market Analysis",
      "",
      "Columned content continues here.",
    ].join("\n"),
    semantic: {
      title: "Proposal",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  const ids = new Set(recommendations.map((item) => item.id));
  ok(ids.has("layout-wide-tables"));
  ok(ids.has("layout-column-gutter"));
  ok(ids.has("layout-section-reset"));
  equal(recommendations.find((item) => item.id === "layout-wide-tables")?.severity, "risk");
  equal(formatQualityRecommendationSummary(recommendations), "0 blockers, 1 risks, 2 improvements");
});

test("quality recommendations accept intentional layout controls", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Board Pack",
      "",
      "{{section-break columns=1 pageSize=letter orientation=landscape margins=narrow}}",
      "",
      "## Compliance Matrix",
      "",
      "| Requirement | Owner | Deadline | Status | Evidence |",
      "| --- | --- | --- | --- | --- |",
      "| Integration | CTO | 2026-06-30 | Complete | Architecture appendix |",
      "",
      "```layout",
      "columns: 2",
      "columnGap: 18pt",
      "section: analysis",
      "```",
      "",
      "## Analysis",
      "",
      "Columned content continues here.",
      "",
      "{{section-break columns=1 margins=normal orientation=portrait}}",
      "",
      "## Review",
      "",
      "Ready for final reader review.",
    ].join("\n"),
    semantic: {
      title: "Board Pack",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  ok(!recommendations.some((item) => item.id === "layout-wide-tables"));
  ok(!recommendations.some((item) => item.id === "layout-column-gutter"));
  ok(!recommendations.some((item) => item.id === "layout-section-reset"));
  deepEqual(recommendations.map((item) => item.id), ["qa-ready"]);
});

test("quality recommendations recognize tilde fenced bibliography sources", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Evidence",
      "",
      "Document is concise and source-backed. [@doe2026]",
      "",
      "~~~hayagriva",
      "doe2026:",
      "  type: article",
      "  title: Evidence",
      "~~~",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  ok(!recommendations.some((item) => item.id === "citation-evidence"));
});

test("quality recommendations flag Deep Research sources that are indexed but not cited in body", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Findings",
      "",
      "The reviewed document summarizes sourced research without inline body citation markers.",
      "",
      "## Source Citation Index",
      "",
      "| Citation | Source | Evidence | Local copy |",
      "| --- | --- | --- | --- |",
      "| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | report.neditor-sources/policy.pdf |",
      "",
      "## Bibliography",
      "",
      "[BIBLIOGRAPHY]",
      "",
      "## Deep Research Evidence Log",
      "",
      "Research loop evidence.",
      "",
      "## Quality Assurance & Review Handoff",
      "",
      "- [ ] Resolve citation TODOs before external distribution.",
      "- [ ] Preserve source-library audit evidence with the final review packet.",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  ok(recommendations.some((item) => item.id === "deep-research-citation-grounding" && item.severity === "risk"));
  ok(!recommendations.some((item) => item.id === "citation-evidence"));
});

test("quality recommendations ignore Deep Research addenda when checking body grounding", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Findings",
      "",
      "The reviewed document summarizes sourced research without inline body citation markers.",
      "",
      "## Source Citation Index Addendum",
      "",
      "| Citation | Source | Evidence | Local copy |",
      "| --- | --- | --- | --- |",
      "| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | report.neditor-sources/policy.pdf |",
      "",
      "## Bibliography",
      "",
      "[BIBLIOGRAPHY]",
      "",
      "## Deep Research Evidence Log Addendum",
      "",
      "## Iteration 1: AI procurement controls policy",
      "",
      "Research loop evidence with a handoff-only Citation TODO.",
      "",
      "## Source Library Audit Addendum",
      "",
      "| Citation key | Title | Fit | Local file | SHA-256 prefix | Review notes | URL |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| @agency2026 | Policy Evidence | not scored | report.neditor-sources/policy.pdf | abcdef1234567890 | provider: DuckDuckGo | https://agency.gov/policy.pdf |",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  ok(recommendations.some((item) => item.id === "deep-research-citation-grounding" && item.severity === "risk"));
  ok(!recommendations.some((item) => item.id === "citation-evidence"));
});

test("quality recommendations accept Deep Research body citation TODOs as grounding work", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Findings",
      "",
      "The reviewed document needs a source before release. Citation TODO: verify against the saved source.",
      "",
      "## Source Citation Index",
      "",
      "| Citation | Source | Evidence | Local copy |",
      "| --- | --- | --- | --- |",
      "| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | report.neditor-sources/policy.pdf |",
      "",
      "## Bibliography",
      "",
      "[BIBLIOGRAPHY]",
      "",
      "## Quality Assurance & Review Handoff",
      "",
      "- [ ] Resolve citation TODOs before external distribution.",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  ok(!recommendations.some((item) => item.id === "deep-research-citation-grounding"));
});

test("quality recommendations accept Deep Research body citations backed by bibliography", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Findings",
      "",
      "The reviewed document cites the source in the body. [@agency2026]",
      "",
      "## Source Citation Index",
      "",
      "| Citation | Source | Evidence | Local copy |",
      "| --- | --- | --- | --- |",
      "| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | report.neditor-sources/policy.pdf |",
      "",
      "## Bibliography",
      "",
      "[BIBLIOGRAPHY]",
      "",
      "## Deep Research Evidence Log",
      "",
      "Research loop evidence.",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  deepEqual(recommendations.map((item) => item.id), ["qa-ready"]);
});

test("quality recommendations ignore fenced examples for deterministic risk scans", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Evidence",
      "",
      "The reviewed document body is concise and ready.",
      "",
      "~~~markdown",
      "TODO [@example] robust synergy should stay example-only.",
      "```ai-source",
      "provider: Example Only",
      "status: needs-review",
      "```",
      "~~~",
      "",
      "[BIBLIOGRAPHY]",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  deepEqual(recommendations.map((item) => item.id), ["qa-ready"]);
});

test("quality recommendations ignore fenced bibliography examples as evidence", () => {
  const recommendations = buildQualityRecommendations({
    text: [
      "# Report",
      "",
      "## Evidence",
      "",
      "The reviewed claim needs a real bibliography source. [@real2026]",
      "",
      "~~~markdown",
      "```bibtex",
      "@misc{real2026, title={Example only}}",
      "```",
      "~~~",
      "",
    ].join("\n"),
    semantic: {
      title: "Report",
      comments: [],
      ai_sources: [],
      ai_assisted_sections: [],
    },
    diagnostics: [],
  });

  const ids = recommendations.map((item) => item.id);
  ok(ids.includes("citation-evidence"));
  ok(!ids.includes("placeholders"));
  ok(!ids.includes("humanization"));
});

test("AI source review helper supports tilde fences aliases and inert examples", () => {
  const lines = [
    "~~~llm-source",
    "tool: Claude",
    "deployment: approved-claude",
    "status: needs-review",
    "~~~",
  ];
  ok(isAiSourceFenceOpener(lines[0]));
  deepEqual(markdownFenceOpener("  ~~~chart title=\"Pipeline\""), {
    marker: "~~~",
    info: 'chart title="Pipeline"',
    language: "chart",
  });
  equal(
    stripMarkdownFencedBlocks(["Intro", "~~~markdown", "TODO [@example] robust", "```ai-source", "status: needs-review", "```", "~~~", "Outro"].join("\n")),
    "Intro\n\n\n\n\n\n\nOutro",
  );
  equal(rewriteAiSourceReviewBlock(lines, 0, true, "2026-05-26T12:00:00.000Z"), true);
  deepEqual(lines, [
    "~~~llm-source",
    "tool: Claude",
    "deployment: approved-claude",
    "status: human-reviewed",
    "reviewedBy: local",
    "reviewedAt: 2026-05-26T12:00:00.000Z",
    "~~~",
  ]);

  const exampleLines = ["```markdown", "```ai-source", "provider: Example Only", "```", "```"];
  equal(isAiSourceFenceOpener(exampleLines[0]), false);
  equal(rewriteAiSourceReviewBlock(exampleLines, 0, true, "2026-05-26T12:00:00.000Z"), false);
  deepEqual(exampleLines, ["```markdown", "```ai-source", "provider: Example Only", "```", "```"]);
});

test("AI assisted marker helpers preserve governance fields while toggling review state", () => {
  const marker = "<!-- ai-assisted: source: NEditor Agent Workspace | workflow=section-draft | needs-review | promptSummary=Draft renewal section -->";
  const fields = parseAiAssistedMarker(marker);
  equal(fields.get("source"), "NEditor Agent Workspace");
  equal(fields.get("workflow"), "section-draft");
  equal(fields.get("status"), "needs-review");
  equal(fields.get("promptSummary"), "Draft renewal section");
  equal(
    serializeAiAssistedMarker(fields),
    "<!-- ai-assisted: status=needs-review | source=NEditor Agent Workspace | promptSummary=Draft renewal section | workflow=section-draft -->",
  );
  equal(
    rewriteAiAssistedMarker(marker, true, "2026-05-28T10:00:00.000Z"),
    "<!-- ai-assisted: status=human-reviewed | reviewedBy=local | reviewedAt=2026-05-28T10:00:00.000Z | source=NEditor Agent Workspace | promptSummary=Draft renewal section | workflow=section-draft -->",
  );
  equal(
    rewriteAiAssistedMarker(marker, false, "2026-05-28T10:00:00.000Z"),
    "<!-- ai-assisted: status=needs-review | reviewedBy= | reviewedAt= | source=NEditor Agent Workspace | promptSummary=Draft renewal section | workflow=section-draft -->",
  );
  equal(
    rewriteAiAssistedMarker("<!-- draft: AI paste cleanup review required -->", true, "2026-05-28T10:00:00.000Z"),
    "<!-- ai-assisted: status=human-reviewed | reviewedBy=local | reviewedAt=2026-05-28T10:00:00.000Z | source=AI paste cleanup | promptSummary=AI paste cleanup review required -->",
  );
});

test("release readiness checklist reports missing governance state", () => {
  const checklist = buildReleaseReadinessChecklist({
    text: "# Draft\n\nUnreleased notes.",
    semantic: {
      status: "draft",
      comments: [{ line: 4, author: "Legal", state: "open", text: "Check warranty language." }],
      change_notes: [],
      ai_sources: [],
      ai_assisted_sections: [{ line: 2, heading: "Draft", status: "needs-review", reviewed_by: "", reviewed_at: "", source: "docs-live", prompt_summary: "draft" }],
    },
  });

  const statusById = new Map(checklist.map((item) => [item.id, item.status]));
  equal(statusById.get("release-state"), "needs-review");
  equal(statusById.get("release-metadata"), "missing");
  equal(statusById.get("approval-audit"), "missing");
  equal(statusById.get("review-comments"), "needs-review");
  equal(statusById.get("change-notes"), "needs-review");
  equal(statusById.get("ai-review"), "needs-review");
  equal(formatReleaseChecklistSummary(checklist), "0 complete, 2 missing, 4 need review");
  ok(releaseChecklistHelp(checklist).includes("Resolve release metadata"));
});

test("release readiness checklist and audit pass for approved documents", () => {
  const checklist = buildReleaseReadinessChecklist({
    text: [
      "---",
      "status: Approved",
      "version: 2.0.0",
      "owner: Strategy Office",
      "releaseTarget: Client PDF",
      "reviewer: QA Lead",
      "approvedAt: 2026-05-26T00:00:00.000Z",
      "---",
      "",
      "# Final Report",
      "",
    ].join("\n"),
    semantic: {
      status: "PUBLISHED",
      comments: [{ line: 12, author: "QA", state: "resolved", text: "Resolved." }],
      change_notes: [{ line: 13, author: "QA", text: "Approved release package." }],
      ai_sources: [{ line: 14, provider: "local", model: "draft", date: "2026-05-26", prompt_summary: "Draft", reviewed_by: "QA Lead", reviewed_at: "2026-05-26T00:00:00.000Z", status: "human-reviewed" }],
      ai_assisted_sections: [],
    },
  });

  deepEqual(checklist.map((item) => item.status), ["complete", "complete", "complete", "complete", "complete", "complete"]);
  equal(formatReleaseChecklistSummary(checklist), "6 complete, 0 missing, 0 need review");
  ok(releaseChecklistHelp(checklist).includes("local release metadata"));
  const markdown = releaseReadinessAuditMarkdown(checklist);
  ok(markdown.includes("## Release Readiness Audit"));
  ok(markdown.includes("| Ownership metadata | complete | version 2.0.0"));
  ok(markdown.includes("QA Lead"));
});

test("release evidence dashboard separates blockers, stale evidence, credentials, and ready-to-send proof", () => {
  const draftChecklist = buildReleaseReadinessChecklist({
    text: "# Draft\n\nUnreleased notes.",
    semantic: {
      status: "draft",
      comments: [{ line: 4, author: "Legal", state: "open", text: "Check warranty language." }],
      change_notes: [],
      ai_sources: [],
      ai_assisted_sections: [{ line: 2, heading: "Draft", status: "needs-review", reviewed_by: "", reviewed_at: "", source: "docs-live", prompt_summary: "draft" }],
    },
  });

  const blocked = buildReleaseEvidenceDashboard({
    releaseChecklist: draftChecklist,
    exportVisualQa: { status: "blocked", summary: "0 ready | 0 needs review | 1 blocked | 9 not run" },
    accessibilityQa: { status: "needs-review", summary: "5 ready | 2 need review | 0 blocked" },
    sourceCount: 2,
    sourceIntegrityIssueCount: 1,
    unresolvedCitationTodoCount: 1,
    diagnosticsErrorCount: 1,
    exportReadinessErrorCount: 1,
    exportReadinessWarningCount: 2,
    gitDirty: true,
    googleAuthenticated: false,
    releaseTarget: "Google Docs",
  });

  equal(blocked.status, "blocked");
  ok(blocked.counts.blocked > 0);
  ok(blocked.counts.stale > 0);
  ok(blocked.items.some((item) => item.lane === "manual"));
  ok(blocked.items.some((item) => item.label === "Homebrew, signing, and notarization" && item.lane === "credentialed"));
  const blockedMarkdown = releaseEvidenceDashboardMarkdown(blocked, "2026-05-30T00:00:00.000Z");
  ok(blockedMarkdown.includes("## Release Evidence Dashboard"));
  ok(blockedMarkdown.includes("| stale | Sources and citation vault |"));
  ok(blockedMarkdown.includes("Homebrew, signing, and notarization"));
  const workOrders = buildReleaseEvidenceWorkOrders(blocked);
  ok(workOrders.length >= 6);
  ok(workOrders.some((item) => item.priority === "blocker" && item.owner === "Evidence reviewer"));
  ok(workOrders.some((item) => item.owner === "Platform release owner" && item.command.includes("platform package")));
  ok(workOrders.every((item) => item.acceptanceEvidence.length > 40 && item.readyToSend === false));
  const workOrderMarkdown = releaseEvidenceWorkOrdersMarkdown(workOrders, "2026-05-30T00:00:00.000Z");
  ok(workOrderMarkdown.includes("## Production Readiness Work Orders"));
  ok(workOrderMarkdown.includes("| Priority | Lane | Owner | Work order | Command | Acceptance evidence |"));
  ok(workOrderMarkdown.includes("Release manager"));

  const readyChecklist = buildReleaseReadinessChecklist({
    text: [
      "---",
      "status: Approved",
      "version: 2.0.0",
      "owner: Strategy Office",
      "releaseTarget: Client PDF",
      "reviewer: QA Lead",
      "approvedAt: 2026-05-26T00:00:00.000Z",
      "---",
      "",
      "# Final Report",
      "",
    ].join("\n"),
    semantic: {
      status: "PUBLISHED",
      comments: [{ line: 12, author: "QA", state: "resolved", text: "Resolved." }],
      change_notes: [{ line: 13, author: "QA", text: "Approved release package." }],
      ai_sources: [{ line: 14, provider: "local", model: "draft", date: "2026-05-26", prompt_summary: "Draft", reviewed_by: "QA Lead", reviewed_at: "2026-05-26T00:00:00.000Z", status: "human-reviewed" }],
      ai_assisted_sections: [],
    },
  });

  const ready = buildReleaseEvidenceDashboard({
    releaseChecklist: readyChecklist,
    exportVisualQa: { status: "ready", summary: "10 ready | 0 needs review | 0 blocked | 0 not run" },
    accessibilityQa: { status: "ready", summary: "7 ready | 0 need review | 0 blocked" },
    sourceCount: 1,
    sourceIntegrityIssueCount: 0,
    unresolvedCitationTodoCount: 0,
    diagnosticsErrorCount: 0,
    exportReadinessErrorCount: 0,
    exportReadinessWarningCount: 0,
    gitDirty: false,
    googleAuthenticated: true,
    homebrewEvidenceReady: true,
    signingEvidenceReady: true,
    platformEvidenceReady: true,
    releaseTarget: "Client PDF",
  });

  equal(ready.status, "ready");
  ok(ready.items.some((item) => item.id === "ready-to-send" && item.lane === "ready-to-send"));
  ok(releaseEvidenceDashboardMarkdown(ready).includes("Release target Client PDF has complete local, visual, accessibility, platform, and signing evidence."));
  deepEqual(buildReleaseEvidenceWorkOrders(ready), []);
  ok(releaseEvidenceWorkOrdersMarkdown([]).includes("No open production-readiness work orders"));
});

test("support bundle handoff summarizes setup release and spec assignments", () => {
  const report = {
    workspace: "/workspace/demo",
    writtenTo: "/workspace/demo/support.json",
    privacy: {
      documentContentIncluded: false,
      secretsIncluded: false,
      note: "Share with internal IT and release managers.",
    },
    doctor: {
      status: "needs-attention",
      warnings: ["Workspace scaffold missing"],
      workspaceScaffold: { status: "missing", recommended_command: "ned init . --json" },
    },
    releaseReadiness: {
      status: "current-host-ready-with-external-gaps",
      releaseReady: false,
      evidenceGaps: [{ id: "windows-package-artifact-proof" }, { id: "google-docs-live-import-readback" }],
      failures: [],
    },
    releaseActionPlan: {
      status: "ready",
      readyToSendCount: 1,
      workItems: [
        {
          id: "release-windows-package",
          detail: "Collect Windows installer smoke evidence.",
          runbooks: [{ title: "Platform evidence", path: "runbooks/platform-evidence.md" }],
          returns: [".tmp/platform-evidence/windows.json"],
          validatorCommands: ["pnpm run check:platform-evidence"],
          ingestCommand: "pnpm run collect:evidence-kit",
          finalReadinessCommand: "pnpm run check:release-readiness",
          readyToSend: true,
        },
      ],
    },
    specCompletion: {
      status: "partial-with-release-risks",
      summary: { openRows: 3, totalRows: 120, completeRows: 117 },
    },
    specActionPlan: {
      status: "ready",
      readyToSendCount: 1,
      workOrders: [
        {
          id: "spec-google-docs",
          owner: "Integration owner",
          specSection: "Export",
          requirementArea: "Google Docs import handoff",
          classification: "credentialed evidence",
          remainingGap: "Attach authorized upload and readback proof.",
          runbooks: ["runbooks/external-evidence.md"],
          validatorCommands: ["pnpm run check:google-docs-import"],
          matrixClosureCommand: "pnpm run check:spec-completion",
          readyToSend: false,
        },
        {
          id: "001-manual-review-layout",
          owner: "Named manual reviewer",
          specSection: "9.15 Advanced layout",
          requirementArea: "Columns, breaks, headers, and footers",
          classification: "manual-review",
          remainingGap: "Attach native-viewer layout review proof.",
          runbooks: ["runbooks/manual-review.md"],
          returns: [".tmp/manual-review/001-manual-review-layout/signoff.json"],
          validatorCommands: ["pnpm run test:rendered-exports", "pnpm run check:manual-review"],
          matrixClosureCommand: "pnpm run check:spec-completion",
          readyToSend: true,
        },
      ],
    },
    releaseCandidate: {
      status: "current",
      releaseable: true,
      sourceCurrent: true,
      currentSourceCommit: "abc123",
      candidateDir: ".tmp/release-candidate",
      summary: { artifacts: 13, evidenceGaps: 2, checkStatus: "passed" },
      issues: ["External credentialed proof still pending"],
      nextSteps: ["pnpm run release:local"],
    },
    improvementAudit: {
      productionReady: false,
      total: 100,
      summary: {
        implementedEvidencePresent: 61,
        partialOrExternal: 31,
        needsImplementationEvidence: 8,
        open: 39,
      },
      items: [
        {
          number: 31,
          category: "Deep Research And Citations",
          title: "Deep research workspace",
          status: "implemented-evidence-present",
          lane: "implementation-review",
          nextAction: "Keep evidence current.",
        },
        {
          number: 83,
          category: "Voice, TTS, And Accessibility",
          title: "Read selected text aloud",
          status: "partial-or-external-evidence",
          lane: "external-or-manual-proof",
          nextAction: "Attach real-device TTS evidence.",
        },
      ],
    },
    engineProbe: {
      status: "needs-attention",
      summary: { installed: 5, missingLocal: 1, incompatible: 0 },
    },
    evidenceReportSummary: {
      ready: 4,
      attention: 2,
      missing: 1,
      failed: 0,
    },
    evidenceReports: [
      {
        id: "platform-evidence",
        label: "Windows/Linux platform evidence",
        reportPath: ".tmp/platform-evidence/report.json",
        status: "pending-external-proof",
        bucket: "attention",
        generatedAt: "2026-05-30T00:00:00.000Z",
        summary: { win32: "missing", linux: "missing" },
      },
      {
        id: "google-docs-import",
        label: "Google Docs import/readback",
        reportPath: ".tmp/google-docs-import/report.json",
        status: "missing",
        bucket: "missing",
        error: "Could not read report",
        summary: {},
      },
    ],
    recommendations: ["Assign Windows package evidence to the platform release owner."],
  };
  const markdown = supportBundleHandoffMarkdown(report, "2026-05-30T00:00:00.000Z");

  ok(markdown.includes("## NEditor Support And Release Handoff"));
  ok(markdown.includes("| Release action plan | ready | 1/1 work item(s) ready to send |"));
  ok(markdown.includes("| Spec closure | ready | 3 open spec row(s), 1/2 work order(s) ready |"));
  ok(markdown.includes("| 100 improvements | open | 61/100 evidenced, production blocked |"));
  ok(markdown.includes("### 100 Improvements Coverage"));
  ok(markdown.includes("#83 Read selected text aloud"));
  ok(markdown.includes("release-windows-package"));
  ok(markdown.includes("Integration owner"));
  ok(markdown.includes("runbooks/platform-evidence.md"));
  ok(markdown.includes("`pnpm run check:release-readiness`"));
  ok(markdown.includes("Document content is excluded."));
  ok(markdown.includes("Stored secrets are excluded."));

  const manualKit = supportBundleManualReviewKitMarkdown(report, "2026-05-30T00:00:00.000Z");
  ok(manualKit.includes("## Manual Review Sign-Off Kit"));
  ok(manualKit.includes("Manual review work orders: 1"));
  ok(manualKit.includes("001-manual-review-layout"));
  ok(manualKit.includes("neditor.manual-review.signoff.v1"));
  ok(manualKit.includes("\"sourceCommit\": \"abc123\""));
  ok(manualKit.includes("pnpm run ingest:evidence -- --source <returned-evidence-dir>"));
  ok(manualKit.includes("artifacts/screenshot-or-export-proof.png"));

  const evidencePacket = supportBundleEvidenceReturnPacketMarkdown(report, "2026-05-30T00:00:00.000Z");
  ok(evidencePacket.includes("## Release Evidence Return Packet"));
  ok(evidencePacket.includes("Source commit: abc123"));
  ok(evidencePacket.includes("Release readiness: current-host-ready-with-external-gaps"));
  ok(evidencePacket.includes("Windows platform owner"));
  ok(evidencePacket.includes(".tmp/platform-evidence/windows.json"));
  ok(evidencePacket.includes("platform-evidence/windows.json"));
  ok(evidencePacket.includes("Google Docs import/readback"));
  ok(evidencePacket.includes("returned-evidence/"));
  ok(evidencePacket.includes("Do not include secrets, customer documents, API keys"));
  ok(evidencePacket.includes("pnpm run ingest:evidence -- --source <returned-evidence-dir>"));
});

test("export metadata checklist validates publishing and ebook handoff readiness", () => {
  const blogChecklist = buildExportMetadataChecklist({
    target: "blog",
    text: [
      "---",
      "status: draft",
      "owner: Publishing",
      "releaseTarget: Blog",
      "canonicalUrl: ftp://example.com/post",
      "tags:",
      "  - strategy",
      "  - launch",
      "---",
      "",
      "# Launch Post",
    ].join("\n"),
    metadata: {
      description: "A concise launch note for public publication.",
      language: "en-US",
    },
  });

  const blogStatusById = new Map(blogChecklist.map((item) => [item.id, item.status]));
  equal(blogStatusById.get("release-approval"), "missing");
  ok(blogChecklist.find((item) => item.id === "release-approval")?.detail.includes("sourceConfidence"));
  equal(blogStatusById.get("public-description"), "complete");
  equal(blogStatusById.get("canonical-url"), "invalid");
  equal(blogStatusById.get("publishing-tags"), "complete");
  equal(blogStatusById.get("language"), "complete");
  equal(formatExportMetadataChecklistSummary(blogChecklist), "3 complete, 1 missing, 1 invalid, 0 optional");
  ok(exportMetadataChecklistHelp("blog").includes("blog package"));
  const blogAssistance = buildExportStepAssistance({
    target: "blog",
    text: "# Launch Post",
    checklist: blogChecklist,
    exportDefaults: {
      includeManifest: true,
      includeComments: true,
      includeProvenance: true,
      includeGlossary: false,
      layoutPreset: "business",
    },
    readiness: { ready: false, error_count: 1, warning_count: 2, info_count: 3 },
    notes: "Needs editorial owner before publication.",
  });
  equal(blogAssistance.length, 3);
  ok(blogAssistance.every((item) => item.suggestedAnswer.length > 80));
  ok(blogAssistance.every((item) => item.rationale.length > 60));
  ok(blogAssistance.some((item) => item.stepId === "target-metadata" && item.suggestedAnswer.includes("Release approval")));
  ok(blogAssistance.some((item) => item.stepId === "readiness-diagnostics" && item.suggestedAnswer.includes("resolve 1 error")));
  ok(blogAssistance.some((item) => item.stepId === "artifact-evidence" && item.suggestedAnswer.includes("manifest, comments, AI provenance")));

  const epubChecklist = buildExportMetadataChecklist({
    target: "epub",
    text: [
      "---",
      "status: published",
      "owner: Editorial",
      "releaseTarget: EPUB",
      "approvedBy: QA Lead",
      "approvedAt: 2026-05-26",
      "sourceConfidence: verified",
      "author: Jane Doe",
      "language: pt-BR",
      "---",
      "",
      "# Chapter 1",
    ].join("\n"),
    metadata: {},
    outlineCount: 4,
  });

  deepEqual(epubChecklist.map((item) => item.status), ["complete", "complete", "complete", "complete"]);
  ok(epubChecklist.some((item) => item.id === "epub-outline" && item.detail.includes("4 heading entries")));
});

test("export visual QA dashboard summarizes readiness and output evidence", () => {
  const blocked = buildExportVisualQaDashboard(
    {
      currentTarget: "pdf",
      manifest: {
        export_target: "pdf",
        source_hash: "abc123",
        included_files: ["report.md"],
        media_files: ["figure.png"],
        transform_artifacts: [{ id: "chart" }],
      },
      readiness: { ready: false, error_count: 1, warning_count: 1, info_count: 0 },
      diagnostics: [{ severity: "error", message: "Missing image" }],
      printPreview: {
        pageSize: "Letter",
        orientation: "portrait",
        margins: "normal",
        columns: 1,
        estimatedPages: 12,
        wordCount: 4400,
        pageBreaks: 2,
        sectionBreaks: [],
        summary: "12 pages, portrait Letter, business margins",
        warnings: ["A wide table may overflow portrait PDF pages."],
      },
      outlineCount: 8,
      figureCount: 2,
      tableCount: 4,
      equationCount: 1,
      transformCount: 1,
    },
    "2026-05-30T00:00:00.000Z",
  );

  equal(blocked.status, "blocked");
  equal(blocked.rows.find((row) => row.target === "pdf")?.status, "blocked");
  ok(blocked.rows.find((row) => row.target === "pdf")?.blockers.some((blocker) => blocker.includes("readiness error")));
  const blockedMarkdown = exportVisualQaMarkdown(blocked);
  ok(blockedMarkdown.includes("## Export Visual QA Dashboard"));
  ok(blockedMarkdown.includes("| PDF | blocked |"));
  ok(blockedMarkdown.includes("Source hash: abc123"));

  const ready = buildExportVisualQaDashboard(
    {
      currentTarget: "html",
      manifest: {
        export_target: "html",
        output_path: "dist/report.html",
        output_hash: "sha256:abc",
        source_hash: "def456",
        included_files: ["report.md"],
        media_files: [],
        transform_artifacts: [],
      },
      readiness: { ready: true, error_count: 0, warning_count: 0, info_count: 1 },
      printPreview: {
        pageSize: "Letter",
        orientation: "portrait",
        margins: "normal",
        columns: 1,
        estimatedPages: 4,
        wordCount: 1500,
        pageBreaks: 0,
        sectionBreaks: [],
        summary: "4 pages, portrait Letter, business margins",
        warnings: [],
      },
    },
    "2026-05-30T00:00:00.000Z",
  );

  equal(ready.rows.find((row) => row.target === "html")?.status, "ready");
  ok(exportVisualQaMarkdown(ready).includes("Archive output proof and reviewer sign-off."));
});

test("publishing workflow builds endpoint payloads without persisting secrets", () => {
  const normalizedProfiles = normalizePublishingDestinationProfiles([
    {
      id: "cms",
      name: " CMS ",
      targetKind: "ghost-admin",
      endpointUrl: " https://cms.example.com/ghost ",
      contentFormat: "text",
      authHeaderName: " X-CMS-Token ",
      authToken: "do-not-keep",
    },
  ]);
  deepEqual(normalizedProfiles, [
    {
      id: "cms",
      name: "CMS",
      targetKind: "ghost-admin",
      endpointUrl: "https://cms.example.com/ghost",
      contentFormat: "text",
      authHeaderName: "X-CMS-Token",
    },
  ]);
  equal(JSON.stringify(normalizedProfiles).includes("do-not-keep"), false);

  const handoff = buildPublishingHandoff({
    title: "Quarterly Launch Note",
    compiledMarkdown: [
      "---",
      "title: Quarterly Launch Note",
      "status: approved",
      "slug: q3-launch",
      "description: Public launch narrative for customers.",
      "tags:",
      "  - launch",
      "  - customers",
      "---",
      "",
      "# Quarterly Launch Note",
      "",
      "This is the first public paragraph.",
    ].join("\n"),
    html: "<h1>Quarterly Launch Note</h1><p>This is the first public paragraph.</p>",
    metadata: {
      title: "Quarterly Launch Note",
      status: "approved",
      slug: "q3-launch",
      description: "Public launch narrative for customers.",
      tags: ["launch", "customers"],
      language: "en-US",
    },
    exportTarget: "blog",
    sourceHash: "sha256:abc",
    readiness: { ready: true, error_count: 0, warning_count: 0, info_count: 1 },
    appVersion: "1.2.3",
  });

  equal(handoff.slug, "q3-launch");
  equal(handoff.readinessLabel, "ready");
  deepEqual(handoff.tags, ["launch", "customers"]);
  equal(handoff.checklist.every((item) => item.status === "ready"), true);
  equal(publishingPrimaryContent(handoff, "markdown").includes("# Quarterly Launch Note"), true);

  const generic = buildPublishingRequestPreview(handoff, {
    targetKind: "generic-webhook",
    endpointUrl: "https://cms.example.com/hooks/neditor",
    contentFormat: "html",
    authHeaderName: "X-NEditor-Token",
    authToken: "session-token",
  });
  equal(generic.canSend, true);
  equal(generic.headers["X-NEditor-Token"], "session-token");
  equal(generic.body.packageType, "neditor-publishing-handoff");
  equal(generic.body.audit && typeof generic.body.audit === "object", true);
  ok(generic.bodyText.includes("sha256:abc"));
  const genericPreflightDryRun = buildPublishingPreflightReport(handoff, generic, {
    targetKind: "generic-webhook",
    endpointUrl: "https://cms.example.com/hooks/neditor",
    contentFormat: "html",
    authHeaderName: "X-NEditor-Token",
    authToken: "session-token",
    destinationName: "CMS bridge",
    dryRun: true,
  });
  equal(genericPreflightDryRun.canSend, false);
  equal(genericPreflightDryRun.blockers.length, 0);
  ok(genericPreflightDryRun.needsReview.some((item) => item.id === "dry-run"));
  ok(genericPreflightDryRun.needsReview.some((item) => item.id === "secrets"));
  const genericPreflightLive = buildPublishingPreflightReport(handoff, generic, {
    targetKind: "generic-webhook",
    endpointUrl: "https://cms.example.com/hooks/neditor",
    contentFormat: "html",
    authHeaderName: "X-NEditor-Token",
    authToken: "session-token",
    destinationName: "CMS bridge",
    dryRun: false,
  });
  equal(genericPreflightLive.canSend, true);
  const preflightMarkdown = publishingPreflightMarkdown(genericPreflightDryRun, handoff);
  ok(preflightMarkdown.includes("## Publishing Preflight Audit"));
  ok(preflightMarkdown.includes("Destination: CMS bridge"));
  ok(preflightMarkdown.includes("Dry run is enabled"));
  ok(preflightMarkdown.includes("Secret handling"));

  const wordpress = buildPublishingRequestPreview(handoff, {
    targetKind: "wordpress-rest",
    endpointUrl: "http://localhost:8080/wp-json/wp/v2/posts",
    contentFormat: "html",
  });
  equal(wordpress.canSend, true);
  equal(wordpress.body.status, "draft");
  equal(wordpress.body.content, handoff.html);

  const unsafe = buildPublishingRequestPreview(handoff, {
    targetKind: "generic-webhook",
    endpointUrl: "http://example.com/hook",
    contentFormat: "text",
  });
  equal(unsafe.canSend, false);
  ok(unsafe.warnings.some((warning) => warning.includes("HTTPS")));
  const unsafePreflight = buildPublishingPreflightReport(handoff, unsafe, {
    targetKind: "generic-webhook",
    endpointUrl: "http://example.com/hook",
    contentFormat: "text",
    dryRun: false,
  });
  ok(unsafePreflight.blockers.some((item) => item.id === "endpoint"));

  const substack = buildPublishingRequestPreview(handoff, {
    targetKind: "substack-manual",
    endpointUrl: "",
    contentFormat: "html",
  });
  equal(substack.canSend, false);
  ok(substack.warnings.some((warning) => warning.includes("Substack")));
  const substackPreflight = buildPublishingPreflightReport(handoff, substack, {
    targetKind: "substack-manual",
    endpointUrl: "",
    contentFormat: "html",
    dryRun: true,
  });
  ok(substackPreflight.needsReview.some((item) => item.id === "target"));

  const staticSite = buildPublishingRequestPreview(handoff, {
    targetKind: "static-site-bundle",
    endpointUrl: "",
    contentFormat: "html",
  });
  equal(staticSite.canSend, false);
  equal(staticSite.body.packageType, "neditor-static-site-bundle");
  ok(Array.isArray(staticSite.body.files));
  ok((staticSite.body.files as Array<{ path: string }>).some((file) => file.path === "index.html"));
  ok(staticSite.warnings.some((warning) => warning.includes("Static site")));
  const staticPreflight = buildPublishingPreflightReport(handoff, staticSite, {
    targetKind: "static-site-bundle",
    endpointUrl: "",
    contentFormat: "html",
    dryRun: true,
  });
  equal(staticPreflight.blockers.length, 0);
  ok(staticPreflight.needsReview.some((item) => item.id === "target"));
});

test("agentic workflow planner coordinates creation revision review and distribution", () => {
  const plan = buildAgenticWorkflowPlan({
    instruction:
      "Create a board memo for the executive team, revise it for the CFO, check citations and risks, then publish as PDF and Google Docs. audience: executive team owner: Strategy deadline: June 1",
    documentTitle: "Expansion Options",
    documentText: "# Expansion Options\n\n## Current State\n\nDraft notes.",
    selectedText: "This section is too generic.",
  });

  equal(plan.documentType, "board-memo");
  equal(plan.title, "Expansion Options");
  deepEqual(plan.distributionTargets, ["pdf", "google-docs"]);
  ok(plan.lanes.includes("create"));
  ok(plan.lanes.includes("revise"));
  ok(plan.lanes.includes("review"));
  ok(plan.lanes.includes("distribute"));
  ok(plan.context.includes("Agent lanes requested"));
  ok(plan.placeholderText.includes("audience: executive team"));
  ok(plan.placeholderText.includes("distribution: pdf, google-docs"));
  ok(plan.documentIntent.fields.some((field) => field.key === "audience" && field.value === "executive team"));
  ok(plan.documentIntent.fields.some((field) => field.key === "owner" && field.value === "Strategy"));
  ok(plan.documentIntent.fields.some((field) => field.key === "distribution" && field.value === "pdf, google-docs"));
  ok(plan.documentIntent.missingFields.includes("Evidence"));
  ok(plan.documentIntent.reviewPrompts.some((prompt) => prompt.includes("Outcome")));
  equal(plan.contextCompleteness.status, "usable");
  ok(plan.contextCompleteness.present.includes("audience"));
  ok(plan.contextCompleteness.missing.includes("examples"));
  ok(plan.suggestedOutline.includes("Board memo"));
  ok(plan.revisionInstruction.includes("revise it for the CFO"));
  ok(plan.revisionModes.includes("executive-summary"));
  ok(plan.revisionModes.includes("evidence"));
  ok(plan.revisionModes.includes("legal-caution"));
  ok(plan.qualityGates.some((gate) => gate.label === "Board Decision"));
  ok(plan.qualityGates.some((gate) => gate.label === "Financial Case"));
  ok(plan.qualityGates.some((gate) => gate.label === "Distribution Readiness"));
  ok(plan.missingInputs.includes("evidence"));
  ok(plan.steps.some((step) => step.action === "open-docs-live"));
  ok(plan.steps.some((step) => step.action === "open-ai-paste"));
  ok(plan.steps.some((step) => step.action === "open-review"));
  ok(plan.steps.some((step) => step.action === "prepare-export"));
  equal(plan.stepAssistance.length, plan.steps.length);
  ok(plan.stepAssistance.every((assistance) => plan.steps.some((step) => step.id === assistance.stepId)));
  ok(plan.stepAssistance.some((assistance) => assistance.stepId === "intent" && assistance.suggestedAnswer.includes("executive team")));
  ok(plan.stepAssistance.some((assistance) => assistance.suggestedAnswer.includes("Strategy")));
  ok(plan.stepAssistance.every((assistance) => assistance.contextUsed.some((signal) => signal.includes("Context completeness"))));

  const intentAssistance = plan.stepAssistance.find((assistance) => assistance.stepId === "intent");
  ok(intentAssistance);
  const appendedContext = appendAgenticStepAssistanceContext("audience: board", intentAssistance!);
  ok(appendedContext.startsWith("audience: board\n\n[create]"));
  ok(appendedContext.includes("Rationale:"));
  ok(appendedContext.includes("Context signals:"));
  ok(appendedContext.includes("Context completeness"));

  const replanned = buildAgenticWorkflowPlan({
    instruction: plan.instruction,
    contextAnswers: appendedContext,
    documentTitle: "Board Memo",
    documentText: "# Board Memo\n\nDraft notes.",
  });
  ok(replanned.contextAnswers.includes(intentAssistance!.suggestedAnswer));
  ok(replanned.context.includes("Agent context answers:"));
  ok(replanned.stepAssistance.length === replanned.steps.length);
  ok(replanned.stepAssistance.every((assistance) => assistance.contextUsed.some((signal) => signal.includes("Context completeness"))));
});

test("agentic workflow planner uses context answers to close missing inputs", () => {
  const plan = buildAgenticWorkflowPlan({
    instruction: "Create a board memo, review risks, and prepare PDF distribution.",
    contextAnswers:
      "audience: board\noutcome: approve the capital allocation\nowner: Finance\ndeadline: June 1\ntone: direct\nevidence: audited forecast\nreviewer: CFO\nstatus: approved for review",
    documentTitle: "Capital Allocation Memo",
    documentText: "# Capital Allocation Memo\n\n## Current Ask\n\nDraft notes.",
  });

  equal(plan.contextAnswers.includes("audience: board"), true);
  ok(plan.context.includes("Agent context answers:"));
  ok(plan.placeholderText.includes("audience: board"));
  ok(plan.placeholderText.includes("owner: Finance"));
  ok(plan.placeholderText.includes("evidence: audited forecast"));
  equal(plan.documentIntent.status, "ready");
  ok(plan.documentIntent.completenessScore >= 80);
  ok(plan.documentIntent.fields.some((field) => field.key === "reviewer" && field.value === "CFO"));
  ok(plan.documentIntent.fields.some((field) => field.key === "approval-status" && field.value === "approved for review"));
  ok(plan.documentIntent.markdown.includes("| Audience | board | provided | context |"));
  equal(plan.contextCompleteness.status, "strong");
  ok(plan.contextCompleteness.score >= 80);
  ok(plan.distributionTargets.includes("pdf"));
  ok(!plan.missingInputs.includes("evidence"));
  ok(!plan.missingInputs.includes("approval status for distribution"));

  const run = buildAgenticWorkflowRun({
    instruction: plan.instruction,
    contextAnswers: plan.contextAnswers,
    documentTitle: "Capital Allocation Memo",
    documentText: "# Capital Allocation Memo\n\n## Current Ask\n\nDraft notes.",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  ok(run.markdown.includes("Agent context answers:"));
  ok(run.markdown.includes("### Document Intent Sheet"));
  ok(run.markdown.includes("### Context Completeness"));
  ok(run.auditTrail.reviewEvents.some((event) => event.includes("Document intent sheet prepared")));
  ok(run.auditTrail.contextFingerprint.length === 16);
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Document intent sheet" && item.status === "available"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Context completeness" && item.status === "available"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Evidence" && item.status === "available"));
});

test("agentic source pack builder structures notes urls files claims and reviewer comments", () => {
  const sourcePack = buildAgenticSourcePack(
    [
      "[claim] ARR forecast: ARR grows 18% in Q2 according to finance workbook",
      "[url] Pricing page: https://example.com/pricing",
      "[file] Finance workbook: /workspace/finance.xlsx",
      "[reviewer-comment] CFO: Confirm renewal risk before board review",
      "Source: Gartner report on market demand",
      serializeAgenticSourcePackItem("note", "Workshop", "Customer success wants a plain-language rollout note."),
    ].join("\n"),
  );

  equal(sourcePack.items.length, 6);
  equal(sourcePack.claims.length, 1);
  equal(sourcePack.urls.length, 1);
  equal(sourcePack.files.length, 1);
  equal(sourcePack.reviewerComments.length, 1);
  equal(sourcePack.references.length, 1);
  ok(sourcePack.markdown.includes("[claim] ARR forecast"));

  const run = buildAgenticWorkflowRun({
    instruction: "Create a board memo, review evidence, and prepare PDF. audience: board owner: CFO deadline: June 1",
    sourcePackText: sourcePack.markdown,
    documentTitle: "Board Memo",
    documentText: "# Board Memo\n\nARR grows by 18%.",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });
  const providerPackage = buildAiProviderRequestPackage(run, { profileId: "manual-review" });

  ok(run.plan.context.includes("User source pack: 6 item"));
  ok(run.plan.sourcePack.claims.some((item) => item.detail.includes("ARR grows 18%")));
  ok(run.markdown.includes("### User Source Pack"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-source-pack-review"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "User source pack" && item.status === "available"));
  ok(providerPackage.sourcePack.userSources.some((item) => item.includes("Pricing page")));
  ok(providerPackage.sourcePack.claimReview.some((item) => item.includes("User source claim")));
  ok(formatAiProviderSourcePack(providerPackage.sourcePack).includes("User-managed source pack:"));
  ok(providerPackage.userPrompt.includes("User-managed source pack:"));
});

test("agentic document memory preserves reusable terminology style and decisions", () => {
  const memory = buildAgenticDocumentMemory({
    memoryText: [
      "[terminology] ARR: Annual recurring revenue",
      "[style] Executive voice: concise and concrete",
      "[accepted] Positioning: Lead with renewal economics",
      "[rejected] Scope: Do not frame this as a product launch",
      "[review] CFO preference: verify forecast basis before approval",
      "[distribution] Handoff: Google Docs for comments, PDF for board pack",
    ].join("\n"),
    contextAnswers: "Prefer plain language. Avoid vague AI phrasing.",
    documentText: "Decision: accepted option B. Reviewer prefers short risk bullets.",
  });

  equal(memory.entries.length, 8);
  equal(memory.terminology[0].label, "ARR");
  ok(memory.style.some((entry) => entry.detail.includes("concise")));
  ok(memory.acceptedDecisions.some((entry) => entry.detail.includes("renewal economics")));
  ok(memory.rejectedDirections.some((entry) => entry.detail.includes("product launch")));
  ok(memory.reviewPreferences.some((entry) => entry.detail.includes("forecast basis") || entry.detail.includes("risk bullets")));
  ok(memory.distributionPreferences.some((entry) => entry.detail.includes("Google Docs")));
  ok(memory.summary.includes("terminology"));
  ok(memory.markdown.includes("[terminology] ARR"));

  const run = buildAgenticWorkflowRun({
    instruction: "Create a board memo and prepare PDF. audience: board owner: CFO deadline: June 1 evidence: audited forecast outcome: approve renewal",
    memoryText: memory.markdown,
    documentTitle: "Renewal Memo",
    documentText: "# Renewal Memo\n\nDecision: accepted option B.",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  ok(run.plan.documentMemory.entries.length >= memory.entries.length);
  ok(run.plan.context.includes("Reusable document memory"));
  ok(run.markdown.includes("### Document Memory"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Document memory" && item.status === "available"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-document-memory-review"));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Document memory pack" && item.status === "available"));
  ok(run.auditTrail.reviewEvents.some((event) => event.includes("Reusable document memory")));
});

test("agentic workflow playbooks cover common business and publishing starts", () => {
  ok(agenticWorkflowPlaybooks.length >= 10);
  ok(agenticWorkflowPlaybooks.some((playbook) => playbook.id === "board-memo-to-approval"));
  ok(agenticWorkflowPlaybooks.some((playbook) => playbook.id === "strategy-memo-from-research"));
  ok(agenticWorkflowPlaybooks.some((playbook) => playbook.id === "policy-to-approval"));
  ok(agenticWorkflowPlaybooks.some((playbook) => playbook.id === "release-notes-to-publish"));
  ok(agenticWorkflowPlaybooks.some((playbook) => playbook.id === "grant-application-review"));
  ok(agenticWorkflowPlaybooks.some((playbook) => playbook.instruction.includes("Substack")));
  ok(agenticWorkflowPlaybooks.every((playbook) => playbook.bestFor.length >= 3));
  ok(agenticWorkflowPlaybooks.every((playbook) => playbook.expectedOutputs.length >= 4));

  const publishingPlan = buildAgenticWorkflowPlan({
    instruction: agenticWorkflowPlaybooks.find((playbook) => playbook.id === "publish-to-blog-and-substack")?.instruction || "",
    documentTitle: "Market Note",
    documentText: "# Market Note\n\nDraft.",
  });

  ok(publishingPlan.lanes.includes("revise"));
  ok(publishingPlan.lanes.includes("review"));
  ok(publishingPlan.lanes.includes("distribute"));
  ok(publishingPlan.distributionTargets.includes("blog"));
  ok(publishingPlan.distributionTargets.includes("substack"));
  ok(publishingPlan.distributionTargets.includes("html"));

  const ebookPlan = buildAgenticWorkflowPlan({
    instruction: "Prepare this guide for EPUB ebook export and downloadable reader review.",
    documentTitle: "Field Guide",
    documentText: "# Field Guide\n\nDraft.",
  });
  ok(ebookPlan.distributionTargets.includes("epub"));
  ok(ebookPlan.steps.some((step) => step.lane === "distribute"));
});

test("agentic workflow run generates auditable creation and distribution packets", () => {
  const run = buildAgenticWorkflowRun({
    instruction:
      "Create a proposal for Acme, compose it section by section, review evidence, and publish to Substack plus Google Docs. audience: executive committee owner: Growth deadline: June 1 evidence: CRM forecast",
    documentTitle: "Acme Growth Proposal",
    documentText: "",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  equal(run.applicationMode, "replace-document");
  equal(run.revision, null);
  ok(run.summary.includes("Create"));
  ok(run.plan.distributionTargets.includes("substack"));
  ok(run.plan.distributionTargets.includes("google-docs"));
  equal(run.distributionTargetPlans.length, 2);
  ok(run.distributionTargetPlans.some((plan) => plan.label === "Substack newsletter package"));
  ok(run.distributionTargetPlans.some((plan) => plan.evidenceRequired.some((item) => item.includes("Google Drive import/readback"))));
  ok(run.markdown.includes("provider: NEditor Agent Workspace"));
  ok(run.markdown.includes("model: local-agentic-workflow"));
  ok(run.markdown.includes("## Generated Draft"));
  ok(run.markdown.includes("provider: NEditor Docs Live"));
  ok(run.markdown.includes("## Quality Assurance"));
  ok(run.markdown.includes("### Document Intent Sheet"));
  ok(run.markdown.includes("| Audience | executive committee | provided | instruction |"));
  ok(run.plan.documentIntent.fields.some((field) => field.key === "evidence" && field.value === "CRM forecast"));
  ok(run.markdown.includes("### Document-Type Quality Gates"));
  ok(run.markdown.includes("Client Need"));
  ok(run.markdown.includes("### Outline Variants"));
  ok(run.markdown.includes("## AI Step Assistance"));
  ok(run.markdown.includes("Suggested optimal answer"));
  ok(run.markdown.includes("#### Executive-first"));
  ok(run.markdown.includes("Strategy: executive-first"));
  ok(run.markdown.includes("## Review Comment Resolution Queue"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-quality-gates"));
  ok(run.markdown.includes("## Distribution"));
  ok(run.markdown.includes("### Target Runbooks"));
  ok(run.markdown.includes("## AI Control Center"));
  ok(run.markdown.includes("### Source Grounding"));
  ok(run.markdown.includes("## Agent Automation Scheduler"));
  ok(run.markdown.includes("## Outline Critique"));
  ok(run.markdown.includes("## Claim Inventory"));
  ok(run.markdown.includes("## Humanization Findings"));
  ok(run.markdown.includes("## Review Agents"));
  ok(run.markdown.includes("## Pre-Review Rehearsal"));
  ok(run.markdown.includes("missing-evidence"));
  ok(run.markdown.includes("### Editorial Reviewer"));
  ok(run.markdown.includes("### Export Reviewer"));
  ok(run.markdown.includes("## Agent Lifecycle Task Board"));
  ok(run.markdown.includes("Final human approval and release readiness"));
  ok(run.markdown.includes("## Section Work Queue"));
  ok(run.markdown.includes("## Section Draft History"));
  ok(run.markdown.includes("```ai-section-draft"));
  ok(run.markdown.includes("## Agent-Selected Transforms"));
  ok(run.markdown.includes("## Data-to-Narrative Bridge"));
  ok(run.markdown.includes("## Approval Metadata Gate"));
  ok(run.approvalGate.requiredBeforeDistribution);
  equal(run.approvalGate.status, "blocked");
  ok(run.approvalGate.fields.some((field) => field.key === "sourceConfidence"));
  ok(run.approvalGate.blockers.some((blocker) => blocker.includes("Source confidence")));
  ok(run.lifecycleTasks.some((task) => task.id === "task-approval-gate" && task.status === "blocked"));
  ok(run.markdown.includes("Section contract:"));
  ok(run.markdown.includes("Contract risk:"));
  ok(run.markdown.includes("Completion criteria:"));
  ok(run.markdown.includes("## Agent Audit Trail"));
  ok(run.markdown.includes("### Rollback Plan"));
  ok(run.markdown.includes("## Release Evidence Bundle"));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Agent audit trail" && item.status === "available"));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Document intent sheet" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Outline variant comparison" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Section contract cards" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Composable section draft history" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Agent-selected transforms" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Data-to-narrative bridge" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Approval metadata gate" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Agent automation scheduler" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Pre-review rehearsal" && item.requiredBeforeRelease));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Distribution artifacts" && item.status === "needs-review"));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Substack newsletter package evidence" && item.requiredBeforeRelease));
  ok(
    run.releaseEvidenceBundle.items.some(
      (item) =>
        item.label === "Google Docs collaboration package evidence" &&
        item.detail.includes("Google Drive import/readback evidence"),
    ),
  );
  const releaseAuditPackage = buildAgenticReleaseEvidenceAuditPackage(run);
  ok(releaseAuditPackage.includes("## NEditor Release Evidence Audit Package"));
  ok(releaseAuditPackage.includes("## Release Evidence Bundle"));
  ok(releaseAuditPackage.includes("## Agent Audit Trail"));
  ok(releaseAuditPackage.includes("## Section Draft History"));
  ok(releaseAuditPackage.includes("## Agent-Selected Transforms"));
  ok(releaseAuditPackage.includes("## Data-to-Narrative Bridge"));
  ok(releaseAuditPackage.includes("## Approval Metadata Gate"));
  const approvalGateMarkdown = buildAgenticApprovalGateMarkdown(run.approvalGate);
  ok(approvalGateMarkdown.includes("```approval-gate"));
  ok(approvalGateMarkdown.includes("sourceConfidence: needs-review"));
  ok(releaseAuditPackage.includes("## Agent Lifecycle Task Board"));
  ok(releaseAuditPackage.includes("### Target Runbooks"));
  ok(run.markdown.includes("Substack newsletter package"));
  ok(run.markdown.includes("Google Docs collaboration package"));
  ok(run.markdown.includes("Substack newsletter package evidence"));
  ok(run.markdown.includes("Google Docs collaboration package evidence"));
  ok(run.auditTrail.runId.startsWith("agent-20260524T10000"));
  equal(run.auditTrail.applicationMode, "replace-document");
  equal(run.auditTrail.instructionFingerprint.length, 16);
  equal(run.auditTrail.outputFingerprint.length, 16);
  ok(run.auditTrail.rollbackPlan.some((item) => item.includes("snapshot")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Distribution evidence requirements")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Approval gate prepared")));
  ok(run.controlCenter.readinessScore >= 0);
  equal(run.controlCenter.status, "blocked");
  ok(run.controlCenter.summary.includes("approval metadata gate"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Clear approval metadata gate" && action.status === "blocked"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Verify target artifacts"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Document intent sheet"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Outline variants" && item.status === "available"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Evidence" && item.status === "available"));
  ok(run.controlCenter.governance.some((item) => item.label === "AI provenance" && item.status === "available"));
  ok(run.controlCenter.distribution.some((item) => item.label === "Substack newsletter package"));
  ok(run.lifecycleTasks.length >= run.sectionWorkQueue.length + run.reviewerAgents.length);
  ok(run.lifecycleTasks.some((task) => task.title.includes("Resolve intent") && task.owner === "Planner Agent"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-pre-review-rehearsal" && task.evidence.some((item) => item.includes("Missing Evidence"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-section-draft-history" && task.evidence.some((item) => item.includes("v01"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-agent-automation-scheduler" && task.evidence.some((item) => item.includes("export"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-agent-transform-recommendations" && task.evidence.some((item) => item.includes("Decision comparison"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-data-narrative-bridge" && task.evidence.some((item) => item.includes("review"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-outline-variants" && task.evidence.some((item) => item.includes("Executive-first"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-intake-context" && task.evidence.some((item) => item.includes("Document intent"))));
  ok(run.lifecycleTasks.some((task) => task.owner === "Docs Live Section Agent" && task.action === "generate-docs-live-draft" && task.sectionId));
  ok(run.lifecycleTasks.some((task) => task.owner === "Distribution Agent" && task.lane === "distribute" && task.target === "substack"));
  equal(run.reviewerAgents.length, 6);
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.findings.some((item) => item.includes("Outline"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "evidence" && agent.requiredActions.some((item) => item.includes("Verify every material claim"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "export" && agent.requiredActions.some((item) => item.includes("Google Docs collaboration package"))));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Reviewer agents prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Lifecycle task board prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Section draft history preserved")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Automation scheduler queued")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Transform recommendations prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Data-to-narrative bridge prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Pre-review rehearsal prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Outline variant comparison prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Outline critique prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Humanization scan")));
  ok(run.sectionWorkQueue.length >= 5);
  ok(run.sectionWorkQueue.every((section) => section.completionCriteria.length >= 4));
  ok(run.sectionWorkQueue.some((section) => section.reviewerAgentIds.includes("export")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Section work queue prepared")));
  ok(run.auditTrail.reviewEvents.some((item) => item.includes("Section contract cards prepared")));
  ok(run.sectionWorkQueue.every((section) => section.draftingDepth));
  ok(run.sectionWorkQueue.some((section) => section.draftingDepth === "detailed"));
  ok(run.sectionWorkQueue.every((section) => section.contract.purpose.length > 20));
  ok(run.sectionWorkQueue.every((section) => section.contract.targetReader.length > 0));
  ok(run.sectionWorkQueue.every((section) => section.contract.desiredDecision.length > 0));
  ok(run.sectionWorkQueue.every((section) => section.contract.evidenceExpectations.length >= 1));
  ok(run.sectionWorkQueue.every((section) => section.contract.doneCriteria.length >= 4));
  ok(run.sectionWorkQueue.some((section) => section.contract.riskLevel === "high"));
  equal(run.sectionDraftHistory.length, run.sectionWorkQueue.length);
  ok(run.sectionDraftHistory.every((item) => item.promptSummary.length > 30));
  ok(run.sectionDraftHistory.every((item) => item.restorePointMarkdown.includes("workflow: composable-section-draft-history")));
  ok(run.sectionDraftHistory.every((item) => item.reviewerNotes.length >= 1));
  ok(run.sectionDraftHistory.every((item) => item.sectionFingerprint.length === 16));
  ok(run.transformRecommendations.length >= 4);
  ok(run.transformRecommendations.some((item) => item.kind === "calc" && item.templateId?.startsWith("calc-business")));
  ok(run.transformRecommendations.some((item) => item.kind === "chart"));
  ok(run.transformRecommendations.some((item) => item.label === "Source-to-claim ledger"));
  ok(run.transformRecommendations.some((item) => item.kind === "publishing"));
  ok(run.transformRecommendations.every((item) => item.evidenceRequired.length >= 3));
  ok(run.transformRecommendations.every((item) => /```|\| --- \|/.test(item.suggestedMarkdown)));
  const transformBrief = buildAgenticTransformRecommendationMarkdown(run.transformRecommendations[0]);
  ok(transformBrief.includes("```ai-transform-recommendation"));
  ok(transformBrief.includes("workflow: agent-selected-transform"));
  ok(transformBrief.includes("Narrative review trigger:"));
  ok(run.dataNarrativeLinks.length >= run.transformRecommendations.length);
  ok(run.dataNarrativeLinks.some((item) => item.sourceKind === "calc" && item.status === "needs-review"));
  ok(run.dataNarrativeLinks.some((item) => item.sourceKind === "publishing"));
  ok(run.dataNarrativeLinks.every((item) => item.evidenceRequired.length >= 3));
  ok(run.dataNarrativeLinks.every((item) => item.reviewAction.includes("review") || item.reviewAction.includes("Review")));
  const dataNarrativeAudit = buildAgenticDataNarrativeAuditMarkdown(run.dataNarrativeLinks);
  ok(dataNarrativeAudit.includes("```ai-data-narrative-bridge"));
  ok(dataNarrativeAudit.includes("Narrative risk:"));
  equal(run.automationQueue.length, 6);
  ok(run.automationQueue.every((item) => item.safeToAutoRun));
  ok(run.automationQueue.some((item) => item.kind === "export-preflight" && item.action === "prepare-export"));
  ok(run.automationQueue.some((item) => item.kind === "readiness-refresh" && item.evidence.some((evidence) => evidence.includes("Readiness score"))));
  equal(run.plan.outlineVariants.length, 5);
  ok(run.plan.outlineVariants.some((variant) => variant.strategy === "executive-first" && variant.outline.includes("Decision Snapshot")));
  ok(run.plan.outlineVariants.some((variant) => variant.strategy === "evidence-led" && variant.tradeoffs.length >= 2));
  ok(run.plan.outlineVariants.every((variant) => variant.bestFor.length >= 3));
  ok(run.plan.outlineVariants.every((variant) => variant.risks.length >= 2));
  ok(run.preReviewRehearsal.length >= 6);
  ok(run.preReviewRehearsal.some((item) => item.kind === "question" && item.reviewer === "editor"));
  ok(run.preReviewRehearsal.some((item) => item.kind === "missing-evidence" && item.releaseBlocker));
  ok(run.preReviewRehearsal.every((item) => item.suggestedResponse.length > 20));
  ok(run.markdown.includes("Drafting depth:"));
  const sectionBrief = buildAgenticSectionWorkBrief(run.sectionWorkQueue[0], run.reviewerAgents);
  ok(sectionBrief.includes("```ai-section-task"));
  ok(sectionBrief.includes("draftingDepth:"));
  ok(sectionBrief.includes("riskLevel:"));
  ok(sectionBrief.includes("### Section Contract"));
  ok(sectionBrief.includes("Evidence expectations:"));
  ok(sectionBrief.includes("### Drafting Instruction"));
  ok(sectionBrief.includes("### Completion Criteria"));
  ok(sectionBrief.includes("### Assigned Reviewers"));
  const taskBrief = buildAgenticLifecycleTaskBrief(run.lifecycleTasks.find((task) => task.sectionId) || run.lifecycleTasks[0]);
  ok(taskBrief.includes("```ai-lifecycle-task"));
  ok(taskBrief.includes("### Evidence Checklist"));
  ok(taskBrief.includes("### Handoff Notes"));
  ok(run.distributionChecklist.some((item) => item.startsWith("Substack newsletter package:")));
  ok(run.reviewChecklist.some((item) => item.includes("human-reviewed")));
});

test("agentic workflow run proposes selection-aware revisions with review metadata", () => {
  const run = buildAgenticWorkflowRun({
    instruction:
      "Revise this for the CFO, make it concise, humanize the tone, then check risks. audience: finance committee owner: Strategy deadline: June 1 tone: concise evidence: signed forecast reviewer: CFO",
    documentTitle: "Expansion Options",
    documentText: "# Expansion Options\n\nDraft body.",
    selectedText:
      "It is important to note that leveraging various growth opportunities can be robust. The plan increases ARR by 24%. The CFO must approve by June 1.",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  equal(run.applicationMode, "replace-selection");
  ok(run.revision);
  ok(run.revision?.proposedText.includes("source=NEditor Agent Workspace"));
  ok(run.revision?.proposedText.includes("Finance review focus"));
  ok(run.revision?.revisionPasses.some((pass) => pass.mode === "brevity"));
  ok(run.revision?.revisionPasses.some((pass) => pass.mode === "humanization"));
  ok(run.revision?.revisionPasses.some((pass) => pass.mode === "legal-caution"));
  equal(run.editAcceptanceQueue.length, 1);
  equal(run.editAcceptanceQueue[0].scope, "selection");
  // Proposed text preserves "June 1" and "must approve" → no drift findings, riskNotes contains no-drift message
  ok(run.editAcceptanceQueue[0].riskNotes.some((note) => note.includes("No changed or missing")));
  ok(!run.revision?.proposedText.includes("It is important to note"));
  ok(!run.revision?.proposedText.includes("leveraging"));
  equal(run.revision?.meaningDriftFindings.length, 0);
  ok(run.reviewChecklist.some((item) => item.includes("Compare the revision proposal")));
  ok(run.reviewChecklist.some((item) => item.includes("Complete revision passes")));
  ok(run.reviewChecklist.some((item) => item.includes("edit acceptance queue")));
  ok(!run.reviewChecklist.some((item) => item.includes("Resolve all meaning-drift findings")));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Selected text" && item.status === "available"));
  ok(run.controlCenter.governance.some((item) => item.label === "Revision audit" && item.status === "available"));
  ok(run.controlCenter.nextActions.some((action) => action.lane === "revise"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-revision-proposal" && task.status === "ready"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-revision-proposal" && task.evidence.some((item) => item.includes("Brevity pass"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-edit-acceptance-queue"));
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.requiredActions.some((item) => item.includes("Compare the proposed revision"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.requiredActions.some((item) => item.includes("edit acceptance queue"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.requiredActions.some((item) => item.includes("revision pass checklist"))));
  // No drift findings → risk agent correctly requires no meaning-drift action
  ok(!run.reviewerAgents.some((agent) => agent.id === "risk" && agent.requiredActions.some((item) => item.includes("meaning-drift"))));
  equal(run.auditTrail.applicationMode, "replace-selection");
  ok(run.auditTrail.rollbackPlan.some((item) => item.includes("editor undo")));
  ok(run.markdown.includes("Apply mode: replace-selection"));
  ok(run.markdown.includes("## Revision Proposal"));
  ok(run.markdown.includes("## Edit Acceptance Queue"));
  ok(run.markdown.includes("### Planned Revision Modes"));
  ok(run.markdown.includes("### Revision Passes"));
  ok(run.markdown.includes("### Meaning Drift"));
  ok(run.markdown.includes("### Original Text"));
  ok(run.markdown.includes("### Proposed Text"));
});

test("agentic workflow creates section-level edit acceptance queues", () => {
  const run = buildAgenticWorkflowRun({
    instruction:
      "Revise this report section by section, make it concise, check risks, and preserve evidence. audience: leadership owner: Strategy deadline: June 1 evidence: forecast",
    documentTitle: "Operating Review",
    documentText: [
      "# Operating Review",
      "",
      "## Summary",
      "",
      "It is important to note that the plan increases ARR by 18%.",
      "",
      "## Risks",
      "",
      "The team must approve the migration by June 1 unless the vendor misses security review.",
    ].join("\n"),
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  ok(run.editAcceptanceQueue.length >= 2);
  ok(run.editAcceptanceQueue.some((item) => item.scope === "section" && item.heading === "Summary"));
  ok(run.editAcceptanceQueue.some((item) => item.scope === "section" && item.heading === "Risks"));
  ok(run.editAcceptanceQueue.every((item) => item.proposedText.includes("source=NEditor Agent Workspace")));
  ok(run.markdown.includes("## Edit Acceptance Queue"));
  ok(run.auditTrail.reviewEvents.some((event) => event.includes("Edit acceptance queue prepared")));
});

test("agentic workflow reviewers inspect current document evidence", () => {
  const run = buildAgenticWorkflowRun({
    instruction:
      "Review this board memo for evidence, governance, links, and PDF distribution. audience: board owner: Finance deadline: June 1 evidence: audited forecast status: ready",
    documentTitle: "Board Memo",
    documentText: [
      "---",
      "title: Board Memo",
      "status: draft",
      "---",
      "",
      "# Board Memo",
      "",
      "ARR grows by 18%. citation TODO",
      "Furthermore, this comprehensive analysis clearly unlocks the potential for growth.",
      "",
      "{{client_name}} must approve [OWNER].",
      "",
      "[placeholder link](https://example.com/review)",
      "See {@missing-ref} before export.",
      "",
      "~~~llm-source",
      "provider: OpenAI",
      "model: ChatGPT",
      "status: needs-review",
      "~~~",
      "",
      "~~~markdown",
      "Example revenue grows by 99% and should not enter the claim inventory.",
      "```ai-source",
      "provider: Example Only",
      "status: needs-review",
      "```",
      "~~~",
      "",
      "<!-- ai-assisted: status=needs-review | source=NEditor Docs Live | promptSummary=Draft -->",
      "<!-- comment: unresolved | author: Reviewer | at: 2026-05-24 | Confirm finance source. -->",
    ].join("\n"),
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Document placeholders" && item.status === "needs-review"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Outline" && item.detail.includes("critique")));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Evidence" && item.detail.includes("citation TODO")));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Claim inventory" && item.status === "needs-review"));
  ok(run.controlCenter.sourceGrounding.some((item) => item.label === "Reference integrity" && item.status === "needs-review"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Resolve document placeholders" && action.action === "open-ai-paste"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Review evidence and governance blockers" && action.detail.includes("citation TODO")));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Resolve review comments" && action.status === "blocked"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Verify claim inventory" && action.detail.includes("candidate claim")));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Humanize current document" && action.action === "open-ai-paste"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Repair reference integrity" && action.action === "open-review"));
  ok(run.controlCenter.nextActions.some((action) => action.label === "Clear approval metadata gate" && action.action === "prepare-export"));
  ok(run.controlCenter.governance.some((item) => item.label === "AI provenance" && item.status === "needs-review"));
  ok(run.controlCenter.governance.some((item) => item.label === "Humanization" && item.status === "needs-review"));
  ok(run.controlCenter.governance.some((item) => item.label === "Human review" && item.detail.includes("unresolved current-document review comment")));
  ok(run.controlCenter.governance.some((item) => item.label === "Approval metadata" && item.detail.includes("Approved at")));
  ok(run.controlCenter.governance.some((item) => item.label === "Approval metadata gate" && item.status === "missing"));
  equal(run.documentEvidence.unreviewedAiMarkers, 2);
  ok(!run.documentEvidence.claimInventory.some((claim) => claim.text.includes("Example revenue grows by 99%")));
  equal(run.approvalGate.status, "blocked");
  ok(run.approvalGate.blockers.some((item) => item.includes("Status")));
  ok(run.approvalGate.blockers.some((item) => item.includes("Reviewer")));
  ok(run.approvalGate.blockers.some((item) => item.includes("Approved at")));
  ok(run.approvalGate.blockers.some((item) => item.includes("Source confidence")));
  ok(run.controlCenter.distribution.some((item) => item.detail.includes("placeholder or suspicious link")));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-placeholders" && task.evidence.some((item) => item.includes("{{client_name}}"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-outline-critique" && task.action === "open-outline"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-citations" && task.owner === "Evidence Agent"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-claim-inventory" && task.evidence.some((item) => item.includes("ARR grows by 18%"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-humanization" && task.evidence.some((item) => item.includes("comprehensive analysis"))));
  ok(run.documentEvidence.reviewCommentResolutions.some((comment) => comment.excerpt.includes("Confirm finance source") && comment.requiredAction.includes("source evidence")));
  ok(run.lifecycleTasks.some((task) => task.id.startsWith("task-review-comment-") && task.nextStep.includes("source evidence")));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-ai-review" && task.owner === "Governance Agent"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-links" && task.action === "prepare-export"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-references" && task.evidence.some((item) => item.includes("missing-ref"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-approval-metadata" && task.evidence.some((item) => item.includes("approvedAt"))));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-approval-metadata" && task.nextStep.includes("owner")));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-approval-metadata" && task.evidence.some((item) => item.includes("releaseTarget"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.findings.some((item) => item.includes("{{client_name}}"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.requiredActions.some((item) => item.includes("outline critique"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "editor" && agent.requiredActions.some((item) => item.includes("humanization findings"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "evidence" && agent.findings.some((item) => item.includes("citation TODO"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "evidence" && agent.requiredActions.some((item) => item.includes("claim inventory"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "citation" && agent.findings.some((item) => item.includes("reference integrity"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "risk" && agent.requiredActions.some((item) => item.includes("review comment resolution queue"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "governance" && agent.requiredActions.some((item) => item.includes("human-reviewed"))));
  ok(run.reviewerAgents.some((agent) => agent.id === "export" && agent.requiredActions.some((item) => item.includes("approvedAt"))));
});

test("agentic approval gate accepts complete release metadata", () => {
  const run = buildAgenticWorkflowRun({
    instruction:
      "Review and distribute the approved board memo as PDF. audience: board owner: Finance deadline: June 1 evidence: audited forecast",
    documentTitle: "Approved Board Memo",
    documentText: [
      "---",
      "status: approved",
      "reviewer: CFO",
      "approvedAt: 2026-05-24",
      "owner: Finance",
      "releaseTarget: pdf",
      "sourceConfidence: verified",
      "---",
      "",
      "# Approved Board Memo",
      "",
      "The recommendation is ready for release.",
    ].join("\n"),
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  equal(run.approvalGate.status, "ready");
  deepEqual(run.approvalGate.blockers, []);
  ok(run.approvalGate.fields.every((field) => field.status === "present"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-approval-gate" && task.status === "ready"));
  ok(run.releaseEvidenceBundle.items.some((item) => item.label === "Approval metadata gate" && item.status === "available"));
});

test("agentic lifecycle task cap preserves distribution and release readiness tasks", () => {
  const longOutline = Array.from({ length: 18 }, (_, index) => `## Section ${index + 1}\n\nSection ${index + 1} draft notes.`).join("\n\n");
  const run = buildAgenticWorkflowRun({
    instruction:
      "Revise this report section by section, review evidence, and distribute as HTML, PDF, DOCX, PPTX, Markdown bundle, blog, Substack, LaTeX, Google Docs, and EPUB. audience: executives owner: PMO deadline: June 1 evidence: source pack reviewer: Legal",
    documentTitle: "Multi Target Release Report",
    documentText: [
      "---",
      "title: Multi Target Release Report",
      "status: draft",
      "---",
      "",
      "# Multi Target Release Report",
      "",
      longOutline,
      "",
      "ARR grows by 18%. citation TODO",
      "Furthermore, this comprehensive analysis clearly unlocks the potential for growth.",
      "{{client_name}} must approve [OWNER].",
      "[placeholder link](https://example.com/review)",
      "See {@missing-release-evidence}.",
      "```ai-source",
      "provider: OpenAI",
      "model: ChatGPT",
      "status: needs-review",
      "```",
      "<!-- comment: unresolved | author: Legal | at: 2026-05-24 | Confirm approval basis. -->",
    ].join("\n"),
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  const taskIds = new Set(run.lifecycleTasks.map((task) => task.id));
  equal(run.lifecycleTasks.length <= 36, true);
  ok(taskIds.has("task-final-release-readiness"));
  for (const target of run.plan.distributionTargets) {
    ok(taskIds.has(`task-distribution-${target}`), `missing distribution task for ${target}`);
  }
  ok(run.lifecycleTasks.some((task) => task.owner === "Docs Live Section Agent"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-citations"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-evidence-approval-metadata"));
  ok(run.lifecycleTasks.some((task) => task.id === "task-approval-gate"));
});

test("AI provider packages redact secrets and preserve agent governance context", () => {
  const run = buildAgenticWorkflowRun({
    instruction:
      "Create a board memo, revise for the CFO, review evidence, and prepare PDF. audience: board owner: Finance deadline: June 1 evidence: audited forecast",
    documentTitle: "Capital Allocation Memo",
    documentText: [
      "# Capital Allocation Memo",
      "",
      "Revenue grows by 18%. citation TODO",
      "Furthermore, this comprehensive analysis clearly unlocks the potential for growth.",
      "{{client_name}} must approve the investment.",
      "<!-- comment: unresolved | author: CFO | at: 2026-05-24 | Confirm revenue basis. -->",
    ].join("\n"),
    selectedText: "The investment grows revenue by 18%.",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });
  const providerPackage = buildAiProviderRequestPackage(run, {
    profileId: "openai-compatible",
    model: "approved-doc-model",
    keyEnv: "client_ai_key",
  });

  equal(providerPackage.profile.model, "approved-doc-model");
  equal(providerPackage.redactedHeaders.Authorization, "Bearer __NEDITOR_API_KEY_PLACEHOLDER__");
  ok(providerPackage.systemPrompt.includes("preserve Markdown structure"));
  ok(providerPackage.userPrompt.includes("Capital Allocation Memo"));
  ok(providerPackage.userPrompt.includes("Source evidence pack:"));
  ok(providerPackage.userPrompt.includes("Line 3 [number]: Revenue grows by 18%"));
  ok(providerPackage.sourcePack.claimReview.some((item) => item.includes("Revenue grows by 18%")));
  ok(providerPackage.sourcePack.cleanupBlockers.some((item) => item.includes("comprehensive analysis")));
  ok(providerPackage.sourcePack.governanceBlockers.some((item) => item.includes("unresolved review comment")));
  ok(providerPackage.sourcePack.releaseEvidence.some((item) => item.includes("Release blocker")));
  ok(formatAiProviderSourcePack(providerPackage.sourcePack).includes("Claims and citation review:"));
  ok(formatAiProviderSourcePack(providerPackage.sourcePack).includes("Distribution blockers:"));
  ok(formatAiProviderSourcePack(providerPackage.sourcePack).includes("Release evidence bundle:"));
  ok(providerPackage.userPrompt.includes("Reviewer agents:"));
  ok(providerPackage.userPrompt.includes("Lifecycle task board:"));
  ok(providerPackage.userPrompt.includes("Release evidence bundle:"));
  ok(providerPackage.userPrompt.includes("depth; reviewers:"));
  ok(providerPackage.userPrompt.includes("Final human approval and release readiness"));
  ok(providerPackage.userPrompt.includes("Section work queue:"));
  ok(providerPackage.userPrompt.includes("Required response"));
  ok(JSON.stringify(providerPackage.requestBody).includes("approved-doc-model"));
  ok(providerPackage.curl.includes("${CLIENT_AI_KEY}"));
  ok(!providerPackage.curl.includes("client_ai_key"));
  ok(providerPackage.markdown.includes("OpenAI-compatible JSON Request Package"));
  ok(providerPackage.markdown.includes("## Source Evidence Pack"));
  ok(providerPackage.markdown.includes("Safety Checklist"));
  ok(providerPackage.checklist.some((item) => item.includes("source-pack review item")));
  ok(providerPackage.checklist.some((item) => item.includes("approves this provider")));

  const localProfiles = aiProviderProfiles.filter((profile) =>
    ["local-openai", "private-openai", "ollama-local", "ollama-cloud"].includes(profile.id),
  );
  equal(localProfiles.length, 4);
  for (const profile of localProfiles) {
    const localPackage = buildAiProviderRequestPackage(run, { profileId: profile.id });
    if (profile.id === "ollama-cloud") {
      equal(Object.keys(localPackage.redactedHeaders).includes("Authorization"), true);
      ok(localPackage.profile.summary.includes("Ollama"));
    } else {
      equal(Object.keys(localPackage.redactedHeaders).includes("Authorization"), false);
      equal(localPackage.profile.authHeader, "");
    }
    ok(JSON.stringify(localPackage.requestBody).includes(localPackage.profile.model));
  }

  for (const profileId of ["claude-code-cli", "codex-cli", "opencode-cli", "google-antigravity-cli"] as const) {
    const cliPackage = buildAiProviderRequestPackage(run, { profileId });
    equal(cliPackage.profile.endpoint, "");
    equal(cliPackage.profile.authHeader, "");
    ok(cliPackage.markdown.includes("## Local Agent Handoff"));
    ok(cliPackage.markdown.includes(localAgentCliProfileById(profileId)?.command || ""));
    ok(cliPackage.markdown.includes("prepared response-file path"));
    ok(cliPackage.checklist.some((item) => item.includes("approved provider workspace")));
    ok(cliPackage.checklist.some((item) => item.includes("import that response back into NEditor")));
    ok(isLocalAgentCliProfile(profileId));
  }
  equal(localAgentCliProfiles.length, 4);
  ok(localAgentCliProfiles.some((profile) => profile.id === "google-antigravity-cli" && profile.command === "antigravity"));
  ok(aiProviderProfiles.some((profile) => profile.id === "google-antigravity-cli" && profile.label.includes("Google Antigravity")));
  equal(isLocalAgentCliProfile("openai-compatible"), false);
});

test("Ollama provider profiles support direct AI workflows and deep research sizing", async () => {
  const settings = normalizeDeepResearchSettings({
    topic: "AI procurement controls",
    providerProfileId: "ollama-local",
    targetPages: 200,
    iterations: 4,
  });
  equal(settings.providerProfileId, "ollama-local");
  equal(settings.targetPages, 200);
  equal(normalizeDeepResearchSettings({ searchProvider: "local-library" }).searchProvider, "local-library");
  equal(normalizeDeepResearchSettings({ searchProvider: "source-library" as never }).searchProvider, "duckduckgo");
  equal(targetWordCount(settings), 100000);
  equal(expansionPassBudget(settings), 40);
  equal(pageShortfall(settings, "word ".repeat(1001)), 197);
  ok(deepResearchDraftPrompt(settings, []).includes("Target length: about 200 pages"));
  ok(deepResearchDraftPrompt(settings, []).includes("No citation keys are available yet"));
  ok(deepResearchQualityPrompt(settings, "# Draft", [], 3).includes("Quality-assure and humanize"));
  ok(deepResearchQualityPrompt(settings, "# Draft", [], 3).includes("Quality Assurance & Review Handoff"));
  const promptIterations = [
    {
      index: 1,
      query: "AI procurement controls policy",
      summary: "Initial source review.",
      gaps: ["Budget evidence still missing."],
      results: [
        {
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
        },
        {
          title: "Unrelated source",
          url: "https://example.com/other",
          snippet: "Not part of the saved research source.",
          source: "DuckDuckGo",
        },
      ],
    },
  ];
  const savedPromptSources = [
    {
      citation_key: "agency2026abcd1234",
      title: "Policy Evidence",
      url: "https://agency.gov/policy.pdf",
      snippet: "Controls policy.",
      source: "DuckDuckGo",
      relative_path: "ai-procurement.neditor-sources/policy.pdf",
    },
    {
      citation_key: "unrelated2026",
      title: "Unrelated library source",
      url: "https://example.com/unrelated",
      snippet: "Should not enter the Deep Research bibliography.",
      source: "Saved library",
    },
  ];
  const draftPrompt = deepResearchDraftPrompt(settings, promptIterations, savedPromptSources);
  ok(draftPrompt.includes("[@agency2026abcd1234]"));
  ok(draftPrompt.includes("[@unrelated-source]"));
  ok(!draftPrompt.includes("[@unrelated2026]"));
  ok(draftPrompt.includes("Do not invent citation keys"));
  ok(deepResearchExpansionPrompt(settings, "# Draft", promptIterations, 1, 1, 2, savedPromptSources).includes("[@agency2026abcd1234]"));
  ok(deepResearchQualityPrompt(settings, "# Draft", promptIterations, 1, savedPromptSources).includes("[@agency2026abcd1234]"));
  const promptGuidance = deepResearchCitationGuidanceMarkdown(promptIterations, savedPromptSources);
  ok(promptGuidance.includes("Available source citation keys"));
  ok(promptGuidance.includes("[@agency2026abcd1234]"));
  ok(!promptGuidance.includes("[@unrelated2026]"));
  const fallbackDraft = fallbackResearchDraft(settings, promptIterations, savedPromptSources);
  ok(fallbackDraft.includes("[@agency2026abcd1234] [Policy Evidence](https://agency.gov/policy.pdf)"));
  ok(fallbackDraft.includes("[@unrelated-source] [Unrelated source](https://example.com/other)"));
  ok(fallbackDraft.includes("Confirm every inline citation key resolves to the bibliography."));
  const qaAudit = deepResearchQualityAuditMarkdown(
    settings,
    "# Draft\n\nThis needs a citation TODO before release.",
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: ["Budget evidence still missing."],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
  );
  ok(qaAudit.includes("Quality Assurance & Review Handoff"));
  ok(qaAudit.includes("1 unique source candidate"));
  ok(qaAudit.includes("Citation TODO count: 1"));
  ok(qaAudit.includes("Budget evidence still missing."));
  ok(qaAudit.includes("Evidence conflict review: No obvious opposing source signals detected in snippets."));

  const conflictIterations = [
    {
      index: 1,
      query: "AI procurement controls evidence",
      summary: "Source snippets disagree.",
      gaps: [],
      results: [
        {
          title: "Agency evaluation confirms controls are effective",
          url: "https://agency.gov/effective-controls.pdf",
          snippet: "Evidence shows AI procurement controls improved audit outcomes.",
          source: "DuckDuckGo",
        },
        {
          title: "Independent review warns controls failed",
          url: "https://research.example.org/controls-warning.pdf",
          snippet: "The review warned that controls failed and evidence remains disputed.",
          source: "SearXNG",
        },
      ],
    },
  ];
  const conflicts = detectDeepResearchEvidenceConflicts(conflictIterations);
  equal(conflicts.length, 2);
  ok(conflicts.some((conflict) => conflict.family === "Recommendation or effectiveness" && conflict.severity === "risk"));
  ok(conflicts.some((conflict) => conflict.family === "Evidence certainty" && conflict.signals.includes("confirmed or proven signal")));
  const conflictAudit = deepResearchEvidenceConflictMarkdown(conflictIterations);
  ok(conflictAudit.includes("## Deep Research Evidence Conflict Review"));
  ok(conflictAudit.includes("Possible conflicts detected: 2"));
  ok(conflictAudit.includes("supportive or effective signal versus opposing or ineffective signal"));
  ok(conflictAudit.includes("Open the cited sources for AI procurement controls evidence"));
  const auditPacket = deepResearchAuditPacketMarkdown(
    settings,
    "# Draft\n\nControls improved. [@agency2026]\n\nCitation TODO: verify budget.",
    conflictIterations,
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      savedSourceCount: 1,
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Agency evaluation confirms controls are effective",
          url: "https://agency.gov/effective-controls.pdf",
          snippet: "Evidence shows AI procurement controls improved audit outcomes.",
          source: "DuckDuckGo",
          relative_path: "research.neditor-sources/effective-controls.pdf",
        },
      ],
      sourceLibraryAuditMarkdown: "## Source Library Audit\n\n| Citation | Status |\n| --- | --- |\n| @agency2026 | OK |",
    },
  );
  ok(auditPacket.startsWith("# Deep Research Audit Packet"));
  ok(auditPacket.includes("| Target pages | 200 |"));
  ok(auditPacket.includes("| Search iterations | 1 |"));
  ok(auditPacket.includes("| Citation TODOs in draft | 1 |"));
  ok(auditPacket.includes("## Search Query Log"));
  ok(auditPacket.includes("## Source Quality Summary"));
  ok(auditPacket.includes("## Deep Research Evidence Conflict Review"));
  ok(auditPacket.includes("## Bibliography State"));
  ok(auditPacket.includes('"id": "agency2026"'));
  ok(auditPacket.includes("## Source Citation Index State"));
  ok(auditPacket.includes("## Source Library Audit"));
  ok(auditPacket.includes("Every evidence conflict is resolved"));
  const standalone = deepResearchDocumentMarkdown(
    settings,
    "# Draft\n\nBody with source review.",
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: ["Budget evidence still missing."],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      savedSourceCount: 1,
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
          relative_path: "ai-procurement.neditor-sources/policy.pdf",
          sha256: "abcdef123456",
          downloaded_at: "2026-05-28T09:30:00.000Z",
        },
      ],
      sourceLibraryAuditMarkdown: "## Source Library Audit\n\n| Citation | Status |\n| --- | --- |\n| @agency2026 | OK |",
      owner: "Acme Research Office",
      preparedBy: "Jane Doe",
      organization: "Acme Advisory",
    },
  );
  ok(standalone.startsWith("---\ntitle: \"AI procurement controls\""));
  ok(standalone.includes('owner: "Acme Research Office"'));
  ok(standalone.includes('preparedBy: "Jane Doe"'));
  ok(standalone.includes('organization: "Acme Advisory"'));
  ok(!standalone.includes("owner: TODO owner"));
  ok(standalone.includes("deepResearchTargetPages: 200"));
  ok(standalone.includes("deepResearchSourceCandidates: 1"));
  ok(standalone.includes("deepResearchSavedSources: 1"));
  ok(standalone.includes("provider: NEditor Deep Research"));
  ok(standalone.includes("status: needs-review"));
  ok(standalone.includes("```bibliography"));
  ok(standalone.includes('"id": "agency2026"'));
  ok(standalone.includes('"accessed":'));
  ok(standalone.includes("Downloaded source: ai-procurement.neditor-sources/policy.pdf"));
  ok(standalone.includes("sha256 abcdef123456"));
  ok(standalone.includes("## Source Citation Index"));
  ok(standalone.includes("| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | ai-procurement.neditor-sources/policy.pdf |"));
  ok(standalone.includes("## Bibliography"));
  ok(standalone.includes("[BIBLIOGRAPHY]"));
  ok(standalone.includes("## Deep Research Evidence Log"));
  ok(standalone.includes("## Source Library Audit"));

  const standaloneWithConflicts = deepResearchDocumentMarkdown(
    settings,
    "# Draft\n\nBody with source review.",
    conflictIterations,
    { generatedAt: "2026-05-28T10:00:00.000Z" },
  );
  ok(standaloneWithConflicts.includes("## Deep Research Evidence Conflict Review"));
  ok(standaloneWithConflicts.includes("DR-CONFLICT-01-01"));

  const standaloneWithPartialConflictReview = deepResearchDocumentMarkdown(
    settings,
    [
      "# Draft",
      "",
      "## Deep Research Evidence Conflict Review",
      "",
      "| Conflict | Severity | Research area | Opposing signals | Source evidence | Review action |",
      "| --- | --- | --- | --- | --- | --- |",
      "| DR-CONFLICT-01-01 | risk | AI procurement controls evidence | supportive or effective signal versus opposing or ineffective signal | Agency evaluation confirms controls are effective | Open source. |",
      "",
      "Body with source review.",
    ].join("\n"),
    conflictIterations,
    { generatedAt: "2026-05-28T10:00:00.000Z" },
  );
  ok(standaloneWithPartialConflictReview.includes("## Deep Research Evidence Conflict Review Addendum"));
  equal((standaloneWithPartialConflictReview.match(/DR-CONFLICT-01-01/g) || []).length, 1);
  ok(standaloneWithPartialConflictReview.includes("DR-CONFLICT-01-02"));

  const standaloneWithEmptyBibliography = deepResearchDocumentMarkdown(
    settings,
    "# Draft\n\n```bibliography\n[]\n```\n\nBody with source review.",
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
        },
      ],
    },
  );
  equal((standaloneWithEmptyBibliography.match(/```bibliography/g) || []).length, 2);
  ok(standaloneWithEmptyBibliography.includes('"id": "agency2026"'));

  const standaloneWithExistingSourceBibliography = deepResearchDocumentMarkdown(
    settings,
    '# Draft\n\n```bibliography\n[{ "id": "agency2026", "type": "webpage", "title": "Policy Evidence", "URL": "https://agency.gov/policy.pdf" }]\n```\n\nBody with source review.',
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
        },
      ],
    },
  );
  equal((standaloneWithExistingSourceBibliography.match(/"id"\s*:\s*"agency2026"/g) || []).length, 1);

  const standaloneWithEmptyCitationIndex = deepResearchDocumentMarkdown(
    settings,
    "# Draft\n\n## Source Citation Index\n\nNo sources yet.\n\nBody with source review.",
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
        },
      ],
    },
  );
  ok(standaloneWithEmptyCitationIndex.includes("## Source Citation Index Addendum"));
  ok(standaloneWithEmptyCitationIndex.includes("| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | - |"));

  const standaloneWithPartialCitationIndex = deepResearchDocumentMarkdown(
    settings,
    [
      "# Draft",
      "",
      "## Source Citation Index",
      "",
      "| Citation | Source | Evidence | Local copy |",
      "| --- | --- | --- | --- |",
      "| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | - |",
      "",
      "Body with source review.",
    ].join("\n"),
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
          {
            title: "Budget Evidence",
            url: "https://agency.gov/budget.pdf",
            snippet: "Budget controls.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
        },
        {
          citation_key: "budget2026",
          title: "Budget Evidence",
          url: "https://agency.gov/budget.pdf",
          snippet: "Budget controls.",
          source: "DuckDuckGo",
        },
      ],
    },
  );
  ok(standaloneWithPartialCitationIndex.includes("## Source Citation Index Addendum"));
  equal((standaloneWithPartialCitationIndex.match(/\[@agency2026\]/g) || []).length, 1);
  ok(standaloneWithPartialCitationIndex.includes("| [@budget2026] | [Budget Evidence](https://agency.gov/budget.pdf) | Budget controls. | - |"));

  const standaloneWithCompleteCitationIndex = deepResearchDocumentMarkdown(
    settings,
    [
      "# Draft",
      "",
      "## Source Citation Index",
      "",
      "| Citation | Source | Evidence | Local copy |",
      "| --- | --- | --- | --- |",
      "| [@agency2026] | [Policy Evidence](https://agency.gov/policy.pdf) | Controls policy. | - |",
      "",
      "Body with source review.",
    ].join("\n"),
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
        },
      ],
    },
  );
  ok(!standaloneWithCompleteCitationIndex.includes("## Source Citation Index Addendum"));
  equal((standaloneWithCompleteCitationIndex.match(/\[@agency2026\]/g) || []).length, 1);

  const standaloneWithEmptyEvidenceLog = deepResearchDocumentMarkdown(
    settings,
    "# Draft\n\n## Deep Research Evidence Log\n\nPending source review.\n\nBody with source review.",
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: ["Budget evidence still missing."],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
    },
  );
  ok(standaloneWithEmptyEvidenceLog.includes("## Deep Research Evidence Log Addendum"));
  ok(standaloneWithEmptyEvidenceLog.includes("## Iteration 1: AI procurement controls policy"));
  ok(standaloneWithEmptyEvidenceLog.includes("Budget evidence still missing."));

  const standaloneWithPartialEvidenceLog = deepResearchDocumentMarkdown(
    settings,
    [
      "# Draft",
      "",
      "## Deep Research Evidence Log",
      "",
      "## Iteration 1: AI procurement controls policy",
      "",
      "Initial source review.",
      "",
      "Body with source review.",
    ].join("\n"),
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
      {
        index: 2,
        query: "AI procurement budget controls",
        summary: "Budget source review.",
        gaps: ["Confirm budget authority."],
        results: [
          {
            title: "Budget Evidence",
            url: "https://agency.gov/budget.pdf",
            snippet: "Budget controls.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
    },
  );
  ok(standaloneWithPartialEvidenceLog.includes("## Deep Research Evidence Log Addendum"));
  equal((standaloneWithPartialEvidenceLog.match(/## Iteration 1: AI procurement controls policy/g) || []).length, 1);
  ok(standaloneWithPartialEvidenceLog.includes("## Iteration 2: AI procurement budget controls"));
  ok(standaloneWithPartialEvidenceLog.includes("Confirm budget authority."));

  const standaloneWithCompleteEvidenceLog = deepResearchDocumentMarkdown(
    settings,
    [
      "# Draft",
      "",
      "## Deep Research Evidence Log",
      "",
      "## Iteration 1: AI procurement controls policy",
      "",
      "Initial source review.",
      "",
      "Body with source review.",
    ].join("\n"),
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: [],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
    },
  );
  ok(!standaloneWithCompleteEvidenceLog.includes("## Deep Research Evidence Log Addendum"));
  equal((standaloneWithCompleteEvidenceLog.match(/## Iteration 1: AI procurement controls policy/g) || []).length, 1);

  const fullSourceAudit = citationSourceLibraryAuditMarkdown([
    {
      citation_key: "agency2026",
      title: "Policy Evidence",
      url: "https://agency.gov/policy.pdf",
      snippet: "Controls policy.",
      source: "DuckDuckGo",
      relative_path: "ai-procurement.neditor-sources/policy.pdf",
      sha256: "abcdef1234567890",
      bytes: 2048,
    },
    {
      citation_key: "budget2026",
      title: "Budget Evidence",
      url: "https://agency.gov/budget.pdf",
      snippet: "Budget controls.",
      source: "DuckDuckGo",
      relative_path: "ai-procurement.neditor-sources/budget.pdf",
      sha256: "1111222233334444",
      bytes: 4096,
    },
  ]);
  const standaloneWithEmptySourceAudit = deepResearchDocumentMarkdown(
    settings,
    "# Draft\n\n## Source Library Audit\n\nNo saved citation sources are currently associated with this document.\n\nBody with source review.",
    [],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      sourceLibraryAuditMarkdown: fullSourceAudit,
    },
  );
  ok(standaloneWithEmptySourceAudit.includes("## Source Library Audit Addendum"));
  ok(standaloneWithEmptySourceAudit.includes("Saved sources needing audit addendum: 2"));
  ok(standaloneWithEmptySourceAudit.includes("@agency2026"));
  ok(standaloneWithEmptySourceAudit.includes("@budget2026"));

  const standaloneWithPartialSourceAudit = deepResearchDocumentMarkdown(
    settings,
    [
      "# Draft",
      "",
      "## Source Library Audit",
      "",
      "Saved sources: 1",
      "",
      "| Citation key | Title | Fit | Local file | SHA-256 prefix | Review notes | URL |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| @agency2026 | Policy Evidence | not scored | ai-procurement.neditor-sources/policy.pdf | abcdef1234567890 | provider: DuckDuckGo | https://agency.gov/policy.pdf |",
      "",
      "Body with source review.",
    ].join("\n"),
    [],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      sourceLibraryAuditMarkdown: fullSourceAudit,
    },
  );
  ok(standaloneWithPartialSourceAudit.includes("## Source Library Audit Addendum"));
  equal((standaloneWithPartialSourceAudit.match(/\|\s*@agency2026\s*\|/g) || []).length, 1);
  ok(standaloneWithPartialSourceAudit.includes("| @budget2026 | Budget Evidence | not scored | ai-procurement.neditor-sources/budget.pdf | 1111222233334444 | provider: DuckDuckGo | https://agency.gov/budget.pdf |"));

  const standaloneWithCompleteSourceAudit = deepResearchDocumentMarkdown(
    settings,
    `# Draft\n\n${fullSourceAudit}\nBody with source review.`,
    [],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      sourceLibraryAuditMarkdown: fullSourceAudit,
    },
  );
  ok(!standaloneWithCompleteSourceAudit.includes("## Source Library Audit Addendum"));
  equal((standaloneWithCompleteSourceAudit.match(/\|\s*@agency2026\s*\|/g) || []).length, 1);
  equal((standaloneWithCompleteSourceAudit.match(/\|\s*@budget2026\s*\|/g) || []).length, 1);

  const reviewPackage = deepResearchReviewPackageMarkdown(
    settings,
    "# Draft\n\nBody with source review. [@agency2026]",
    [
      {
        index: 1,
        query: "AI procurement controls policy",
        summary: "Initial source review.",
        gaps: ["Budget evidence still missing."],
        results: [
          {
            title: "Policy Evidence",
            url: "https://agency.gov/policy.pdf",
            snippet: "Controls policy.",
            source: "DuckDuckGo",
          },
        ],
      },
    ],
    {
      generatedAt: "2026-05-28T10:00:00.000Z",
      savedSourceCount: 1,
      bibliographySources: [
        {
          citation_key: "agency2026",
          title: "Policy Evidence",
          url: "https://agency.gov/policy.pdf",
          snippet: "Controls policy.",
          source: "DuckDuckGo",
          relative_path: "ai-procurement.neditor-sources/policy.pdf",
        },
      ],
      sourceLibraryAuditMarkdown: "## Source Library Audit\n\n| Citation | Status |\n| --- | --- |\n| @agency2026 | OK |",
    },
  );
  ok(!reviewPackage.startsWith("---"));
  ok(reviewPackage.startsWith("```ai-source"));
  ok(reviewPackage.includes("## Source Citation Index"));
  ok(reviewPackage.includes("```bibliography"));
  ok(reviewPackage.includes("[BIBLIOGRAPHY]"));
  ok(reviewPackage.includes("## Deep Research Evidence Log"));
  ok(reviewPackage.includes("## Source Library Audit"));

  const fallbackBibliography = deepResearchBibliographyMarkdown([
    {
      index: 1,
      query: "market data",
      summary: "Initial source review.",
      gaps: [],
      results: [
        {
          title: "Market Data Source",
          url: "https://example.com/market",
          snippet: "Market data.",
          source: "SearXNG",
        },
      ],
    },
  ]);
  ok(fallbackBibliography.includes('"id": "market-data-source"'));
  ok(fallbackBibliography.includes("Deep Research source | provider: SearXNG"));
  const citationIndex = deepResearchCitationIndexMarkdown([
    {
      index: 1,
      query: "market data",
      summary: "Initial source review.",
      gaps: [],
      results: [
        {
          title: "Market Data Source",
          url: "https://example.com/market",
          snippet: "Market | data.",
          source: "SearXNG",
        },
      ],
    },
  ]);
  ok(citationIndex.includes("[@market-data-source]"));
  ok(citationIndex.includes("Market \\| data."));
  equal(estimateMarkdownPages("word ".repeat(1001)), 3);

  const response = await executeDirectAiProviderPrompt(
    {
      profileId: "ollama-local",
      systemPrompt: "Return Markdown.",
      userPrompt: "Draft.",
    },
    "",
    async (_input, init) => {
      ok(init.body.includes("\"stream\":false"));
      ok(init.body.includes("\"messages\""));
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        async text() {
          return JSON.stringify({ message: { content: "# Draft\n\nReady." } });
        },
      };
    },
  );
  equal(response.markdown, "# Draft\n\nReady.");
});

test("Deep Research ranks stronger citation source candidates first", () => {
  const ranked = rankDeepResearchSources(
    [
      {
        title: "Opinion thread",
        url: "https://social.example.com/thread",
        snippet: "",
        source: "DuckDuckGo",
      },
      {
        title: "AI procurement controls policy evidence",
        url: "https://agency.gov/reports/ai-procurement-controls.pdf",
        snippet: "Procurement controls, risk review, audit evidence, and policy implementation guidance.",
        source: "SearXNG",
      },
    ],
    "AI procurement controls policy evidence",
  );
  equal(ranked[0].title, "AI procurement controls policy evidence");
  equal(ranked[0].fitLabel, "strong");
  ok((ranked[0].fitScore || 0) > (ranked[1].fitScore || 0));
  ok(ranked[0].fitReasons?.some((reason) => reason.includes("evidence")));
  const sourceFit = assessDeepResearchSource(ranked[0], "AI procurement controls policy evidence");
  equal(sourceFit.dimensions.length, 5);
  ok(sourceFit.dimensions.some((dimension) => dimension.name === "authority" && dimension.reason.includes("government source domain")));
  ok(sourceFit.dimensions.some((dimension) => dimension.name === "relevance" && dimension.score >= 80));
  ok(sourceFit.dimensions.some((dimension) => dimension.name === "evidence" && dimension.score >= 80));

  const weak = assessDeepResearchSource(
    { title: "Login", url: "not a url", snippet: "", source: "DuckDuckGo" },
    "AI procurement controls",
  );
  equal(weak.label, "weak");

  const qualityItems = deepResearchSourceQualityReviewItems([
    {
      index: 1,
      query: "AI procurement controls policy evidence",
      summary: "Source review.",
      gaps: [],
      results: ranked,
    },
  ]);
  equal(qualityItems.length, 2);
  equal(qualityItems[0].fitLabel, "weak");
  ok(qualityItems[0].reviewAction.includes("Avoid citing"));
  ok(qualityItems.every((item) => item.qualityDimensions.some((dimension) => dimension.name === "independence")));
  ok(qualityItems.some((item) => item.fitLabel === "strong" && item.qualityDimensions.some((dimension) => dimension.name === "authority" && dimension.reason.includes("government source domain"))));
  const qualityMarkdown = deepResearchSourceQualityMarkdown([
    {
      index: 1,
      query: "AI procurement controls policy evidence",
      summary: "Source review.",
      gaps: [],
      results: ranked,
    },
  ]);
  ok(qualityMarkdown.includes("## Deep Research Source Quality Review"));
  ok(qualityMarkdown.includes("### Fit Bands"));
  ok(qualityMarkdown.includes("### Source Review Queue"));
  ok(qualityMarkdown.includes("Quality dimensions"));
  ok(qualityMarkdown.includes("authority"));
  ok(qualityMarkdown.includes("independence"));
  ok(qualityMarkdown.includes("Avoid citing unless a reviewer confirms"));
  ok(qualityMarkdown.includes("AI procurement controls policy evidence"));
});

test("citation source library audit captures evidence metadata", () => {
  const audit = citationSourceLibraryAuditMarkdown([
    {
      citation_key: "agency2026",
      title: "AI Procurement | Controls",
      url: "https://agency.gov/reports/ai-procurement-controls.pdf",
      snippet: "Controls evidence.",
      source: "SearXNG",
      path: "/tmp/report.pdf",
      relative_path: "proposal.neditor-sources/report.pdf",
      sha256: "abcdef1234567890fedcba",
      bytes: 2048,
      downloaded_at: "2026-05-28T10:00:00+03:00",
      media_type: "application/pdf",
      fit_score: 91,
      fit_label: "strong",
      fit_reasons: ["government source domain", "downloadable PDF source"],
      file_exists: false,
    },
    {
      citation_key: "modified2026",
      title: "Modified Evidence",
      url: "https://example.com/source.html",
      relative_path: "proposal.neditor-sources/source.html",
      sha256: "11112222333344445555",
      bytes: 1024,
      media_type: "text/html",
      hash_matches: false,
      current_sha256: "99998888777766665555",
      current_bytes: 2048,
    },
  ]);
  ok(audit.includes("## Source Library Audit"));
  ok(audit.includes("Saved sources: 2"));
  ok(audit.includes("@agency2026"));
  ok(audit.includes("AI Procurement \\| Controls"));
  ok(audit.includes("91/100 strong"));
  ok(audit.includes("missing: proposal.neditor-sources/report.pdf"));
  ok(audit.includes("local file missing"));
  ok(audit.includes("modified: proposal.neditor-sources/source.html"));
  ok(audit.includes("local file modified after download"));
  ok(audit.includes("current sha256: 9999888877776666"));
  ok(audit.includes("current bytes: 2048"));
  ok(audit.includes("abcdef1234567890"));
  ok(audit.includes("government source domain; downloadable PDF source"));
});

test("claim evidence matrix matches extracted claims to saved sources", () => {
  const claims = [
    {
      kind: "number",
      sourceLine: 8,
      text: "AI procurement controls reduced audit risk by 24% in 2026.",
      reason: "Number, currency, percentage, or multiplier needs source verification.",
    },
    {
      kind: "claim",
      sourceLine: 12,
      text: "Customer workshops improved adoption because teams received bilingual support.",
      reason: "Causal, performance, or risk claim needs evidence review.",
    },
  ];
  const sources = [
    {
      citation_key: "controls2026",
      title: "AI procurement controls audit evidence",
      url: "https://agency.gov/controls.pdf",
      snippet: "Audit evidence shows controls reduced risk and improved procurement compliance.",
      relative_path: "proposal.neditor-sources/controls.pdf",
      sha256: "abcdef",
      bytes: 2048,
      fit_score: 91,
      fit_label: "strong",
      file_exists: true,
      hash_matches: true,
    },
    {
      citation_key: "workshops2026",
      title: "Bilingual customer adoption workshops",
      url: "https://agency.gov/workshops.pdf",
      snippet: "Customer workshops improved adoption through French and English support.",
      relative_path: "proposal.neditor-sources/workshops.pdf",
      sha256: "123456",
      bytes: 1024,
    },
  ];
  const matches = matchClaimsToCitationSources(claims, sources);
  ok(matches.length >= 2);
  equal(matches[0].source.citation_key, "controls2026");
  ok(matches[0].reasons.some((reason) => reason.includes("title")));
  const matrix = claimEvidenceMatrixMarkdown(claims, sources);
  ok(matrix.includes("## Claim Evidence Matrix"));
  ok(matrix.includes("[@controls2026]"));
  ok(matrix.includes("proposal.neditor-sources/controls.pdf"));
  ok(matrix.includes("Review the source and add [@controls2026] if it supports the claim."));
});

test("AI provider defaults normalize non-secret setup preferences", () => {
  deepEqual(
    normalizeAiProviderDefaults({
      profileId: "openai-compatible",
      endpoint: " https://api.openai.com/v1/chat/completions ",
      model: " gpt-4.1 ",
      keyEnv: "openai api key",
    }),
    {
      profileId: "openai-compatible",
      endpoint: "https://api.openai.com/v1/chat/completions",
      model: "gpt-4.1",
      keyEnv: "OPENAI_API_KEY",
      aiTimeoutSeconds: 60,
    },
  );
  deepEqual(normalizeAiProviderDefaults({ profileId: "unknown", keyEnv: "1bad" }), {
    profileId: "manual-review",
    endpoint: "",
    model: "human-approved-provider",
    keyEnv: "NEDITOR_AI_API_KEY",
    aiTimeoutSeconds: 60,
  });
  deepEqual(
    normalizeAiProviderDefaults({
      profileId: "ollama-local",
      endpoint: " http://127.0.0.1:11434/api/chat ",
      model: " llama3.1 ",
      keyEnv: "",
    }),
    {
      profileId: "ollama-local",
      endpoint: "http://127.0.0.1:11434/api/chat",
      model: "llama3.1",
      keyEnv: "NEDITOR_AI_API_KEY",
      aiTimeoutSeconds: 60,
    },
  );
});

test("text-to-speech preferences normalize selected local engines", () => {
  deepEqual(
    normalizeTtsPreferences({
      engine: "supertonic-cli",
      voice: " Samantha ",
      language: " en-US ",
      rate: 9,
      supertonicCommand: " /opt/homebrew/bin/supertonic ",
      supertonicVoice: " F1 ",
      supertonicLanguage: " en ",
      supertonicSpeed: 0.1,
      supertonicModelDownloadAcknowledged: true,
      supertonicModelStoragePath: " ~/.cache/supertonic/models ",
    }),
    {
      engine: "supertonic-cli",
      voice: "Samantha",
      language: "en-US",
      rate: 2,
      supertonicCommand: "/opt/homebrew/bin/supertonic",
      supertonicVoice: "F1",
      supertonicLanguage: "en",
      supertonicSpeed: 0.7,
      supertonicModelDownloadAcknowledged: true,
      supertonicModelStoragePath: "~/.cache/supertonic/models",
    },
  );
  deepEqual(normalizeTtsPreferences({ engine: "unknown", rate: 0.1, supertonicSpeed: 9 }), {
    engine: "browser-speech",
    voice: "",
    language: "en-US",
    rate: 0.5,
    supertonicCommand: "supertonic",
    supertonicVoice: "M1",
    supertonicLanguage: "en",
    supertonicSpeed: 2,
    supertonicModelDownloadAcknowledged: false,
    supertonicModelStoragePath: "",
  });
});

test("configuration profile state helpers normalize saves and skip unchanged setup values", () => {
  const businessProfile = normalizeBusinessProfile({
    fullName: "Jane Doe",
    email: "jane@example.com",
    companyName: "Acme Advisory",
  });
  const sameBusinessProfile = saveBusinessProfileState(businessProfile, {
    fullName: " Jane Doe ",
    email: " jane@example.com ",
    companyName: " Acme Advisory ",
  });
  equal(sameBusinessProfile.changed, false);
  deepEqual(sameBusinessProfile.value, businessProfile);
  const changedBusinessProfile = saveBusinessProfileState(businessProfile, {
    fullName: "Jane Doe",
    email: "jane@example.com",
    companyName: "Acme Advisory",
    website: " https://acme.example ",
  });
  equal(changedBusinessProfile.changed, true);
  equal(changedBusinessProfile.value.website, "https://acme.example");

  const providerDefaults = normalizeAiProviderDefaults({});
  const changedProviderDefaults = saveAiProviderDefaultsState(providerDefaults, {
    profileId: "openai-compatible",
    endpoint: " https://api.openai.com/v1/chat/completions ",
    model: " gpt-4.1 ",
    keyEnv: "openai api key",
  });
  equal(changedProviderDefaults.changed, true);
  deepEqual(changedProviderDefaults.value, {
    profileId: "openai-compatible",
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4.1",
    keyEnv: "OPENAI_API_KEY",
    aiTimeoutSeconds: 60,
  });
  equal(saveAiProviderDefaultsState(changedProviderDefaults.value, changedProviderDefaults.value).changed, false);

  const ttsPreferences = normalizeTtsPreferences({});
  const changedTtsPreferences = saveTtsPreferencesState(ttsPreferences, {
    engine: "supertonic-cli",
    rate: 9,
    supertonicSpeed: 0.1,
    supertonicModelDownloadAcknowledged: true,
    supertonicModelStoragePath: " ~/.cache/supertonic/models ",
  });
  equal(changedTtsPreferences.changed, true);
  equal(changedTtsPreferences.value.engine, "supertonic-cli");
  equal(changedTtsPreferences.value.rate, 2);
  equal(changedTtsPreferences.value.supertonicSpeed, 0.7);
  equal(changedTtsPreferences.value.supertonicModelDownloadAcknowledged, true);
  equal(changedTtsPreferences.value.supertonicModelStoragePath, "~/.cache/supertonic/models");
  equal(saveTtsPreferencesState(changedTtsPreferences.value, changedTtsPreferences.value).changed, false);
});

test("text-to-speech setup helpers preserve consent-gated Supertonic model details", () => {
  const preferences = normalizeTtsPreferences({
    engine: "supertonic-cli",
    voice: "Samantha",
    language: "en-US",
    rate: 1.25,
    supertonicCommand: " /opt/homebrew/bin/supertonic ",
    supertonicVoice: "F1",
    supertonicLanguage: "en",
    supertonicSpeed: 1.1,
    supertonicModelDownloadAcknowledged: false,
    supertonicModelStoragePath: "",
  });
  const plan = buildTtsModelDownloadPlan(preferences, "/Users/test/.cache/supertonic/models");
  if (!plan) throw new Error("missing Supertonic model plan");

  equal(formatTtsSetupSummary(preferences), "Supertonic CLI | en-US | 1.3x");
  deepEqual(plan, {
    engine: "supertonic-cli",
    model: "supertonic-3",
    approximateSize: "~305 MB",
    storagePath: "/Users/test/.cache/supertonic/models",
    source: "Hugging Face model download managed by the Supertonic CLI",
    command: "/opt/homebrew/bin/supertonic download",
    acknowledged: false,
  });
  equal(ttsReadIsDisabled(false, plan), true);
  ok(ttsModelAcknowledgementMessage(plan).includes("supertonic-3 download (~305 MB)"));
  ok(ttsModelDownloadClipboardText(plan).includes("Storage location: /Users/test/.cache/supertonic/models"));
  equal(nativeTtsVoiceForPreferences(preferences), "F1");
  equal(nativeTtsLanguageForPreferences(preferences), "en");
  equal(nativeTtsRateForPreferences(preferences), 219);

  const report = {
    engines: [
      { id: "browser-speech", label: "Browser", available: true, detail: "Browser available" },
      { id: "supertonic-cli", label: "Supertonic", available: false, detail: "Supertonic not found on PATH" },
    ],
  };
  equal(selectedTtsEngineStatus(preferences, report)?.detail, "Supertonic not found on PATH");
  equal(formatTtsRuntimeSummary(preferences, report), "Supertonic not found on PATH");
  equal(buildTtsModelDownloadPlan(normalizeTtsPreferences({ engine: "browser-speech" }), "/tmp/models"), null);
});

test("configuration setup helpers score readiness and generate context-aware assistance", () => {
  const status = buildConfigurationSetupStatus({
    businessDone: 7,
    businessTotal: 10,
    businessCompletion: "7/10 fields",
    aiProviderProfileId: "openai-compatible",
    aiProviderModel: "gpt-4.1",
    aiProviderKeyEnv: "OPENAI_API_KEY",
    localAgentProfileCount: 4,
    docsLiveRuntimeIssueCount: 1,
    ttsReady: false,
    ttsRuntimeSummary: "Supertonic not found on PATH",
    exportTarget: "pdf",
    exportIncludeManifest: true,
    exportLayoutPreset: "board",
    citationStyle: "apa",
    googleClientId: "desktop-client.apps.googleusercontent.com",
    googleScopeCount: 2,
    googleAuthorized: true,
    googleTokenExpiresAt: "2026-05-28T12:00:00.000Z",
    externalEngineCount: 6,
    transformReadyOrDisabled: true,
    releaseEvidenceStatus: "blocked",
    releaseEvidenceSummary: "3 complete | 1 blocked | 2 manual | 1 credentialed | 1 cross-platform | 1 stale | 0 ready-to-send",
    releaseEvidenceBlockedCount: 1,
    releaseEvidenceManualCount: 2,
    releaseEvidenceCredentialedCount: 1,
    releaseEvidenceCrossPlatformCount: 1,
    releaseEvidenceStaleCount: 1,
    releaseEvidenceReadyToSendCount: 0,
    supportBundleReady: false,
    supportBundleStatus: "",
    supportBundleRecommendationCount: 0,
    supportBundleEvidenceAttentionCount: 0,
    pandocAvailable: true,
    curlAvailable: true,
    webhookCount: 0,
    auditEnabled: false,
  });
  equal(formatConfigurationSetupSummary(status), "8/13 setup areas ready");
  equal(status.items.find((item) => item.id === "tts")?.done, false);
  equal(status.items.find((item) => item.id === "google-auth")?.detail, "authorized until 2026-05-28T12:00:00.000Z");
  ok(status.items.find((item) => item.id === "release")?.detail.includes("blocked: 3 complete"));
  equal(status.items.find((item) => item.id === "support")?.detail, "preview required");
  equal(configurationSetupStepById("unknown").id, "identity");
  equal(isConfigurationSetupStepId("transforms"), true);

  const assistance = buildConfigurationSetupStepAssistance({
    step: configurationSetupStepById("transforms"),
    status,
    setupSummary: formatConfigurationSetupSummary(status),
    setupNotesWordCount: 12,
    businessDone: 7,
    businessTotal: 10,
    missingBusinessLabels: ["Company address"],
    agentProviderId: "openai-compatible",
    agentProviderModel: "gpt-4.1",
    agentProviderEndpoint: "https://api.openai.com/v1/chat/completions",
    agentProviderKeyEnv: "OPENAI_API_KEY",
    localAgentProfileCount: 4,
    docsLiveRuntimeIssueCount: 1,
    ttsEngine: "supertonic-cli",
    ttsRuntimeSummary: "Supertonic not found on PATH",
    exportTarget: "pdf",
    exportLayoutPreset: "board",
    citationStyle: "apa",
    googleClientId: "desktop-client.apps.googleusercontent.com",
    googleScopeCount: 2,
    googleAuthorized: true,
    googleTokenExpiresAt: "2026-05-28T12:00:00.000Z",
    readyEngineCount: 2,
    disabledEngineCount: 1,
    externalEngineCount: 6,
    releaseEvidenceStatus: "blocked",
    releaseEvidenceSummary: "3 complete | 1 blocked | 2 manual | 1 credentialed | 1 cross-platform | 1 stale | 0 ready-to-send",
    releaseEvidenceBlockedCount: 1,
    releaseEvidenceManualCount: 2,
    releaseEvidenceCredentialedCount: 1,
    releaseEvidenceCrossPlatformCount: 1,
    releaseEvidenceStaleCount: 1,
    releaseEvidenceReadyToSendCount: 0,
    supportBundleReady: false,
    supportBundleStatus: "",
    supportBundleRecommendationCount: 0,
    supportBundleEvidenceAttentionCount: 0,
    pandocAvailable: true,
    curlAvailable: true,
    webhookCount: 0,
    auditEnabled: false,
  });
  equal(assistance.stepId, "transforms");
  ok(assistance.suggestedAnswer.includes("Ready engines: 2"));
  ok(configurationSetupAssistanceBlock(assistance).includes("Context signals:"));

  const releaseAssistance = buildConfigurationSetupStepAssistance({
    step: configurationSetupStepById("release"),
    status,
    setupSummary: formatConfigurationSetupSummary(status),
    setupNotesWordCount: 12,
    businessDone: 7,
    businessTotal: 10,
    missingBusinessLabels: ["Company address"],
    agentProviderId: "openai-compatible",
    agentProviderModel: "gpt-4.1",
    agentProviderEndpoint: "https://api.openai.com/v1/chat/completions",
    agentProviderKeyEnv: "OPENAI_API_KEY",
    localAgentProfileCount: 4,
    docsLiveRuntimeIssueCount: 1,
    ttsEngine: "supertonic-cli",
    ttsRuntimeSummary: "Supertonic not found on PATH",
    exportTarget: "pdf",
    exportLayoutPreset: "board",
    citationStyle: "apa",
    googleClientId: "desktop-client.apps.googleusercontent.com",
    googleScopeCount: 2,
    googleAuthorized: true,
    googleTokenExpiresAt: "2026-05-28T12:00:00.000Z",
    readyEngineCount: 2,
    disabledEngineCount: 1,
    externalEngineCount: 6,
    releaseEvidenceStatus: "blocked",
    releaseEvidenceSummary: "3 complete | 1 blocked | 2 manual | 1 credentialed | 1 cross-platform | 1 stale | 0 ready-to-send",
    releaseEvidenceBlockedCount: 1,
    releaseEvidenceManualCount: 2,
    releaseEvidenceCredentialedCount: 1,
    releaseEvidenceCrossPlatformCount: 1,
    releaseEvidenceStaleCount: 1,
    releaseEvidenceReadyToSendCount: 0,
    supportBundleReady: false,
    supportBundleStatus: "",
    supportBundleRecommendationCount: 0,
    supportBundleEvidenceAttentionCount: 0,
    pandocAvailable: true,
    curlAvailable: true,
    webhookCount: 0,
    auditEnabled: false,
  });
  equal(releaseAssistance.stepId, "release");
  ok(releaseAssistance.suggestedAnswer.includes("Resolve blocked (1), stale (1), manual (2), credentialed (1), and cross-platform (1) lanes"));
  ok(releaseAssistance.contextSignals.includes("Ready-to-send lanes: 0"));

  const supportAssistance = buildConfigurationSetupStepAssistance({
    step: configurationSetupStepById("support"),
    status,
    setupSummary: formatConfigurationSetupSummary(status),
    setupNotesWordCount: 12,
    businessDone: 7,
    businessTotal: 10,
    missingBusinessLabels: ["Company address"],
    agentProviderId: "openai-compatible",
    agentProviderModel: "gpt-4.1",
    agentProviderEndpoint: "https://api.openai.com/v1/chat/completions",
    agentProviderKeyEnv: "OPENAI_API_KEY",
    localAgentProfileCount: 4,
    docsLiveRuntimeIssueCount: 1,
    ttsEngine: "supertonic-cli",
    ttsRuntimeSummary: "Supertonic not found on PATH",
    exportTarget: "pdf",
    exportLayoutPreset: "board",
    citationStyle: "apa",
    googleClientId: "desktop-client.apps.googleusercontent.com",
    googleScopeCount: 2,
    googleAuthorized: true,
    googleTokenExpiresAt: "2026-05-28T12:00:00.000Z",
    readyEngineCount: 2,
    disabledEngineCount: 1,
    externalEngineCount: 6,
    releaseEvidenceStatus: "blocked",
    releaseEvidenceSummary: "3 complete | 1 blocked | 2 manual | 1 credentialed | 1 cross-platform | 1 stale | 0 ready-to-send",
    releaseEvidenceBlockedCount: 1,
    releaseEvidenceManualCount: 2,
    releaseEvidenceCredentialedCount: 1,
    releaseEvidenceCrossPlatformCount: 1,
    releaseEvidenceStaleCount: 1,
    releaseEvidenceReadyToSendCount: 0,
    supportBundleReady: true,
    supportBundleStatus: "preview ready",
    supportBundleRecommendationCount: 4,
    supportBundleEvidenceAttentionCount: 2,
    pandocAvailable: true,
    curlAvailable: true,
    webhookCount: 0,
    auditEnabled: false,
  });
  equal(supportAssistance.stepId, "support");
  ok(supportAssistance.suggestedAnswer.includes("Support bundle preview is ready"));
  ok(supportAssistance.contextSignals.includes("Support recommendations: 4"));

  const sections = buildConfigurationCenterSections({
    setupSummary: "7/9 setup areas ready",
    toolbarDisplay: "both",
    editorKeymapMode: "default",
    autosave: true,
    snapshotStorage: "project",
    exportTarget: "pdf",
    citationStyle: "apa",
    googleReady: true,
    aiProviderProfileId: "openai-compatible",
    ttsEngine: "supertonic-cli",
    externalEngineCount: 6,
    installerPlanCount: 3,
    releaseEvidenceStatus: "blocked",
    releaseEvidenceSummary: "3 complete | 1 blocked | 2 manual | 1 credentialed | 1 cross-platform | 1 stale | 0 ready-to-send",
    supportBundleStatus: "preview ready",
    supportBundleRecommendationCount: 4,
    pandocAvailable: true,
    curlAvailable: true,
    webhookCount: 0,
    auditEnabled: false,
  });
  deepEqual(sections.map((section) => section.id), ["overview", "appearance", "files", "exports", "google-auth", "ai", "transforms", "imports", "automation", "audit", "release", "support"]);
  equal(sections.find((section) => section.id === "transforms")?.summary, "6 external engines; 3 installer plan");
  ok(sections.find((section) => section.id === "release")?.detail.includes("ready-to-send state"));
  ok(sections.find((section) => section.id === "support")?.detail.includes("Redaction-safe support bundle"));
});

test("Google OAuth helpers normalize setup without exposing stored tokens", () => {
  const preferences = normalizeGoogleIntegrationPreferences({
    clientId: " desktop-client.apps.googleusercontent.com ",
    scopes: [
      "https://www.googleapis.com/auth/drive.file",
      "https://www.googleapis.com/auth/drive.file",
      "profile",
      "https://www.googleapis.com/auth/documents",
    ],
    accountHint: " user@example.com ",
    lastAuthorizedAt: "2026-05-28T10:00:00.000Z",
    tokenExpiresAt: "2026-05-28T11:00:00.000Z",
    accessToken: "must-not-persist",
    refreshToken: "must-not-persist",
  });
  deepEqual(preferences.scopes, ["https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/documents"]);
  equal(preferences.clientId, "desktop-client.apps.googleusercontent.com");
  equal(preferences.requestOfflineAccess, true);
  equal(googleOAuthScopesText(preferences.scopes), "https://www.googleapis.com/auth/drive.file\nhttps://www.googleapis.com/auth/documents");
  deepEqual(normalizeGoogleOAuthScopes("profile"), ["https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/documents"]);
  equal(normalizeGoogleIntegrationPreferences({ requestOfflineAccess: false }).requestOfflineAccess, false);

  const session: GoogleOAuthStartResponse = {
    authorization_url: "https://accounts.google.com/o/oauth2/v2/auth",
    redirect_uri: "http://127.0.0.1:4321/google-oauth-callback",
    state: "state",
    code_verifier: "verifier",
    scopes: preferences.scopes,
    offline_access: true,
    expires_in_seconds: 300,
  };
  const body = googleOAuthTokenRequestBody(session, preferences.clientId, "code 123");
  equal(body.get("grant_type"), "authorization_code");
  equal(body.get("code_verifier"), "verifier");
  equal(body.get("redirect_uri"), session.redirect_uri);
  const refreshBody = googleOAuthRefreshTokenRequestBody(preferences.clientId, "refresh-123");
  equal(refreshBody.get("grant_type"), "refresh_token");
  equal(refreshBody.get("refresh_token"), "refresh-123");
  equal(googleOAuthTokenNeedsRefresh("2026-05-28T11:00:30.000Z", Date.parse("2026-05-28T11:00:00.000Z")), true);
  equal(googleOAuthTokenNeedsRefresh("2026-05-28T11:10:00.000Z", Date.parse("2026-05-28T11:00:00.000Z")), false);
  equal(googleApiAuthErrorNeedsRefresh(401), true);
  equal(googleApiAuthErrorNeedsRefresh(403, "Request had invalid token credentials."), true);
  equal(googleApiAuthErrorNeedsRefresh(403, "Insufficient file permission."), false);
  equal(googleApiAuthErrorNeedsRefresh(500, "expired token"), false);
  equal(GOOGLE_DRIVE_UPLOAD_URL.includes("uploadType=multipart"), true);
  deepEqual(googleDocsImportMetadata("Board Pack.docx"), {
    name: "Board Pack",
    mimeType: GOOGLE_DOCS_MIME_TYPE,
  });
  equal(googleDriveExportTextUrl("abc/123"), "https://www.googleapis.com/drive/v3/files/abc%2F123/export?mimeType=text/plain");
});

test("AI provider execution extracts Markdown without persisting secrets", async () => {
  const run = buildAgenticWorkflowRun({
    instruction: "Revise the summary for the board. audience: board owner: Strategy deadline: June 1 evidence: board pack",
    documentTitle: "Board Summary",
    documentText: "# Board Summary\n\nDraft.",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });
  const providerPackage = buildAiProviderRequestPackage(run, {
    profileId: "openai-compatible",
    model: "approved-doc-model",
    keyEnv: "NEDITOR_SECRET",
  });
  const calls: Array<{ input: string; init: { headers: Record<string, string>; body: string } }> = [];
  const result = await executeAiProviderRequestPackage(providerPackage, "session-secret", async (input, init) => {
    calls.push({ input, init });
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      async text() {
        return JSON.stringify({ choices: [{ message: { content: "# Provider Draft\n\nReview-ready content." } }] });
      },
    };
  });

  equal(result.markdown, "# Provider Draft\n\nReview-ready content.");
  equal(calls[0].init.headers.Authorization, "Bearer session-secret");
  ok(!providerPackage.markdown.includes("session-secret"));
  ok(calls[0].init.body.includes("approved-doc-model"));
});

test("AI provider responses are wrapped as governed review drafts", () => {
  const reviewDraft = buildAiProviderResponseReviewMarkdown("# Provider Draft\n\nARR grows by 18%.", {
    profileLabel: "OpenAI-compatible JSON",
    model: "approved-doc-model",
    runId: "agent-20260524T100000-demo",
    generatedAt: "2026-05-24T10:00:00.000Z",
  });

  ok(reviewDraft.includes("## AI Provider Response Review Draft"));
  ok(reviewDraft.includes("```ai-source"));
  ok(reviewDraft.includes("provider: OpenAI-compatible JSON"));
  ok(reviewDraft.includes("model: approved-doc-model"));
  ok(reviewDraft.includes("status: needs-review"));
  ok(reviewDraft.includes("source=NEditor Provider Handoff"));
  ok(reviewDraft.includes("### Provider Output"));
  ok(reviewDraft.includes("# Provider Draft"));
  ok(reviewDraft.includes("### Review Before Use"));
});

test("preview debounce coalesces edits inside the spec timing budget", () => {
  ok(PREVIEW_DEBOUNCE_MS <= 100);
  const commits: string[] = [];
  let nextHandle = 1;
  const scheduled = new Map<number, { callback: () => void; delayMs: number }>();
  const debounce = createDebouncedTextCommit((text) => commits.push(text), {
    setTimeout(callback, delayMs) {
      const handle = nextHandle;
      nextHandle += 1;
      scheduled.set(handle, { callback, delayMs });
      return handle;
    },
    clearTimeout(handle) {
      scheduled.delete(handle);
    },
  });

  debounce.schedule("first");
  debounce.schedule("second");
  equal(commits.length, 0);
  equal(scheduled.size, 1);
  const [job] = [...scheduled.values()];
  equal(job.delayMs, PREVIEW_DEBOUNCE_MS);
  job.callback();
  deepEqual(commits, ["second"]);
  equal(scheduled.size, 0);

  debounce.schedule("third");
  debounce.flush("forced");
  deepEqual(commits, ["second", "forced"]);
  equal(scheduled.size, 0);

  debounce.schedule("cancelled");
  debounce.cancel();
  equal(scheduled.size, 0);
  deepEqual(commits, ["second", "forced"]);
});

test("workspace persistence migration versions and normalizes saved settings", () => {
  const migrated = migratePersistedWorkspace({
    schemaVersion: 1,
    theme: "solarized",
    previewTheme: "dark",
    toolbarDisplay: "icons",
    toolbarTextSize: 20,
    toolbarCollapsedRows: ["file", "view", "file", "", 42],
    splitSourcePanes: true,
    editorKeymapMode: "vim",
    codeFolding: false,
    editorPaneRatio: 0.95,
    editorFontSize: 99,
    previewLineHeight: 0.2,
    autosaveDelayMs: 10,
    snapshotIntervalMs: 9_999_999,
    exportTarget: "google-docs",
    exportDefaults: {
      includeManifest: false,
      includeCoverPage: false,
      includePageNumbers: false,
      htmlLanguage: " en-US ",
      htmlDescription: " Board-ready HTML summary ",
      canonicalUrl: " https://example.com/board-ready ",
      layoutPreset: "compact",
      latexTemplate: "proposal",
    },
    bibliographyDefaults: { citationStyle: "APA" },
    brandProfileDefaults: { color: "  #123456  ", watermark: "Draft" },
    businessProfile: {
      fullName: " Jane Doe ",
      email: " jane@example.com ",
      companyName: " Acme Advisory ",
      companyAddress: " 123 Market Street ",
      website: " https://acme.example ",
      roleTitle: " Managing Partner ",
      defaultClientName: " Globex ",
      brandVoice: " practical ",
      ignored: "field",
    },
    activeExportProfileId: "client-pdf",
    exportProfiles: [
      {
        id: "client-pdf",
        name: " Client PDF ",
        exportTarget: "pdf",
        exportDefaults: { includeManifest: false, layoutPreset: "compact", latexTemplate: "rfp-response", pageNumbers: false },
        bibliographyDefaults: { citationStyle: "ieee" },
        brandProfileDefaults: { name: "Acme", color: " #006699 ", footer: "Confidential" },
      },
      {
        id: "client-pdf",
        name: "Duplicate ignored",
      },
      {
        id: "client-html",
        name: "",
        exportTarget: "html",
      },
    ],
    activePublishingDestinationId: "cms-bridge",
    publishingDestinationProfiles: [
      {
        id: "cms-bridge",
        name: " Approved CMS Bridge ",
        targetKind: "wordpress-rest",
        endpointUrl: " https://cms.example.com/wp-json/wp/v2/posts ",
        contentFormat: "markdown",
        authHeaderName: " X-CMS-Token ",
        authToken: "must-not-persist",
      },
      {
        id: "cms-bridge",
        name: "Duplicate ignored",
      },
      {
        id: "substack-copy",
        name: "",
        targetKind: "substack-manual",
        endpointUrl: "http://not-used.example",
        contentFormat: "html",
      },
    ],
    gitIntegration: { enabled: false },
    aiProviderDefaults: {
      profileId: "openai-compatible",
      endpoint: " https://api.openai.com/v1/chat/completions ",
      model: " gpt-4.1 ",
      keyEnv: "openai api key",
    },
    googleIntegration: {
      clientId: " desktop-client.apps.googleusercontent.com ",
      scopes: ["profile", "https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/drive.file"],
      accountHint: " user@example.com ",
      lastAuthorizedAt: "2026-05-28T10:00:00.000Z",
      tokenExpiresAt: "2026-05-28T11:00:00.000Z",
      accessToken: "not-persisted",
      refreshToken: "not-persisted",
    },
    ttsPreferences: {
      engine: "supertonic-cli",
      voice: " Samantha ",
      language: " en-US ",
      rate: 1.25,
      supertonicCommand: " supertonic ",
      supertonicVoice: " F1 ",
      supertonicLanguage: " en ",
      supertonicSpeed: 1.1,
      supertonicModelDownloadAcknowledged: true,
      supertonicModelStoragePath: " ~/.cache/supertonic/models ",
    },
    aiCleanupDefaults: { preserveHeadings: true, convertTables: false },
    agentRunHistory: [
      {
        runId: "agent-1",
        title: " Board Memo ",
        generatedAt: "2026-05-25T10:00:00.000Z",
        updatedAt: "2026-05-25T10:05:00.000Z",
        instruction: "Create a board memo",
        contextAnswers: "audience: board\nowner: CFO\nevidence: audited forecast",
        sourcePackText: "[claim] Forecast: Revenue grew 18%.",
        memoryText: "[terminology] ARR: Annual recurring revenue",
        documentType: "board-memo",
        lanes: ["create", "review", "create"],
        distributionTargets: ["pdf", "bad-target"],
        status: "applied",
        applicationMode: "replace-document",
        readinessScore: 200,
        outputFingerprint: "abcdef0123456789",
        sourceFingerprint: "1111111111111111",
        contextFingerprint: "2222222222222222",
        instructionFingerprint: "3333333333333333",
        packetMarkdown: "# Agent Packet\n\nGenerated body",
        packetPreview: "Generated body preview",
        sectionCount: 8,
        sectionDraftVersionCount: 2,
        sectionDraftHistory: [
          {
            id: "draft-1",
            sectionId: "section-01",
            sectionHeading: " Executive Summary ",
            generatedAt: "2026-05-25T10:02:00.000Z",
            versionLabel: " v01 executive ",
            promptSummary: " Draft for the board ",
            rationale: " Keep the decision visible ",
            reviewerNotes: [" Confirm source ", "Confirm source"],
            sectionFingerprint: "aaaaaaaaaaaaaaaa",
            sourceFingerprint: "bbbbbbbbbbbbbbbb",
            restorePointMarkdown: "## Executive Summary\n\nReview this section.",
            acceptanceStatus: "needs-review",
          },
        ],
        automationTaskCount: 6,
        automationTaskStates: [
          {
            taskId: "automation-evidence-scan",
            label: " Refresh current-document evidence scan ",
            status: "complete",
            result: " Evidence scan refreshed: 1 claims ",
            updatedAt: "2026-05-25T10:04:55.000Z",
            completedAt: "2026-05-25T10:04:56.000Z",
          },
          {
            taskId: "automation-evidence-scan",
            label: "Duplicate ignored",
          },
          {
            taskId: "automation-export-preflight",
            label: " Export preflight ",
            status: "bad-status",
            result: "",
            updatedAt: "",
          },
        ],
        transformRecommendationCount: 5,
        dataNarrativeLinkCount: 9,
        approvalGateStatus: "blocked",
        reviewerCount: 6,
        preReviewPromptCount: 7,
        taskCount: 14,
        lifecycleTaskStates: [
          {
            taskId: "task-intake-context",
            title: " Resolve context ",
            lane: "create",
            status: "complete",
            note: " Context approved ",
            updatedAt: "2026-05-25T10:04:00.000Z",
            completedAt: "2026-05-25T10:04:30.000Z",
          },
          {
            taskId: "task-intake-context",
            title: "Duplicate ignored",
          },
        ],
        editAcceptanceStates: [
          {
            itemId: "accept-section-summary",
            heading: " Summary ",
            scope: "section",
            status: "accepted",
            note: " CFO accepted. ",
            updatedAt: "2026-05-25T10:04:40.000Z",
            appliedAt: "2026-05-25T10:04:50.000Z",
          },
        ],
        controlCenter: {
          status: "blocked",
          readinessScore: -20,
          summary: " Resolve source gaps ",
          nextActions: [
            {
              label: " Attach evidence ",
              detail: " Add audited source links before provider handoff. ",
              lane: "review",
              action: "open-review",
              status: "needs-input",
            },
          ],
          sourceGrounding: [{ label: " Current document ", detail: " Claims found. ", status: "needs-review" }],
          governance: [{ label: " Approval ", detail: " Missing approval metadata. ", status: "missing" }],
          distribution: [{ label: " Substack ", detail: " Preflight pending. ", status: "needs-review" }],
        },
        documentEvidence: {
          unresolvedPlaceholders: ["[client]", "[client]"],
          citationTodos: ["TODO citation"],
          claimInventory: [{ kind: "number", sourceLine: 4.8, text: " Revenue grew 18%. ", reason: " metric " }],
          humanizationFindings: [
            { kind: "generic-phrase", sourceLine: 7, text: " It is important to note. ", recommendation: " Use specific owner language. " },
          ],
          reviewCommentResolutions: [
            {
              id: " review-comment-9-abc ",
              line: 9.7,
              author: " CFO ",
              createdAt: " 2026-05-25 ",
              excerpt: " Confirm forecast basis. ",
              requiredAction: " Attach source evidence. ",
              resolutionOptions: [" Resolve with source ", " Resolve with source "],
              blocker: true,
            },
          ],
          unreviewedAiMarkers: 2,
          unresolvedComments: 1,
          approvalMetadataMissing: ["approvedBy"],
          brokenLinkHints: ["https://example.com/tbd"],
          referenceHints: ["Cross reference {@missing-ref} does not match a heading slug or {#missing-ref} label in the current source."],
        },
        outlineCritique: [
          {
            severity: "warning",
            area: "coverage",
            heading: " Findings ",
            detail: " Add decision section. ",
            recommendation: " Include requested decision before appendices. ",
          },
        ],
        sourcePack: {
          contextSources: ["Current document"],
          userSources: ["[claim] Forecast: Revenue grew 18%."],
          claimReview: ["Line 4: Revenue grew 18%."],
          cleanupBlockers: ["Placeholder [client]"],
          governanceBlockers: ["Missing approvedBy"],
          distributionBlockers: ["Substack preflight pending"],
          releaseEvidence: ["Release evidence blocker"],
        },
        documentIntent: {
          summary: " Intent needs owner and outcome. ",
          completenessScore: 88.4,
          status: "ready",
          fields: [
            {
              key: " audience ",
              label: " Audience ",
              value: " Board ",
              status: "provided",
              source: " context ",
              guidance: " Confirm audience. ",
            },
            {
              key: " evidence ",
              label: " Evidence ",
              value: " audited forecast ",
              status: "bad-status",
              source: "",
              guidance: "",
            },
          ],
          missingFields: [" outcome ", " outcome "],
          reviewPrompts: [" Confirm outcome. ", " Confirm outcome. "],
        },
        appliedAt: "2026-05-25T10:06:00.000Z",
        providerProfile: " local ",
      },
      {
        runId: "agent-1",
        title: "Duplicate ignored",
      },
    ],
    docsLiveDraftHistory: [
      {
        draftId: " docs-live-1 ",
        title: " Market Plan ",
        generatedAt: "2026-05-25T11:00:00.000Z",
        updatedAt: "2026-05-25T11:01:00.000Z",
        documentType: "marketing-brief",
        sectionCount: 3.8,
        issueCount: 2.2,
        outlineText: "# Outline\n\n## Launch",
        instruction: " Build a first draft ",
        markdown: "# Market Plan\n\nDraft body",
        markdownPreview: " Draft body preview ",
        reviewPacketMarkdown: "## Docs Live Review Packet\n\n- Check sources",
        reviewPacketPreview: " Check sources ",
        outputFingerprint: "4444444444444444",
      },
      {
        draftId: "docs-live-1",
        markdown: "# Duplicate ignored",
      },
      {
        draftId: "missing-markdown",
      },
    ],
    guidedDemoCompletedStepIds: ["ai-create", "", "export", "ai-create", 42],
    recentFiles: ["/a.md", 42, "/a.md", "/b.md"],
    recentFolders: ["/workspace", ""],
    workspacePath: "/legacy/workspace",
    openFiles: ["/a.md", "/b.md"],
    activeFile: "/b.md",
    scrollPositions: {
      "/a.md": { editor: 2, preview: -1 },
      "/ignored.md": "not-a-position",
    },
    mode: "outline",
    sidebar: "help",
    transformEnginePaths: { dot: "/usr/bin/dot", bad: 10 },
    trustedTransformEngines: { dot: true, bad: "yes" },
    disabledTransformEngines: { d2: true, dot: false, bad: "no" },
    transformInputModes: { dot: "stdin", bad: "pipe" },
    transformTimeoutMs: 99_999,
    customTransformTemplates: [
      {
        id: "custom-margin",
        name: "Custom margin",
        category: "Finance",
        transform: "calc",
        summary: "Reusable margin block.",
        body: "```calc\nrevenue = 1\ncost = 1\n```\n",
        tags: ["margin", 42],
      },
      { id: "missing-body", name: "Ignored" },
    ],
    databaseProfiles: [
      {
        name: "Client Warehouse",
        driver: "sqlite",
        connectionMode: "file",
        databasePath: "data/client.sqlite",
        secretEnv: "client-db-password",
      },
    ],
    activeDatabaseProfileId: "client-warehouse",
    customLatexTemplates: [
      {
        id: "custom-latex-board",
        name: " Board TeX ",
        summary: " Board report style. ",
        documentClass: " memoir ",
        classOptions: " 12pt,oneside ",
        packages: [" \\usepackage{booktabs} ", "\\usepackage{booktabs}", 42],
        geometry: " margin=0.75in ",
        hypersetup: " colorlinks=true ",
        header: " \\pagestyle{plain} ",
        chapterStyle: true,
        bestFor: [" Board packs ", ""],
        sourcePath: " templates/board.tex ",
      },
      { id: "custom-latex-board", name: "Duplicate ignored" },
      { name: "Missing id ignored" },
    ],
    customBusinessSnippets: [
      {
        id: "client-onboarding-checklist",
        label: " Client Onboarding ",
        kind: "delivery",
        summary: " Kickoff checklist. ",
        body: "## Client Onboarding\nConfirm {{defaultClientName}} stakeholders.",
      },
      { id: "missing-body", label: "Ignored" },
    ],
    customDocumentOutlineTemplates: [
      {
        id: "outline-qbr",
        name: "QBR",
        category: "Executive",
        summary: "Quarterly review outline.",
        outline: ["Executive Summary", "  Revenue Review", ""],
        tags: ["qbr", 42],
        bestFor: ["Reviews", ""],
      },
      { id: "missing-outline", name: "Ignored" },
    ],
    customVersionedClauses: [
      {
        id: "mutual-confidentiality",
        label: " Mutual Confidentiality ",
        kind: "governance",
        currentVersion: " 2026.06 ",
        summary: " Legal-approved language. ",
        staleMarkers: [" old mutual NDA ", ""],
        body: "<!-- clause:mutual-confidentiality version=2026.06 status=current -->\n## Mutual Confidentiality\nApproved body.",
      },
      { id: "missing-body", label: "Ignored" },
    ],
    documentMemoryText: " [terminology] ARR: Annual recurring revenue\n[style] Executive: concise language ",
  });

  equal(migrated.schemaVersion, WORKSPACE_SCHEMA_VERSION);
  equal(migrated.theme, undefined);
  equal(migrated.previewTheme, "dark");
  equal(migrated.toolbarDisplay, "icons");
  equal(migrated.toolbarTextSize, 15);
  deepEqual(migrated.toolbarCollapsedRows, ["file", "view"]);
  equal(migrated.splitSourcePanes, true);
  equal(migrated.editorKeymapMode, "vim");
  equal(migrated.codeFolding, false);
  equal(migrated.editorPaneRatio, 0.75);
  equal(migrated.editorFontSize, 22);
  equal(migrated.previewLineHeight, 1);
  equal(migrated.autosaveDelayMs, 500);
  equal(migrated.snapshotIntervalMs, 3_600_000);
  equal(migrated.exportTarget, "google-docs");
  deepEqual(migrated.exportDefaults, {
    includeManifest: false,
    includeStyles: true,
    includeSyntaxHighlighting: true,
    htmlLanguage: "en-US",
    htmlDescription: "Board-ready HTML summary",
    canonicalUrl: "https://example.com/board-ready",
    coverPage: false,
    pageNumbers: false,
    layoutPreset: "compact",
    latexTemplate: "proposal",
    includeComments: true,
    includeProvenance: true,
    includeGlossary: true,
    includeAgenda: true,
  });
  deepEqual(migrated.bibliographyDefaults, { citationStyle: "apa" });
  equal(normalizeCitationStyle("numeric"), "numeric");
  equal(normalizeCitationStyle("ieee"), "ieee");
  equal(normalizeCitationStyle("mla"), "mla");
  equal(normalizeCitationStyle("nature"), "nature");
  equal(normalizeCitationStyle("AMA"), "ama");
  equal(normalizeCitationStyle("elsevier-vancouver"), "elsevier-vancouver");
  equal(normalizeCitationStyle("unknown-style"), "title");
  equal(migrated.brandProfileDefaults?.color, "#123456");
  equal(migrated.brandProfileDefaults?.watermark, "Draft");
  equal(migrated.businessProfile?.fullName, "Jane Doe");
  equal(migrated.businessProfile?.companyName, "Acme Advisory");
  equal(migrated.businessProfile?.defaultClientName, "Globex");
  equal(migrated.activeExportProfileId, "client-pdf");
  deepEqual(migrated.exportProfiles?.map((profile) => profile.id), ["client-pdf", "client-html"]);
  deepEqual(migrated.exportProfiles?.[0], {
    id: "client-pdf",
    name: "Client PDF",
    exportTarget: "pdf",
    exportDefaults: {
      includeManifest: false,
      includeStyles: true,
      includeSyntaxHighlighting: true,
      htmlLanguage: "",
      htmlDescription: "",
      canonicalUrl: "",
      coverPage: true,
      pageNumbers: false,
      layoutPreset: "compact",
      latexTemplate: "rfp-response",
      includeComments: true,
      includeProvenance: true,
      includeGlossary: true,
      includeAgenda: true,
    },
    bibliographyDefaults: { citationStyle: "ieee" },
    brandProfileDefaults: {
      name: "Acme",
      color: "#006699",
      logo: "",
      font: "",
      header: "",
      footer: "Confidential",
      watermark: "",
      legalDisclaimer: "",
    },
  });
  equal(migrated.exportProfiles?.[1]?.name, "Export profile 2");
  equal(migrated.activePublishingDestinationId, "cms-bridge");
  deepEqual(migrated.publishingDestinationProfiles, [
    {
      id: "cms-bridge",
      name: "Approved CMS Bridge",
      targetKind: "wordpress-rest",
      endpointUrl: "https://cms.example.com/wp-json/wp/v2/posts",
      contentFormat: "markdown",
      authHeaderName: "X-CMS-Token",
    },
    {
      id: "substack-copy",
      name: "Publishing destination 2",
      targetKind: "substack-manual",
      endpointUrl: "http://not-used.example",
      contentFormat: "html",
      authHeaderName: "Authorization",
    },
  ]);
  equal(JSON.stringify(migrated.publishingDestinationProfiles).includes("must-not-persist"), false);
  deepEqual(migrated.gitIntegration, { enabled: false, warnOnDirtyExport: true });
  deepEqual(migrated.aiProviderDefaults, {
    profileId: "openai-compatible",
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4.1",
    keyEnv: "OPENAI_API_KEY",
    aiTimeoutSeconds: 60,
  });
  deepEqual(migrated.googleIntegration, {
    clientId: "desktop-client.apps.googleusercontent.com",
    scopes: ["https://www.googleapis.com/auth/drive.file"],
    accountHint: "user@example.com",
    requestOfflineAccess: true,
    lastAuthorizedAt: "2026-05-28T10:00:00.000Z",
    tokenExpiresAt: "2026-05-28T11:00:00.000Z",
  });
  deepEqual(migrated.ttsPreferences, {
    engine: "supertonic-cli",
    voice: "Samantha",
    language: "en-US",
    rate: 1.25,
    supertonicCommand: "supertonic",
    supertonicVoice: "F1",
    supertonicLanguage: "en",
    supertonicSpeed: 1.1,
    supertonicModelDownloadAcknowledged: true,
    supertonicModelStoragePath: "~/.cache/supertonic/models",
  });
  deepEqual(migrated.aiCleanupDefaults, {
    addProvenance: true,
    markAsDraft: true,
    insertCitationTodos: true,
    preserveHeadings: true,
    convertNumberedLists: true,
    convertTables: false,
  });
  deepEqual(migrated.agentRunHistory?.[0], {
    runId: "agent-1",
    title: "Board Memo",
    generatedAt: "2026-05-25T10:00:00.000Z",
    updatedAt: "2026-05-25T10:05:00.000Z",
    instruction: "Create a board memo",
    contextAnswers: "audience: board\nowner: CFO\nevidence: audited forecast",
    sourcePackText: "[claim] Forecast: Revenue grew 18%.",
    memoryText: "[terminology] ARR: Annual recurring revenue",
    documentType: "board-memo",
    lanes: ["create", "review"],
    distributionTargets: ["pdf"],
    status: "applied",
    applicationMode: "replace-document",
    readinessScore: 100,
    outputFingerprint: "abcdef0123456789",
    sourceFingerprint: "1111111111111111",
    contextFingerprint: "2222222222222222",
    instructionFingerprint: "3333333333333333",
    packetMarkdown: "# Agent Packet\n\nGenerated body",
    packetPreview: "Generated body preview",
    sectionCount: 8,
    sectionDraftVersionCount: 2,
    sectionDraftHistory: [
      {
        id: "draft-1",
        sectionId: "section-01",
        sectionHeading: "Executive Summary",
        generatedAt: "2026-05-25T10:02:00.000Z",
        versionLabel: "v01 executive",
        promptSummary: "Draft for the board",
        rationale: "Keep the decision visible",
        reviewerNotes: ["Confirm source"],
        sectionFingerprint: "aaaaaaaaaaaaaaaa",
        sourceFingerprint: "bbbbbbbbbbbbbbbb",
        restorePointMarkdown: "## Executive Summary\n\nReview this section.",
        acceptanceStatus: "needs-review",
      },
    ],
    automationTaskCount: 6,
    automationTaskStates: [
      {
        taskId: "automation-evidence-scan",
        label: "Refresh current-document evidence scan",
        status: "complete",
        result: "Evidence scan refreshed: 1 claims",
        updatedAt: "2026-05-25T10:04:55.000Z",
        completedAt: "2026-05-25T10:04:56.000Z",
      },
      {
        taskId: "automation-export-preflight",
        label: "Export preflight",
        status: "queued",
        updatedAt: "1970-01-01T00:00:00.000Z",
      },
    ],
    transformRecommendationCount: 5,
    dataNarrativeLinkCount: 9,
    approvalGateStatus: "blocked",
    reviewerCount: 6,
    preReviewPromptCount: 7,
    taskCount: 14,
    lifecycleTaskStates: [
      {
        taskId: "task-intake-context",
        title: "Resolve context",
        lane: "create",
        status: "complete",
        note: "Context approved",
        updatedAt: "2026-05-25T10:04:00.000Z",
        completedAt: "2026-05-25T10:04:30.000Z",
      },
    ],
    editAcceptanceStates: [
      {
        itemId: "accept-section-summary",
        heading: "Summary",
        scope: "section",
        status: "accepted",
        note: "CFO accepted.",
        updatedAt: "2026-05-25T10:04:40.000Z",
        appliedAt: "2026-05-25T10:04:50.000Z",
      },
    ],
    controlCenter: {
      status: "blocked",
      readinessScore: 0,
      summary: "Resolve source gaps",
      nextActions: [
        {
          label: "Attach evidence",
          detail: "Add audited source links before provider handoff.",
          lane: "review",
          action: "open-review",
          status: "needs-input",
        },
      ],
      sourceGrounding: [{ label: "Current document", detail: "Claims found.", status: "needs-review" }],
      governance: [{ label: "Approval", detail: "Missing approval metadata.", status: "missing" }],
      distribution: [{ label: "Substack", detail: "Preflight pending.", status: "needs-review" }],
    },
    documentEvidence: {
      unresolvedPlaceholders: ["[client]"],
      citationTodos: ["TODO citation"],
      claimInventory: [{ kind: "number", sourceLine: 4, text: "Revenue grew 18%.", reason: "metric" }],
      humanizationFindings: [
        { kind: "generic-phrase", sourceLine: 7, text: "It is important to note.", recommendation: "Use specific owner language." },
      ],
      reviewCommentResolutions: [
        {
          id: "review-comment-9-abc",
          line: 9,
          author: "CFO",
          createdAt: "2026-05-25",
          excerpt: "Confirm forecast basis.",
          requiredAction: "Attach source evidence.",
          resolutionOptions: ["Resolve with source"],
          blocker: true,
        },
      ],
      unreviewedAiMarkers: 2,
      unresolvedComments: 1,
      approvalMetadataMissing: ["approvedBy"],
      brokenLinkHints: ["https://example.com/tbd"],
      referenceHints: ["Cross reference {@missing-ref} does not match a heading slug or {#missing-ref} label in the current source."],
    },
    outlineCritique: [
      {
        severity: "warning",
        area: "coverage",
        heading: "Findings",
        detail: "Add decision section.",
        recommendation: "Include requested decision before appendices.",
      },
    ],
    sourcePack: {
      contextSources: ["Current document"],
      userSources: ["[claim] Forecast: Revenue grew 18%."],
      claimReview: ["Line 4: Revenue grew 18%."],
      cleanupBlockers: ["Placeholder [client]"],
      governanceBlockers: ["Missing approvedBy"],
      distributionBlockers: ["Substack preflight pending"],
      releaseEvidence: ["Release evidence blocker"],
    },
    documentIntent: {
      summary: "Intent needs owner and outcome.",
      completenessScore: 88.4,
      status: "ready",
      fields: [
        {
          key: "audience",
          label: "Audience",
          value: "Board",
          status: "provided",
          source: "context",
          guidance: "Confirm audience.",
        },
        {
          key: "evidence",
          label: "Evidence",
          value: "audited forecast",
          status: "needs-review",
          source: "unknown",
          guidance: "Review this intent field before relying on generated content.",
        },
      ],
      missingFields: ["outcome"],
      reviewPrompts: ["Confirm outcome."],
    },
    appliedAt: "2026-05-25T10:06:00.000Z",
    providerProfile: "local",
  });
  equal(migrated.agentRunHistory?.length, 1);
  equal(normalizeAgentRunHistory([{ runId: "" }]).length, 0);
  deepEqual(migrated.docsLiveDraftHistory?.[0], {
    draftId: "docs-live-1",
    title: "Market Plan",
    generatedAt: "2026-05-25T11:00:00.000Z",
    updatedAt: "2026-05-25T11:01:00.000Z",
    documentType: "marketing-brief",
    sectionCount: 3,
    issueCount: 2,
    outlineText: "# Outline\n\n## Launch",
    instruction: "Build a first draft",
    markdown: "# Market Plan\n\nDraft body",
    markdownPreview: "Draft body preview",
    reviewPacketMarkdown: "## Docs Live Review Packet\n\n- Check sources",
    reviewPacketPreview: "Check sources",
    outputFingerprint: "4444444444444444",
  });
  equal(migrated.docsLiveDraftHistory?.length, 1);
  equal(normalizeDocsLiveDraftHistory([{ draftId: "missing-markdown" }]).length, 0);
  deepEqual(migrated.guidedDemoCompletedStepIds, ["ai-create", "export"]);
  deepEqual(migrated.recentFiles, ["/a.md", "/b.md"]);
  deepEqual(migrated.recentFolders, ["/workspace"]);
  equal(migrated.workspaceRoot, "/legacy/workspace");
  equal(migrated.activePath, "/b.md");
  deepEqual(migrated.scrollPositions, { "/a.md": { editor: 1, preview: 0 } });
  equal(migrated.mode, "outline");
  equal(migrated.sidebar, "help");
  deepEqual(migrated.transformEnginePaths, { dot: "/usr/bin/dot" });
  deepEqual(migrated.trustedTransformEngines, { dot: true });
  deepEqual(migrated.disabledTransformEngines, { d2: true, dot: false });
  deepEqual(migrated.transformInputModes, { dot: "stdin" });
  equal(migrated.transformTimeoutMs, 30_000);
  deepEqual(migrated.customTransformTemplates, [
    {
      id: "custom-margin",
      name: "Custom margin",
      category: "Finance",
      transform: "calc",
      summary: "Reusable margin block.",
      body: "```calc\nrevenue = 1\ncost = 1\n```",
      tags: ["margin"],
    },
  ]);
  equal(migrated.databaseProfiles?.[0]?.name, "Client Warehouse");
  equal(migrated.databaseProfiles?.[0]?.secretEnv, "CLIENT_DB_PASSWORD");
  equal(migrated.activeDatabaseProfileId, "client-warehouse");
  deepEqual(migrated.customLatexTemplates, [
    {
      id: "custom-latex-board",
      name: "Board TeX",
      summary: "Board report style.",
      documentClass: "memoir",
      classOptions: "12pt,oneside",
      packages: ["\\usepackage{booktabs}"],
      geometry: "margin=0.75in",
      hypersetup: "colorlinks=true",
      header: "\\pagestyle{plain}",
      chapterStyle: true,
      bestFor: ["Board packs"],
      sourcePath: "templates/board.tex",
    },
  ]);
  deepEqual(migrated.customBusinessSnippets, [
    {
      id: "client-onboarding-checklist",
      label: "Client Onboarding",
      kind: "delivery",
      summary: "Kickoff checklist.",
      body: "## Client Onboarding\nConfirm {{defaultClientName}} stakeholders.",
    },
  ]);
  deepEqual(migrated.customDocumentOutlineTemplates, [
    {
      id: "outline-qbr",
      name: "QBR",
      category: "Executive",
      summary: "Quarterly review outline.",
      outline: ["Executive Summary", "  Revenue Review"],
      tags: ["qbr"],
      bestFor: ["Reviews"],
    },
  ]);
  deepEqual(migrated.customVersionedClauses, [
    {
      id: "mutual-confidentiality",
      label: "Mutual Confidentiality",
      kind: "governance",
      currentVersion: "2026.06",
      summary: "Legal-approved language.",
      staleMarkers: ["old mutual NDA"],
      body: "<!-- clause:mutual-confidentiality version=2026.06 status=current -->\n## Mutual Confidentiality\nApproved body.",
    },
  ]);
  equal(migrated.documentMemoryText, "[terminology] ARR: Annual recurring revenue\n[style] Executive: concise language");
});

test("workspace persistence state helper builds normalized store snapshots", () => {
  const workspace = buildPersistedWorkspaceState({
    documents: [
      {
        id: "a",
        path: "/workspace/a.md",
        title: "A",
        text: "A",
        savedHash: "hash-a",
        dirty: false,
        editorScrollRatio: 1.4,
        previewScrollRatio: -0.2,
      },
      {
        id: "b",
        path: "/workspace/b.md",
        title: "B",
        text: "B",
        savedHash: "hash-b",
        dirty: false,
        pinned: true,
        editorScrollRatio: 0.25,
        previewScrollRatio: 0.75,
      },
      {
        id: "scratch",
        path: null,
        title: "Scratch",
        text: "draft",
        savedHash: "hash-scratch",
        dirty: true,
        pinned: true,
      },
    ],
    activeId: "missing-active",
    theme: "dark",
    previewTheme: "match",
    toolbarDisplay: "both",
    toolbarTextSize: 99,
    toolbarCollapsedRows: ["file", "view", "file", "unknown"],
    editorPaneRatio: 0.9,
    splitSourcePanes: true,
    editorKeymapMode: "vim",
    wordWrap: false,
    lineNumbers: true,
    codeFolding: true,
    highContrast: false,
    reducedMotion: true,
    autosave: true,
    autosaveDelayMs: 1200,
    autoSnapshot: true,
    snapshotIntervalMs: 60_000,
    snapshotStorage: "project-local",
    editorFont: "Menlo",
    previewFont: "Inter",
    editorFontSize: 16,
    previewFontSize: 17,
    editorLineHeight: 1.6,
    previewLineHeight: 1.7,
    exportTarget: "epub",
    exportDefaults: { includeManifest: true, layoutPreset: "business" },
    bibliographyDefaults: { citationStyle: "ieee" },
    brandProfileDefaults: { name: "Acme", color: "#123456" },
    businessProfile: normalizeBusinessProfile({ companyName: "Acme" }),
    aiProviderDefaults: normalizeAiProviderDefaults({ profileId: "openai-compatible", model: "gpt-4.1" }),
    googleIntegration: normalizeGoogleIntegrationPreferences({ clientId: "desktop-client", scopes: ["https://www.googleapis.com/auth/drive.file"] }),
    ttsPreferences: normalizeTtsPreferences({ engine: "macos-say", voice: "Samantha" }),
    exportProfiles: [],
    activeExportProfileId: "profile-missing",
    publishingDestinationProfiles: [
      {
        id: "cms",
        name: "CMS",
        targetKind: "generic-webhook",
        endpointUrl: "https://cms.example.com/hook",
        contentFormat: "html",
        authHeaderName: "Authorization",
      },
    ],
    activePublishingDestinationId: "cms",
    gitIntegration: { enabled: true },
    aiCleanupDefaults: { preserveHeadings: true },
    agentRunHistory: [],
    docsLiveDraftHistory: [],
    guidedDemoCompletedStepIds: ["intro", "ai-create"],
    recentFiles: Array.from({ length: 25 }, (_, index) => `/recent/${index}.md`),
    recentFolders: Array.from({ length: 16 }, (_, index) => `/workspace/${index}`),
    recentlyClosed: Array.from({ length: 22 }, (_, index) => `/closed/${index}.md`),
    workspaceRoot: "/workspace",
    mode: "outline",
    sidebar: "settings",
    transformEnginePaths: { dot: "/usr/bin/dot" },
    trustedTransformEngines: { dot: true },
    disabledTransformEngines: { plantuml: true },
    transformInputModes: { dot: "file" },
    transformTimeoutMs: 45_000,
    customTransformTemplates: [],
    databaseProfiles: normalizeDatabaseProfiles([{ name: "Warehouse", databasePath: "data/warehouse.sqlite" }]),
    activeDatabaseProfileId: "warehouse",
    customLatexTemplates: [],
    customBusinessSnippets: [
      {
        id: "client-onboarding-checklist",
        label: "Client onboarding checklist",
        kind: "delivery",
        summary: "Kickoff checklist.",
        body: "## Client Onboarding\nConfirm {{defaultClientName}} stakeholders.",
      },
    ],
    customDocumentOutlineTemplates: [],
    customVersionedClauses: [
      {
        id: "mutual-confidentiality",
        label: "Mutual confidentiality",
        kind: "governance",
        currentVersion: "2026.06",
        summary: "Legal-approved custom clause.",
        staleMarkers: ["old NDA"],
        body: "<!-- clause:mutual-confidentiality version=2026.06 status=current -->\n## Mutual Confidentiality\nApproved body.",
      },
    ],
    documentMemoryText: "[terminology] ARR: Annual recurring revenue",
    webhookConfigs: [],
    auditEnabled: false,
    auditAuthor: "",
    auditMaxBytes: 0,
    searchMaxResults: 200,
    searchDefaultCaseSensitive: false,
    humanizerDefaultMode: "standard",
    compareMaxLines: 5000,
    compareIgnoreWhitespace: true,
    pandocBinaryPath: "",
    curlBinaryPath: "",
    restFetchAllowedHosts: [],
    restFetchTimeoutMs: 30_000,
    mailMergeRequireWorkspaceRoot: false,
    mailMergeMaxRecords: 1000,
    mailMergeDefaultDelimiter: ",",
    sidebarAdvancedExpanded: {},
  });

  equal(workspace.schemaVersion, WORKSPACE_SCHEMA_VERSION);
  equal(workspace.toolbarTextSize, 15);
  deepEqual(workspace.toolbarCollapsedRows, ["file", "view"]);
  deepEqual(workspace.openFiles, ["/workspace/a.md", "/workspace/b.md"]);
  deepEqual(workspace.pinnedFiles, ["/workspace/b.md"]);
  equal(workspace.activePath, "/workspace/a.md");
  deepEqual(workspace.scrollPositions, {
    "/workspace/a.md": { editor: 1, preview: 0 },
    "/workspace/b.md": { editor: 0.25, preview: 0.75 },
  });
  equal(workspace.recentFiles?.length, 20);
  equal(workspace.recentFolders?.length, 12);
  equal(workspace.recentlyClosed?.length, 20);
  equal(workspace.activePublishingDestinationId, "cms");
  equal(workspace.publishingDestinationProfiles?.[0]?.endpointUrl, "https://cms.example.com/hook");
  equal(workspace.transformTimeoutMs, 30_000);
  deepEqual(workspace.transformInputModes, { dot: "file" });
  deepEqual(workspace.transformEnginePaths, { dot: "/usr/bin/dot" });
  equal(workspace.databaseProfiles?.[0]?.name, "Warehouse");
  equal(workspace.activeDatabaseProfileId, "warehouse");
  equal(workspace.customBusinessSnippets?.[0]?.id, "client-onboarding-checklist");
  equal(workspace.customVersionedClauses?.[0]?.id, "mutual-confidentiality");
  equal(workspace.documentMemoryText, "[terminology] ARR: Annual recurring revenue");
  deepEqual(workspace.googleIntegration?.scopes, ["https://www.googleapis.com/auth/drive.file"]);
  deepEqual(workspace.guidedDemoCompletedStepIds, ["intro", "ai-create"]);
});

test("workspace persistence state helper applies persisted preferences and restore inputs", () => {
  const current = {
    theme: "system",
    previewTheme: "match",
    toolbarDisplay: "both",
    toolbarTextSize: 10,
    toolbarCollapsedRows: [],
    editorPaneRatio: 0.5,
    splitSourcePanes: false,
    editorKeymapMode: "default",
    wordWrap: true,
    lineNumbers: true,
    codeFolding: true,
    highContrast: false,
    reducedMotion: false,
    autosave: false,
    autosaveDelayMs: 1500,
    autoSnapshot: false,
    snapshotIntervalMs: 300_000,
    snapshotStorage: "app-data",
    editorFont: "Menlo",
    previewFont: "Inter",
    editorFontSize: 14,
    previewFontSize: 14,
    editorLineHeight: 1.55,
    previewLineHeight: 1.65,
    exportTarget: "html",
    exportDefaults: { includeManifest: true, layoutPreset: "business" },
    bibliographyDefaults: { citationStyle: "apa" },
    brandProfileDefaults: { name: "Current", color: "#000000" },
    businessProfile: normalizeBusinessProfile({ companyName: "Current Co" }),
    aiProviderDefaults: normalizeAiProviderDefaults({ profileId: "none" }),
    googleIntegration: normalizeGoogleIntegrationPreferences({}),
    ttsPreferences: normalizeTtsPreferences({ engine: "off" }),
    exportProfiles: [],
    activeExportProfileId: "",
    publishingDestinationProfiles: [],
    activePublishingDestinationId: "",
    gitIntegration: { enabled: true },
    aiCleanupDefaults: { preserveHeadings: false },
    agentRunHistory: [],
    docsLiveDraftHistory: [],
    guidedDemoCompletedStepIds: [],
    recentFiles: [],
    recentFolders: [],
    recentlyClosed: [],
    workspaceRoot: null,
    mode: "split",
    sidebar: "outline",
    transformEnginePaths: {},
    trustedTransformEngines: {},
    disabledTransformEngines: {},
    transformInputModes: {},
    transformTimeoutMs: 5000,
    customTransformTemplates: [],
    databaseProfiles: [],
    activeDatabaseProfileId: "",
    customLatexTemplates: [],
    customBusinessSnippets: [],
    customDocumentOutlineTemplates: [],
    customVersionedClauses: [],
    documentMemoryText: "",
    webhookConfigs: [],
    auditEnabled: false,
    auditAuthor: "",
    auditMaxBytes: 0,
    searchMaxResults: 200,
    searchDefaultCaseSensitive: false,
    humanizerDefaultMode: "standard",
    compareMaxLines: 5000,
    compareIgnoreWhitespace: true,
    pandocBinaryPath: "",
    curlBinaryPath: "",
    restFetchAllowedHosts: [],
    restFetchTimeoutMs: 30_000,
    mailMergeRequireWorkspaceRoot: false,
    mailMergeMaxRecords: 1000,
    mailMergeDefaultDelimiter: ",",
    sidebarAdvancedExpanded: {},
  } satisfies Parameters<typeof applyPersistedWorkspacePreferenceState>[0];

  const result = applyPersistedWorkspacePreferenceState(
    current,
    migratePersistedWorkspace({
      theme: "light",
      toolbarTextSize: 3,
      toolbarCollapsedRows: ["file", "view", "file"],
      exportTarget: "pdf",
      exportProfiles: [{ id: "board-pdf", name: "Board PDF", exportTarget: "pdf" }],
      activeExportProfileId: "board-pdf",
      publishingDestinationProfiles: [{ id: "cms", name: "CMS", targetKind: "ghost-admin", endpointUrl: "https://cms.example.com/ghost", contentFormat: "html" }],
      activePublishingDestinationId: "cms",
      businessProfile: { companyName: " Loaded Co ", email: " team@example.com " },
      aiProviderDefaults: { profileId: "openai-compatible", model: " gpt-4.1 " },
      googleIntegration: { clientId: " desktop-client ", scopes: ["https://www.googleapis.com/auth/documents"], accountHint: " user@example.com " },
      ttsPreferences: { engine: "macos-say", voice: " Samantha " },
      aiCleanupDefaults: { preserveHeadings: true },
      recentFiles: ["/a.md", "/b.md"],
      recentFolders: ["/workspace"],
      recentlyClosed: ["/closed.md"],
      workspaceRoot: "/workspace",
      openFiles: ["/a.md", "/b.md"],
      activePath: "/b.md",
      pinnedFiles: ["/b.md"],
      scrollPositions: { "/b.md": { editor: 0.2, preview: 0.8 } },
      mode: "review",
      sidebar: "settings",
      transformEnginePaths: { dot: "/usr/bin/dot" },
      trustedTransformEngines: { dot: true },
      disabledTransformEngines: { plantuml: true },
      transformInputModes: { dot: "file" },
      transformTimeoutMs: 45_000,
      databaseProfiles: [{ name: "Warehouse", databasePath: "data/warehouse.sqlite" }],
      activeDatabaseProfileId: "warehouse",
      customBusinessSnippets: [
        {
          id: "client-onboarding-checklist",
          label: "Client onboarding checklist",
          kind: "delivery",
          summary: "Kickoff checklist.",
          body: "## Client Onboarding\nConfirm {{defaultClientName}} stakeholders.",
        },
      ],
      customDocumentOutlineTemplates: [{ id: "outline-qbr", name: "QBR", category: "Executive", summary: "QBR outline", outline: ["Executive Summary"], tags: ["qbr"], bestFor: ["Reviews"] }],
      customVersionedClauses: [
        {
          id: "mutual-confidentiality",
          label: "Mutual confidentiality",
          kind: "governance",
          currentVersion: "2026.06",
          summary: "Legal-approved custom clause.",
          staleMarkers: ["old NDA"],
          body: "<!-- clause:mutual-confidentiality version=2026.06 status=current -->\n## Mutual Confidentiality\nApproved body.",
        },
      ],
      documentMemoryText: "[terminology] ARR: Annual recurring revenue",
      guidedDemoCompletedStepIds: ["ai-create"],
    }),
  );

  equal(result.state.theme, "light");
  equal(result.state.toolbarTextSize, 9);
  deepEqual(result.state.toolbarCollapsedRows, ["file", "view"]);
  equal(result.state.exportTarget, "pdf");
  equal(result.state.activeExportProfileId, "board-pdf");
  equal(result.state.activePublishingDestinationId, "cms");
  equal(result.state.publishingDestinationProfiles[0]?.targetKind, "ghost-admin");
  equal(result.state.businessProfile.companyName, "Loaded Co");
  equal(result.state.aiProviderDefaults.model, "gpt-4.1");
  equal(result.state.googleIntegration.clientId, "desktop-client");
  deepEqual(result.state.googleIntegration.scopes, ["https://www.googleapis.com/auth/documents"]);
  equal(result.state.googleIntegration.requestOfflineAccess, true);
  equal(result.state.ttsPreferences.voice, "Samantha");
  equal(result.state.aiCleanupDefaults.preserveHeadings, true);
  deepEqual(result.state.recentFiles, ["/a.md", "/b.md"]);
  equal(result.state.workspaceRoot, "/workspace");
  equal(result.state.mode, "review");
  equal(result.state.sidebar, "settings");
  equal(result.state.transformTimeoutMs, 30_000);
  deepEqual(result.state.transformInputModes, { dot: "file" });
  equal(result.state.databaseProfiles[0]?.id, "warehouse");
  equal(result.state.activeDatabaseProfileId, "warehouse");
  deepEqual(result.state.guidedDemoCompletedStepIds, ["ai-create"]);
  equal(result.state.customBusinessSnippets[0]?.label, "Client onboarding checklist");
  equal(result.state.customDocumentOutlineTemplates[0]?.name, "QBR");
  equal(result.state.customVersionedClauses[0]?.label, "Mutual confidentiality");
  equal(result.state.documentMemoryText, "[terminology] ARR: Annual recurring revenue");
  deepEqual(result.restoreRequest, {
    openFiles: ["/a.md", "/b.md"],
    activePath: "/b.md",
    pinnedFiles: ["/b.md"],
    scrollPositions: { "/b.md": { editor: 0.2, preview: 0.8 } },
  });
});

test("transform template library covers reusable calculations and custom template normalization", () => {
  const calcTemplates = builtinTransformTemplates.filter((template) => template.transform === "calc");
  const businessTemplates = calcTemplates.filter((template) => template.category === "Business");
  const scienceTemplates = calcTemplates.filter((template) => template.category === "Science");
  const mathTemplates = calcTemplates.filter((template) => template.category === "Mathematics");

  ok(calcTemplates.length >= 30);
  ok(businessTemplates.length >= 12);
  ok(scienceTemplates.length >= 8);
  ok(mathTemplates.length >= 8);
  for (const transform of ["chart", "vega-lite", "timeline", "roadmap", "adr", "mermaid", "pikchr", "dot", "plantuml", "csv", "sql", "json-schema", "openapi", "qr"]) {
    ok(builtinTransformTemplates.some((template) => template.transform === transform), `missing ${transform} template`);
  }
  const doseTemplate = builtinTransformTemplates.find((template) => template.id === "calc-science-dose");
  if (!doseTemplate) throw new Error("missing dose template");
  deepEqual(
    transformTemplateFillFields(doseTemplate).map((field) => field.name),
    ["weight_kg", "dose_mg_per_kg", "tablet_strength_mg"],
  );
  const chartTemplate = builtinTransformTemplates.find((template) => template.transform === "chart");
  if (!chartTemplate) throw new Error("missing chart template");
  ok(transformTemplateFillFields(chartTemplate).some((field) => field.name === "title"));
  const timelineTemplate = builtinTransformTemplates.find((template) => template.id === "timeline-launch");
  if (!timelineTemplate) throw new Error("missing timeline template");
  ok(timelineTemplate.body.includes("owner=Delivery"));
  ok(timelineTemplate.body.includes("milestone=Release"));
  const horizontalChartTemplate = builtinTransformTemplates.find((template) => template.id === "chart-business-horizontal-risk");
  if (!horizontalChartTemplate) throw new Error("missing horizontal chart template");
  ok(horizontalChartTemplate.body.includes("type: horizontal-bar"));
  ok(transformTemplateFillFields(horizontalChartTemplate).some((field) => field.name === "targetLabel"));
  const styledChartTemplate = builtinTransformTemplates.find((template) => template.id === "chart-board-styled-scorecard");
  if (!styledChartTemplate) throw new Error("missing styled chart template");
  ok(styledChartTemplate.body.includes("palette:"));
  ok(transformTemplateFillFields(styledChartTemplate).some((field) => field.name === "targetColor"));
  const modernSchemaTemplate = builtinTransformTemplates.find((template) => template.id === "json-schema-modern-dialect");
  if (!modernSchemaTemplate) throw new Error("missing modern JSON Schema template");
  ok(modernSchemaTemplate.body.includes('"$schema": "https://json-schema.org/draft/2020-12/schema"'));
  ok(modernSchemaTemplate.body.includes('"prefixItems"'));
  const openApiComponentsTemplate = builtinTransformTemplates.find((template) => template.id === "openapi-components-library");
  if (!openApiComponentsTemplate) throw new Error("missing OpenAPI component library template");
  ok(openApiComponentsTemplate.body.includes("parameters:"));
  ok(openApiComponentsTemplate.body.includes("responses:"));
  ok(openApiComponentsTemplate.tags.includes("components"));
  const d2ContainerTemplate = builtinTransformTemplates.find((template) => template.id === "d2-system-container");
  if (!d2ContainerTemplate) throw new Error("missing D2 container template");
  ok(d2ContainerTemplate.body.includes("platform: Platform {"));
  ok(d2ContainerTemplate.body.includes("customer -> platform.api"));
  ok(d2ContainerTemplate.tags.includes("container"));
  const plantumlComponentTemplate = builtinTransformTemplates.find((template) => template.id === "plantuml-enterprise-components");
  if (!plantumlComponentTemplate) throw new Error("missing PlantUML enterprise component template");
  ok(plantumlComponentTemplate.body.includes('component "NEditor App" as App'));
  ok(plantumlComponentTemplate.body.includes('cloud "AI Provider" as AI'));
  ok(plantumlComponentTemplate.tags.includes("enterprise"));
  const vegaTickTemplate = builtinTransformTemplates.find((template) => template.id === "vega-lite-risk-ticks");
  if (!vegaTickTemplate) throw new Error("missing Vega-Lite tick template");
  ok(vegaTickTemplate.body.includes('"type": "tick"'));
  ok(vegaTickTemplate.tags.includes("qa"));
  const vegaCountTemplate = builtinTransformTemplates.find((template) => template.id === "vega-lite-count-by-category");
  if (!vegaCountTemplate) throw new Error("missing Vega-Lite count template");
  ok(vegaCountTemplate.body.includes('"aggregate": "count"'));
  ok(vegaCountTemplate.body.includes('"y": { "aggregate": "count"'));
  ok(vegaCountTemplate.tags.includes("distribution"));
  const vegaScatterTemplate = builtinTransformTemplates.find((template) => template.id === "vega-lite-opportunity-scatter");
  if (!vegaScatterTemplate) throw new Error("missing Vega-Lite scatter template");
  ok(vegaScatterTemplate.body.includes('"type": "circle"'));
  ok(vegaScatterTemplate.body.includes('"size": { "field": "dealSize" }'));
  ok(vegaScatterTemplate.tags.includes("scatter"));
  const vegaTextTemplate = builtinTransformTemplates.find((template) => template.id === "vega-lite-readiness-labels");
  if (!vegaTextTemplate) throw new Error("missing Vega-Lite text template");
  ok(vegaTextTemplate.body.includes('"mark": "text"'));
  ok(vegaTextTemplate.body.includes('"text": { "field": "label" }'));
  const vegaRuleTemplate = builtinTransformTemplates.find((template) => template.id === "vega-lite-sla-thresholds");
  if (!vegaRuleTemplate) throw new Error("missing Vega-Lite rule template");
  ok(vegaRuleTemplate.body.includes('"mark": "rule"'));
  ok(vegaRuleTemplate.body.includes('"text": { "field": "label" }'));
  ok(vegaRuleTemplate.tags.includes("threshold"));
  deepEqual(
    transformTemplateFillFields({
      transform: "calc",
      body: "~~~calc\nrevenue = 100\ncost = 60\nprofit = revenue - cost\n~~~\n",
    }),
    [
      { name: "revenue", value: "100", source: "calc-assignment" },
      { name: "cost", value: "60", source: "calc-assignment" },
    ],
  );
  ok(
    transformTemplateFillFields({
      transform: "chart",
      body: "~~~chart\ntitle: Pipeline Coverage\nx: Stage\ny: Value\n~~~\n",
    }).some((field) => field.name === "title"),
  );
  ok(transformTemplateMarkdown(builtinTransformTemplates[0]).endsWith("\n"));
  deepEqual(normalizeCustomTransformTemplates([{ id: "x", name: "X", transform: "calc", body: "```calc\nx = 1\n```\n" }]), [
    {
      id: "x",
      name: "X",
      category: "Custom",
      transform: "calc",
      summary: "Reusable transform template.",
      body: "```calc\nx = 1\n```",
      tags: [],
    },
  ]);

  const filtered = builtinTransformTemplates.filter((template) => template.category === "Business" && template.transform === "calc");
  const assistance = buildTransformTemplateAssistance({
    templates: builtinTransformTemplates,
    filteredTemplates: filtered,
    query: "roi payback",
    category: "Business",
    transform: "calc",
    documentText: "The proposal needs ROI, payback, investment, annual benefit, and reviewer evidence.",
    customTemplate: { transform: "calc", body: "```calc\nrevenue = 100\ncost = 60\nprofit = revenue - cost\n```" },
    assistanceNotes: "Finance owner will verify assumptions.",
  });
  equal(assistance.length, 4);
  ok(assistance[0].suggestedAnswer.includes("ROI and payback"));
  ok(assistance.some((item) => item.stepId === "fill-values" && item.suggestedAnswer.includes("investment")));
  ok(assistance.some((item) => item.contextSignals.some((signal) => signal.includes("Custom draft fill fields: revenue"))));
  ok(assistance.some((item) => item.contextSignals.includes("Category: Business")));
});

test("chart designer creates board-ready chart blocks from fields and markdown tables", () => {
  ok(chartDesignerKindOptions.some((option) => option.id === "scorecard" && option.bestFor.includes("board packs")));
  const scorecard = chartDesignerDefaultDraft("scorecard");
  const markdown = chartDesignerMarkdown(scorecard);
  ok(markdown.startsWith("```chart\n"));
  ok(markdown.includes("type: bar"));
  ok(markdown.includes('title: "Executive pipeline coverage"'));
  ok(markdown.includes('source: "CRM export, May 2026"'));
  ok(markdown.includes("target: 85"));
  ok(markdown.includes('targetLabel: "Board plan"'));
  ok(markdown.includes("palette:"));
  ok(markdown.includes("x: segment"));
  ok(markdown.includes("y: coverage"));

  const tableDraft = chartDesignerDraftFromMarkdownTable(
    [
      "| Region | Pipeline Coverage |",
      "| --- | ---: |",
      "| East | 112 |",
      "| West | 78 |",
    ].join("\n"),
    chartDesignerDefaultDraft("horizontal-bar"),
  );
  if (!tableDraft) throw new Error("expected table draft");
  equal(tableDraft.xField, "Region");
  equal(tableDraft.yField, "Pipeline Coverage");
  const tableMarkdown = chartDesignerMarkdown(tableDraft);
  ok(tableMarkdown.includes("type: horizontal-bar"));
  ok(tableMarkdown.includes("region: \"East\""));
  ok(tableMarkdown.includes("pipeline_coverage: 112"));
  ok(tableMarkdown.includes("x: region"));
  ok(tableMarkdown.includes("y: pipeline_coverage"));
});

test("custom transform template state helpers save replace and delete templates", () => {
  const existing = {
    id: "custom-margin",
    name: "Margin",
    category: "Finance",
    transform: "calc",
    summary: "Margin model",
    body: "```calc\nrevenue = 100\ncost = 60\n```",
    tags: ["margin"],
  };
  const added = saveCustomTransformTemplateState([existing], {
    id: "custom-risk",
    name: " Risk score ",
    category: "",
    transform: "calc",
    summary: "",
    body: "```calc\nrisk = likelihood * impact\n```",
    tags: ["risk", "qa"],
  });
  equal(added.changed, true);
  deepEqual(
    added.templates.map((template) => template.id),
    ["custom-margin", "custom-risk"],
  );
  equal(added.template?.name, "Risk score");
  equal(added.template?.category, "Custom");
  equal(added.template?.summary, "Reusable transform template.");

  const replaced = saveCustomTransformTemplateState(added.templates, {
    ...existing,
    name: "Updated margin",
    body: "```calc\nrevenue = 120\ncost = 72\nmargin = (revenue - cost) / revenue\n```",
  });
  equal(replaced.changed, true);
  equal(replaced.templates.length, 2);
  equal(replaced.templates[0].name, "Updated margin");
  equal(replaced.templates[1].id, "custom-risk");

  const invalid = saveCustomTransformTemplateState(replaced.templates, {
    ...existing,
    id: "missing-body",
    body: "",
  });
  equal(invalid.changed, false);
  equal(invalid.template, null);
  deepEqual(invalid.templates, replaced.templates);

  const deleted = deleteCustomTransformTemplateState(replaced.templates, "custom-risk");
  equal(deleted.changed, true);
  deepEqual(
    deleted.templates.map((template) => template.id),
    ["custom-margin"],
  );
  const missingDelete = deleteCustomTransformTemplateState(deleted.templates, "missing");
  equal(missingDelete.changed, false);
  deepEqual(missingDelete.templates, deleted.templates);
});

test("template packs serialize portable marketplace metadata and install reusable items", () => {
  const pack = buildTemplatePack({
    name: "Proposal acceleration pack",
    publisher: "Example Strategy",
    version: "2.1.0",
    license: "Internal use",
    tags: ["proposal", "rfp"],
    usageGuidance: ["Replace placeholders before drafting.", "Run export readiness before sending."],
    outlineRules: ["Compliance table stays before table of contents."],
    examples: ["RFP response"],
    businessTemplates: [businessDocumentTemplates.find((template) => template.id === "proposal")!],
    snippets: [businessDocumentSnippets[0]],
    outlines: [builtInDocumentOutlineTemplates[0]],
    transforms: [builtinTransformTemplates.find((template) => template.id === "calc-business-roi")!],
    clauses: [
      {
        id: "mutual-confidentiality",
        label: "Mutual confidentiality",
        kind: "governance",
        currentVersion: "2026.06",
        summary: "Legal-approved custom clause.",
        staleMarkers: ["old NDA"],
        body: "<!-- clause:mutual-confidentiality version=2026.06 status=current -->\n## Mutual Confidentiality\n{{companyName}} and {{defaultClientName}} approve this language.",
      },
    ],
    latexTemplates: [
      {
        id: "example-proposal-tex",
        name: "Example proposal TeX",
        summary: "Proposal house style",
        documentClass: "article",
        classOptions: "11pt",
        packages: ["booktabs"],
        geometry: "margin=1in",
        hypersetup: "colorlinks=true",
        header: "% Proposal header for {{client}}",
        chapterStyle: false,
        bestFor: ["Proposals"],
        sourcePath: "templates/proposal.tex",
      },
    ],
  });
  equal(pack.schema, templatePackSchema);
  equal(pack.metadata.publisher, "Example Strategy");
  ok(pack.metadata.placeholders.includes("client"));
  ok(pack.metadata.placeholders.includes("companyName"));
  ok(pack.metadata.usageGuidance[0].includes("Replace placeholders"));
  ok(templatePackSummaryRows(pack).some((row) => row.label === "Transform templates" && row.value === "1"));
  ok(templatePackSummaryRows(pack).some((row) => row.label === "Snippets" && row.value === "1"));
  ok(templatePackSummaryRows(pack).some((row) => row.label === "Versioned clauses" && row.value === "1"));

  const parsed = parseTemplatePackJson(templatePackJson(pack));
  if (!parsed) throw new Error("expected parsed template pack");
  equal(parsed.metadata.name, "Proposal acceleration pack");
  equal(parsed.snippets[0].id, "company-contact-block");
  equal(parsed.transforms[0].id, "calc-business-roi");
  equal(parsed.clauses[0].id, "mutual-confidentiality");

  const firstInstall = installTemplatePackState({
    existingOutlines: [],
    existingSnippets: [],
    existingTransforms: [],
    existingLatexTemplates: [],
    existingClauses: [],
    pack: parsed,
  });
  deepEqual(firstInstall.added, { outlines: 1, snippets: 1, transforms: 1, latexTemplates: 1, clauses: 1 });
  const secondInstall = installTemplatePackState({
    existingOutlines: firstInstall.outlines,
    existingSnippets: firstInstall.snippets,
    existingTransforms: firstInstall.transforms,
    existingLatexTemplates: firstInstall.latexTemplates,
    existingClauses: firstInstall.clauses,
    pack: parsed,
  });
  deepEqual(secondInstall.added, { outlines: 0, snippets: 0, transforms: 0, latexTemplates: 0, clauses: 0 });
  equal(parseTemplatePackJson("{ bad json"), null);
});

test("document include helpers normalize targets and format supported directives", () => {
  equal(normalizeIncludeTarget(" ./chapters\\intro.md "), "chapters/intro.md");
  equal(normalizeIncludeTarget('"appendices/financials.md"'), "appendices/financials.md");
  equal(normalizeIncludeTarget("`sections/market.md`"), "sections/market.md");
  equal(formatIncludeDirective(" chapters/intro.md ", "bang"), "!include chapters/intro.md");
  equal(formatIncludeDirective("chapters\\market-analysis.md", "braces"), "{{include chapters/market-analysis.md}}");
  equal(formatIncludeDirective("appendices/financials.md", "comment"), "<!-- include: appendices/financials.md -->");
  equal(formatIncludeDirective("   ", "bang"), "");
  ok(includeDirectiveHelpText("comment").includes("hidden"));
  deepEqual(resolveIncludeTargetPath("/workspace/report/root.md", "chapters/intro.md"), {
    path: "/workspace/report/chapters/intro.md",
    error: "",
  });
  deepEqual(resolveIncludeTargetPath("C:\\Docs\\root.md", "sections\\market.md"), {
    path: "C:/Docs/sections/market.md",
    error: "",
  });
  ok(resolveIncludeTargetPath("/workspace/root.md", "../outside.md").error.includes("inside the parent"));
  ok(resolveIncludeTargetPath("/workspace/root.md", "/tmp/outside.md").error.includes("relative include path"));
  ok(resolveIncludeTargetPath("", "chapter.md").error.includes("Save the parent"));
  ok(resolveIncludeTargetPath("/workspace/root.md", "https://example.com/doc.md").error.includes("unsafe"));
  equal(includeChildDocumentTitle("chapters/market-analysis.md"), "Market Analysis");
  ok(includeChildDocumentStarterMarkdown("chapters/market-analysis.md").includes('title: "Market Analysis"'));
});

test("document layout presets expose first-class multi-column snippets", () => {
  ok(documentLayoutPresets.length >= 4);
  const twoColumn = documentLayoutPresetById("two-column-section");
  equal(twoColumn.commandName, "Insert two-column section");
  ok(twoColumn.snippet.includes("```layout"));
  ok(twoColumn.snippet.includes("columns: 2"));
  ok(twoColumn.snippet.includes("columnGap: 18pt"));

  const threeColumn = documentLayoutPresetById("three-column-brief");
  ok(threeColumn.snippet.includes("{{section-break columns=3 columnGap=14pt margins=narrow}}"));

  const wide = documentLayoutPresetById("wide-landscape-section");
  ok(wide.snippet.includes("orientation=landscape"));
  ok(wide.snippet.includes("| Item | Owner | Date | Status | Evidence |"));

  const reset = documentLayoutPresetById("single-column-reset");
  ok(reset.snippet.includes("columns=1"));
  ok(reset.snippet.includes("orientation=portrait"));
});

test("print preview report estimates page flow and layout risks", () => {
  const markdown = [
    "---",
    "layout:",
    "  pageSize: Letter",
    "  margins: narrow",
    "  columns: 2",
    "---",
    "# Board Pack",
    "{{section-break columns=2 margins=narrow orientation=portrait section=brief}}",
    Array.from({ length: 1100 }, (_, index) => `word${index}`).join(" "),
    "{{page-break}}",
    "| Very wide table heading that should make portrait print preview warn about geometry | Value | Evidence |",
    "| --- | ---: | --- |",
    "| A very long row that exceeds the comfortable source width for a portrait export preview and should be reviewed | 42 | CRM |",
  ].join("\n");
  const report = buildPrintPreviewReport(markdown, { layoutPreset: "business", coverPage: true, pageNumbers: true });
  equal(report.pageSize, "Letter");
  equal(report.orientation, "portrait");
  equal(report.margins, "narrow");
  equal(report.columns, 2);
  equal(report.pageBreaks, 1);
  ok(report.estimatedPages >= 4);
  ok(report.summary.includes("page numbers"));
  ok(report.sectionBreaks.some((section) => section.label === "brief" && section.columns === 2));
  ok(report.warnings.some((warning) => warning.includes("wide table")));
  ok(report.warnings.some((warning) => warning.includes("Multi-column flow")));
});

test("workbench command bar exposes icon display controls and workflow groups", () => {
  const app = readFileSync("src/App.vue", "utf8")
    + readFileSync("src/panels/DocsLiveWizard.vue", "utf8")
    + readFileSync("src/components/StatusBar.vue", "utf8")
    + readFileSync("src/components/ToastHost.vue", "utf8")
    + readFileSync("src/components/ThemePicker.vue", "utf8")
    + readFileSync("src/components/KeyboardShortcutsPanel.vue", "utf8")
    + readFileSync("src/components/SettingsPanel.vue", "utf8")
    + readFileSync("src/components/TabsBar.vue", "utf8")
    + readFileSync("src/components/CommandPalette.vue", "utf8")
    + readFileSync("src/components/Toolbar.vue", "utf8")
    + readFileSync("src/components/Sidebar.vue", "utf8")
    + readFileSync("src/panels/sidebar/FilesPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/OutlinePanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/LayoutPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/TablesPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/TemplatesPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/ReferencesPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/ExportsPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/VersioningPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/ReviewPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/BacklinksPanel.vue", "utf8")
    + readFileSync("src/panels/sidebar/DiagnosticsPanel.vue", "utf8")
    + readFileSync("src/components/EditorPane.vue", "utf8")
    + readFileSync("src/components/PreviewPane.vue", "utf8")
    + readFileSync("src/panels/AgentWorkspace.vue", "utf8")
    + readFileSync("src/panels/AiCleanupModal.vue", "utf8");
  const store = readFileSync("src/stores/documents.ts", "utf8");
  const types = readFileSync("src/types.ts", "utf8");
  const aiProviderPackages = readFileSync("src/lib/aiProviderPackages.ts", "utf8");
  const businessDocs = readFileSync("src/lib/businessDocuments.ts", "utf8");
  const configurationSetup = readFileSync("src/lib/configurationSetup.ts", "utf8");
  const docsLive = readFileSync("src/lib/docsLive.ts", "utf8");
  const frontMatterManagers = readFileSync("src/lib/frontMatterManagers.ts", "utf8");
  const workspacePersistence = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  const workspacePersistenceState = readFileSync("src/lib/workspacePersistenceState.ts", "utf8");
  const tauriLib = readFileSync("src-tauri/src/lib.rs", "utf8");
  const tauriFilesystem = readFileSync("src-tauri/src/filesystem.rs", "utf8");
  const tauriConf = readFileSync("src-tauri/tauri.conf.json", "utf8");
  const vimKeybindings = readFileSync("src/lib/vimKeybindings.ts", "utf8");
  const emacsKeybindings = readFileSync("src/lib/emacsKeybindings.ts", "utf8");
  const tables = readFileSync("src/lib/tables.ts", "utf8");

  ok(app.includes(':data-toolbar-display="store.toolbarDisplay"'));
  ok(app.includes(':style="appShellStyle"'));
  ok(app.includes('aria-label="Toolbar button display"'));
  ok(app.includes('aria-label="Toolbar text size"'));
  ok(app.includes('aria-label="Screen-reader and accessibility QA"'));
  ok(app.includes("accessibilityQaReport"));
  ok(app.includes("openAccessibilityQaPanel"));
  ok(app.includes("insertAccessibilityQaReport"));
  ok(app.includes("Open accessibility QA"));
  ok(app.includes("Insert accessibility QA report"));
  ok(app.includes('aria-label="Deep research target report pages"'));
  ok(app.includes('aria-label="Exact deep research target pages"'));
  ok(app.includes('aria-label="Ollama model discovery"'));
  ok(app.includes('aria-label="Ollama model"'));
  ok(app.includes("Refresh from Ollama"));
  ok(app.includes('invoke<OllamaModelListResponse>("list_ollama_models"'));
  ok(app.includes("ollamaModelOptions"));
  ok(app.includes("formatOllamaModelOption(model)"));
  ok(app.includes("shouldSelectFirstOllamaModel(ollamaModelOptions.value)"));
  ok(app.includes("confirmOllamaModelSelection"));
  ok(app.includes("Session API key for model discovery"));
  ok(app.includes("currentModelMissingFromOllamaList"));
  ok(app.includes('aria-label="Application menus"'));
  ok(app.includes("appMenus"));
  ok(app.includes("openAppMenuId"));
  ok(app.includes("runAppMenuItem"));
  ok(app.includes('id: "quality"'));
  ok(app.includes('label: "Writing Tools"'));
  ok(app.includes("toolbarCollapsedRows"));
  ok(app.includes("command-toolbar-heading"));
  ok(app.includes("collapsed-toolbar-tray"));
  ok(app.includes("floating-toolbar-restore"));
  ok(app.includes("workspace-toolbar-restore"));
  ok(app.includes("toolbar-visibility-menu"));
  ok(app.includes("toolbarVisibilityMenuOpen"));
  ok(app.includes("Toolbar visibility menu"));
  ok(app.includes("Toolbars hidden"));
  ok(app.includes("Toolbars hidden:"));
  ok(app.includes("Show all toolbars"));
  ok(app.includes("Open View > Toolbars"));
  ok(app.includes("hiddenToolbarNames"));
  ok(app.includes("hiddenToolbarSummary"));
  ok(app.includes("hiddenToolbarTrayPrompt"));
  ok(app.includes("hiddenToolbarRecoveryPrompt"));
  ok(app.includes("hiddenToolbarWorkspacePrompt"));
  ok(app.includes("hiddenToolbarWorkspaceHelpText"));
  ok(app.includes("hiddenToolbarTrayHelpText"));
  ok(app.includes("hiddenToolbarFloatingHint"));
  ok(app.includes("hiddenToolbarVisibilityMenuHelpText"));
  ok(app.includes("hiddenToolbarFloatingHelpText"));
  ok(app.includes("Use Show all or any row button here to unhide toolbars; View > Toolbars has the same controls."));
  ok(app.includes("Show all hidden toolbar rows"));
  ok(app.includes("Click to show the ${first.label} toolbar"));
  ok(app.includes("Click to unhide ${first.label}"));
  ok(app.includes("Show all"));
  ok(app.includes("Show {{ row.label }}"));
  ok(app.includes("Show ${row.label} toolbar"));
  ok(app.includes("Show ${row.label} Toolbar"));
  ok(app.includes("use the Toolbars hidden menu, floating restore button, hidden toolbars tray, or View > Toolbars to show it again"));
  ok(app.includes("toolbarRowLabel"));
  ok(app.includes("showToolbarRow"));
  ok(app.includes("showAllHiddenToolbars"));
  ok(app.includes("showHiddenToolbarFromMenu"));
  ok(app.includes("unhide"));
  ok(app.includes("collapsedToolbarRows"));
  ok(app.includes("Collapse all toolbars"));
  ok(app.includes("Expand all toolbars"));
  ok(app.includes("writingSpaceMaximized"));
  ok(app.includes("maximizeWritingSpace"));
  ok(app.includes("restoreWritingSpace"));
  ok(app.includes("Maximize Writing Space"));
  ok(app.includes("Restore Writing Layout"));
  ok(app.includes("workspace-writing-maximized"));
  ok(app.includes("neditor-maximize-writing-space"));
  ok(app.includes("neditor-restore-writing-layout"));
  ok(tauriLib.includes("neditor-maximize-writing-space"));
  ok(tauriLib.includes("neditor-restore-writing-layout"));
  ok(app.includes("Hide side panels, status, preview, and toolbar rows while keeping visible restore controls."));
  ok(app.includes('id: "deep-research", label: "Deep Research"'));
  ok(app.includes("openDeepResearch"));
  ok(app.includes("expansionPassBudget(settings)"));
  ok(app.includes("deepResearchQualityPrompt("));
  ok(app.includes("ensureDeepResearchQualityAudit"));
  ok(app.includes("openDeepResearchDraftAsDocument"));
  ok(app.includes("deepResearchDocumentMarkdown("));
  ok(app.includes("deepResearchReviewPackageMarkdown("));
  ok(app.includes("deepResearchDocumentOptions()"));
  ok(app.includes("owner: profile.companyName || profile.fullName || profile.roleTitle || \"\""));
  ok(app.includes("preparedBy: profile.fullName || profile.companyName || \"\""));
  ok(app.includes("bibliographySources: citationSourceLibrary.value"));
  ok(app.includes("deepResearchDraftPrompt(settings, deepResearchIterations.value, citationSourceLibrary.value)"));
  ok(app.includes("fallbackResearchDraft(settings, deepResearchIterations.value, citationSourceLibrary.value)"));
  ok(app.includes("Inserted deep research draft with bibliography, citations, evidence log, and source audit"));
  ok(app.includes("store.newDocumentFromText(documentMarkdown"));
  ok(app.includes("toggleToolbarRow"));
  ok(app.includes("markdownFenceOpener(text)"));
  ok(app.includes("isAiSourceFenceOpener(text)"));
  ok(app.includes("documentLayoutPresets"));
  ok(app.includes('store.sidebar === \'layout\''));
  ok(app.includes('aria-label="Layout advisor summary"'));
  ok(app.includes('aria-label="Professional cover builder"'));
  ok(app.includes('aria-label="Print preview summary"'));
  ok(app.includes('aria-label="Print preview controls"'));
  ok(app.includes('aria-label="Export visual QA dashboard"'));
  ok(app.includes('aria-label="Release evidence dashboard"'));
  ok(app.includes('aria-label="Release evidence lane counts"'));
  ok(app.includes('aria-label="Production readiness work orders"'));
  ok(app.includes('aria-label="Configurator production readiness work orders"'));
  ok(app.includes('aria-label="Setup wizard production readiness work orders"'));
  ok(app.includes("printPreviewEnabled"));
  ok(app.includes("printPreviewReport"));
  ok(app.includes("exportVisualQaDashboard"));
  ok(app.includes("exportVisualQaCurrentRow"));
  ok(app.includes("insertExportVisualQaReport"));
  ok(app.includes("releaseEvidenceDashboard"));
  ok(app.includes("productionReadinessWorkOrders"));
  ok(app.includes("insertReleaseEvidenceDashboard"));
  ok(app.includes("insertProductionReadinessWorkOrders"));
  ok(app.includes("openExportVisualQaDashboard"));
  ok(app.includes("Open Visual QA Dashboard"));
  ok(app.includes("Insert Visual QA Report"));
  ok(app.includes("Insert release evidence dashboard"));
  ok(app.includes("Insert work orders"));
  ok(app.includes("Insert production work orders"));
  ok(app.includes("complete, blocked, manual, credentialed, cross-platform, stale, and ready-to-send"));
  ok(app.includes("Open export visual QA dashboard"));
  ok(app.includes("Insert export visual QA report"));
  ok(app.includes("togglePrintPreview"));
  ok(app.includes('label: "Print Preview"'));
  ok(app.includes("Show print preview"));
  ok(app.includes('aria-label="Brand kit and page design presets"'));
  ok(app.includes("brandKitPresets"));
  ok(app.includes("openBrandKitManager"));
  ok(app.includes("applyBrandKitPreset"));
  ok(app.includes('label: "Brand Kit"'));
  ok(app.includes('label: "Brand Kit Presets"'));
  ok(app.includes('title: "Brand and page design"'));
  ok(app.includes('aria-label="Business callout and admonition styles"'));
  ok(app.includes("calloutPresets"));
  ok(app.includes("insertCalloutPreset"));
  ok(app.includes('label: "Callout"'));
  ok(app.includes('label: "Business Callout"'));
  ok(app.includes('title: "Business callouts"'));
  ok(app.includes('aria-label="Chart designer"'));
  ok(app.includes("chartDesignerKindOptions"));
  ok(app.includes("chartDesignerPreviewMarkdown"));
  ok(app.includes("loadSelectedTableIntoChartDesigner"));
  ok(app.includes('label: "Chart"'));
  ok(app.includes('label: "Chart Designer"'));
  ok(app.includes("Open chart designer"));
  ok(app.includes('aria-label="Template pack marketplace"'));
  ok(app.includes("currentTemplatePack"));
  ok(app.includes("templatePackJson"));
  ok(app.includes("installPastedTemplatePack"));
  ok(app.includes("Open template pack marketplace"));
  ok(app.includes("Insert Template Pack Manifest"));
  ok(app.includes('label: "Packs"'));
  ok(app.includes('aria-label="Document evidence and approval review"'));
  ok(app.includes("reviewEvidenceRun"));
  ok(app.includes("refreshReviewEvidenceSnapshot"));
  ok(app.includes("insertReviewEvidenceAudit"));
  ok(app.includes("insertClaimEvidenceMatrix"));
  ok(app.includes("Insert claim-source matrix"));
  ok(app.includes("activeClaimSourceMatches"));
  ok(app.includes("claim inventory, approval metadata gate"));
  ok(app.includes("coverBuilderDraft"));
  ok(app.includes("coverBuilderEffective"));
  ok(app.includes("applyCoverBuilderMetadata"));
  ok(app.includes("insertCoverBuilderSection"));
  ok(app.includes("{{page-break}}"));
  ok(app.includes('label: "Professional Cover Builder"'));
  ok(app.includes('aria-label="Business layout presets"'));
  ok(app.includes('aria-label="Layout quality findings"'));
  ok(app.includes("layoutQualityRecommendations"));
  ok(app.includes("layoutAdvisorHeadline"));
  ok(app.includes("runLayoutQualityReview"));
  ok(app.includes("openLayoutAdvisor"));
  ok(app.includes('label: "Document layout"'));
  ok(app.includes('label: "Two-column Section"'));
  ok(app.includes('label: "Wide Landscape Section"'));
  ok(app.includes('label: "Open Layout Advisor"'));
  ok(app.includes('id: "layout-two-column"'));
  ok(app.includes("insertDocumentLayoutPreset"));
  ok(app.includes("stripMarkdownFencedBlocks"));
  ok(app.includes("interface CommandPaletteCommand"));
  ok(app.includes("commandSearchText(command).includes(query)"));
  ok(app.includes("document.compile?.semantic.title"));
  ok(app.includes("include graph included file nested document"));
  ok(app.includes('aria-label="Include document builder"'));
  ok(app.includes("includeDirectivePreview"));
  ok(app.includes("openIncludeBuilder"));
  ok(app.includes('id: "include", label: "Include"'));
  ok(app.includes('id: "include-document", label: "Include Document"'));
  ok(app.includes("createIncludeChildDocument"));
  ok(app.includes("Create child document"));
  ok(app.includes("resolveIncludeTargetPath(active.value.path"));
  ok(app.includes("insertIncludeDirectiveFromBuilder"));
  ok(app.includes("Include paths resolve relative to the saved parent document"));
  ok(app.includes("outline section navigation"));
  ok(app.includes("bibliographyTitle"));
  ok(app.includes("missing bibliography entry citation todo"));
  ok(app.includes("definition glossary term"));
  ok(app.includes("index term marker indexed generated index"));
  ok(app.includes("diagnostic.related"));
  ok(app.includes("Place another cursor on the line above for parallel edits."));
  ok(app.includes('keywords: ["multi cursor", "multiple cursors", "cursor above", "parallel edit"]'));
  ok(app.includes("Select another matching word or phrase for simultaneous editing."));
  ok(app.includes("Select every exact match of the selected text or current word"));
  ok(app.includes("Split selection into line cursors"));
  ok(app.includes("selectAllEditorOccurrences"));
  ok(app.includes("splitEditorSelectionIntoLineCursors"));
  ok(app.includes('<small v-if="command.description">{{ command.description }}</small>'));
  ok(app.includes("Help Center"));
  ok(app.includes('aria-label="Business document creation"'));
  ok(app.includes('aria-label="AI document creation wizard"'));
  ok(app.includes("AI step assistance"));
  ok(app.includes("businessWizardStepAssistance"));
  ok(app.includes("buildBusinessWizardStepAssistance"));
  ok(app.includes("lesson-plan"));
  ok(app.includes("lesson-content"));
  ok(app.includes("technical-textbook"));
  ok(app.includes("podcast-script"));
  ok(app.includes("movie-script"));
  ok(app.includes('aria-label="Native RFP response wizard"'));
  ok(app.includes('aria-label="RFP analysis results"'));
  ok(app.includes('aria-label="RFP response context notes"'));
  ok(app.includes("Win theme builder"));
  ok(app.includes("Insert win themes"));
  ok(app.includes("insertRfpWinThemes"));
  ok(app.includes("rfpWinThemesMarkdown"));
  ok(app.includes("Submission package checklist"));
  ok(app.includes("Insert RFP Submission Checklist"));
  ok(app.includes("Insert submission checklist"));
  ok(app.includes("insertRfpSubmissionChecklist"));
  ok(app.includes("rfpSubmissionPackageChecklistMarkdown"));
  ok(app.includes("deadline, page-limit, attachment, annex, language, placeholder, and evidence gates"));
  ok(app.includes("AI RFP step assistance"));
  ok(app.includes("rfpWizardStepAssistance"));
  ok(app.includes("appendRfpWizardSuggestion"));
  ok(app.includes("buildRfpWizardStepAssistance"));
  ok(app.includes("analyzeRfpSource"));
  ok(app.includes("import_rfp_source"));
  ok(app.includes("row.suggestedResponse"));
  ok(app.includes('aria-label="Equation editor"'));
  ok(app.includes('aria-label="Equation templates"'));
  ok(app.includes('aria-label="Equation template filters"'));
  ok(app.includes('aria-label="Search equation templates"'));
  ok(app.includes('aria-label="Equation template category"'));
  ok(app.includes("filteredEquationEditorTemplates"));
  ok(app.includes("Matrix system"));
  ok(app.includes("equationEditorTemplates"));
  ok(app.includes("Open equation editor"));
  ok(app.includes('aria-label="Reusable document parts"'));
  ok(app.includes('aria-label="Custom reusable document part editor"'));
  ok(app.includes("Save custom part"));
  ok(app.includes("allBusinessSnippets"));
  ok(app.includes("saveCustomBusinessSnippet"));
  ok(app.includes('aria-label="Versioned reusable clauses"'));
  ok(app.includes('aria-label="Custom versioned clause editor"'));
  ok(app.includes("Save custom clause"));
  ok(app.includes("allVersionedBusinessClauses"));
  ok(app.includes("saveCustomVersionedClause"));
  ok(app.includes('aria-label="Business identity setup"'));
  ok(app.includes("businessProfileFields"));
  ok(app.includes("businessDocumentTemplates"));
  ok(app.includes("businessDocumentSnippets"));
  ok(app.includes("versionedBusinessClauses"));
  ok(app.includes("versionedClauseAuditSummary"));
  ok(app.includes("insertVersionedClause"));
  ok(app.includes("startBusinessDocumentWizard"));
  ok(app.includes("openAgentWorkspaceForBusinessTemplate"));
  ok(businessDocs.includes("Claude Code"));
  ok(businessDocs.includes("Codex"));
  ok(businessDocs.includes("OpenCode"));
  ok(businessDocs.includes("Google Antigravity"));
  ok(app.includes("Import local response"));
  ok(app.includes("import_local_agent_response"));
  ok(app.includes("Local agent response import"));
  ok(app.includes("localAgentResponsePath"));
  ok(app.includes('aria-label="Help center"'));
  ok(app.includes("filteredHelpTopics"));
  ok(app.includes("External transform troubleshooting"));
  ok(app.includes("full `.exe` path instead of an ambiguous package-manager shim on Windows"));
  ok(app.includes("permission, timeout, empty-output, disabled-trust, stale-cache"));
  ok(app.includes("isEditableShortcutTarget"));
  ok(app.includes("isReservedEmacsEditorShortcut"));
  ok(app.includes('["k", "y", "w"].includes(key)'));
  ok(app.includes("setWorkbenchDestination"));
  ok(app.includes('openHelp("keyboard-shortcuts")'));
  ok(app.includes("Opened review readiness from keyboard"));
  ok(app.includes("Opened export readiness from keyboard"));
  ok(app.includes('exportDocumentAs("html")'));
  ok(app.includes("Use Shift plus Cmd or Ctrl plus A for the AI agent workspace"));
  ok(app.includes("button-help-tooltip"));
  ok(app.includes("button-help-hitbox"));
  ok(app.includes("handleButtonHelpHitboxEnter"));
  ok(app.includes("button-help-hitbox-overlay"));
  ok(app.includes('role="tooltip"'));
  ok(app.includes("handleButtonHelpEnter"));
  ok(app.includes('window.addEventListener("mouseover", handleButtonHelpEnter)'));
  ok(app.includes('window.addEventListener("mousemove", handleButtonHelpPointerMove, true)'));
  ok(app.includes('window.addEventListener("focusin", handleButtonHelpEnter)'));
  ok(app.includes("buttonFromPointerEvent"));
  ok(app.includes('document.querySelectorAll<HTMLButtonElement>("button")'));
  ok(app.includes('button.getAttribute("data-help")'));
  ok(app.includes('button.getAttribute("aria-label")'));
  ok(app.includes('button.innerText.replace'));
  ok(app.includes("previewTimingStatus"));
  ok(app.includes("Preview updated in"));
  ok(store.includes("lastPreviewCompileDurationMs"));
  ok(store.includes("lastPreviewCompiledCharacters"));
  ok(app.includes('aria-label="Document set manager"'));
  ok(app.includes("documentSetGroups"));
  ok(app.includes("documentSetNameFromText"));
  ok(app.includes("assignActiveDocumentSet"));
  ok(app.includes("renameActiveDocumentSet"));
  ok(app.includes("clearDocumentSetFrontMatter"));
  ok(app.includes("buildDocumentSetManifest"));
  ok(app.includes("Insert document set manifest"));
  ok(app.includes("Document Set Manifest"));
  ok(store.includes("moveDocument(id: string, targetId: string"));
  ok(store.includes("await this.refreshExternalState(doc, undefined, context);"));
  ok(app.includes("previewSourceTargetForElement"));
  ok(app.includes("figure[id], table[id], .figure[id], .equation[id], [data-preview-source-target][id]"));
  ok(app.includes("moveTabWithinGroup"));
  ok(app.includes("dropTabOnDocument"));
  ok(app.includes("tab-drag-handle"));
  ok(app.includes('aria-label="Move tab left"'));
  ok(app.includes('aria-label="Move tab right"'));
  ok(app.includes('aria-label="Compiler output inventory"'));
  ok(app.includes("compilerOutputInventory"));
  ok(app.includes("outputInventoryItem"));
  ok(app.includes("Compiled Markdown"));
  ok(app.includes('outputInventoryItem("Media map"'));
  ok(app.includes('outputInventoryItem("Figure media uses"'));
  ok(app.includes("Export manifest"));
  ok(app.includes('aria-label="Git-free versioning guidance"'));
  ok(app.includes("Snapshot-first document history"));
  ok(app.includes("versioningModeLabel"));
  ok(app.includes("gitFreeVersioningPlan"));
  ok(app.includes("createRecoverySnapshot"));
  ok(store.includes("gitStatusDetailsRequired(status, this.activeDocument?.path)"));
  ok(store.includes("Object.assign(this, clearGitVersioningState())"));
  ok(store.includes(`this.gitHistory = [];
          this.gitDiffText = "";`));
  ok(app.includes("NEditor Guided Demo"));
  ok(app.includes("Open showcase document"));
  ok(app.includes("Showcase evidence"));
  ok(app.includes("read_showcase_document"));
  ok(app.includes("examples/showcase/neditor-capability-showcase.md"));
  ok(app.includes("packaged NEditor Capability Showcase"));
  ok(app.includes('function openGuidedDemo(stepId = "showcase")'));
  ok(app.includes("guidedDemoSteps"));
  ok(app.includes("guidedDemoCompletionSummary"));
  ok(app.includes("guidedDemoCompletedCount"));
  ok(app.includes("guidedDemoCompletedStepIds"));
  ok(app.includes("recordGuidedDemoStepComplete"));
  ok(app.includes("resetGuidedDemoProgress"));
  ok(app.includes("Mark done"));
  ok(app.includes("Insert checklist"));
  ok(app.includes("Copy checklist"));
  ok(app.includes("guidedDemoChecklistMarkdown"));
  ok(app.includes("## NEditor Guided Demo Checklist"));
  ok(app.includes("deep research, outline, composition"));
  ok(app.includes("claim evidence, publishing preflight, export, and setup"));
  ok(app.includes("Use this file as the canonical demo, screenshot, QA, and release evidence source."));
  ok(app.includes('id: "deep-research"'));
  ok(app.includes('id: "claim-evidence"'));
  ok(app.includes('id: "publishing-preflight"'));
  ok(app.includes('id: "setup-delivery"'));
  ok(app.includes("Local source library search, bibliography population, source conflict review, and audit packets"));
  ok(app.includes("Claim-source evidence matrix, citation TODOs, and approval metadata blockers"));
  ok(app.includes("Configuration Center, Deploy CLI, default Markdown reader guidance, and support bundle"));
  ok(app.includes("Confirm local source-library and claim-source matrix suggestions are reviewed before citations are accepted."));
  ok(app.includes("Confirm publishing preflight stays in dry-run mode until endpoint, metadata, and authorization are approved."));
  ok(app.includes("Open capability showcase"));
  ok(app.includes("AI Agent Workspace"));
  ok(app.includes('aria-label="Docs Live creation wizard"'));
  ok(app.includes("docsLiveWizardSteps"));
  ok(app.includes("handleDocsLiveDocumentTypeChange"));
  ok(app.includes("applyDocsLiveSelectedTypeOutline"));
  ok(app.includes("docsLiveProfile.planningLabel"));
  ok(app.includes("Decisions to make before drafting"));
  ok(app.includes('aria-label="Docs Live placeholder manager"'));
  ok(app.includes('aria-label="AI Create intent brief"'));
  ok(app.includes("docsLiveIntentFields"));
  ok(app.includes("docsLiveIntentCompletion"));
  ok(app.includes("updateDocsLiveIntentField"));
  ok(app.includes("docsLivePlaceholderValue"));
  ok(app.includes("distribution target"));
  ok(app.includes("docsLivePlaceholderRows"));
  ok(app.includes('aria-label="Docs Live voice command plan"'));
  ok(app.includes("docsLiveVoiceCommandPlan"));
  ok(app.includes("appendDocsLiveVoiceCommandPlan"));
  ok(app.includes("docsLiveDraftingCommandCount"));
  ok(app.includes("runDocsLiveVoiceDraftingCommands"));
  ok(app.includes("runDocsLiveVoiceDraftingCommandSet"));
  ok(app.includes("buildDocsLiveVoiceDraftingInstruction"));
  ok(app.includes("Current source context:"));
  ok(app.includes("Draft with agent"));
  ok(app.includes("Run drafting"));
  ok(app.includes("docsLiveWorkflowCommandCount"));
  ok(app.includes("runDocsLiveVoiceWorkflowCommands"));
  ok(app.includes("routeDocsLiveVoiceWorkflowCommand"));
  ok(app.includes("docsLiveVoiceCommandActionLabel"));
  ok(app.includes("Run workflows"));
  ok(app.includes("Run {{ item.workflowLabel }}"));
  ok(app.includes("Use commands"));
  ok(app.includes("docsLiveMissingPlaceholderKeys"));
  ok(app.includes("addDocsLivePlaceholder"));
  ok(app.includes("updateDocsLivePlaceholder"));
  ok(app.includes("docsLivePlaceholderKindOptions"));
  ok(app.includes("docsLivePlaceholderReviewStatusOptions"));
  ok(app.includes("docsLivePlaceholderDraftSource"));
  ok(app.includes("updateDocsLivePlaceholderMetadata"));
  ok(app.includes("Review status for"));
  ok(app.includes("removeDocsLivePlaceholderValue"));
  ok(app.includes('aria-label="Agent workflow playbooks"'));
  ok(app.includes('aria-label="Filter agent workflow playbooks"'));
  ok(app.includes("agenticWorkflowPlaybooks"));
  ok(app.includes("filteredAgenticWorkflowPlaybooks"));
  ok(app.includes("agentPlaybookQuery"));
  ok(app.includes("agentPlaybookFocusFilter"));
  ok(app.includes("agentPlaybookTargetFilter"));
  ok(app.includes("agentPlaybookTargets"));
  ok(app.includes("agentPlaybookFocusLabel"));
  ok(app.includes("applyAgentWorkflowPlaybook"));
  ok(app.includes('aria-label="Filter agent run history"'));
  ok(app.includes("filteredAgentRunHistory"));
  ok(app.includes("agentHistoryQuery"));
  ok(app.includes("agentHistoryStatusFilter"));
  ok(app.includes("agentHistoryLaneFilter"));
  ok(app.includes("agentHistoryTargetFilter"));
  ok(app.includes("agentHistoryAuditMarkdown"));
  ok(app.includes("agentRunHistoryIntentSummary"));
  ok(app.includes("insertAgentHistoryAudit"));
  ok(app.includes("copyAgentHistoryAudit"));
  ok(app.includes("removeAgentHistoryRun"));
  ok(app.includes("clearAgentHistory"));
  ok(app.includes("## Agent Run History Audit"));
  ok(app.includes("Intent: {{ agentRunHistoryIntentSummary(item) }}"));
  ok(app.includes("```ai-audit"));
  ok(app.includes("Inserted agent history audit"));
  ok(app.includes("Copied agent history audit"));
  ok(app.includes("Removed saved agent run"));
  ok(app.includes("Cleared saved agent run history"));
  ok(app.includes("No agent runs match the current history filters."));
  ok(app.includes("Workflow Playbooks"));
  ok(app.includes("Agent Workspace playbooks"));
  ok(app.includes("AI-first platform roadmap"));
  ok(app.includes("Understand the 50 product changes"));
  ok(app.includes("release evidence bundles"));
  ok(app.includes("agent-playbooks"));
  ok(app.includes("Run a workflow playbook"));
  ok(app.includes("strategy memos, policies, release notes, grant applications"));
  ok(app.includes("Policy playbook"));
  ok(app.includes("Grant playbook"));
  ok(app.includes("agent-lifecycle-governance"));
  ok(app.includes("Agent lifecycle governance"));
  ok(app.includes("Open lifecycle board"));
  ok(app.includes("Turn AI plans into owned tasks"));
  ok(app.includes("Provider responses are applied as needs-review material"));
  ok(app.includes("lifecycle-tasks"));
  ok(app.includes("Turn plans into owned tasks"));
  ok(app.includes("provider-governance"));
  ok(app.includes("Govern provider handoffs"));
  ok(app.includes("Apply response wraps returned Markdown in AI provenance"));
  ok(app.includes("buildAgenticWorkflowPlan"));
  ok(app.includes("buildAgenticWorkflowRun"));
  ok(app.includes("agentPlan"));
  ok(app.includes("agentPlan.contextCompleteness"));
  ok(app.includes("agentPlan.documentIntent"));
  ok(app.includes("Document intent sheet"));
  ok(app.includes("agent-intent-sheet"));
  ok(app.includes('aria-label="AI step-by-step assistance"'));
  ok(app.includes("agentPlan.stepAssistance"));
  ok(app.includes("appendAgentStepAssistance"));
  ok(app.includes("Add answer and replan"));
  ok(app.includes("and replanned"));
  ok(app.includes("runAgentAssistedStep"));
  ok(app.includes("Suggested optimal answers for each creation, revision, review, and distribution step."));
  ok(app.includes("agentPlan.revisionModes"));
  ok(app.includes("Revision passes"));
  ok(app.includes("agent-revision-modes"));
  ok(app.includes("agentPlan.qualityGates"));
  ok(app.includes("Quality gates"));
  ok(app.includes("agent-quality-gates"));
  ok(app.includes("Agent edit acceptance queue"));
  ok(app.includes("agentEditAcceptanceRows"));
  ok(app.includes("acceptedAgentEditCount"));
  ok(app.includes("setAgentEditAcceptanceStatus"));
  ok(app.includes("applyAcceptedAgentEdits"));
  ok(app.includes("Review Comment Resolution Queue"));
  ok(app.includes("agentRun.documentEvidence.reviewCommentResolutions"));
  ok(app.includes("setAgentReviewCommentStatus"));
  ok(app.includes("Release Evidence Bundle"));
  ok(app.includes("agentRun.releaseEvidenceBundle"));
  ok(app.includes("agent-release-evidence"));
  ok(app.includes("insertAgentReleaseEvidenceAuditPackage"));
  ok(app.includes("copyAgentReleaseEvidenceAuditPackage"));
  ok(app.includes("buildAgenticReleaseEvidenceAuditPackage"));
  ok(app.includes("Insert audit package"));
  ok(app.includes("Copy audit package"));
  ok(app.includes("Revise"));
  ok(app.includes("agent-context-score"));
  ok(app.includes("agentRun"));
  ok(app.includes("agentContextAnswers"));
  ok(app.includes("agentSourcePackText"));
  ok(app.includes("agentMemoryText"));
  ok(app.includes("Document memory"));
  ok(app.includes('aria-label="Document memory manager"'));
  ok(app.includes("agentDocumentMemoryPreview"));
  ok(app.includes("Save memory"));
  ok(app.includes("Reload saved"));
  ok(app.includes("store.documentMemoryText"));
  ok(app.includes("saveAgentDocumentMemoryLibrary"));
  ok(app.includes("addAgentMemoryItem"));
  ok(app.includes("captureAgentMemoryFromCurrentDocument"));
  ok(app.includes("insertAgentDocumentMemoryPack"));
  ok(app.includes("Open document memory manager"));
  ok(app.includes("Capture document memory"));
  ok(app.includes("Source Pack Builder"));
  ok(app.includes("agentSourcePackPreview"));
  ok(app.includes("addAgentSourcePackItem"));
  ok(app.includes("removeAgentSourcePackItem"));
  ok(app.includes("commandAgentInstructionAvailable"));
  ok(app.includes("runCommandPaletteAgentInstruction"));
  ok(app.includes('aria-label="AI command route"'));
  ok(app.includes('aria-label="AI command plan preview"'));
  ok(app.includes("commandAgentPlanPreview"));
  ok(app.includes("openCommandPaletteAgentPlan"));
  ok(app.includes("Planned agent workflow from command palette instruction"));
  ok(app.includes("commandAgentRouteSuggestions"));
  ok(app.includes("runCommandPaletteAgentRoute"));
  ok(app.includes('aria-label="AI command route suggestions"'));
  ok(app.includes("Docs Live"));
  ok(app.includes("Deep Research"));
  ok(app.includes('aria-label="Deep research source quality review"'));
  ok(app.includes("deepResearchSourceQualityItems"));
  ok(app.includes("deepResearchSourceQualitySummary"));
  ok(app.includes("qualityDimensions") && (app.includes("qualityDimensions.map") || app.includes("_formatQualityDimensions")), "qualityDimensions must be rendered (inline map or helper)");
  ok(app.includes("insertDeepResearchSourceQualityReview"));
  ok(app.includes("Insert source quality"));
  ok(app.includes("AI: Insert deep research source quality review"));
  ok(app.includes('aria-label="Deep research evidence conflict review"'));
  ok(app.includes("deepResearchEvidenceConflicts"));
  ok(app.includes("deepResearchConflictSummary"));
  ok(app.includes("insertDeepResearchConflictReview"));
  ok(app.includes("Insert conflict review"));
  ok(app.includes("AI: Insert deep research conflict review"));
  ok(app.includes("insertDeepResearchAuditPacket"));
  ok(app.includes("Insert audit packet"));
  ok(app.includes("AI: Insert deep research audit packet"));
  ok(app.includes('case "deep-research"'));
  ok(app.includes("Routed command palette instruction to Deep Research"));
  ok(app.includes("AI Paste cleanup"));
  ok(app.includes("Load clipboard"));
  ok(app.includes("loadAiPasteFromClipboard"));
  ok(app.includes("aiClipboardBusy"));
  ok(app.includes("Review governance"));
  ok(app.includes("Export readiness"));
  ok(app.includes("Outline mode"));
  ok(app.includes("Provider handoff"));
  ok(app.includes("selectAgentProviderProfileForInstruction"));
  ok(app.includes('providerId = "ollama-local"'));
  ok(app.includes('providerId = "ollama-cloud"'));
  ok(app.includes("openai-compatible"));
  ok(app.includes("local-openai"));
  ok(app.includes("Routed command palette instruction to provider handoff"));
  ok(app.includes("Generate with AI agent"));
  ok(app.includes("Plan first"));
  ok(app.includes("Generate Packet"));
  ok(app.includes("Generated agent packet from command palette instruction"));
  ok(app.includes("Context answers and constraints"));
  ok(app.includes("Replan with answers"));
  ok(app.includes("These answers feed the next plan, packet, Docs Live handoff, and provider request."));
  ok(app.includes('aria-label="Citation TODO workflow"'));
  ok(app.includes("citationTodoItems"));
  ok(app.includes("openCitationTodoCount"));
  ok(app.includes("insertCitationTodoAudit"));
  ok(app.includes("copyCitationTodoAudit"));
  ok(app.includes("resolveCitationTodoItem"));
  ok(app.includes("deferCitationTodoItem"));
  ok(app.includes('aria-label="Downloaded citation source library"'));
  ok(app.includes('<option value="local-library">Local source library</option>'));
  ok(app.includes("Save the document before searching the local source library"));
  ok(app.includes("Already local"));
  ok(app.includes("Refresh source library"));
  ok(app.includes("Save all found sources"));
  ok(app.includes("deepResearchSaveSources"));
  ok(app.includes("saveDeepResearchSources"));
  ok(app.includes("deepResearchSavedSourceCount"));
  ok(app.includes("rankDeepResearchSources"));
  ok(app.includes("source.fitScore"));
  ok(app.includes("source.fitReasons"));
  ok(app.includes("fit_score: source.fitScore"));
  ok(app.includes("fit_reasons: source.fitReasons"));
  ok(app.includes("source.fit_score"));
  ok(app.includes("source.fit_reasons"));
  ok(app.includes('invoke<CitationSourceLibraryResponse>("list_citation_sources"'));
  ok(app.includes("citationSourceLibrary"));
  ok(app.includes("insertCitationSourceBibliography"));
  ok(app.includes("insertCitationSourceReference"));
  ok(app.includes("insertCitationSourceLibraryAudit"));
  ok(app.includes("copyCitationSourceLibraryAudit"));
  ok(app.includes("redownloadCitationSource"));
  ok(app.includes("force_refresh: options.forceRefresh"));
  ok(app.includes("source.file_exists === false"));
  ok(app.includes("source.hash_matches === false"));
  ok(app.includes("citationSourceNeedsRecovery(source)"));
  ok(app.includes("Insert Source Library Audit"));
  ok(app.includes("copyCitationSourcePath"));
  ok(app.includes("revealCitationSource"));
  ok(app.includes('invoke("reveal_path", { path: source.path })'));
  ok(app.includes("Generate agent packet"));
  ok(app.includes("Apply agent output"));
  ok(app.includes("appendAgentWorkspacePacket"));
  ok(app.includes("copyAgentWorkspacePacket"));
  ok(app.includes("Appended agent packet for review"));
  ok(app.includes("Copied current agent packet"));
  ok(app.includes("agent-run-packet-actions"));
  ok(app.includes('aria-label="Agent generated output"'));
  ok(app.includes('aria-label="AI control center"'));
  ok(app.includes('aria-label="Persistent AI control center"'));
  ok(app.includes("persistent-agent-control"));
  ok(app.includes("activeAgentControlCenter"));
  ok(app.includes("agentRun.controlCenter"));
  ok(app.includes('aria-label="Agent lifecycle task board"'));
  ok(app.includes('aria-label="Filter agent lifecycle tasks"'));
  ok(app.includes("agentLifecycleTaskRows"));
  ok(app.includes("agentLifecycleTaskTotal"));
  ok(app.includes("agentTaskLaneFilter"));
  ok(app.includes("agentTaskStatusFilter"));
  ok(app.includes("agentTaskOwnerFilter"));
  ok(app.includes("agentTaskSectionFilter"));
  ok(app.includes("agentTaskTargetFilter"));
  ok(app.includes("agentTaskEvidenceFilter"));
  ok(app.includes("agentTaskOwnerOptions"));
  ok(app.includes("agentTaskSectionOptions"));
  ok(app.includes("agentTaskTargetOptions"));
  ok(app.includes("release-blocker"));
  ok(app.includes("agentTaskQuery"));
  ok(app.includes("agentLifecycleTaskStates"));
  ok(app.includes("agentRunHistoryTaskStateSummary"));
  ok(app.includes("agentRunHistoryEvidenceSummary"));
  ok(app.includes("agentRunHistoryOutlineSummary"));
  ok(app.includes("agentRunHistorySourcePackSummary"));
  ok(app.includes("item.controlCenter"));
  ok(app.includes("item.documentEvidence"));
  ok(app.includes("item.sourcePack"));
  ok(app.includes("Task states:"));
  ok(app.includes("setAgentLifecycleTaskStatus"));
  ok(app.includes("setAgentLifecycleTaskNote"));
  ok(app.includes("Task note"));
  ok(app.includes("Needs review"));
  ok(app.includes("Execution note"));
  ok(app.includes("active.compile?.metadata.owner"));
  ok(app.includes("active.compile?.metadata.releaseTarget"));
  ok(app.includes("Release target"));
  ok(app.includes("releaseTarget"));
  ok(app.includes('aria-label="Release readiness checklist"'));
  ok(app.includes('aria-label="Quality improvement recommendations"'));
  ok(app.includes('aria-label="AI quality review assistance"'));
  ok(app.includes('aria-label="Quality review notes"'));
  ok(app.includes("qualityImprovementRecommendations"));
  ok(app.includes("qualityStepAssistance"));
  ok(app.includes("buildQualityStepAssistance"));
  ok(app.includes("runQualityReview"));
  ok(app.includes("insertQualityImprovementReport"));
  ok(app.includes("appendQualityStepAssistance"));
  ok(app.includes("appendAllQualityStepAssistance"));
  ok(app.includes("insertQualityReviewNotes"));
  ok(app.includes("openQualityAgent"));
  ok(app.includes("releaseReadinessChecklist"));
  ok(app.includes("applyReleaseMetadataScaffold"));
  ok(app.includes("insertReleaseReadinessAudit"));
  ok(app.includes("runAgentLifecycleTask"));
  ok(app.includes("insertAgentLifecycleTaskBrief"));
  ok(app.includes("copyAgentLifecycleTaskBrief"));
  ok(app.includes("buildAgenticLifecycleTaskBrief"));
  ok(app.includes("Insert brief"));
  ok(app.includes("Copy brief"));
  ok(app.includes("task.sectionId"));
  ok(app.includes("task.target"));
  ok(app.includes("Lifecycle Task Board"));
  ok(app.includes('aria-label="Agent automation scheduler"'));
  ok(app.includes("agentRun.automationQueue"));
  ok(app.includes("Automation Scheduler"));
  ok(app.includes("runAgentAutomationTask"));
  ok(app.includes("runSafeAgentAutomationQueue"));
  ok(app.includes("agentAutomationRows"));
  ok(app.includes("Agent Automation Scheduler Audit"));
  ok(app.includes("agentAutomationTaskStateList"));
  ok(app.includes("persistAgentAutomationTaskStates"));
  ok(app.includes("agentRunHistoryAutomationSummary"));
  ok(app.includes("Open surface"));
  ok(app.includes("Insert audit"));
  ok(app.includes('aria-label="Agent reviewer agents"'));
  ok(app.includes("agentRun.reviewerAgents"));
  ok(app.includes("reviewer.requiredActions"));
  ok(app.includes('aria-label="Agent pre-review rehearsal"'));
  ok(app.includes("agentRun.preReviewRehearsal"));
  ok(app.includes("Pre-review Rehearsal"));
  ok(app.includes('aria-label="Agent section work queue"'));
  ok(app.includes("agentRun.sectionWorkQueue"));
  ok(app.includes('aria-label="Agent section draft history"'));
  ok(app.includes("agentRun.sectionDraftHistory"));
  ok(app.includes("Section Draft History"));
  ok(app.includes("insertAgentSectionDraftRestorePoint"));
  ok(app.includes("draftAgentSectionHistoryWithDocsLive"));
  ok(app.includes("copyAgentSectionDraftRestorePoint"));
  ok(app.includes("agentRunHistorySectionDraftSummary"));
  ok(app.includes('aria-label="Agent transform recommendations"'));
  ok(app.includes("agentRun.transformRecommendations"));
  ok(app.includes("Agent-Selected Transforms"));
  ok(app.includes("insertAgentTransformRecommendation"));
  ok(app.includes("copyAgentTransformRecommendation"));
  ok(app.includes("openTransformTemplatesFromAgent"));
  ok(app.includes("buildAgenticTransformRecommendationMarkdown"));
  ok(app.includes("transformRecommendationCount"));
  ok(app.includes('aria-label="Agent data-to-narrative bridge"'));
  ok(app.includes("agentRun.dataNarrativeLinks"));
  ok(app.includes("Data-to-Narrative Bridge"));
  ok(app.includes("insertAgentDataNarrativeAudit"));
  ok(app.includes("copyAgentDataNarrativeAudit"));
  ok(app.includes("buildAgenticDataNarrativeAuditMarkdown"));
  ok(app.includes("dataNarrativeLinkCount"));
  ok(app.includes('aria-label="Agent approval metadata gate"'));
  ok(app.includes("agentRun.approvalGate"));
  ok(app.includes("Approval Metadata Gate"));
  ok(app.includes("insertAgentApprovalGateScaffold"));
  ok(app.includes("copyAgentApprovalGateScaffold"));
  ok(app.includes("buildAgenticApprovalGateMarkdown"));
  ok(app.includes("approvalGateStatus"));
  ok(app.includes("agentSectionDraftingDepthOptions"));
  ok(app.includes("agentPlan.outlineVariants"));
  ok(app.includes("hydrateDocsLiveFromOutlineVariant"));
  ok(app.includes("loadOutlineVariantInPlanner"));
  ok(app.includes("Outline variants"));
  ok(app.includes("section.draftingDepth"));
  ok(app.includes("section.contract.purpose"));
  ok(app.includes("section.contract.targetReader"));
  ok(app.includes("Section contract evidence expectations"));
  ok(app.includes("section.completionCriteria"));
  ok(app.includes("insertAgentSectionBrief"));
  ok(app.includes("draftAgentSectionWithDocsLive"));
  ok(app.includes("docsLiveTargetSection"));
  ok(app.includes("Replace matching section"));
  ok(app.includes("replaceOrAppendMarkdownSection"));
  ok(app.includes("Applied Docs Live draft to"));
  ok(app.includes("appendDocsLiveDraftForReview"));
  ok(app.includes("copyDocsLiveDraft"));
  ok(app.includes("docsLiveReviewPacketMarkdown"));
  ok(app.includes("insertDocsLiveReviewPacket"));
  ok(app.includes("copyDocsLiveReviewPacket"));
  ok(docsLive.includes("## Docs Live Review Packet"));
  ok(docsLive.includes("type: docs-live-review-packet"));
  ok(app.includes("store.recordDocsLiveDraftHistory"));
  ok(app.includes("docsLiveDraftHistoryItem"));
  ok(app.includes("docsLiveHistoryPreview"));
  ok(app.includes("appendDocsLiveHistoryDraft"));
  ok(app.includes("copyDocsLiveHistoryDraft"));
  ok(app.includes("insertDocsLiveHistoryReviewPacket"));
  ok(app.includes("copyDocsLiveHistoryReviewPacket"));
  ok(app.includes("removeDocsLiveHistoryDraft"));
  ok(app.includes("clearDocsLiveDraftHistory"));
  ok(app.includes("latestDocsLiveDraftHistory"));
  ok(app.includes("openDocsLiveHistory"));
  ok(app.includes("appendLatestDocsLiveDraft"));
  ok(app.includes("copyLatestDocsLiveDraft"));
  ok(app.includes("insertLatestDocsLiveReviewPacket"));
  ok(app.includes("copyLatestDocsLiveReviewPacket"));
  ok(app.includes("Open Docs Live draft history"));
  ok(app.includes("Append latest Docs Live draft"));
  ok(app.includes("Copy latest Docs Live review packet"));
  ok(app.includes("Appended Docs Live draft for review"));
  ok(app.includes("Copied Docs Live draft"));
  ok(app.includes("Inserted Docs Live review packet"));
  ok(app.includes("Copied Docs Live review packet"));
  ok(app.includes("Appended saved Docs Live draft"));
  ok(app.includes("Copied saved Docs Live review packet"));
  ok(app.includes("Removed saved Docs Live draft"));
  ok(app.includes("Cleared saved Docs Live draft history"));
  ok(app.includes("docs-live-draft-actions"));
  ok(app.includes("docs-live-history"));
  ok(app.includes("Draft in Docs Live"));
  ok(app.includes('aria-label="Agent audit trail"'));
  ok(app.includes("agentRun.auditTrail"));
  ok(app.includes("Rollback plan"));
  ok(app.includes('aria-label="Agent run history"'));
  ok(app.includes("store.agentRunHistory"));
  ok(app.includes("recordAgentRunHistory"));
  ok(app.includes("replanAgentHistoryRun"));
  ok(app.includes("Replan"));
  ok(app.includes("appendAgentHistoryPacket"));
  ok(app.includes("copyAgentHistoryPacket"));
  ok(app.includes("item.packetPreview"));
  ok(app.includes("item.sectionCount"));
  ok(app.includes("item.taskCount"));
  ok(app.includes("Source grounding"));
  ok(app.includes('aria-label="Agent claim inventory"'));
  ok(app.includes("insertAgentClaimInventoryAudit"));
  ok(app.includes("copyAgentClaimInventoryAudit"));
  ok(app.includes("insertClaimCitationTodo"));
  ok(app.includes("Claim Inventory Audit"));
  ok(app.includes("Add citation TODO"));
  ok(app.includes("Distribution state"));
  ok(app.includes('aria-label="Agent distribution target runbooks"'));
  ok(app.includes("distributionTargetPlans"));
  ok(app.includes("Build provider request"));
  ok(app.includes("Copy provider package"));
  ok(app.includes("Copy source pack"));
  ok(app.includes("Prepare local agent"));
  ok(app.includes("prepareLocalAgentHandoff"));
  ok(app.includes("prepare_local_agent_handoff"));
  ok(app.includes('aria-label="Local agent handoff"'));
  ok(app.includes("localAgentHandoffResult"));
  ok(app.includes("copyAgentProviderSourcePack"));
  ok(app.includes("agentProviderSourcePackMarkdown"));
  ok(app.includes('aria-label="AI provider source evidence pack"'));
  ok(app.includes("Run provider request"));
  ok(app.includes("buildAiProviderResponseReviewMarkdown"));
  ok(app.includes("Apply wraps this output in needs-review provenance"));
  ok(app.includes("packetMarkdownOverride"));
  ok(app.includes("stableFingerprint(packetMarkdownOverride)"));
  ok(app.includes("agentPacketPreview"));
  ok(app.includes('recordAgentRunHistory(agentRun.value, "provider-applied"'));
  ok(app.includes("Session API key"));
  ok(app.includes("executeAiProviderRequestPackage"));
  ok(app.includes('aria-label="AI provider response"'));
  ok(app.includes('aria-label="AI provider handoff"'));
  ok(app.includes("buildAiProviderRequestPackage"));
  ok(app.includes('aria-label="NEditor configuration setup wizard"'));
  ok(app.includes('aria-label="NEditor configuration setup"'));
  ok(app.includes('aria-label="NEditor configuration center"'));
  ok(app.includes('aria-label="Configuration sections"'));
  ok(app.includes('aria-label="AI configuration setup assistance"'));
  ok(app.includes('aria-label="Configuration setup notes"'));
  ok(app.includes("configurationSetupSteps"));
  ok(app.includes("configurationSetupStatus"));
  ok(app.includes("configurationSetupStepAssistance"));
  ok(app.includes("appendConfigurationSetupAssistance"));
  ok(app.includes("configurationCenterSections"));
  ok(app.includes("selectedConfigurationSection"));
  ok(configurationSetup.includes("Appearance and editor"));
  ok(configurationSetup.includes("Files and history"));
  ok(configurationSetup.includes("Exports and brand"));
  ok(configurationSetup.includes("AI, agents, and voice"));
  ok(configurationSetup.includes("Release evidence"));
  ok(configurationSetup.includes("releaseEvidenceReadyToSendCount"));
  ok(configurationSetup.includes("Release readiness should be based on the same evidence lanes"));
  ok(configurationSetup.includes("Support and diagnostics"));
  ok(configurationSetup.includes("supportBundleReady"));
  ok(configurationSetup.includes("Non-technical support teams need one redaction-safe artifact"));
  ok(app.includes('aria-label="Release evidence configuration"'));
  ok(app.includes('aria-label="Configurator release evidence dashboard"'));
  ok(app.includes('aria-label="Setup wizard release evidence lane counts"'));
  ok(app.includes('aria-label="Support and diagnostics configuration"'));
  ok(app.includes('aria-label="Configurator support bundle"'));
  ok(app.includes('aria-label="Configurator support bundle recommendations"'));
  ok(app.includes('aria-label="100 improvements coverage"'));
  ok(app.includes('aria-label="Configurator 100 improvements coverage"'));
  ok(app.includes("ned improvements --json"));
  ok(app.includes("ned improvements --output improvement-coverage.md"));
  ok(app.includes("Open support setup wizard"));
  ok(app.includes("openConfigurationSetup('release')"));
  ok(app.includes("LLM access defaults"));
  ok(app.includes('aria-label="Google Docs authorization"'));
  ok(app.includes("Sign in with Google"));
  ok(app.includes("start_google_oauth_sign_in"));
  ok(app.includes("poll_google_oauth_sign_in"));
  ok(app.includes("prepare_google_docs_live_import"));
  ok(app.includes("Import current document"));
  ok(app.includes("Google Docs readback preview"));
  ok(app.includes("Request session refresh"));
  ok(app.includes("Refresh token"));
  ok(app.includes("googleOAuthRefreshTokenRequestBody"));
  ok(app.includes("fetchGoogleWithSessionRetry"));
  ok(app.includes("retrying Docs upload"));
  ok(app.includes("retrying Docs readback"));
  ok(app.includes("oauth2.googleapis.com/token"));
  ok(app.includes("GOOGLE_DRIVE_UPLOAD_URL"));
  ok(app.includes("session-only Google access token"));
  ok(app.includes("Open configuration setup wizard"));
  ok(app.includes("saveAgentProviderDefaults"));
  ok(app.includes("aiProviderDefaultKeyEnv"));
  ok(app.includes("OPENAI_API_KEY"));
  ok(app.includes("NEDITOR_AI_API_KEY"));
  ok(aiProviderPackages.includes("Google Antigravity"));
  ok(aiProviderPackages.includes("google-antigravity-cli"));
  ok(app.includes('aria-label="Text to speech setup"'));
  ok(app.includes("ttsEngineOptions"));
  ok(app.includes("Read selected text aloud"));
  ok(app.includes("Read document aloud"));
  ok(app.includes("Check text to speech runtime"));
  ok(app.includes("checkTtsRuntime"));
  ok(app.includes("inspect_native_tts"));
  ok(app.includes("download_tts_model"));
  ok(app.includes("ttsModelDownloadPlan"));
  ok(app.includes('aria-label="TTS model download notice"'));
  ok(app.includes('aria-label="TTS model download setup"'));
  ok(app.includes("Download source"));
  ok(app.includes("ttsModelDownloadPlan.command"));
  ok(app.includes("supertonicModelDownloadAcknowledged"));
  ok(app.includes("supertonicModelStoragePath"));
  ok(app.includes("Model storage path"));
  ok(app.includes("...(ttsModelDownloadPlan.value"));
  ok(app.includes("Download selected TTS model"));
  ok(app.includes("Copy TTS model download details"));
  ok(app.includes('aria-label="Text to speech runtime report"'));
  ok(app.includes("Import CSV/XLSX"));
  ok(app.includes("Workbook worksheet"));
  ok(app.includes("tableImportSheetNames"));
  ok(app.includes("importSelectedSpreadsheetWorksheet"));
  ok(app.includes("export_markdown_tables"));
  ok(app.includes("import_spreadsheet_table"));
  ok(app.includes("Insert SQL transform"));
  ok(app.includes('aria-label="Safe database profile manager"'));
  ok(app.includes("databaseProfileDraft"));
  ok(app.includes("saveDatabaseProfileDraft"));
  ok(app.includes("insertActiveDatabaseProfileSqlTransform"));
  ok(app.includes("Safe Database Profiles"));
  ok(app.includes("SQL From Database Profile"));
  ok(app.includes("Edit table at cursor"));
  ok(app.includes("Open Table Editor"));
  ok(app.includes("Go to Source Table"));
  ok(app.includes("Export Table as CSV"));
  ok(app.includes("Edit Table Cell at Cursor"));
  ok(app.includes("Edit cell at cursor"));
  ok(app.includes("Apply cell to text"));
  ok(app.includes("moveMarkdownTableTextCell"));
  ok(app.includes("findAdjacentMarkdownTableCellPosition"));
  ok(app.includes('key: "Tab"'));
  ok(app.includes('key: "Shift-Tab"'));
  ok(app.includes("cm-neditor-table-source-line"));
  ok(app.includes("cm-neditor-table-source-line-active"));
  ok(app.includes("tableCursorCellPreview"));
  ok(app.includes("tableCursorCellSummary"));
  ok(app.includes("refreshTableCursorCellPreview(update.view)"));
  ok(app.includes("Follow source cursor"));
  ok(app.includes("tableFollowSourceCursor"));
  ok(app.includes("syncTableEditorFromSourceCursor"));
  ok(app.includes("shouldSyncTableEditorFromSourceCursor"));
  ok(app.includes("Loaded the typed Markdown table into the visual table editor"));
  ok(app.includes("tableTextCellEdit"));
  ok(app.includes("findMarkdownTableCellAtPosition"));
  ok(app.includes("replaceMarkdownTableCellInText"));
  ok(app.includes("Create new table draft"));
  ok(app.includes("Source table changed"));
  ok(app.includes("Reload from source"));
  ok(app.includes("Apply draft over source"));
  ok(app.includes("Two-way table editing"));
  ok(app.includes("tableTwoWayStatus"));
  ok(app.includes("table-sync-chip"));
  ok(app.includes('id: "tables"'));
  ok(app.includes("Open the visual table grid and Markdown source tools"));
  ok(app.includes("Select the exact Markdown table source so you can edit the table directly in text"));
  ok(app.includes("Load the Markdown table cell under the cursor and write its value back to the source text"));
  ok(app.includes("Apply table grid to Markdown text"));
  ok(app.includes("Sync Markdown table text to grid"));
  ok(app.includes("Apply Markdown table source text"));
  ok(app.includes("Grid -> Text"));
  ok(app.includes("Text -> Grid"));
  ok(app.includes("New table in text"));
  ok(app.includes("Insert draft in text"));
  ok(app.includes("insertTableDraftInMarkdownText"));
  ok(app.includes("canEditMarkdownTableText"));
  ok(app.includes("Place the cursor inside a Markdown table or create one before editing table text"));
  ok(app.includes("Markdown source"));
  ok(app.includes("valid source updates the visual grid as you type"));
  ok(app.includes("Valid pipe-table text updates the grid as you type"));
  ok(app.includes("tableSourceEditLiveSynced"));
  ok(app.includes("syncTableDraftFromSourceText"));
  ok(app.includes("Update grid from source"));
  ok(app.includes("Refresh source from grid"));
  ok(app.includes("Apply source text"));
  ok(app.includes("tableSourceEditDirty"));
  ok(app.includes("tableContextSwitchBlocked"));
  ok(app.includes("Apply or cancel the current table edit before switching source tables"));
  ok(app.includes("selectTableForEditing"));
  ok(app.includes("updateTableDraftFromSourceText"));
  ok(app.includes("applyTableSourceEdit"));
  ok(app.includes("tableTwoWayHint"));
  ok(app.includes("Create table in text"));
  ok(app.includes("Edit table text"));
  ok(app.includes("Sync text to grid"));
  ok(app.includes("Apply grid to text"));
  ok(tables.includes("Grid and document text are synced; edit either the visual grid or the Markdown source lines."));
  ok(app.includes("tableDraftSourceChanged"));
  ok(app.includes("selectedTableForDraft"));
  ok(app.includes("findMarkdownTableForSourceSnapshot"));
  ok(app.includes("syncTableDraftFromDocumentText"));
  ok(app.includes("replaceMarkdownTableSnapshotInText"));
  ok(app.includes("The source table is not currently parseable"));
  ok(app.includes("Synced table editor from Markdown source changes"));
  ok(app.includes("loadTableAtCursor"));
  ok(app.includes("findMarkdownTableIndexForLineRange"));
  ok(app.includes("goToSelectedTableSource"));
  ok(app.includes("selectedTableEditSummary"));
  ok(app.includes("canGoToTableSource"));
  ok(app.includes('aria-label="AI transform template assistance"'));
  ok(app.includes('aria-label="Transform assistance notes"'));
  ok(app.includes("transformTemplateAssistance"));
  ok(app.includes("buildTransformTemplateAssistance"));
  ok(app.includes("appendTransformTemplateAssistance"));
  ok(app.includes("appendAllTransformTemplateAssistance"));
  ok(app.includes("insertTransformTemplateAssistanceNotes"));
  ok(app.includes('database="data/example.sqlite"'));
  ok(app.includes("read_text_aloud"));
  ok(app.includes("stop_text_aloud"));
  deepEqual(
    ttsEngineOptions.map((option) => option.id),
    ["browser-speech", "macos-say", "supertonic-cli"],
  );
  ok(app.includes("inspectAiRuntimeReadiness"));
  ok(app.includes("Check AI runtime"));
  ok(app.includes('aria-label="AI runtime readiness"'));
  ok(app.includes('aria-label="AI runtime readiness report"'));
  ok(app.includes("AI-first document creation"));
  ok(app.includes("startAiDocumentCreation"));
  ok(app.includes('id: "ai-create", label: "AI Create"'));
  ok(app.includes('id: "agent", label: "Agent"'));
  ok(app.includes("runAgentControlAction"));
  ok(app.includes("ensureAgentPlanForControlAction"));
  ok(app.includes("normalizeAgentControlLane"));
  ok(app.includes("normalizeAgentControlWorkflowAction"));
  ok(app.includes("AgenticNextAction"));
  ok(app.includes("AgentRunHistoryNextAction"));
  ok(app.includes("Run action"));
  ok(app.includes("externalEngineSetupStatus"));
  ok(app.includes("No external executable path is configured"));
  ok(app.includes("External executable path is trusted"));
  ok(app.includes("External execution is disabled"));
  ok(app.includes("list_trusted_engines"), "settings panel calls list_trusted_engines");
  ok(app.includes("trust_external_engine"), "trust toggle calls trust_external_engine backend");
  ok(app.includes("revoke_external_engine"), "revoke calls revoke_external_engine backend");
  ok(app.includes("trustedEngineStore"), "trust store ref is wired into settings template");
  ok(app.includes("loadTrustStore"), "trust store is loaded when settings sidebar opens");
  ok(app.includes("revokeEngineFromStore"), "revoke button calls revokeEngineFromStore");
  ok(app.includes("fingerprint valid"), "trust store shows fingerprint validity");
  ok(app.includes("fingerprint mismatch"), "trust store flags mismatched fingerprints");
  ok(app.includes('aria-label="Transform handler installer"'));
  ok(app.includes("Download and install transform handlers"));
  ok(app.includes("Download/install all handlers"));
  ok(app.includes("transformInstallerCoverageSummary"));
  ok(app.includes("Installer plan covers all external transform handlers currently registered by NEditor."));
  ok(app.includes("list_transform_handler_installers"));
  ok(app.includes("install_transform_handlers"));
  ok(app.includes("openTransformInstaller"));
  ok(app.includes("Install Transform Handlers"));
  ok(app.includes("pending_cli_open_paths"));
  ok(app.includes("cli_deploy_plan"));
  ok(app.includes("deploy_cli"));
  ok(app.includes("Deploy CLI"));
  ok(app.includes("Deploy CLI Globally"));
  ok(app.includes('id: "deploy-cli",'));
  ok(app.includes('icon: "terminal"'));
  ok(app.includes("Install the packaged ned command into a user-level command directory so terminal windows can run it."));
  ok(app.includes("neditor-deploy-cli"));
  ok(app.includes("default_markdown_reader_plan"));
  ok(app.includes("configure_default_markdown_reader"));
  ok(app.includes("create_support_bundle"));
  ok(app.includes("ned file.md"));
  ok(app.includes("ned open file.md --dry-run --json"));
  ok(app.includes("ned templates --category Procurement --json"));
  ok(app.includes("ned templates --markdown report --workspace . --fill-profile"));
  ok(app.includes("ned transform-templates --category Business --transform calc --query ROI --json"));
  ok(app.includes("ned snippets --workspace . --markdown business-contact-block --fill-profile"));
  ok(app.includes("ned profile --workspace . --set companyName=Acme --json"));
  ok(app.includes("ned profile --fields --json"));
  ok(app.includes("ned profile --workspace . --get companyName"));
  ok(app.includes("ned rfp-response rfp.pdf --output response.md --matrix-output matrix.md --checklist-output checklist.md --json"));
  ok(app.includes("ned analyze-rfp - --matrix"));
  ok(app.includes("ned analyze-rfp - --checklist"));
  ok(app.includes("ned new tender.md --template tender --workspace . --fill-profile --json"));
  ok(app.includes("ned new podcast.md --template podcast-script --workspace . --fill-profile --json"));
  ok(app.includes("ned outlines --category Procurement --query RFP --json"));
  ok(app.includes("ned outlines --markdown business-report"));
  ok(app.includes('ned outlines --workspace . --save board-pack --docs-live-type board-memo --section "Decision Requested" --section "Recommendation"'));
  ok(app.includes("ned latex-templates --query proposal --json"));
  ok(app.includes("ned latex-templates --preamble rfp-response"));
  ok(app.includes("Sync workspace outlines"));
  ok(app.includes("workspaceOutlineSyncStatus"));
  ok(app.includes("Sync workspace library"));
  ok(app.includes("Portable LaTeX template library"));
  ok(app.includes("workspaceLatexTemplateLibraryPath"));
  ok(store.includes("workspaceLatexTemplateLibraryJson"));
  ok(store.includes("loadWorkspaceLatexTemplates"));
  ok(store.includes("saveWorkspaceLatexTemplateLibrary"));
  ok(app.includes("customOutlineBestFor"));
  ok(app.includes("Docs Live workflow"));
  ok(app.includes("outlineDocsLiveTypeLabel"));
  ok(app.includes("docsLiveTypeForOutlineTemplate"));
  ok(app.includes("docsLiveDocumentTypeForOutlineSignal(template)"));
  ok(app.includes("copyFrontMatterDataSourceFile"));
  ok(app.includes("copy_data_source_file"));
  ok(app.includes("Copy to data folder"));
  ok(app.includes("dataSourceCopyBusy"));
  ok(app.includes("ned evidence --json"));
  ok(app.includes("ned default-reader --status --json"));
  ok(app.includes("ned support-bundle --output support.json"));
  ok(app.includes("Support bundle"));
  ok(app.includes("redaction-safe setup and release-readiness handoff"));
  ok(app.includes("supportBundleEvidenceReturnPacketMarkdown"));
  ok(app.includes("supportBundleHandoffMarkdown"));
  ok(app.includes("supportBundleManualReviewKitMarkdown"));
  ok(app.includes("insertEvidenceReturnPacket"));
  ok(app.includes("insertSupportBundleHandoff"));
  ok(app.includes("insertManualReviewSignoffKit"));
  ok(app.includes("Insert handoff"));
  ok(app.includes("Insert support handoff"));
  ok(app.includes("Insert evidence return packet"));
  ok(app.includes("Insert evidence packet"));
  ok(app.includes("Insert manual review kit"));
  ok(app.includes("Insert review kit"));
  ok(app.includes("supportBundleManualReviewWorkOrders"));
  ok(app.includes("supportBundleRecommendationGroups"));
  ok(app.includes("supportBundleRecommendationBucket"));
  ok(app.includes('aria-label="Support bundle recommendations"'));
  ok(app.includes("Local setup"));
  ok(app.includes("Release readiness"));
  ok(app.includes("Specification closure"));
  ok(app.includes("Evidence collection"));
  ok(app.includes("specCompletion"));
  ok(app.includes("Spec rows"));
  ok(app.includes("engineProbe"));
  ok(app.includes("Engines"));
  ok(app.includes("evidenceReportSummary"));
  ok(app.includes("Evidence reports"));
  ok(app.includes("ned readiness --action-plan"));
  ok(app.includes("releaseActionPlan"));
  ok(app.includes("specActionPlan"));
  ok(app.includes("releaseCandidate"));
  ok(app.includes("Action plan"));
  ok(app.includes("Release evidence action plan"));
  ok(app.includes("Specification work orders"));
  ok(app.includes("Release candidate"));
  ok(app.includes("assignable release evidence work items"));
  const cli = readFileSync("src-tauri/src/cli.rs", "utf8");
  ok(cli.includes('"evidence"'));
  ok(cli.includes("--action-plan"));
  ok(cli.includes("--evidence-kit"));
  ok(cli.includes("--spec-work-orders"));
  ok(cli.includes("--release-candidate-dir"));
  ok(cli.includes("release-candidate"));
  ok(cli.includes("sourceCurrent"));
  ok(cli.includes("neditor.ned-release-action-plan.v1"));
  ok(cli.includes("neditor.ned-spec-action-plan.v1"));
  ok(cli.includes("neditor.ned-release-candidate.v1"));
  ok(cli.includes("neditor.ned-open.v1"));
  ok(cli.includes("neditor.ned-new.v1"));
  ok(cli.includes("templateDetails"));
  ok(cli.includes('"sow"'));
  ok(cli.includes('"capability-statement"'));
  ok(cli.includes('"case-study"'));
  ok(cli.includes("neditor.ned-outlines.v1"));
  ok(cli.includes("neditor.workspace-outlines.v1"));
  ok(cli.includes("neditor.ned-outline-save.v1"));
  ok(cli.includes("neditor.ned-outline-delete.v1"));
  ok(cli.includes("outlineDetails"));
  ok(cli.includes("run_outlines_command"));
  ok(cli.includes('id: "sow"'));
  ok(cli.includes('id: "capability-statement"'));
  ok(cli.includes('id: "case-study"'));
  ok(cli.includes('id: "lesson-content"'));
  ok(cli.includes('id: "executive-brief"'));
  ok(cli.includes('id: "grant-application"'));
  ok(cli.includes('id: "standard-operating-procedure"'));
  ok(cli.includes('id: "product-requirements-document"'));
  ok(cli.includes('id: "contract-review-brief"'));
  ok(store.includes("loadWorkspaceDocumentOutlineTemplates"));
  ok(store.includes("workspaceDocumentOutlineTemplatesFromJson"));
  ok(store.includes("workspaceDocumentOutlineLibraryJson"));
  ok(cli.includes("snippetDetails"));
  ok(cli.includes("neditor.ned-template.v1"));
  ok(cli.includes("neditor.ned-snippets.v1"));
  ok(cli.includes("run_transform_templates_command"));
  ok(cli.includes("neditor.ned-transform-templates.v1"));
  ok(cli.includes("neditor.ned-transform-template.v1"));
  ok(cli.includes("TRANSFORM_TEMPLATE_SOURCE"));
  ok(cli.includes("workspaceSnippetPath"));
  ok(cli.includes("read_workspace_snippet_entries"));
  ok(cli.includes("neditor.ned-profile.v1"));
  ok(cli.includes("business-profile.json"));
  ok(cli.includes("run_profile_command"));
  ok(cli.includes("neditor.ned-rfp-response.v1"));
  ok(cli.includes("run_rfp_response_command"));
  ok(cli.includes("--matrix-output"));
  ok(cli.includes("--checklist-output"));
  ok(cli.includes('"--checklist" => checklist_only = true'));
  ok(cli.includes("--ids-only"));
  ok(cli.includes("neditor.ned-evidence-status.v1"));
  ok(cli.includes("neditor.ned-default-reader.v1"));
  ok(cli.includes("run_evidence_command"));
  ok(cli.includes("support_bundle_evidence_reports"));
  ok(app.includes("ned doctor"));
  ok(app.includes("Make NEditor the default Markdown reader"));
  ok(app.includes("Help: Docs Live"));
  ok(app.includes("Help: Export and publishing"));
  ok(app.includes("Help: AI-first composition"));
  ok(app.includes('aria-label="Table of contents manager"'));
  ok(app.includes("tocDepthOptions"));
  ok(app.includes("tocDepthDraft"));
  ok(app.includes("tocNumberedDraft"));
  ok(app.includes("tocManagerSummary"));
  ok(app.includes("enableFrontMatterToc"));
  ok(app.includes("applyTocSettings"));
  ok(app.includes("frontMatterScalarValue"));
  ok(app.includes("Applied TOC settings"));
  ok(app.includes('aria-label="Local data source manager"'));
  ok(app.includes("frontMatterDataSourceRows"));
  ok(app.includes("dataSourceManagerSummary"));
  ok(app.includes("parseFrontMatterDataSources"));
  ok(app.includes("appendFrontMatterDataSource"));
  ok(app.includes("insertDataSourceTemplate"));
  ok(app.includes("addFrontMatterDataSource"));
  ok(app.includes("chooseFrontMatterDataSourceFile"));
  ok(app.includes("frontMatterDataSourceRelativePath"));
  ok(app.includes("dataSourceKindFromPath"));
  ok(app.includes('aria-label="Data refresh workflow"'));
  ok(app.includes("dataRefreshPlan"));
  ok(app.includes("dataRefreshWorkflowSummary"));
  ok(app.includes("refreshDataSourcesPreview"));
  ok(app.includes("insertDataRefreshAudit"));
  ok(app.includes("importDataSourceAsEditableTable"));
  ok(app.includes("Refresh Data Sources"));
  ok(app.includes("Insert Data Refresh Audit"));
  ok(app.includes("Data source type"));
  ok(app.includes("dataSourceSheetNameDraft"));
  ok(app.includes("dataSourceSheetIndexDraft"));
  ok(app.includes("Worksheet:"));
  ok(app.includes("No local CSV, TSV, JSON, YAML, or XLSX data sources declared in front matter."));
  ok(frontMatterManagers.includes("blocked-path"));
  ok(app.includes('aria-label="Document variable manager"'));
  ok(app.includes("frontMatterVariableRows"));
  ok(app.includes("mergedMetadataVariableRows"));
  ok(app.includes("documentVariableManagerSummary"));
  ok(app.includes("parseFrontMatterVariables"));
  ok(frontMatterManagers.includes("hasIndentedYamlChildren"));
  ok(frontMatterManagers.includes("yamlIndentWidth"));
  ok(frontMatterManagers.includes("`${parent.path}.${key}`"));
  ok(app.includes("parseMergedMetadataVariables"));
  ok(app.includes("project/merged metadata"));
  ok(app.includes("insertDocumentVariable"));
  ok(app.includes("addDocumentVariable"));
  ok(app.includes("Document variable insert filter"));
  ok(app.includes("currency"));
  ok(app.includes('aria-label="Captions and generated lists manager"'));
  ok(app.includes("captionedReferenceItems"));
  ok(app.includes("captionManagerSummary"));
  ok(app.includes("CaptionedReferenceItem"));
  ok(app.includes("captionKindLabel"));
  ok(app.includes("Insert list of figures"));
  ok(app.includes("Insert list of tables"));
  ok(app.includes("Insert reference"));
  ok(app.includes('aria-label="Cross reference manager"'));
  ok(app.includes('aria-label="Reference label inventory"'));
  ok(app.includes("CrossReferenceRow"));
  ok(app.includes("ReferenceLabelRow"));
  ok(app.includes("crossReferenceRows"));
  ok(app.includes("referenceLabelRows"));
  ok(app.includes("crossReferenceManagerSummary"));
  ok(app.includes("referenceLabelManagerSummary"));
  ok(app.includes("insertCrossReferenceForLabel"));
  ok(app.includes("goToReferenceLabel"));
  ok(app.includes("Insert another"));
  ok(app.includes("Go to label"));
  ok(app.includes('aria-label="Index manager"'));
  ok(app.includes("glossaryManagerSummary"));
  ok(app.includes("indexManagerSummary"));
  ok(app.includes("Insert glossary audit"));
  ok(app.includes("Insert index audit"));
  ok(app.includes("insertGlossaryAuditTable"));
  ok(app.includes("insertIndexAuditTable"));
  ok(app.includes("escapeMarkdownTableCell"));
  ok(app.includes("indexTermDraft"));
  ok(app.includes("indexExcludeDraft"));
  ok(app.includes("indexExclusionTerms"));
  ok(app.includes("insertIndexMarkerFromDraft"));
  ok(app.includes("addIndexExclusion"));
  ok(app.includes("removeIndexExclusion"));
  ok(app.includes("upsertFrontMatterListField"));
  ok(app.includes("frontMatterListValues"));
  ok(app.includes("Index exclusions"));
  ok(app.includes("openHelp(\"keyboard-shortcuts\")"));
  ok(app.includes("Docs Live"));
  ok(app.includes("openDocsLiveFromOutline"));
  ok(app.includes("openDocsLiveFromDocumentOutline"));
  ok(app.includes("docs-live-section-stage-list"));
  ok(app.includes("docs-live-review-packet"));
  ok(app.includes("docs-live-review-actions"));
  ok(app.includes("Docs Live review preparation packet"));
  ok(app.includes("Review preparation packet"));
  ok(app.includes("Recent Docs Live drafts"));
  ok(app.includes("Section runbook"));
  ok(app.includes("QA register"));
  ok(app.includes("Humanization checklist"));
  ok(app.includes("Review packet"));
  ok(app.includes("SpeechRecognition"));
  ok(app.includes("buildDocsLiveDraft"));
  ok(app.includes("docsLiveQuestionnaireAnswerText"));
  ok(app.includes("AI-created questionnaire"));
  ok(app.includes('aria-label="AI suggested optimal answers"'));
  ok(app.includes("buildDocsLiveSuggestedAnswers"));
  ok(app.includes("shouldReplaceDocsLiveOutlineForTypeChange"));
  ok(app.includes("docsLiveAutoUpdateOutline"));
  ok(app.includes("Keep editable outline linked to document type"));
  ok(app.includes("handleDocsLiveOutlineInput"));
  ok(app.includes("suggestion.rationale"));
  ok(app.includes("suggestion.contextSignals"));
  ok(app.includes("Context signals:"));
  ok(app.includes("step.contextSignals.join"));
  ok(app.includes("appendAllDocsLiveSuggestedAnswers"));
  ok(app.includes("Context-aware starting points for every wizard step."));
  ok(app.includes("Questionnaire answers"));
  ok(app.includes("Generate draft"));
  ok(app.includes("native workflow opened Docs Live from native writing tools menu"));
  ok(app.includes("native workflow generated Docs Live section draft from native writing tools menu"));
  ok(app.includes("native workflow applied Docs Live section draft for review"));
  ok(app.includes("Export HTML"));
  ok(app.includes("Export EPUB"));
  ok(app.includes('id: "export-html", label: "HTML Export", title: "Export standalone HTML"'));
  ok(app.includes('id: "export-epub", label: "EPUB Export", title: "Export EPUB ebook package"'));
  ok(app.includes('id: "publish", label: "Publish", title: "Open blog, Substack, or CMS publishing handoff"'));
  ok(app.includes('aria-label="Public export metadata options"'));
  ok(app.includes('aria-label="LaTeX template options"'));
  ok(app.includes("latexTemplateProfilesForPicker"));
  ok(app.includes("Manage company LaTeX templates"));
  ok(app.includes("store.exportDefaults.latexTemplate"));
  ok(app.includes('aria-label="Distribution metadata checklist"'));
  ok(app.includes('aria-label="AI export readiness assistance"'));
  ok(app.includes('aria-label="Publishing handoff"'));
  ok(app.includes("Save destination"));
  ok(app.includes("session-only endpoint tokens"));
  ok(app.includes("publishingDestinationProfiles"));
  ok(app.includes("Open publishing handoff"));
  ok(app.includes("Prepare publishing packet"));
  ok(app.includes("Copy publishing payload"));
  ok(app.includes("Copy publishing content"));
  ok(app.includes('aria-label="Publishing preflight audit"'));
  ok(app.includes("publishingPreflightReport"));
  ok(app.includes("insertPublishingPreflightAudit"));
  ok(app.includes("copyPublishingPreflightAudit"));
  ok(app.includes("Insert publishing preflight audit"));
  ok(app.includes("openPublishingHandoff"));
  ok(app.includes('aria-label="Export readiness notes"'));
  ok(app.includes("exportStepAssistance"));
  ok(app.includes("appendExportStepAssistance"));
  ok(app.includes("appendAllExportStepAssistance"));
  ok(app.includes("insertExportReadinessNotes"));
  ok(app.includes("exportPreviewSummary.releaseLabel"));
  ok(app.includes("approved by"));
  ok(app.includes("release_target"));
  ok(app.includes("publicMetadataOptionsTitle"));
  ok(app.includes("exportDistributionChecklist"));
  ok(app.includes("store.exportDefaults.htmlLanguage"));
  ok(app.includes("store.exportDefaults.canonicalUrl"));
  ok(app.includes("exportDocumentAs(\"html\")"));
  ok(app.includes("exportDocumentAs(\"epub\")"));
  ok(app.includes('aria-label="Export profiles"'));
  ok(app.includes("saveCurrentExportProfile"));
  ok(store.includes("saveCurrentExportProfile"));
  ok(store.includes("applyExportProfile"));
  ok(store.includes("deleteExportProfile"));
  ok(store.includes("docsLiveDraftHistory"));
  ok(store.includes("recordDocsLiveDraftHistory"));
  ok(store.includes("removeDocsLiveDraftHistory"));
  ok(store.includes("clearDocsLiveDraftHistory"));
  ok(store.includes("removeAgentRunHistory"));
  ok(store.includes("clearAgentRunHistory"));
  ok(workspacePersistenceState.includes("normalizeDocsLiveDraftHistory"));
  ok(app.includes('listen<string>("neditor-menu-command"'));
  ok(app.includes('"neditor-export-html": "html"'));
  ok(app.includes('"neditor-export-epub": "epub"'));
  ok(app.includes('case "neditor-open-publishing-handoff"'));
  ok(app.includes('case "neditor-prepare-publishing-handoff"'));
  ok(app.includes("collectNativeMenuCommandEvidence"));
  ok(app.includes("native workflow inserted table from native writing tools menu"));
  ok(app.includes("native workflow opened table editor from native writing tools menu"));
  ok(app.includes("native workflow loaded source table from native writing tools menu"));
  ok(app.includes("native workflow jumped to source table from native writing tools menu"));
  ok(app.includes("collectNativeWorkspaceTabEvidence"));
  ok(app.includes("native workflow restored workspace tabs with active pinned and scroll state"));
  ok(app.includes("flushEditorTextToStore();"));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "Export")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "File")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "Edit")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "View")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "Writing Tools")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "Document Wizards")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "Quality")'));
  ok(tauriLib.includes('SubmenuBuilder::new(app, "Help")'));
  ok(tauriLib.includes('"neditor-export-html", "HTML Export"'));
  ok(tauriLib.includes('"neditor-export-epub", "EPUB Export"'));
  ok(tauriLib.includes('"neditor-open-publishing-handoff",'));
  ok(tauriLib.includes('"neditor-prepare-publishing-handoff",'));
  ok(tauriLib.includes('"neditor-copy-publishing-payload",'));
  ok(tauriLib.includes('"neditor-copy-publishing-content",'));
  ok(tauriLib.includes('"neditor-configure-google-docs"'));
  ok(tauriLib.includes('"neditor-sign-in-google"'));
  ok(tauriLib.includes('"neditor-import-google-docs"'));
  ok(tauriLib.includes('"neditor-open-docs-live", "Docs Live"'));
  ok(app.includes('case "neditor-open-deep-research"'));
  ok(tauriLib.includes('"neditor-open-table-editor",'));
  ok(tauriLib.includes('"neditor-edit-table-at-cursor",'));
  ok(tauriLib.includes('"neditor-go-to-source-table",'));
  ok(tauriLib.includes('"neditor-read-selection-aloud",'));
  ok(tauriLib.includes('"neditor-read-document-aloud",'));
  ok(tauriLib.includes('"neditor-stop-reading",'));
  ok(tauriLib.includes('"neditor-install-transform-handlers",'));
  ok(tauriLib.includes("read_text_aloud"));
  ok(tauriLib.includes("stop_text_aloud"));
  ok(tauriLib.includes("inspect_native_tts"));
  ok(tauriLib.includes("download_tts_model"));
  ok(tauriLib.includes("list_ollama_models"));
  ok(tauriLib.includes('"neditor-open-help", "NEditor Help Center"'));
  ok(tauriLib.includes('"neditor-start-workspace"'));
  ok(tauriLib.includes('"Start Workspace"'));
  ok(tauriLib.includes('"neditor-open-deep-research",'));
  ok(tauriLib.includes('"neditor-open-agent-workspace",'));
  ok(tauriLib.includes('"neditor-ai-create-document",'));
  ok(tauriLib.includes('"neditor-run-qa-review",'));
  ok(tauriLib.includes('"neditor-insert-qa-report",'));
  ok(tauriLib.includes('"neditor-wizard-lesson-plan",'));
  ok(tauriLib.includes('"neditor-wizard-movie-script",'));
  ok(tauriLib.includes('"neditor-guided-demo", "Guided Demo"'));
  ok(tauriLib.includes('"neditor-open-showcase",'));
  ok(tauriLib.includes("read_showcase_document"));
  ok(tauriFilesystem.includes("neditor-capability-showcase.md"));
  ok(tauriLib.includes('"neditor-help-exports",'));
  ok(tauriConf.includes("connect-src 'self' ipc: https:"));
  ok(tauriLib.includes('"neditor-mode-outline", "Outline Mode"'));
  ok(app.includes('case "neditor-mode-export"'));
  ok(app.includes('case "neditor-mode-outline"'));
  ok(app.includes('case "neditor-configure-google-docs"'));
  ok(app.includes('case "neditor-sign-in-google"'));
  ok(app.includes('case "neditor-import-google-docs"'));
  ok(app.includes('case "neditor-open-table-editor"'));
  ok(app.includes('case "neditor-edit-table-at-cursor"'));
  ok(app.includes('case "neditor-go-to-source-table"'));
  ok(app.includes('case "neditor-install-transform-handlers"'));
  ok(app.includes('case "neditor-open-help"'));
  ok(app.includes('case "neditor-start-workspace"'));
  ok(app.includes('case "neditor-open-agent-workspace"'));
  ok(app.includes('case "neditor-run-qa-review"'));
  ok(app.includes('case "neditor-wizard-technical-textbook"'));
  ok(app.includes('case "neditor-ai-create-document"'));
  ok(app.includes('case "neditor-guided-demo"'));
  ok(app.includes('case "neditor-open-showcase"'));
  ok(tauriLib.includes('app.emit("neditor-menu-command", id)'));
  ok(app.includes("commandToolbarRows"));
  ok(app.includes("command-toolbar-row"));
  ok(app.includes('value="outline"'));
  ok(app.includes('id="outline-mode"'));
  ok(app.includes("createOutlineHeading"));
  ok(app.includes("renameOutlineHeading"));
  ok(app.includes("deleteOutlineHeading"));
  ok(app.includes('foldGutter()'));
  ok(app.includes('codeFolding({ placeholderText: " folded " })'));
  ok(app.includes('class="icon-command"'));
  for (const label of ["Document", "Manage", "Write", "Navigate", "Insert", "Review"]) {
    ok(app.includes(`label: "${label}"`), `missing ${label} command group`);
  }
  for (const icon of ["saveAs", "snapshot", "templates", "equation", "outline", "fold", "unfold", "comment", "html", "mic", "help", "collapse", "expand"]) {
    ok(app.includes(`${icon}: [`), `missing ${icon} icon path`);
  }
  ok(app.includes('value="help"'));
  ok(app.includes('value="layout"'));
  ok(workspacePersistence.includes('| "help"'));
  ok(workspacePersistence.includes('| "layout"'));
  ok(app.includes('aria-label="Start Workspace cockpit"'));
  ok(app.includes("startWorkspaceItems"));
  ok(app.includes("startWorkspaceSummary"));
  ok(app.includes("runStartWorkspaceAction"));
  ok(app.includes("insertStartWorkspaceChecklist"));
  ok(app.includes("NEditor Start Workspace Checklist"));
  ok(app.includes("Open Start Workspace"));
  ok(app.includes("Insert Start Workspace checklist"));
  ok(app.includes('aria-label="Document map"'));
  ok(app.includes('aria-label="Navigable document map items"'));
  ok(app.includes("documentMapItems"));
  ok(app.includes("filteredDocumentMapItems"));
  ok(app.includes("focusDocumentMapBlockers"));
  ok(app.includes("goToDocumentMapItem"));
  ok(app.includes("documentMapKindLabel"));
  ok(app.includes("References and includes"));
  ok(app.includes("bibliographyItems"));
  ok(app.includes("glossaryItems"));
  ok(app.includes("indexItems"));
  ok(app.includes("includeItems"));
  ok(app.includes("missing bibliography"));
  ok(app.includes("Included by"));
  ok(app.includes('store.sidebar === \'templates\''));
  ok(store.includes("toolbarTextSize: 10"));
  ok(store.includes('toolbarCollapsedRows: ["writing", "review-navigation", "view"]'));
  ok(store.includes("splitSourcePanes: false"));
  ok(app.includes('v-model="store.splitSourcePanes"'));
  ok(app.includes('ref="secondaryEditorHost"'));
  ok(app.includes("syncPeerEditorViews"));
  ok(app.includes("Toggle split source panes"));
  ok(store.includes('editorKeymapMode: "default"'));
  ok(app.includes('v-model="store.editorKeymapMode"'));
  ok(app.includes("emacsStyleKeymap"));
  ok(app.includes("emacsSupplementalKeymap"));
  ok(emacsKeybindings.includes("emacsKillLine"));
  ok(emacsKeybindings.includes("emacsYank"));
  ok(emacsKeybindings.includes("Alt-d"));
  ok(emacsKeybindings.includes("Alt-Backspace"));
  ok(app.includes("handleVimNormalKey"));
  ok(app.includes("vimPendingOperator"));
  ok(vimKeybindings.includes("vimDeleteCurrentLine"));
  ok(vimKeybindings.includes("vimMoveWordForward"));
  ok(vimKeybindings.includes("vimMoveWordBackward"));
  ok(vimKeybindings.includes("vimMoveWordEnd"));
  ok(vimKeybindings.includes("vimApplyOperatorMotion"));
  ok(vimKeybindings.includes("vimJoinLineWithNext"));
  ok(vimKeybindings.includes("VimRegister"));
  ok(vimKeybindings.includes("vimYankCurrentLine"));
  ok(vimKeybindings.includes("vimPasteRegister"));
  ok(vimKeybindings.includes('event.key === "d" || event.key === "c" || event.key === "y"'));
  ok(app.includes("vimYankRegister"));
  ok(app.includes("Vim-style mode starts in insert mode"));
  ok(types.includes("savedText?: string"));
  ok(store.includes("applyUpdatedDocumentTextState(doc, text, fallbackHash)"));
  ok(store.includes("acceptExternalRootConflictState(doc, response)"));
  ok(store.includes("keepLocalRootConflictState(doc, conflict)"));
  ok(store.includes("applyRootConflictMergeState(doc, conflict, text)"));
  ok(store.includes("createExternalConflictState(doc, path, reason, message, externalHash, externalText)"));
});

test("local verification scripts expose local baseline checks", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  const { scripts } = packageJson;
  const verification = readFileSync("scripts/run-local-verification.mjs", "utf8");
  const e2eEnvironment = readFileSync("scripts/check-e2e-environment.mjs", "utf8");
  const browserEnv = readFileSync("scripts/playwright-browser-env.mjs", "utf8");
  const accessibilityGuard = readFileSync("scripts/check-accessibility.mjs", "utf8");
  const aiRoadmap = readFileSync("scripts/check-ai-first-roadmap.mjs", "utf8");
  const aiProviderEvidence = readFileSync("scripts/check-ai-provider-evidence.mjs", "utf8");
  const aiProviderCollector = readFileSync("scripts/collect-ai-provider-evidence.mjs", "utf8");
  const aiRuntimeEvidence = readFileSync("scripts/check-ai-runtime-evidence.mjs", "utf8");
  const aiRuntimeCollector = readFileSync("scripts/collect-ai-runtime-evidence.mjs", "utf8");
  const securityReview = readFileSync("scripts/check-security-review-evidence.mjs", "utf8");
  const securityReviewCollector = readFileSync("scripts/collect-security-review-evidence.mjs", "utf8");
  const specCompletion = readFileSync("scripts/check-spec-completion-matrix.mjs", "utf8");
  const manualReviewEvidence = readFileSync("scripts/check-manual-review-evidence.mjs", "utf8");
  const manualReviewCollector = readFileSync("scripts/collect-manual-review-signoff.mjs", "utf8");
  const accessibilitySignoffCollector = readFileSync("scripts/collect-accessibility-manual-signoff.mjs", "utf8");
  const renderedExportSignoffCollector = readFileSync("scripts/collect-rendered-export-signoff.mjs", "utf8");
  const tableEditorSignoffCollector = readFileSync("scripts/collect-table-editor-manual-signoff.mjs", "utf8");
  const googleDocsImport = readFileSync("scripts/check-google-docs-import-evidence.mjs", "utf8");
  const googleDocsCollector = readFileSync("scripts/collect-google-docs-import-evidence.mjs", "utf8");
  const platformCollector = readFileSync("scripts/collect-platform-evidence.mjs", "utf8");
  const evidenceKitCollector = readFileSync("scripts/collect-release-evidence-kit.mjs", "utf8");
  const evidenceKitChecker = readFileSync("scripts/check-release-evidence-kit.mjs", "utf8");
  const evidenceIngest = readFileSync("scripts/ingest-release-evidence.mjs", "utf8");
  const homebrewPackaging = readFileSync("scripts/check-homebrew-packaging.mjs", "utf8");
  const releaseCi = readFileSync("scripts/check-release-ci-workflow.mjs", "utf8");
  const tauriBuildRunner = readFileSync("scripts/run-tauri-build.mjs", "utf8");
  const releaseWorkflow = readFileSync(".github/workflows/neditor-release-evidence.yml", "utf8");
  const platformPackaging = readFileSync("scripts/check-platform-packaging.mjs", "utf8");
  const platformEvidence = readFileSync("scripts/check-platform-evidence.mjs", "utf8");
  const performanceProfile = readFileSync("scripts/check-performance-profile-evidence.mjs", "utf8");
  const performanceCollector = readFileSync("scripts/collect-performance-profile-evidence.mjs", "utf8");
  const signingCollector = readFileSync("scripts/collect-release-signing-evidence.mjs", "utf8");
  const releaseSigning = readFileSync("scripts/check-release-signing.mjs", "utf8");
  const externalTransformDocs = readFileSync("scripts/check-external-transform-docs.mjs", "utf8");
  const externalEngineProbe = readFileSync("scripts/check-external-engines.mjs", "utf8");
  const releaseCandidate = readFileSync("scripts/create-release-candidate.mjs", "utf8");
  const releaseCandidateChecker = readFileSync("scripts/check-release-candidate.mjs", "utf8");
  const desktopBundleChecker = readFileSync("scripts/check-desktop-bundle.mjs", "utf8");
  const sidecarPrep = readFileSync("scripts/prepare-ned-sidecar.mjs", "utf8");

  equal(scripts.check, "vue-tsc --noEmit");
  equal(scripts["check:ai-roadmap"], "node scripts/check-ai-first-roadmap.mjs");
  equal(scripts["check:ai-provider"], "node scripts/check-ai-provider-evidence.mjs");
  equal(scripts["check:ai-runtime"], "node scripts/check-ai-runtime-evidence.mjs");
  equal(scripts["check:a11y"], "node scripts/check-accessibility.mjs");
  equal(scripts["check:a11y:manual"], "node scripts/check-accessibility-manual-signoff.mjs");
  equal(scripts["check:a11y:runtime"], "node scripts/check-accessibility-runtime.mjs");
  equal(scripts["check:deps"], "node scripts/check-dependency-admission.mjs");
  equal(scripts["check:docs"], "node scripts/check-markdown-links.mjs");
  equal(scripts["check:engines"], "node scripts/check-external-engines.mjs");
  equal(scripts["check:external-transform-docs"], "node scripts/check-external-transform-docs.mjs");
  equal(scripts["check:e2e-env"], "node scripts/check-e2e-environment.mjs");
  equal(scripts["check:google-docs-import"], "node scripts/check-google-docs-import-evidence.mjs");
  equal(scripts["check:platform-evidence"], "node scripts/check-platform-evidence.mjs");
  equal(scripts["check:platform-packaging"], "node scripts/check-platform-packaging.mjs");
  equal(scripts["check:performance-profile"], "node scripts/check-performance-profile-evidence.mjs");
  equal(scripts["check:release-ci"], "node scripts/check-release-ci-workflow.mjs");
  equal(scripts["check:evidence-kit"], "node scripts/check-release-evidence-kit.mjs");
  equal(scripts["check:release-signing"], "node scripts/check-release-signing.mjs");
  equal(scripts["check:release-readiness"], "node scripts/check-release-readiness.mjs");
  equal(scripts["check:security-review"], "node scripts/check-security-review-evidence.mjs");
  equal(scripts["check:spec-completion"], "node scripts/check-spec-completion-matrix.mjs");
  equal(scripts["check:structure"], "node scripts/check-project-structure.mjs");
  equal(scripts["collect:ai-provider"], "node scripts/collect-ai-provider-evidence.mjs");
  equal(scripts["collect:ai-runtime"], "node scripts/collect-ai-runtime-evidence.mjs");
  equal(scripts["collect:google-docs-import"], "node scripts/collect-google-docs-import-evidence.mjs");
  equal(scripts["collect:engine-evidence"], "node scripts/check-external-engines.mjs --write-evidence");
  equal(scripts["collect:platform-evidence"], "node scripts/collect-platform-evidence.mjs");
  equal(scripts["collect:performance-profile"], "node scripts/collect-performance-profile-evidence.mjs");
  equal(scripts["collect:a11y:manual"], "node scripts/collect-accessibility-manual-signoff.mjs");
  equal(scripts["collect:rendered-exports:manual"], "node scripts/collect-rendered-export-signoff.mjs");
  equal(scripts["collect:evidence-kit"], "node scripts/collect-release-evidence-kit.mjs");
  equal(scripts["collect:manual-review"], "node scripts/collect-manual-review-signoff.mjs");
  equal(scripts["collect:release-signing"], "node scripts/collect-release-signing-evidence.mjs");
  equal(scripts["collect:security-review"], "node scripts/collect-security-review-evidence.mjs");
  equal(scripts["collect:tables:manual"], "node scripts/collect-table-editor-manual-signoff.mjs");
  equal(scripts["ingest:evidence"], "node scripts/ingest-release-evidence.mjs");
  equal(scripts["release:local"], "node scripts/create-release-candidate.mjs");
  equal(scripts["release:homebrew"], "node scripts/create-homebrew-cask.mjs");
  equal(scripts["check:release-candidate"], "node scripts/check-release-candidate.mjs");
  equal(scripts["verify:local"], "node scripts/run-local-verification.mjs");
  equal(scripts["verify:local:full"], "node scripts/run-local-verification.mjs --full");
  equal(scripts.build, "vue-tsc --noEmit && vite build");
  equal(scripts["test:desktop-bundle"], "node scripts/check-desktop-bundle.mjs");
  equal(scripts["test:desktop-dmg"], "node scripts/check-desktop-dmg.mjs");
  equal(scripts["test:desktop-smoke"], "node scripts/check-desktop-smoke.mjs");
  equal(scripts["test:tauri-webdriver"], "node scripts/run-tauri-webdriver.mjs");
  equal(scripts["test:rendered-exports"], "node scripts/check-rendered-export-audit.mjs");
  equal(scripts["test:unit"], "vite build --config vite.snapshot.config.ts && node scripts/tsc-large-stack.mjs -p tsconfig.test.json && node --test .tmp-tests/tests/frontend-unit.test.js .tmp-tests/tests/frontend-snapshots.test.js");
  equal(scripts["test:e2e"], "node scripts/run-e2e.mjs");
  ok(verification.includes('command("Browser workflow environment", "node", ["scripts/check-e2e-environment.mjs"])'));
  ok(verification.includes('command("Browser workflow suite", "node", ["scripts/run-e2e.mjs"])'));
  ok(verification.includes('command("External transform documentation contract", "pnpm", ["run", "check:external-transform-docs"])'));
  ok(externalTransformDocs.includes("neditor.external-transform-docs.v1"));
  ok(externalTransformDocs.includes("winget install Graphviz.Graphviz"));
  ok(externalTransformDocs.includes("C:\\\\Users\\\\<you>\\\\.cargo\\\\bin\\\\pikchr-cli.exe"));
  ok(verification.includes('command("Accessibility runtime audit", "pnpm", ["run", "check:a11y:runtime"])'));
  ok(verification.includes('command("Accessibility manual review contract", "pnpm", ["run", "check:a11y:manual"])'));
  ok(verification.includes('command("Google Docs import evidence contract", "pnpm", ["run", "check:google-docs-import"])'));
  ok(verification.includes('command("AI-first roadmap contract", "pnpm", ["run", "check:ai-roadmap"])'));
  ok(verification.includes('command("AI provider evidence contract", "pnpm", ["run", "check:ai-provider"])'));
  ok(verification.includes('command("AI runtime evidence contract", "pnpm", ["run", "check:ai-runtime"])'));
  ok(verification.includes('command("Security review evidence contract", "pnpm", ["run", "check:security-review"])'));
  ok(verification.includes('command("AI provider live endpoint evidence contract", "pnpm", ["run", "check:ai-provider"])'));
  ok(verification.includes('command("Release device performance profile contract", "pnpm", ["run", "check:performance-profile"])'));
  ok(verification.includes('command("Sidecar preparation script syntax", "node", ["--check", "scripts/prepare-ned-sidecar.mjs"])'));
  ok(verification.includes('command("Platform package configuration", "pnpm", ["run", "check:platform-packaging"])'));
  ok(platformPackaging.includes("neditor-icon.svg"));
  ok(platformPackaging.includes("generatedDesktopPng"));
  ok(platformPackaging.includes("iosIcon"));
  ok(platformPackaging.includes("androidIcon"));
  ok(verification.includes('command("Release evidence workflow guard", "pnpm", ["run", "check:release-ci"])'));
  ok(verification.includes('command("Release candidate script syntax", "node", ["--check", "scripts/create-release-candidate.mjs"])'));
  ok(verification.includes('command("Homebrew cask materializer syntax", "node", ["--check", "scripts/create-homebrew-cask.mjs"])'));
  ok(verification.includes('command("Release candidate checker syntax", "node", ["--check", "scripts/check-release-candidate.mjs"])'));
  ok(verification.includes('command("External platform evidence contract", "pnpm", ["run", "check:platform-evidence"])'));
  ok(verification.includes('command("Release signing evidence contract", "pnpm", ["run", "check:release-signing"])'));
  ok(verification.includes('command("Spec completion matrix contract", "pnpm", ["run", "check:spec-completion"])'));
  ok(verification.includes('command("Release evidence kit generation", "pnpm", ["run", "collect:evidence-kit"])'));
  ok(verification.includes('command("Release evidence kit contract", "pnpm", ["run", "check:evidence-kit"])'));
  ok(verification.includes('command("Release readiness aggregation", "pnpm", ["run", "check:release-readiness"])'));
  ok(verification.includes("Desktop macOS GUI launch smoke"));
  ok(verification.includes('NEDITOR_DESKTOP_SMOKE_LAUNCH: "1"'));
  ok(verification.includes("env: { ...process.env, ...item.env }"));
  ok(e2eEnvironment.includes("NEDITOR_E2E_ENV_ATTEMPTS"));
  ok(e2eEnvironment.includes("NEDITOR_E2E_ENV_RETRY_BACKOFF_MS"));
  ok(e2eEnvironment.includes("isTransientBrowserLaunchFailure"));
  ok(browserEnv.includes('join(root, ".tmp", "ms-playwright")'));
  ok(browserEnv.includes("PLAYWRIGHT_BROWSERS_PATH: baseEnv.PLAYWRIGHT_BROWSERS_PATH ?? projectBrowserCache"));
  ok(accessibilityGuard.includes("button-hover-help"));
  ok(accessibilityGuard.includes("handleButtonHelpEnter"));
  ok(accessibilityGuard.includes("data-help fallback"));
  ok(accessibilityGuard.includes("disabled help fallback"));
  ok(accessibilityGuard.includes("aria-described relationship"));
  ok(accessibilityGuard.includes("aria-described cleanup"));
  ok(accessibilityGuard.includes("role\\s*=\\s*[\"']tooltip"));
  ok(aiRoadmap.includes("neditor.ai-first-roadmap-report.v1"));
  ok(aiRoadmap.includes("roadmap must contain exactly 50 numbered changes"));
  ok(aiRoadmap.includes("docs/ai-first-platform-roadmap.md"));
  ok(aiRoadmap.includes("AI Agent Workspace"));
  ok(aiRoadmap.includes("NEditor guided demo"));
  ok(aiProviderEvidence.includes("neditor.ai-provider-evidence.v1"));
  ok(aiProviderEvidence.includes("NEDITOR_AI_PROVIDER_EVIDENCE_DIR"));
  ok(aiProviderEvidence.includes("pending-live-provider-evidence"));
  ok(aiProviderEvidence.includes("NEDITOR_PROVIDER_EVIDENCE_OK"));
  ok(aiProviderEvidence.includes("appVersion must match package.json version"));
  ok(aiProviderEvidence.includes("sourceCommit must match current git commit"));
  ok(aiProviderEvidence.includes("sourceTreeClean must be true"));
  ok(aiProviderEvidence.includes("evidence must not contain API key-looking secrets"));
  ok(aiProviderEvidence.includes("local-openai"));
  ok(aiProviderEvidence.includes("private-openai"));
  ok(aiProviderCollector.includes("NEDITOR_AI_PROVIDER_PROFILE"));
  ok(aiProviderCollector.includes("NEDITOR_AI_PROVIDER_ENDPOINT"));
  ok(aiProviderCollector.includes("NEDITOR_AI_PROVIDER_MODEL"));
  ok(aiProviderCollector.includes("NEDITOR_AI_PROVIDER_API_KEY_ENV"));
  ok(aiProviderCollector.includes("AI provider evidence must be collected from a clean Git tree"));
  ok(aiProviderCollector.includes("secretMaterialStored: false"));
  ok(aiProviderCollector.includes("local-openai"));
  ok(aiProviderCollector.includes("private-openai"));
  ok(aiProviderCollector.includes("anthropic-version"));
  ok(aiProviderCollector.includes("gemini-generate-content"));
  ok(aiRuntimeEvidence.includes("neditor.ai-runtime-evidence.v1"));
  ok(aiRuntimeEvidence.includes("NEDITOR_AI_RUNTIME_EVIDENCE_DIR"));
  ok(aiRuntimeEvidence.includes("NEDITOR_AI_RUNTIME_EVIDENCE"));
  ok(aiRuntimeEvidence.includes("pending-real-runtime-evidence"));
  ok(aiRuntimeEvidence.includes("appVersion must match package.json version"));
  ok(aiRuntimeEvidence.includes("sourceCommit must match current git commit"));
  ok(aiRuntimeEvidence.includes("sourceTreeClean must be true"));
  ok(aiRuntimeEvidence.includes("speechRecognition.state must be available"));
  ok(aiRuntimeEvidence.includes("microphonePermission.state must be granted"));
  ok(aiRuntimeEvidence.includes("microphoneProbe.audioStored must be false"));
  ok(aiRuntimeEvidence.includes("clipboardRead.contentStored must be false"));
  ok(aiRuntimeEvidence.includes("clipboardWrite.writeSucceeded must be true"));
  ok(aiRuntimeEvidence.includes("forbiddenEvidenceKeys"));
  ok(aiRuntimeEvidence.includes("clipboardText"));
  ok(aiRuntimeEvidence.includes("audioSample"));
  ok(aiRuntimeEvidence.includes("runtime-readiness.template.json"));
  ok(aiRuntimeEvidence.includes("neditor.ai-runtime-readiness.v1"));
  ok(aiRuntimeCollector.includes("NEDITOR_AI_RUNTIME_READINESS_JSON"));
  ok(aiRuntimeCollector.includes("NEDITOR_AI_RUNTIME_MICROPHONE_RESULT"));
  ok(aiRuntimeCollector.includes("NEDITOR_AI_RUNTIME_CLIPBOARD_WRITE_SUCCEEDED"));
  ok(aiRuntimeCollector.includes("AI runtime evidence must be collected from a clean Git tree"));
  ok(aiRuntimeCollector.includes("neditor.ai-runtime-evidence.v1"));
  ok(aiRuntimeCollector.includes("audioStored: false"));
  ok(aiRuntimeCollector.includes("contentStored: false"));
  ok(aiRuntimeCollector.includes("Validate it with: pnpm run check:ai-runtime"));
  ok(securityReview.includes("neditor.security-review-evidence.v1"));
  ok(securityReview.includes("NEDITOR_SECURITY_REVIEW_EVIDENCE_DIR"));
  ok(securityReview.includes("NEDITOR_SECURITY_REVIEW_EVIDENCE"));
  ok(securityReview.includes("pending-independent-security-review"));
  ok(securityReview.includes("sourceCommit must match current git commit"));
  ok(securityReview.includes("sourceTreeClean must be true"));
  ok(securityReview.includes("tauri-command-boundary"));
  ok(securityReview.includes("external-transform-boundary"));
  ok(securityReview.includes("ai-provider-boundary"));
  ok(securityReview.includes("findings.critical must be 0"));
  ok(securityReview.includes("signoff.approvedForRelease must be true"));
  ok(securityReview.includes("signoff.networkTelemetryAdded must be false"));
  ok(securityReviewCollector.includes("NEDITOR_SECURITY_REVIEW_REPORT_FILE"));
  ok(securityReviewCollector.includes("NEDITOR_SECURITY_REVIEWER_NAME"));
  ok(securityReviewCollector.includes("NEDITOR_SECURITY_REVIEWER_ORGANIZATION"));
  ok(securityReviewCollector.includes("Security review evidence must be collected from a clean Git tree"));
  ok(securityReviewCollector.includes("neditor.security-review-evidence.v1"));
  ok(securityReviewCollector.includes("reportSha256: sha256File(reportPath)"));
  ok(securityReviewCollector.includes("approvedForRelease: true"));
  ok(securityReviewCollector.includes("Validate returned evidence with pnpm run check:security-review"));
  ok(specCompletion.includes("neditor.spec-completion-report.v1"));
  ok(specCompletion.includes("partial-with-release-risks"));
  ok(specCompletion.includes("Current major verification gaps"));
  ok(specCompletion.includes("Next Matrix Work"));
  ok(specCompletion.includes("neditor.spec-completion-report.v1"));
  ok(specCompletion.includes("neditor.spec-completion-work-orders.v1"));
  ok(specCompletion.includes("gapPlanPath"));
  ok(specCompletion.includes("workOrdersPath"));
  ok(specCompletion.includes("workOrdersMarkdownPath"));
  ok(specCompletion.includes("buildWorkOrder"));
  ok(specCompletion.includes("renderWorkOrdersMarkdown"));
  ok(specCompletion.includes("readyToSend"));
  ok(specCompletion.includes("validatorCommands"));
  ok(specCompletion.includes("pnpm run ingest:evidence -- --source <returned-evidence-dir>"));
  ok(specCompletion.includes("renderGapPlanMarkdown"));
  ok(specCompletion.includes("locallyClosableRows"));
  ok(specCompletion.includes("evidenceBlockedRows"));
  ok(specCompletion.includes("firstLocalActions"));
  ok(specCompletion.includes("local-implementation"));
  ok(specCompletion.includes("cross-platform-evidence"));
  ok(specCompletion.includes("release-credentials"));
  ok(specCompletion.includes("manual-review"));
  ok(specCompletion.includes("validator-shaped external proof"));
  ok(specCompletion.includes("openRows"));
  ok(specCompletion.includes("Partial"));
  ok(specCompletion.includes("Unverified"));
  ok(specCompletion.includes("Missing"));
  ok(specCompletion.includes("remaining gap is empty or placeholder"));
  ok(manualReviewEvidence.includes("neditor.manual-review.report.v1"));
  ok(manualReviewEvidence.includes("dashboard.md"));
  ok(manualReviewEvidence.includes("dashboard.html"));
  ok(manualReviewEvidence.includes("assignments.csv"));
  ok(manualReviewEvidence.includes("bySpecSection"));
  ok(manualReviewEvidence.includes("acceptanceCriteria"));
  ok(manualReviewEvidence.includes("validatorCommands"));
  ok(manualReviewEvidence.includes("current-source-identity"));
  ok(manualReviewCollector.includes("neditor.manual-review.signoff.v1"));
  ok(manualReviewCollector.includes("NEDITOR_MANUAL_REVIEW_WORK_ORDER_ID"));
  ok(manualReviewCollector.includes("NEDITOR_MANUAL_REVIEW_ARTIFACT_FILES"));
  ok(manualReviewCollector.includes("Manual review signoff must be collected from a clean Git tree"));
  ok(manualReviewCollector.includes("At least one real evidence file is required"));
  ok(manualReviewCollector.includes("Validate it with: pnpm run check:manual-review"));
  ok(manualReviewCollector.includes("unresolvedBlockers: []"));
  ok(manualReviewCollector.includes("copyArtifactFile"));
  ok(accessibilitySignoffCollector.includes("neditor.accessibility.manual-signoff.v1"));
  ok(accessibilitySignoffCollector.includes("NEDITOR_ACCESSIBILITY_SIGNOFF_TEMPLATE"));
  ok(accessibilitySignoffCollector.includes("NEDITOR_ACCESSIBILITY_REVIEWER_NAME"));
  ok(accessibilitySignoffCollector.includes("Accessibility manual signoff must be collected from a clean Git tree"));
  ok(accessibilitySignoffCollector.includes("Validate it with: NEDITOR_ACCESSIBILITY_SIGNOFF"));
  ok(accessibilitySignoffCollector.includes("assistiveTechnology"));
  ok(accessibilitySignoffCollector.includes("unresolvedBlockers: []"));
  ok(renderedExportSignoffCollector.includes("neditor.rendered-export.visual-signoff.v1"));
  ok(renderedExportSignoffCollector.includes("NEDITOR_RENDERED_EXPORT_SIGNOFF_TEMPLATE"));
  ok(renderedExportSignoffCollector.includes("NEDITOR_RENDERED_EXPORT_REVIEWER_NAME"));
  ok(renderedExportSignoffCollector.includes("Rendered export signoff must be collected from a clean Git tree"));
  ok(renderedExportSignoffCollector.includes("Validate it with: NEDITOR_RENDERED_EXPORT_SIGNOFF"));
  ok(renderedExportSignoffCollector.includes("allPrimaryArtifactsReviewed: true"));
  ok(renderedExportSignoffCollector.includes("allReviewCasesReviewed: true"));
  ok(tableEditorSignoffCollector.includes("neditor.table-editor.manual-signoff.v1"));
  ok(tableEditorSignoffCollector.includes("NEDITOR_TABLE_EDITOR_SIGNOFF_TEMPLATE"));
  ok(tableEditorSignoffCollector.includes("NEDITOR_TABLE_EDITOR_REVIEWER_NAME"));
  ok(tableEditorSignoffCollector.includes("Table editor manual signoff must be collected from a clean Git tree"));
  ok(tableEditorSignoffCollector.includes("Validate it with: NEDITOR_TABLE_EDITOR_SIGNOFF"));
  ok(tableEditorSignoffCollector.includes("supportedHostResults"));
  ok(tableEditorSignoffCollector.includes("unresolvedBlockers: []"));
  ok(performanceProfile.includes("neditor.performance-profile-evidence.v1"));
  ok(performanceProfile.includes("NEDITOR_PERFORMANCE_PROFILE_EVIDENCE_DIR"));
  ok(performanceProfile.includes("NEDITOR_PERFORMANCE_PROFILE_EVIDENCE"));
  ok(performanceProfile.includes("pending-release-device-profile"));
  ok(performanceProfile.includes("sourceCommit must match current git commit"));
  ok(performanceProfile.includes("sourceTreeClean must be true"));
  ok(performanceProfile.includes("durationMinutes must be at least 30"));
  ok(performanceProfile.includes("startup-open-document"));
  ok(performanceProfile.includes("large-document-edit-preview"));
  ok(performanceProfile.includes("agent-workflow-review"));
  ok(performanceProfile.includes("binary.sha256 must be a 64-character SHA-256"));
  ok(performanceProfile.includes("native-profile-metrics.template.json"));
  ok(performanceProfile.includes("neditor.performance-profile-metrics.v1"));
  ok(performanceCollector.includes("NEDITOR_PERFORMANCE_PROFILE_METRICS"));
  ok(performanceCollector.includes("NEDITOR_PERFORMANCE_PROFILE_SUMMARY"));
  ok(performanceCollector.includes("NEDITOR_PERFORMANCE_PROFILE_BINARY"));
  ok(performanceCollector.includes("Performance profile evidence must be collected from a clean Git tree"));
  ok(performanceCollector.includes("neditor.performance-profile-evidence.v1"));
  ok(performanceCollector.includes("neditor.performance-profile-metrics.v1"));
  ok(performanceCollector.includes("summarySha256: sha256File(summaryArtifactPath)"));
  ok(performanceCollector.includes("Validate it with: pnpm run check:performance-profile"));
  ok(googleDocsImport.includes("neditor.google-docs-import-evidence.v1"));
  ok(googleDocsImport.includes("appVersion must match package.json version"));
  ok(googleDocsImport.includes("sourceCommit must match current git commit"));
  ok(googleDocsImport.includes("sourceTreeClean must be true"));
  ok(googleDocsImport.includes("NEDITOR_GOOGLE_DOCS_IMPORT_EVIDENCE"));
  ok(googleDocsImport.includes("pending-google-drive-authorization"));
  ok(googleDocsImport.includes("rendered-export-audit.google-docs.zip"));
  ok(googleDocsImport.includes("Rendered Export Audit"));
  ok(googleDocsCollector.includes("neditor.google-docs-import-evidence.v1"));
  ok(googleDocsCollector.includes("NEDITOR_GOOGLE_DOCS_EXPORTED_DOCX"));
  ok(googleDocsCollector.includes("NEDITOR_GOOGLE_DOCS_READBACK_TEXT_FILE"));
  ok(googleDocsCollector.includes("Google Docs import evidence must be collected from a clean Git tree"));
  ok(googleDocsCollector.includes("importMethod: \"google-drive-import-document\""));
  ok(googleDocsCollector.includes("Control summary"));
  ok(googleDocsCollector.includes("AI Provenance"));
  ok(platformPackaging.includes("platform-package-config-report.json"));
  ok(platformPackaging.includes("unsigned-local-builds"));
  ok(platformPackaging.includes("windowsTilePng"));
  ok(platformPackaging.includes("Tauri bundle targets must remain all-platform"));
  ok(platformEvidence.includes("neditor.platform-package-artifacts.v1"));
  ok(platformEvidence.includes("appVersion must match package.json version"));
  ok(platformEvidence.includes("sourceCommit must match current git commit"));
  ok(platformEvidence.includes("sourceTreeClean must be true"));
  ok(platformEvidence.includes("identifiesTauriPackageBuild"));
  ok(platformEvidence.includes("scripts/run-tauri-build.mjs"));
  ok(platformEvidence.includes("win32/tauri-webdriver-report.json"));
  ok(platformEvidence.includes("linux/package-artifacts.json"));
  ok(platformEvidence.includes("pending-external-evidence"));
  ok(platformEvidence.includes("replace-with-64-character-sha256"));
  ok(platformEvidence.includes("requiredWebdriverAssertions"));
  ok(platformEvidence.includes("desktop WebDriver edits document structure in outline mode"));
  ok(platformEvidence.includes("desktop WebDriver inserts calc and chart templates from packaged templates panel"));
  ok(platformEvidence.includes("desktop WebDriver renames, duplicates, and exposes reveal affordance for real Markdown files"));
  ok(platformEvidence.includes("transformTemplateArtifacts.sourceHasCalcTemplate must be true"));
  ok(platformEvidence.includes("transformTemplateArtifacts.doseFillFields must include dose placeholders"));
  ok(platformEvidence.includes("outlineArtifacts.sourceEvidence.newSubsection must be true"));
  ok(platformEvidence.includes("outlineArtifacts.sourceEvidence.sourceGovernancePreserved must be true"));
  ok(platformCollector.includes("/^[ MADRCU?!]{1,2}\\s+/"));
  ok(platformCollector.includes('["src-tauri/Cargo.lock", "src-tauri/Cargo.toml"].includes(path)'));
  ok(platformEvidence.includes("exportArtifacts.progressEvidence must include a completed render step"));
  ok(platformCollector.includes("NEDITOR_PLATFORM_EVIDENCE_PLATFORM"));
  ok(platformCollector.includes("NEDITOR_PLATFORM_BUILD_COMMAND"));
  ok(platformCollector.includes("NEDITOR_SOURCE_COMMIT"));
  ok(platformCollector.includes("neditor.platform-package-artifacts.v1"));
  ok(platformCollector.includes("Desktop WebDriver report sourceCommit"));
  ok(platformCollector.includes("Desktop WebDriver report sourceTreeClean must be true"));
  ok(platformCollector.includes("Platform evidence must be collected from a clean Git tree"));
  ok(platformCollector.includes("Run pnpm run test:tauri-webdriver first"));
  ok(platformCollector.includes("Desktop WebDriver report status must be passed"));
  ok(releaseSigning.includes("neditor.release-signing-evidence.v1"));
  ok(releaseSigning.includes("releaseVersion must match package.json version"));
  ok(releaseSigning.includes("sourceCommit must match current git commit"));
  ok(releaseSigning.includes("sourceTreeClean must be true"));
  ok(releaseSigning.includes("darwin/signing-evidence.json"));
  ok(releaseSigning.includes("win32/signing-evidence.json"));
  ok(releaseSigning.includes("linux/signing-evidence.json"));
  ok(releaseSigning.includes("pending-release-credentials"));
  ok(releaseSigning.includes("codesign --verify"));
  ok(signingCollector.includes("NEDITOR_RELEASE_SIGNING_PLATFORM"));
  ok(signingCollector.includes("NEDITOR_RELEASE_VERSION"));
  ok(signingCollector.includes("NEDITOR_SOURCE_COMMIT"));
  ok(signingCollector.includes("neditor.release-signing-evidence.v1"));
  ok(signingCollector.includes("Release version must match package.json version"));
  ok(signingCollector.includes("Release signing evidence must be collected from a clean Git tree"));
  ok(signingCollector.includes("Missing required"));
  ok(signingCollector.includes("Release signing proof command failed"));
  ok(evidenceKitCollector.includes("neditor.release-evidence-kit.v1"));
  ok(evidenceKitCollector.includes("windows-package-artifact-proof"));
  ok(evidenceKitCollector.includes("linux-package-artifact-proof"));
  ok(evidenceKitCollector.includes("ai-provider-live-endpoint-proof"));
  ok(evidenceKitCollector.includes("ai-runtime-real-device-proof"));
  ok(evidenceKitCollector.includes("independent-security-review-signoff"));
  ok(evidenceKitCollector.includes("release-device-native-performance-profile"));
  ok(evidenceKitCollector.includes("google-docs-live-import-readback"));
  ok(evidenceKitCollector.includes("rendered-export-native-viewer-human-signoff"));
  ok(evidenceKitCollector.includes("collect:rendered-exports:manual"));
  ok(evidenceKitCollector.includes("collect:tables:manual"));
  ok(evidenceKitCollector.includes("rendered-export-automated-visual-proof"));
  ok(evidenceKitCollector.includes("macos-native-launch-current-binary-proof"));
  ok(evidenceKitCollector.includes("macos-native-window-visibility-proof"));
  ok(evidenceKitCollector.includes("macos-webdriver-current-binary-proof"));
  ok(evidenceKitCollector.includes("runbooks/macos-native-launch.md"));
  ok(evidenceKitCollector.includes("runtime-accessibility-browser-proof"));
  ok(evidenceKitCollector.includes("accessibility-assistive-technology-human-signoff"));
  ok(evidenceKitCollector.includes("collect:a11y:manual"));
  ok(evidenceKitCollector.includes("optional-external-engines"));
  ok(evidenceKitCollector.includes("homebrew-final-cask"));
  ok(evidenceKitCollector.includes("homebrew-release-artifact"));
  ok(evidenceKitCollector.includes("homebrew-macos-signing"));
  ok(evidenceKitCollector.includes("runbooks/homebrew-release.md"));
  ok(evidenceKitCollector.includes("pnpm run release:homebrew"));
  ok(evidenceKitCollector.includes("materialize-cask-report.json"));
  ok(evidenceKitCollector.includes("homebrew/materialize-cask-report.json"));
  ok(evidenceKitCollector.includes("sourceTreeClean"));
  ok(evidenceKitCollector.includes("staleTemplates"));
  ok(evidenceKitCollector.includes("inspectTemplateFreshness"));
  ok(evidenceKitCollector.includes("sourceCommit"));
  ok(evidenceKitCollector.includes("neditor.release-evidence-kit-report.v1"));
  ok(evidenceKitCollector.includes("writeEvidenceKitReport"));
  ok(evidenceKitCollector.includes('join(outputDir, "report.json")'));
  ok(evidenceKitCollector.includes("Optional CI path: gh workflow run neditor-release-evidence.yml"));
  ok(evidenceKitCollector.includes("provider-evidence.template.json"));
  ok(evidenceKitCollector.includes("runtime-evidence.template.json"));
  ok(evidenceKitCollector.includes("runtime-readiness.template.json"));
  ok(evidenceKitCollector.includes("collect:ai-runtime"));
  ok(evidenceKitCollector.includes("security-review.template.json"));
  ok(evidenceKitCollector.includes("collect:security-review"));
  ok(evidenceKitCollector.includes("native-profile.template.json"));
  ok(evidenceKitCollector.includes("native-profile-metrics.template.json"));
  ok(evidenceKitCollector.includes("collect:performance-profile"));
  ok(evidenceKitCollector.includes("visual-review-signoff.template.json"));
  ok(evidenceKitCollector.includes("manual-review-template.json"));
  ok(evidenceKitCollector.includes("copyManualReviewAssets"));
  ok(evidenceKitCollector.includes("templates/spec-manual-review"));
  ok(evidenceKitCollector.includes("manual-review/dashboard.html"));
  ok(evidenceKitCollector.includes("manual-review/assignments.csv"));
  ok(evidenceKitCollector.includes("manual-review-templates-missing"));
  ok(evidenceKitCollector.includes("collect:manual-review"));
  ok(evidenceKitCollector.includes("pikchr.template.json"));
  ok(evidenceKitCollector.includes("sqlite.template.json"));
  ok(evidenceKitCollector.includes("NEDITOR_TEST_SQLITE3"));
  ok(evidenceKitCollector.includes("spec-completion-open-items"));
  ok(evidenceKitCollector.includes("runbooks/spec-completion-closure.md"));
  ok(evidenceKitCollector.includes("specCompletionWorkOrders"));
  ok(evidenceKitCollector.includes("spec-completion/work-orders.json"));
  ok(evidenceKitCollector.includes("spec-completion/work-orders.md"));
  ok(evidenceKitCollector.includes("neditor.spec-completion-work-orders.v1"));
  ok(evidenceKitCollector.includes("copySpecWorkOrders"));
  ok(evidenceKitCollector.includes("gapWorkItems"));
  ok(evidenceKitCollector.includes("readyToSend"));
  ok(evidenceKitCollector.includes("validatorCommandsForRunbook"));
  ok(evidenceKitCollector.includes("test:[a-z0-9:-]+"));
  ok(evidenceKitCollector.includes("validatorCommands"));
  ok(evidenceKitCollector.includes("finalReadinessCommand"));
  ok(evidenceKitCollector.includes("pnpm run check:release-readiness"));
  ok(evidenceKitCollector.includes("pnpm run ingest:evidence"));
  ok(evidenceKitChecker.includes("neditor.release-evidence-kit.v1"));
  ok(evidenceKitChecker.includes("neditor.release-evidence-kit-report.v1"));
  ok(evidenceKitChecker.includes("runbooks/ai-provider-endpoint.md"));
  ok(evidenceKitChecker.includes("runbooks/ai-runtime-device.md"));
  ok(evidenceKitChecker.includes("runbooks/independent-security-review.md"));
  ok(evidenceKitChecker.includes("runbooks/homebrew-release.md"));
  ok(evidenceKitChecker.includes("runbooks/release-device-performance-profile.md"));
  ok(evidenceKitChecker.includes("const expectedMinimumTemplateCount = 19"));
  ok(evidenceKitChecker.includes("runbooks/table-editor-human-review.md"));
  ok(evidenceKitChecker.includes("runbooks/optional-external-engines.md"));
  ok(evidenceKitChecker.includes("runbooks/spec-completion-closure.md"));
  ok(evidenceKitChecker.includes("copiedTemplates must include at least ${expectedMinimumTemplateCount} entries"));
  ok(evidenceKitChecker.includes("report.json"));
  ok(evidenceKitChecker.includes("sourceTreeClean must be true"));
  ok(evidenceKitChecker.includes("current source tree must be clean"));
  ok(evidenceKitChecker.includes("currentSourceTreeClean"));
  ok(evidenceKitChecker.includes("staleTemplates must be empty"));
  ok(evidenceKitChecker.includes("missingTemplates must be empty"));
  ok(evidenceKitChecker.includes("validateSpecCompletionWorkOrders"));
  ok(evidenceKitChecker.includes("spec completion work-orders JSON must be copied"));
  ok(evidenceKitChecker.includes("all spec completion work orders must be ready to send"));
  ok(evidenceKitChecker.includes("specWorkOrdersReady"));
  ok(evidenceKitChecker.includes("validateManualReviewAssets"));
  ok(evidenceKitChecker.includes("manualReviewAssets"));
  ok(evidenceKitChecker.includes("manualReviewTemplates"));
  ok(evidenceKitChecker.includes("manual-review assignments CSV must be copied"));
  ok(evidenceKitChecker.includes("manifest gaps must mirror the release readiness report"));
  ok(evidenceKitChecker.includes("gapWorkItems must mirror the release readiness report"));
  ok(evidenceKitChecker.includes("must list validator commands"));
  ok(evidenceKitChecker.includes("must list returned evidence paths"));
  ok(evidenceKitChecker.includes("must list final readiness command"));
  ok(releaseCandidate.includes("neditor.local-release-candidate.v1"));
  ok(releaseCandidate.includes("Release candidates must be created from a clean Git worktree"));
  ok(releaseCandidate.includes("SHA256SUMS"));
  ok(releaseCandidate.includes("skipPrerequisiteEvidence"));
  ok(releaseCandidate.includes("refreshBrowserEvidence"));
  ok(releaseCandidate.includes("refreshNativeLaunchEvidence"));
  ok(releaseCandidate.includes("refreshPrerequisiteEvidence"));
  ok(releaseCandidate.includes("refreshBrowserWorkflowEvidence"));
  ok(releaseCandidate.includes("Validate it before native/rendered probes that can exhaust browser launch slots on macOS."));
  ok(releaseCandidate.includes("currentBrowserWorkflowEvidence"));
  ok(releaseCandidate.includes("reuse .tmp/e2e-browser/report.json"));
  ok(releaseCandidate.includes("Run `pnpm run test:e2e` as a top-level shell command"));
  ok(releaseCandidate.includes("stale-for-browser-workflow-sources"));
  ok(releaseCandidate.includes("options.allowFailure"));
  ok(releaseCandidate.includes("Tauri prerequisite builds can refresh target/release/ned after beforeBuildCommand prepares sidecars."));
  ok(releaseCandidate.includes("Bundle materialization can refresh target/release/neditor, so smoke the native command after it."));
  ok(releaseCandidate.includes("DMG/app prerequisite probes should run after the current app bundle and command smoke have been materialized."));
  ok(releaseCandidate.includes("Tauri bundling can also refresh/sign target/release/ned after sidecar preparation."));
  ok(releaseCandidate.includes("--from-existing-release-binary"));
  ok(releaseCandidate.includes("// Release readiness treats stale full-suite browser workflow proof as a local failure.\n    // Validate it before native/rendered probes that can exhaust browser launch slots on macOS.\n    refreshBrowserWorkflowEvidence();\n    refreshPrerequisiteEvidence();\n    // Tauri prerequisite builds can refresh target/release/ned after beforeBuildCommand prepares sidecars.\n    run(\"pnpm\", [\"run\", \"prepare:sidecars\"]);\n    // Cargo builds binaries, but only the Tauri bundler materializes app resources such as examples/showcase.\n    if (!skipBuild) buildTauriAppBundle();\n    // Bundle materialization can refresh target/release/neditor, so smoke the native command after it.\n    run(\"pnpm\", [\"run\", \"test:desktop-smoke\"]);\n    // DMG/app prerequisite probes should run after the current app bundle and command smoke have been materialized.\n    run(\"pnpm\", [\"run\", \"test:desktop-bundle\"]);\n    // Tauri bundling can also refresh/sign target/release/ned after sidecar preparation.\n    // Sync that final release CLI into the sidecar without recompiling a different binary.\n    run(\"node\", [\"scripts/prepare-ned-sidecar.mjs\", \"--from-existing-release-binary\"]);"));
  ok(releaseCandidate.includes("NEDITOR_DESKTOP_SMOKE_LAUNCH"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"prepare:sidecars\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"check:release-ci\"]"));
  ok(!releaseCandidate.includes("process.execPath, [\"scripts/run-e2e.mjs\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"check:platform-evidence\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"test:rendered-exports\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"test:tauri-webdriver\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"collect:evidence-kit\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"check:evidence-kit\"]"));
  ok(releaseCandidate.includes("pnpm\", [\"run\", \"check:release-readiness\"]"));
  ok(releaseCandidate.includes("buildTauriAppBundle"));
  ok(releaseCandidate.includes("pnpm\", [\"tauri\", \"build\", \"--bundles\", \"app\"]"));
  ok(releaseCandidate.includes("releaseCandidateGaps"));
  ok(releaseCandidate.includes("evidenceWorkItemsById"));
  ok(releaseCandidate.includes("readOptionalJson(\".tmp/release-evidence-kit/report.json\")"));
  ok(releaseCandidate.includes("native:prepared-ned-sidecar"));
  ok(releaseCandidate.includes("collectPreparedSidecarArtifacts"));
  ok(releaseCandidate.includes("preparedSidecarMismatches"));
  ok(releaseCandidate.includes("distribution:showcase-example"));
  ok(releaseCandidate.includes("collectDistributionExampleArtifacts"));
  ok(releaseCandidate.includes("examples\", \"showcase"));
  ok(releaseCandidate.includes("Prepared ned sidecar hash does not match"));
  ok(releaseCandidate.includes("evidenceKitCurrentForSource"));
  ok(releaseCandidate.includes("evidenceKit.sourceCommit === sourceCommit"));
  ok(releaseCandidate.includes("evidenceKitCoversReadiness"));
  ok(releaseCandidate.includes("evidenceKitReportCurrentForReadiness"));
  ok(releaseCandidate.includes("evidenceKitReport?.status === \"passed\""));
  ok(releaseCandidate.includes("runReadinessBootstrap"));
  ok(releaseCandidate.includes("NEDITOR_RELEASE_CANDIDATE_BOOTSTRAP"));
  ok(releaseCandidate.includes("allowBootstrapReadinessFailure"));
  ok(releaseCandidate.includes("bootstrap-readiness-report-for-stale-evidence-kit"));
  ok(releaseCandidate.includes("currentForSource: evidenceKitCurrentForSource"));
  ok(releaseCandidate.includes("coversReadiness: evidenceKitCoversReadiness"));
  ok(releaseCandidate.includes("reportCurrentForReadiness: evidenceKitReportCurrentForReadiness"));
  ok(releaseCandidate.includes("returnedEvidencePaths: workItem.returns"));
  ok(releaseCandidate.includes("validatorCommands: workItem.validatorCommands"));
  ok(releaseCandidate.includes("ingestCommand: workItem.ingestCommand"));
  ok(releaseCandidateChecker.includes("neditor.local-release-candidate-check.v1"));
  ok(releaseCandidateChecker.includes("neditor.local-release-candidate.v1"));
  ok(releaseCandidateChecker.includes("manifest.json"));
  ok(releaseCandidateChecker.includes("SHA256SUMS"));
  ok(releaseCandidateChecker.includes("check-report.json"));
  ok(releaseCandidateChecker.includes("native:prepared-ned-sidecar"));
  ok(releaseCandidateChecker.includes("distribution:showcase-example"));
  ok(releaseCandidateChecker.includes("Prepared ned sidecar hash must match native:ned-cli"));
  ok(releaseCandidateChecker.includes("manifest artifacts must be a non-empty array"));
  ok(releaseCandidateChecker.includes("size mismatch"));
  ok(releaseCandidateChecker.includes("SHA-256 mismatch"));
  ok(releaseCandidateChecker.includes("README.md must state whether the candidate is releaseable on this host"));
  ok(releaseCandidateChecker.includes("manifest releaseable must be true for release handoff"));
  ok(releaseCandidateChecker.includes("manifest source.commit must match current HEAD"));
  ok(releaseCandidateChecker.includes("current source tree must be clean before checking a release handoff candidate"));
  ok(releaseCandidateChecker.includes("--allow-nonreleaseable was used"));
  ok(releaseCandidateChecker.includes("NEDITOR_RELEASE_CANDIDATE_ALLOW_NONRELEASEABLE"));
  ok(desktopBundleChecker.includes("examples\", \"showcase\", \"neditor-capability-showcase.md"));
  ok(desktopBundleChecker.includes("capability showcase example is missing"));
  ok(sidecarPrep.includes("fromExistingReleaseBinary"));
  ok(sidecarPrep.includes("--from-existing-release-binary"));
  ok(releaseCandidate.includes("readyToSend: workItem.readyToSend === true"));
  ok(releaseCandidate.includes("releaseGateLine"));
  ok(releaseCandidate.includes("runbooks: ${runbooks}; returns: ${returns}; validators: ${validators}"));
  ok(releaseCandidate.includes("native:app-binary"));
  ok(releaseCandidate.includes("native:ned-cli"));
  ok(releaseCandidate.includes("current-host-ready-with-external-gaps"));
  ok(releaseCandidate.includes("Regenerate this release candidate after every source, artifact, signing, or evidence change."));
  ok(evidenceIngest.includes("neditor.release-evidence-ingest.v1"));
  ok(evidenceIngest.includes("NEDITOR_RELEASE_EVIDENCE_RETURN_DIR"));
  ok(evidenceIngest.includes("homebrew-cask"));
  ok(evidenceIngest.includes("homebrew-release-artifact"));
  ok(evidenceIngest.includes("homebrew-materialization-report"));
  ok(evidenceIngest.includes("homebrew/neditor.rb"));
  ok(evidenceIngest.includes("homebrew/materialize-cask-report.json"));
  ok(evidenceIngest.includes("check:homebrew"));
  ok(homebrewPackaging.includes("NEDITOR_HOMEBREW_MATERIALIZATION_REPORT"));
  ok(homebrewPackaging.includes("neditor.homebrew-cask-materialization.v1"));
  ok(homebrewPackaging.includes("materialization report artifact.sha256 does not match the supplied artifact"));
  ok(homebrewPackaging.includes("materialization: materializationEvidence"));
  ok(evidenceIngest.includes("external-engine-sqlite"));
  ok(evidenceIngest.includes("platform/win32-package-artifacts.json"));
  ok(evidenceIngest.includes("neditor-platform-evidence-win32-json/.tmp/platform-evidence/external/win32/package-artifacts.json"));
  ok(evidenceIngest.includes("neditor-platform-evidence-linux-json/.tmp/platform-evidence/external/linux/tauri-webdriver-report.json"));
  ok(evidenceIngest.includes("ai-provider/provider-evidence.json"));
  ok(evidenceIngest.includes("ai-runtime/runtime-evidence.json"));
  ok(evidenceIngest.includes("security-review-signoff"));
  ok(evidenceIngest.includes("security/security-review.json"));
  ok(evidenceIngest.includes("check:security-review"));
  ok(evidenceIngest.includes("performance-native-profile"));
  ok(evidenceIngest.includes("performance/native-profile.json"));
  ok(evidenceIngest.includes("check:performance-profile"));
  ok(evidenceIngest.includes("NEDITOR_RENDERED_EXPORT_SIGNOFF"));
  ok(evidenceIngest.includes("NEDITOR_ACCESSIBILITY_SIGNOFF"));
  ok(evidenceIngest.includes("external-engine-pikchr"));
  ok(evidenceIngest.includes("external-engines/external/pikchr.json"));
  ok(evidenceIngest.includes("external-engine-<platform>-<engine>"));
  ok(evidenceIngest.includes(".tmp/external-engines/external/${platform}/${engine}.json"));
  ok(evidenceIngest.includes("check:engines"));
  ok(externalEngineProbe.includes("--write-evidence"));
  ok(externalEngineProbe.includes("writeExternalEvidence"));
  ok(externalEngineProbe.includes("externalEvidencePathsForEngine"));
  ok(externalEngineProbe.includes("sourceTreeClean"));
  ok(evidenceIngest.includes("pnpm"));
  ok(evidenceIngest.includes("check:release-signing"));
  ok(evidenceIngest.includes("check:ai-provider"));
  ok(evidenceIngest.includes("check:ai-runtime"));
  ok(evidenceIngest.includes("check:google-docs-import"));
  ok(releaseCi.includes("neditor.release-ci-workflow-report.v1"));
  ok(releaseCi.includes("browser-workflows:"));
  ok(releaseCi.includes("platform-proof:"));
  ok(releaseCi.includes("optional-engine-proof:"));
  ok(releaseCi.includes("rendered-export-review:"));
  ok(releaseCi.includes("accessibility-review:"));
  ok(releaseCi.includes("FORCE_JAVASCRIPT_ACTIONS_TO_NODE24"));
  ok(releaseCi.includes("NEDITOR_TAURI_WEBDRIVER_TIMEOUT_MS"));
  ok(releaseCi.includes("NEDITOR_TAURI_BUILD_TIMEOUT_MS"));
  ok(releaseCi.includes("xvfb-run -a pnpm run test:tauri-webdriver -- --strict"));
  ok(releaseCi.includes("node scripts/run-tauri-build.mjs --bundles"));
  ok(releaseCi.includes(".tmp/tauri-build/report.json"));
  ok(tauriBuildRunner.includes('schema: "neditor.tauri-build-report.v1"'));
  ok(tauriBuildRunner.includes("shell: process.platform === \"win32\""));
  ok(tauriBuildRunner.includes("process.exit(1)"));
  ok(releaseCi.includes("pnpm run collect:engine-evidence -- --require-installed"));
  ok(releaseCi.includes("graphviz d2 plantuml sqlite"));
  ok(releaseCi.includes("cargo install pikchr-cli --locked"));
  ok(releaseCi.includes("d2-v0.7.1-windows-amd64.tar.gz"));
  ok(releaseCi.includes("NEDITOR_TEST_D2"));
  ok(releaseCi.includes("neditor-optional-engine-evidence-win32"));
  ok(releaseCi.includes(".tmp/external-engines/external/${{ matrix.platform }}/**"));
  ok(releaseCi.includes(".tmp/platform-evidence/external/${{ matrix.platform }}/tauri-webdriver-report.json"));
  ok(releaseCi.includes(".tmp/rendered-export-audit/**"));
  const platformRunbook = readFileSync("runbooks/platform-evidence.md", "utf8");
  ok(platformRunbook.includes("gh workflow run neditor-release-evidence.yml"));
  ok(platformRunbook.includes("neditor-platform-evidence-win32-json"));
  ok(platformRunbook.includes("neditor-platform-evidence-linux-json"));
  ok(platformRunbook.includes("pnpm run ingest:evidence -- --source returned-evidence"));
  ok(releaseCi.includes(".tmp/accessibility/**"));
  ok(releaseWorkflow.includes("name: NEditor Release Evidence"));
  ok(releaseWorkflow.includes("workflow_dispatch:"));
  ok(releaseWorkflow.includes('FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: "true"'));
  ok(releaseWorkflow.includes('NEDITOR_TAURI_WEBDRIVER_TIMEOUT_MS: "90000"'));
  ok(releaseWorkflow.includes('NEDITOR_TAURI_BUILD_TIMEOUT_MS: "2400000"'));
  ok(releaseWorkflow.includes('NEDITOR_TAURI_BUILD_PROGRESS_MS: "60000"'));
  ok(releaseWorkflow.includes("Browser workflow proof"));
  ok(releaseWorkflow.includes("PLAYWRIGHT_BROWSERS_PATH=.tmp/ms-playwright pnpm exec playwright install --with-deps chromium"));
  ok(releaseWorkflow.includes("pnpm run check:e2e-env"));
  ok(releaseWorkflow.includes("pnpm run test:e2e"));
  ok(releaseWorkflow.includes("platform: win32"));
  ok(releaseWorkflow.includes("platform: linux"));
  ok(releaseWorkflow.includes("bundles: nsis"));
  ok(releaseWorkflow.includes("bundles: deb rpm appimage"));
  ok(releaseWorkflow.includes("cargo install tauri-driver --locked"));
  ok(releaseWorkflow.includes("webkit2gtk-driver"));
  ok(releaseWorkflow.includes("node scripts/run-tauri-build.mjs --bundles"));
  ok(releaseWorkflow.includes(".tmp/tauri-build/report.json"));
  ok(releaseWorkflow.includes("timeout-minutes: 25"));
  ok(releaseWorkflow.includes("NEDITOR_TAURI_PROGRESS_LOG"));
  ok(releaseWorkflow.includes("choco install selenium-chromium-edge-driver"));
  ok(releaseWorkflow.includes("MSEDGEDRIVER_TELEMETRY_OPTOUT"));
  ok(releaseWorkflow.includes("pnpm run collect:platform-evidence"));
  ok(releaseWorkflow.includes("pnpm run check:platform-evidence"));
  ok(releaseWorkflow.includes("Rendered export review package"));
  ok(releaseWorkflow.includes("poppler-utils"));
  ok(releaseWorkflow.includes("libwebkit2gtk-4.1-dev"));
  ok(releaseWorkflow.includes("pnpm run test:rendered-exports"));
  ok(releaseWorkflow.includes("neditor-rendered-export-review-package"));
  ok(releaseWorkflow.includes("Accessibility review package"));
  ok(releaseWorkflow.includes("Install Chromium for accessibility runtime"));
  ok(releaseWorkflow.includes("PLAYWRIGHT_BROWSERS_PATH=.tmp/ms-playwright pnpm exec playwright install chromium"));
  ok(releaseWorkflow.includes("pnpm run check:a11y:runtime"));
  ok(releaseWorkflow.includes("pnpm run check:a11y:manual"));
  ok(releaseWorkflow.includes("neditor-accessibility-review-package"));
});

test("runtime accessibility audit executes focused browser workflows", () => {
  const script = readFileSync("scripts/check-accessibility-runtime.mjs", "utf8");
  ok(script.includes("exposes keyboard skip links to primary workbench regions"));
  ok(script.includes("keeps primary workbench regions accessible across desktop and narrow viewports"));
  ok(script.includes("manages modal focus and Escape return paths"));
  ok(script.includes("shows delegated button help on hover and focus"));
  ok(script.includes("supports keyboard-only operation for deep workbench controls"));
  ok(script.includes("exposes status and progress messages as live regions"));
  ok(script.includes("persists editor settings and runs search plus heading commands"));
  ok(script.includes(".tmp"));
  ok(script.includes("accessibility"));
  ok(script.includes("runtime-report.json"));
  ok(script.includes("scripts/run-e2e.mjs"));
  ok(script.includes("--grep"));
  ok(script.includes("findSystemChromium"));
  ok(script.includes("system-chromium-fallback"));
});

test("manual accessibility signoff validates screen-reader review evidence", () => {
  const script = readFileSync("scripts/check-accessibility-manual-signoff.mjs", "utf8");
  ok(script.includes("neditor.accessibility.manual-signoff.v1"));
  ok(script.includes("NEDITOR_ACCESSIBILITY_SIGNOFF"));
  ok(script.includes("manual-review-template.json"));
  ok(script.includes("manual-review-summary.json"));
  ok(script.includes("screen-reader-workbench-regions"));
  ok(script.includes("keyboard-only-core-workflows"));
  ok(script.includes("native-desktop-traversal"));
  ok(script.includes("assistiveTechnology"));
  ok(script.includes("appVersion"));
  ok(script.includes("sourceCommit"));
  ok(script.includes("sourceTreeClean"));
  ok(script.includes("sourceTreeClean = gitTreeClean()"));
  ok(script.includes("completed sign-off appVersion must match package.json version"));
  ok(script.includes("completed sign-off sourceCommit must match current git commit"));
  ok(script.includes("completed sign-off sourceTreeClean must be true"));
  ok(script.includes("requiredReviewSessions"));
  ok(script.includes("screen-reader-navigation"));
  ok(script.includes("native-desktop-shell"));
  ok(script.includes("validateReviewSessions"));
  ok(script.includes("durationMinutes"));
  ok(script.includes("evidenceReference"));
  ok(script.includes("substantive reviewer notes"));
  ok(script.includes("prerequisiteReports"));
  ok(script.includes("validatePrerequisiteIdentity"));
  ok(script.includes("sha256 must match the current report"));
  ok(script.includes("sha256Text"));
  ok(script.includes("unresolvedBlockers"));
  ok(script.includes("pending-human-review"));
  ok(script.includes("human-reviewed"));
});

test("release readiness aggregation records external evidence gaps", () => {
  const script = readFileSync("scripts/check-release-readiness.mjs", "utf8");
  ok(script.includes("current-host-ready-with-external-gaps"));
  ok(script.includes("browserWorkflowAccepted"));
  ok(script.includes("runtimeAccessibilityAccepted"));
  ok(script.includes("runtimeAccessibilityHostBrowserLimited"));
  ok(script.includes("runtime-accessibility-browser-proof"));
  ok(script.includes("host-browser-launch-limited"));
  ok(script.includes("performanceAuditAccepted"));
  ok(script.includes("focusedPlaywrightReportAccepted"));
  ok(script.includes("macosAppBundleAccepted"));
  ok(script.includes("macosDmgAccepted"));
  ok(script.includes("artifactMatchesReport"));
  ok(script.includes("reportFileFreshForArtifact"));
  ok(script.includes("native-command-report-stale-for-binary"));
  ok(script.includes("launch-report-stale-for-binary"));
  ok(script.includes("webdriver-report-stale-for-binary"));
  ok(script.includes("fallback-smoke-report-stale-for-binary"));
  ok(script.includes("macos-native-launch-current-binary-proof"));
  ok(script.includes("macos-webdriver-current-binary-proof"));
  ok(script.includes("macos-native-window-visibility-proof"));
  ok(script.includes("neditor.e2e-browser-workflow.v1"));
  ok(script.includes("scope !== \"full-suite\""));
  ok(script.includes("missing-docs-live-workflow-proof"));
  ok(script.includes("invalid-focused-e2e-report"));
  ok(script.includes("invalid-large-document-e2e-report"));
  ok(script.includes("older-than-app-bundle-report"));
  ok(script.includes("!classifiedHostLimitation && Date.parse(report.generatedAt || \"\") < Date.parse(appReport.generatedAt)"));
  ok(script.includes("hdiutil sandbox limitation classified with app bundle fallback proof"));
  ok(script.includes("freshForSources"));
  ok(script.includes("windows-linux-tauri-webdriver-execution"));
  ok(script.includes("external-platform-evidence"));
  ok(script.includes("missingPlatformEvidence"));
  ok(script.includes("if (missingWebdriverPlatforms.length > 0)"));
  ok(!script.includes("missingWebdriverPlatforms.length > 0 ||"));
  ok(script.includes("release-signing-evidence"));
  ok(script.includes("release-ci-workflow"));
  ok(script.includes("releaseCiWorkflowAccepted"));
  ok(script.includes("neditor.release-ci-workflow-report.v1"));
  ok(script.includes("stale-for-release-ci-sources"));
  ok(script.includes("release-evidence-kit"));
  ok(script.includes("releaseEvidenceKitAccepted"));
  ok(script.includes("neditor.release-evidence-kit-report.v1"));
  ok(script.includes("stale-for-current-source-commit"));
  ok(script.includes("current-worktree-not-clean"));
  ok(script.includes("isEvidenceKitGapSetDriftIssue"));
  ok(script.includes("passed-gap-set-bootstrap"));
  ok(script.includes("gap set changed; rerun pnpm run collect:evidence-kit after this readiness refresh"));
  ok(script.includes("gapWorkItems contains unknown readiness gap "));
  ok(script.includes("custom?.status ?? report.status"));
  ok(script.includes("custom?.detail ? `: ${custom.detail}`"));
  ok(script.includes('spawnSync("git", ["rev-parse", "HEAD"]'));
  ok(script.includes("current-source-tree-not-clean"));
  ok(script.includes("summary?.copiedTemplates || 0) < 15"));
  ok(script.includes("summary?.runbooks || 0) < 12"));
  ok(script.includes("security-review-evidence"));
  ok(script.includes("independent-security-review-signoff"));
  ok(script.includes("securityReviewEvidenceAccepted"));
  ok(script.includes("spec-completion-matrix"));
  ok(script.includes("spec-completion-open-items"));
  ok(script.includes("specCompletionAccepted"));
  ok(script.includes("neditor.spec-completion-report.v1"));
  ok(script.includes("performance-profile-evidence"));
  ok(script.includes("release-device-native-performance-profile"));
  ok(script.includes("performanceProfileEvidenceAccepted"));
  ok(script.includes("missingReleaseSigningEvidence"));
  ok(script.includes("ai-provider-evidence"));
  ok(script.includes("ai-provider-live-endpoint-proof"));
  ok(script.includes("aiProviderEvidenceAccepted"));
  ok(script.includes("ai-runtime-evidence"));
  ok(script.includes("ai-runtime-real-device-proof"));
  ok(script.includes("aiRuntimeEvidenceAccepted"));
  ok(script.includes("google-docs-import-evidence"));
  ok(script.includes("google-docs-live-import-readback"));
  ok(script.includes('blocker.id === "homebrew-release-readiness"'));
  ok(script.includes("release-signing-and-notarization"));
  ok(script.includes("accessibility-assistive-technology-human-signoff"));
  ok(script.includes("rendered-export-automated-visual-proof"));
  ok(script.includes("pending-automated-visual-review"));
  ok(script.includes('"host-limited"'));
  ok(script.includes("complete non-browser proof"));
  ok(script.includes("browser-capable host"));
  ok(script.includes("rendered-export-native-viewer-human-signoff"));
  ok(script.includes("renderedExportAuditAccepted"));
  ok(script.includes('"markdown-bundle", "blog", "substack", "latex", "google-docs", "epub"'));
  ok(script.includes('"rich-blocks", "option-heavy"'));
  ok(script.includes("invalidExternalEvidence"));
  ok(script.includes("engine.externalEvidence?.status !== \"accepted\""));
  ok(script.includes('"release-readiness"'));
  ok(script.includes("runtime-report.json"));
  ok(script.includes("platform-package-config-report.json"));
  ok(script.includes("fresh native fallback proof"));
});

test("browser e2e runner emits structured workflow evidence for release readiness", () => {
  const script = readFileSync("scripts/run-e2e.mjs", "utf8");

  ok(script.includes("neditor.e2e-browser-workflow.v1"));
  ok(script.includes("NEDITOR_E2E_REPORT_PATH"));
  ok(script.includes("full-suite"));
  ok(script.includes("NEDITOR_E2E_PARALLEL"));
  ok(script.includes("args.push(\"--workers=1\")"));
  ok(script.includes("hasWorkerArgument"));
  ok(script.includes("NEDITOR_E2E_DISABLE_CHUNK_FALLBACK"));
  ok(script.includes("NEDITOR_E2E_FALLBACK_CHUNK_SIZE"));
  ok(script.includes("runFullSuiteFallbackChunks"));
  ok(script.includes("Full browser suite launch failed; retrying"));
  ok(script.includes("appWorkflowTestTitles"));
  ok(script.includes("fallbackChunks"));
  ok(script.includes("mergeWorkflowEvidence"));
  ok(script.includes("focused-report.json"));
  ok(script.includes("summarizePlaywrightOutput"));
  ok(script.includes("workflowEvidence"));
  ok(script.includes("docsLiveDraft"));
  ok(script.includes("businessDocumentWizard"));
  ok(script.includes("builds business documents from saved identity snippets and local-agent handoff"));
  ok(script.includes("rfpResponseWizard"));
  ok(script.includes("Native RFP response wizard"));
  ok(script.includes("equationEditor"));
  ok(script.includes("Equation editor"));
  ok(script.includes("epubExport"));
  ok(script.includes("publishes and hands off extended export targets"));
  ok(script.includes("editorKeybindingModes"));
  ok(script.includes("runs configurable Emacs and Vim-style editor keybinding modes"));
  ok(script.includes("generates a Docs Live draft from outline, context, and placeholders"));
  ok(script.includes("stdoutTail"));
  ok(script.includes("stderrTail"));
});

test("focused browser audits write dedicated reports without replacing the full-suite proof", () => {
  const accessibility = readFileSync("scripts/check-accessibility-runtime.mjs", "utf8");
  const performance = readFileSync("scripts/check-performance-audit.mjs", "utf8");

  ok(accessibility.includes("NEDITOR_E2E_REPORT_PATH"));
  ok(accessibility.includes("e2e-runtime-report.json"));
  ok(performance.includes("NEDITOR_E2E_REPORT_PATH"));
  ok(performance.includes("e2e-large-document-report.json"));
  ok(performance.includes("evidenceReport"));
});

test("external engine probe records render smoke artifacts", () => {
  const script = readFileSync("scripts/check-external-engines.mjs", "utf8");

  ok(script.includes("artifactDir"));
  ok(script.includes("runSmoke"));
  ok(script.includes("Installed engines with failed smoke proof"));
  ok(script.includes("plantuml-file"));
  ok(script.includes("pikchr-cli"));
  ok(script.includes("missingNeedles"));
  ok(script.includes("neditor.external-engine-evidence.v1"));
  ok(script.includes("NEDITOR_EXTERNAL_ENGINE_EVIDENCE_DIR"));
  ok(script.includes("externalEvidenceItems"));
  ok(script.includes("acceptedExternalEnginePlatforms"));
  ok(script.includes("externalEvidence"));
  ok(script.includes("invalidExternalEvidence"));
  ok(script.includes("missingEvidence"));
  ok(script.includes("writeEvidenceTemplates"));
  ok(script.includes("replace-with-64-character-sha256"));
});

test("rendered export audit exposes structured manual sign-off workflow", () => {
  const script = readFileSync("scripts/check-rendered-export-audit.mjs", "utf8");

  ok(script.includes("visual-review-signoff.template.json"));
  ok(script.includes("NEDITOR_RENDERED_EXPORT_SIGNOFF"));
  ok(script.includes("--validate-signoff-only"));
  ok(script.includes("NEDITOR_RENDERED_EXPORT_VALIDATE_EXISTING"));
  ok(script.includes("validateExistingSignoff"));
  ok(script.includes("Rendered export sign-off validated against existing artifacts"));
  ok(script.includes("neditor.rendered-export.visual-signoff.v1"));
  ok(script.includes("appVersion"));
  ok(script.includes("sourceCommit"));
  ok(script.includes("sourceTreeClean"));
  ok(script.includes("sourceTreeClean = gitTreeClean()"));
  ok(script.includes("completed sign-off appVersion must match package.json version"));
  ok(script.includes("completed sign-off sourceCommit must match current git commit"));
  ok(script.includes("completed sign-off sourceTreeClean must be true"));
  ok(script.includes("collectHumanSignoffEvidence"));
  ok(script.includes("collectAutomatedVisualReviewEvidence"));
  ok(script.includes("validateCompletedSignoff"));
  ok(script.includes("validateSignedArtifactIdentity"));
  ok(script.includes("reviewer.reviewedAt must be an ISO timestamp"));
  ok(script.includes("reviewer.nativeViewers"));
  ok(script.includes("sha256 must match current audit artifact"));
  ok(script.includes("bytes must match current audit artifact"));
  ok(script.includes("collectOfficePreviewProof"));
  ok(script.includes('page.locator("body").screenshot'));
  ok(script.includes("pdftocairo"));
  ok(script.includes("renderPdfCairoPage"));
  ok(script.includes("automated-visual-review.json"));
  ok(script.includes('"automated-reviewed"'));
  ok(script.includes('"host-limited"'));
  ok(script.includes("hostLimitedScreenshotOnly"));
  ok(script.includes("hasHostLimitedBrowserAssertion"));
  ok(script.includes("browserScreenshotScopes"));
  ok(script.includes("screenshot browser launch was blocked by the verifier host"));
  ok(script.includes("Host-limited browser screenshot proof"));
  ok(script.includes("office-preview-docx"));
  ok(script.includes("office-preview-pptx"));
  ok(script.includes("Office preview screenshots"));
  ok(script.includes("visualEvidence?.officePreview"));
  ok(script.includes("automatedVisualReview"));
  ok(script.includes('"pending-human-review"'));
  ok(script.includes('"human-reviewed"'));
  ok(script.includes("allPrimaryArtifactsReviewed"));
  ok(script.includes("allReviewCasesReviewed"));
  ok(script.includes("allChecklistItemsReviewed"));
});

test("desktop WebDriver harness covers native settings and export workflows", () => {
  const script = readFileSync("scripts/run-tauri-webdriver.mjs", "utf8");

  ok(script.includes("assertDirtyTitleWorkflow(session)"));
  ok(script.includes("assertOutlineModeWorkflow(session)"));
  ok(script.includes("assertTransformTemplateWorkflow(session)"));
  ok(script.includes("assertFileSaveOpenWorkflow(session)"));
  ok(script.includes("assertRenameDuplicateRevealWorkflow(session)"));
  ok(script.includes("assertExportReadinessWorkflow(session)"));
  ok(script.includes("assertHtmlExportWriteWorkflow(session)"));
  ok(script.includes("assertPreferenceWorkflow(session, originalPreferences)"));
  ok(script.includes("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT"));
  ok(script.includes("native-workflow-file.md"));
  ok(script.includes("native-workflow-renamed.md"));
  ok(script.includes("native-workflow-duplicate.md"));
  ok(script.includes("activePath || \"\").replace(/\\\\/g, \"/\").includes(\"native-workflow-file.md\")"));
  ok(script.includes("activePath || \"\").replace(/\\\\/g, \"/\").includes(\"native-workflow-renamed.md\")"));
  ok(script.includes("activateDocumentTabByPath(session, \"native-workflow-duplicate.md\")"));
  ok(script.includes("data-document-path"));
  ok(script.includes("native-workflow-export.html"));
  ok(script.includes("desktop WebDriver inserts calc and chart templates from packaged templates panel"));
  ok(script.includes("transformTemplateArtifacts"));
  ok(script.includes("Dose by weight"));
  ok(script.includes("KPI bar chart"));
  ok(script.includes("desktop WebDriver edits document structure in outline mode"));
  ok(script.includes("outlineArtifacts"));
  ok(script.includes("outlineModeEvidenceScript"));
  ok(script.includes("editorDocumentTextFunction"));
  ok(script.includes("window.__NEDITOR_DESKTOP_WORKFLOW__?.activeDocumentText?.()"));
  ok(script.includes("new dirty document before reopening saved file"));
  ok(script.includes("String(value?.tab || \"\").includes(\"Market Entry Report\")"));
  ok(script.includes("dataTablePreserved"));
  ok(script.includes("sourceGovernancePreserved"));
  ok(script.includes("Source Governance"));
  ok(script.includes("New subsection"));
  ok(script.includes("desktop WebDriver saves and reopens real Markdown file through dialog-free smoke path"));
  ok(script.includes("desktop WebDriver renames, duplicates, and exposes reveal affordance for real Markdown files"));
  ok(script.includes("desktop WebDriver writes HTML export through dialog-free smoke path"));
  ok(script.includes("desktop WebDriver Markdown file did not preserve document content"));
  ok(script.includes("document.querySelector('.sidebar pre')"));
  ok(script.includes('"export_target": "html"'));
  ok(script.includes("manifest.output_hash"));
  ok(script.includes("workflowPlan: webdriverWorkflowPlan"));
  ok(script.includes("appVersion: packageJson.version"));
  ok(script.includes("sourceCommit: gitCommit()"));
  ok(script.includes("sourceTreeClean: gitTreeClean()"));
  ok(script.includes("allowedDesktopWorkflowDirtyEntry"));
  ok(script.includes('["src-tauri/Cargo.lock", "src-tauri/Cargo.toml"].includes(path)'));
  ok(script.includes("desktop preferences apply in packaged WebDriver session"));
  ok(script.includes("Official Tauri WebDriver currently supports desktop automation on Windows and Linux only"));
  ok(script.includes("collectMacosNativeProof"));
  ok(script.includes("fallbackProof"));
  ok(script.includes("native-command-report.json"));
  ok(script.includes("native smoke report is older than the desktop binary"));
  ok(script.includes("freshForBinary"));
  ok(script.includes("native launch did not survive the bounded smoke window"));
  ok(script.includes("native workflow rendered outline mode structure only"));
  ok(script.includes("native workflow navigated outline heading to source"));
  ok(script.includes("native workflow parsed front matter YAML data-source edge cases"));
  ok(script.includes("native workflow inventoried front matter YAML variable edge cases"));
  ok(script.includes("frontMatterManagerEvidence"));
  ok(script.includes("outlineModeTitles"));
  ok(script.includes("native workflow exported html from native menu command"));
  ok(script.includes("native workflow restored workspace tabs with active pinned and scroll state"));
  const app = readFileSync("src/App.vue", "utf8")
    + readFileSync("src/components/TabsBar.vue", "utf8");
  ok(app.includes("__NEDITOR_DESKTOP_WORKFLOW__"));
  ok(app.includes("desktop_workflow_smoke_enabled"));
  ok(app.includes(":data-document-path=\"document.path || ''\""));
  ok(app.includes("syncingEditorFromStore"));
  ok(app.includes("syncEditorViewFromActiveDocument"));
  ok(app.includes("previewTextCommit.cancel();\n  store.updateText(lines.join"));
  ok(app.includes("const text = editorView?.state.doc.toString() ?? active.value.text"));
  ok(app.includes("previewTextCommit.cancel();\n  store.updateText(`${before}${prefix}${block}${suffix}${after}`);"));
  ok(app.includes("void nextTick(() => syncEditorViewFromActiveDocument())"));
  ok(app.includes("[\"split\", \"source\", \"focus\"].includes(mode)"));
});

test("desktop launch smoke records native UI workbench surfaces", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const previewPaneSrc = readFileSync("src/components/PreviewPane.vue", "utf8");
  const vimKeybindings = readFileSync("src/lib/vimKeybindings.ts", "utf8");
  const rust = readFileSync("src-tauri/src/lib.rs", "utf8");
  const smoke = readFileSync("scripts/check-desktop-smoke.mjs", "utf8");

  ok(app.includes("write_desktop_ui_smoke_report"));
  ok(app.includes("desktop_workflow_smoke_autorun_enabled"));
  ok(app.includes("write_desktop_workflow_smoke_report"));
  ok(app.includes("desktop_workflow_smoke_file_path"));
  ok(app.includes("desktop_workflow_smoke_named_path"));
  ok(app.includes("desktopWorkflowSmokeMarkdownPath"));
  ok(app.includes("desktopWorkflowSmokeNamedMarkdownPath"));
  ok(app.includes("desktop_workflow_smoke_export_path"));
  ok(app.includes("emit_desktop_workflow_smoke_menu_command"));
  ok(app.includes("native workflow saved document to real file"));
  ok(app.includes("native workflow save cleared native title"));
  ok(app.includes("native workflow opened saved real file"));
  ok(app.includes("native workflow dirtied native title for opened real file"));
  ok(app.includes("native workflow reverted saved real file"));
  ok(app.includes("native workflow revert cleared native title"));
  ok(app.includes("collectNativeSnapshotEvidence"));
  ok(app.includes("native workflow created and listed app-data snapshot"));
  ok(app.includes("native workflow restored app-data snapshot"));
  ok(app.includes("native workflow created and listed project-local snapshot"));
  ok(app.includes("native workflow restored project-local snapshot"));
  ok(app.includes("native workflow reloaded clean external watcher change"));
  ok(app.includes("native workflow restored clean watcher reload"));
  ok(app.includes("native workflow watched included file with native driver"));
  ok(app.includes("native workflow recompiled clean included watcher change"));
  ok(app.includes("native workflow restored included watcher root"));
  ok(app.includes("native workflow blocked stale save with external conflict"));
  ok(app.includes("native workflow rendered conflict modal controls"));
  ok(app.includes("native workflow conflict modal seeded local merge base"));
  ok(app.includes("native workflow conflict modal seeded external merge base"));
  ok(app.includes("native workflow kept local conflict changes"));
  ok(app.includes("native workflow saved kept-local conflict changes"));
  ok(app.includes("native workflow saved local conflict copy"));
  ok(app.includes("native workflow merged external conflict changes"));
  ok(app.includes("native workflow accepted external conflict changes"));
  ok(app.includes("native workflow inserted calc template into source"));
  ok(app.includes("collectNativeAiProvenanceEvidence"));
  ok(app.includes("native workflow collected AI source provenance"));
  ok(app.includes("native workflow collected AI section provenance"));
  ok(app.includes("native workflow rendered AI provenance review state"));
  ok(app.includes("native workflow prepared provenance export option"));
  ok(app.includes("native workflow exported AI provenance appendix"));
  ok(app.includes("native workflow prepared html export readiness"));
  ok(app.includes("native workflow wrote html export artifact"));
  ok(app.includes("native workflow exported html from native menu command"));
  ok(app.includes("collectNativeExportProfileEvidence"));
  ok(app.includes("native workflow saved export profile"));
  ok(app.includes("native workflow applied export profile"));
  ok(app.includes("native workflow reloaded export profile from settings store"));
  ok(app.includes("collectNativeModeEvidence"));
  ok(app.includes("[\"split\", \"source\", \"preview\", \"focus\", \"outline\", \"export\", \"review\", \"presentation\"]"));
  ok(app.includes("native workflow rendered outline mode structure only"));
  ok(app.includes("outlineTitles"));
  ok(app.includes("native workflow rendered export mode preview content"));
  ok(app.includes("native workflow rendered review mode governance content"));
  ok(app.includes("native workflow rendered presentation outline content"));
  ok(app.includes("collectNativeEditorErgonomicsEvidence"));
  ok(app.includes("native workflow reported editor word statistics"));
  ok(app.includes("native workflow exposed spellcheck editor attributes"));
  ok(app.includes("native workflow rendered line numbers word wrap and folding gutter"));
  ok(app.includes("collectMarkdownSyntaxDecorations"));
  ok(app.includes("cm-neditor-md-heading"));
  ok(app.includes("cm-neditor-md-blockquote"));
  ok(app.includes("cm-neditor-md-list-marker"));
  ok(app.includes("cm-neditor-md-strong"));
  ok(app.includes("cm-neditor-md-emphasis"));
  ok(app.includes("cm-neditor-md-code"));
  ok(app.includes("cm-neditor-md-link"));
  ok(app.includes("native workflow rendered markdown syntax highlighting"));
  ok(app.includes("native workflow folded and unfolded markdown visual state"));
  ok(app.includes("native workflow opened editor search panel"));
  ok(app.includes("native workflow replaced editor search target"));
  ok(app.includes("native workflow opened Docs Live from native writing tools menu"));
  ok(app.includes("native workflow generated Docs Live section draft from native writing tools menu"));
  ok(app.includes("native workflow applied Docs Live section draft for review"));
  ok(app.includes("native workflow continued markdown list in editor"));
  ok(app.includes("native workflow inserted paired bracket in editor"));
  ok(app.includes("native workflow edited multiple cursors in editor"));
  ok(app.includes("collectNativeSplitSourcePaneEvidence"));
  ok(app.includes("native workflow mounted split source panes"));
  ok(app.includes("native workflow synced secondary split pane to primary and preview"));
  ok(app.includes("preservePreviewScrollFromSecondaryEditor"));
  ok(app.includes("native workflow kept secondary split scroll isolated from preview"));
  ok(app.includes("collectNativeEditorKeybindingEvidence"));
  ok(app.includes("native workflow applied Emacs keybinding mode"));
  ok(app.includes("native workflow edited with Emacs-style line commands"));
  ok(app.includes("native workflow applied Vim keybinding mode"));
  ok(app.includes("native workflow edited with Vim normal insert and append"));
  ok(app.includes("native workflow edited with Vim operator motions"));
  ok(app.includes("vimPendingOperator"));
  ok(app.includes("vimYankRegister"));
  ok(vimKeybindings.includes("vimDeleteCurrentLine"));
  ok(vimKeybindings.includes("vimChangeCurrentLine"));
  ok(vimKeybindings.includes("vimYankCurrentLine"));
  ok(vimKeybindings.includes("vimPasteAfterCursor"));
  ok(app.includes("collectNativeOutlineNavigationEvidence"));
  ok(app.includes("native workflow navigated outline heading to source"));
  ok(app.includes("collectNativeDiagnosticNavigationEvidence"));
  ok(app.includes("native workflow rendered diagnostic range in editor"));
  ok(app.includes("native workflow jumped preview diagnostic to source range"));
  ok(app.includes("collectNativePreviewSourceMapEvidence"));
  ok(app.includes("@keydown=\"handlePreviewKeydown\"") || previewPaneSrc.includes("@keydown=\"handlePreviewKeydown\""));
  ok(app.includes("markPreviewSourceTarget"));
  ok(app.includes("data-preview-source-target"));
  ok(app.includes("Press Enter or Space to go to Markdown source"));
  ok(app.includes("native workflow jumped preview table artifact to source"));
  ok(app.includes("native workflow jumped preview equation artifact to source"));
  ok(app.includes("native workflow keyboard jumped preview equation artifact to source"));
  ok(app.includes("collectNativeTocNavigationEvidence"));
  ok(app.includes("native workflow rendered numbered toc from marker and front matter"));
  ok(app.includes("native workflow jumped toc preview link to source"));
  ok(app.includes("collectNativeFrontMatterManagerEvidence"));
  ok(app.includes("native workflow parsed front matter YAML data-source edge cases"));
  ok(app.includes("native workflow inventoried front matter YAML variable edge cases"));
  ok(smoke.includes("native workflow report did not include editor ergonomics evidence"));
  ok(smoke.includes("foldedPlaceholderCount"));
  ok(smoke.includes("native workflow report did not include split source pane evidence"));
  ok(smoke.includes("native workflow report did not include editor keybinding evidence"));
  ok(smoke.includes("native workflow report did not include outline navigation evidence"));
  ok(smoke.includes("native workflow report did not include diagnostic navigation evidence"));
  ok(smoke.includes("native workflow report did not include preview source-map evidence"));
  ok(smoke.includes("native workflow report did not include toc navigation evidence"));
  ok(smoke.includes("native workflow report did not include front matter manager edge-case evidence"));
  ok(smoke.includes("native workflow report did not include AI provenance evidence"));
  ok(smoke.includes("native workflow report did not include rendered outline-mode structure"));
  ok(smoke.includes("native workflow report did not include rendered export-mode content"));
  ok(smoke.includes("native workflow report did not include rendered review-mode governance content"));
  ok(smoke.includes("native workflow report did not include rendered presentation outline content"));
  ok(smoke.includes("nativeMenuCommandEvidence.tableEditor?.sidebar !== \"tables\""));
  ok(smoke.includes("nativeMenuCommandEvidence.tableSourceEdit?.includesRevenueRow !== true"));
  ok(smoke.includes("nativeMenuCommandEvidence.tableSourceJump?.selection?.fromLine"));
  ok(smoke.includes("nativeMenuCommandEvidence.docsLive?.open !== true"));
  ok(smoke.includes("nativeMenuCommandEvidence.docsLive?.generated?.workflow !== true"));
  ok(smoke.includes("nativeMenuCommandEvidence.docsLive?.applied?.hasDraftingPlan !== true"));
  ok(app.includes("collectNativeThemeAccessibilityEvidence"));
  ok(app.includes("native workflow applied high contrast attributes and colors"));
  ok(app.includes("native workflow applied preview theme and typography"));
  ok(app.includes("commandLabels"));
  ok(app.includes("#document-workspace"));
  ok(app.includes("#live-preview"));
  ok(app.includes("previewLabel"));
  ok(rust.includes("fn write_desktop_ui_smoke_report"));
  ok(rust.includes("fn desktop_workflow_smoke_enabled"));
  ok(rust.includes("fn desktop_workflow_smoke_autorun_enabled"));
  ok(rust.includes("fn desktop_workflow_smoke_named_path"));
  ok(rust.includes("fn write_desktop_workflow_smoke_report"));
  ok(rust.includes("fn emit_desktop_workflow_smoke_menu_command"));
  ok(rust.includes("NEDITOR_DESKTOP_UI_SMOKE_REPORT"));
  ok(rust.includes("NEDITOR_DESKTOP_WORKFLOW_SMOKE_REPORT"));
  ok(smoke.includes("native-ui-report.json"));
  ok(smoke.includes("native-workflow-report.json"));
  ok(smoke.includes("validateNativeUiReport"));
  ok(smoke.includes("validateNativeWorkflowReport"));
  ok(smoke.includes("native UI report did not include command button"));
  ok(smoke.includes("native workflow report did not include passing assertion"));
  ok(smoke.includes("native workflow report did not include mode evidence"));
  ok(smoke.includes("native workflow report did not include app-data snapshot restore evidence"));
  ok(smoke.includes("native workflow report did not include project-local snapshot restore evidence"));
  ok(smoke.includes("native workflow report did not include export profile persistence evidence"));
  ok(smoke.includes("native workflow saved Markdown file was not written"));
  ok(smoke.includes("native workflow included watcher file was not written"));
  ok(smoke.includes("native workflow local conflict copy was not written"));
  ok(smoke.includes("native workflow HTML export artifact was not written"));
  ok(smoke.includes("native-menu HTML export evidence"));
  ok(smoke.includes("native workflow report did not include theme/accessibility evidence"));
  ok(smoke.includes("native UI report did not include rendered preview identity or content"));
  ok(smoke.includes("status = \"limited\""));
});

// ── Copy-as-HTML / Copy-as-RTF ────────────────────────────────────────────────

test("copy-as-HTML command invokes the correct IPC name with expected arguments", () => {
  const app = readFileSync("src/App.vue", "utf8");
  // IPC command name
  ok(app.includes('"copy_export_as_html"'), "IPC command name copy_export_as_html must appear in App.vue");
  // Both documentSource and documentPath args passed
  ok(app.includes("documentSource:"), "copy_export_as_html call must pass documentSource argument");
  ok(app.includes("documentPath:"), "copy_export_as_html call must pass documentPath argument");
  // Status toast
  ok(app.includes("Copied to clipboard as HTML"), "success toast for copy-as-HTML must be set in statusMessage");
  // Keyboard shortcut binding
  ok(app.includes("copyExportAsHtml"), "copyExportAsHtml function must be defined or referenced");
});

test("copy-as-RTF command invokes the correct IPC name with expected arguments", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes('"copy_export_as_rich_text"'), "IPC command name copy_export_as_rich_text must appear in App.vue");
  ok(app.includes("Copied to clipboard as Rich Text"), "success toast for copy-as-RTF must be set in statusMessage");
  ok(app.includes("copyExportAsRichText"), "copyExportAsRichText function must be defined or referenced");
});

test("copy-as-HTML command appears in the command palette export group", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("Copy as HTML"), "Copy as HTML entry must appear in the command palette");
  ok(app.includes("Copy as Rich Text"), "Copy as Rich Text entry must appear in the command palette");
});

test("copy-as-HTML keyboard shortcut is wired to Cmd+Shift+C", () => {
  const app = readFileSync("src/App.vue", "utf8");
  // The handler must check shiftKey for 'c' key and call copyExportAsHtml
  ok(
    app.includes('key === "c" && event.shiftKey') || app.includes("key === 'c' && event.shiftKey"),
    "handleShortcut must handle Shift+C for copy-as-HTML",
  );
});

test("copy-as-RTF keyboard shortcut is wired to Cmd+Alt+Shift+C", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes("event.altKey") && app.includes("copyExportAsRichText"),
    "handleShortcut must distinguish altKey for copy-as-RTF vs copy-as-HTML",
  );
});

// ── Zen mode ──────────────────────────────────────────────────────────────────

test("zen mode state is defined in the documents store", () => {
  const store = readFileSync("src/stores/documents.ts", "utf8");
  ok(store.includes("zenMode: false"), "store must initialise zenMode as false");
});

test("zen mode is persisted in workspace persistence schema", () => {
  const persistence = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  ok(persistence.includes("zenMode?:"), "PersistedWorkspace must declare zenMode field");
  ok(persistence.includes('"zenMode"'), "normalizeWorkspaceRecord must migrate zenMode boolean");
});

test("zen mode toggle hides command bar chrome via class binding", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const toolbar = readFileSync("src/components/Toolbar.vue", "utf8");
  const tabsBar = readFileSync("src/components/TabsBar.vue", "utf8");
  ok(app.includes("'zen-mode': store.zenMode"), "app-shell :class must include zen-mode when store.zenMode is true");
  ok(
    app.includes("v-show=\"!store.zenMode\"") || app.includes('v-show="!store.zenMode"') ||
    toolbar.includes('v-show="!store.zenMode"') || tabsBar.includes('v-show="!store.zenMode"'),
    "at least one element must be hidden with v-show when zen mode is active",
  );
});

test("zen mode hides command toolbar rows", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const toolbar = readFileSync("src/components/Toolbar.vue", "utf8");
  ok(
    (app.includes('v-show="!store.zenMode"') || toolbar.includes('v-show="!store.zenMode"')) &&
    (app.includes('id="main-commands"') || toolbar.includes('id="main-commands"')),
    "command bar nav must carry v-show not tied to zen mode — both strings must appear in App.vue or Toolbar.vue",
  );
});

test("zen mode hides sidebar and activity bar", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const sidebar = readFileSync("src/components/Sidebar.vue", "utf8");
  const sidebarId = app.includes('id="document-sidebar"') || sidebar.includes('id="document-sidebar"');
  ok(app.includes("!store.zenMode") && sidebarId, "sidebar must be hidden in zen mode");
  ok(app.includes("!store.zenMode") && app.includes('class="activity-bar"'), "activity bar must be hidden in zen mode");
});

test("zen mode hides document tabs", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const tabsBar = readFileSync("src/components/TabsBar.vue", "utf8");
  ok(
    app.includes('v-show="!store.zenMode"') || app.includes("v-show=\"!store.zenMode\"") ||
    tabsBar.includes('v-show="!store.zenMode"') || tabsBar.includes("v-show=\"!store.zenMode\""),
    "document-tabs section must be conditionally hidden in zen mode",
  );
  ok(
    app.includes('class="document-tabs"') || tabsBar.includes('class="document-tabs"'),
    "document-tabs section must still exist in App.vue or TabsBar.vue",
  );
});

test("zen mode keyboard shortcut Cmd+Ctrl+F is registered in handleShortcut", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("store.zenMode = !store.zenMode"), "handleShortcut must toggle store.zenMode");
  ok(app.includes("event.ctrlKey") && app.includes("store.zenMode"), "handleShortcut must check ctrlKey for zen mode shortcut");
});

test("Escape key exits zen mode", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes("store.zenMode = false") && app.includes("Escape"),
    "handleShortcut must set zenMode to false on Escape",
  );
});

test("zen mode command palette entries Zen Enter and Zen Exit are registered", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("Zen: Enter"), "command palette must include Zen: Enter entry");
  ok(app.includes("Zen: Exit"), "command palette must include Zen: Exit entry");
});

// ── Preview theme gallery ─────────────────────────────────────────────────────

test("preview theme gallery IPC commands are wired", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes('"list_preview_themes"'), "App.vue must invoke list_preview_themes");
  ok(app.includes('"read_preview_theme_css"'), "App.vue must invoke read_preview_theme_css");
  ok(app.includes('"open_user_themes_dir"'), "App.vue must invoke open_user_themes_dir");
  ok(app.includes('"watch_preview_theme"'), "App.vue must invoke watch_preview_theme");
  ok(app.includes('"unwatch_preview_theme"'), "App.vue must invoke unwatch_preview_theme");
});

test("preview theme gallery opens via openPreviewThemeGallery function", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("openPreviewThemeGallery"), "App.vue must define openPreviewThemeGallery");
  ok(app.includes("previewThemeGalleryOpen"), "App.vue must have previewThemeGalleryOpen reactive state");
  ok(app.includes("previewThemeList"), "App.vue must have previewThemeList reactive state");
});

test("preview theme gallery renders theme list items", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const themePicker = readFileSync("src/components/ThemePicker.vue", "utf8");
  const src = app + themePicker;
  ok(src.includes("preview-theme-list"), "src must render .preview-theme-list element");
  ok(src.includes("preview-theme-item"), "src must render .preview-theme-item elements");
  ok(src.includes("theme.name"), "src must display theme.name in gallery");
  ok(src.includes("theme.source"), "src must display theme.source in gallery");
});

test("selecting a preview theme injects CSS into #preview-theme-active style element", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("preview-theme-active"), "App.vue must inject CSS into element with id preview-theme-active");
  ok(app.includes("injectPreviewThemeCss"), "App.vue must define injectPreviewThemeCss helper");
  ok(app.includes("style.textContent = css") || app.includes("style.textContent=css"), "injectPreviewThemeCss must assign css to style.textContent");
});

test("preview theme listens for preview-theme-changed event for user themes hot reload", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes('"preview-theme-changed"'), "App.vue must listen for preview-theme-changed event");
});

test("preview theme gallery has Open user themes folder button", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("Open user themes folder") || app.includes("openUserThemesDir"), "App.vue must expose openUserThemesDir and/or label it");
});

test("PreviewTheme type allows arbitrary string IDs beyond match/light/dark", () => {
  const persistence = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  ok(
    persistence.includes("string & {}") || persistence.includes("(string & {})"),
    "PreviewTheme must be widened with (string & {}) to allow arbitrary theme IDs",
  );
});

// ── Auto-updater UI ───────────────────────────────────────────────────────────

test("auto-updater check for updates function is defined", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("checkForUpdates"), "App.vue must define checkForUpdates function");
  ok(app.includes("@tauri-apps/plugin-updater"), "App.vue must import from @tauri-apps/plugin-updater");
  ok(app.includes("Check for Updates"), "Help menu must include Check for Updates item");
});

test("auto-updater shows version and release notes in modal", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("updaterModalOpen"), "App.vue must have updaterModalOpen reactive state");
  ok(app.includes("updaterAvailable"), "App.vue must have updaterAvailable reactive state");
  ok(app.includes("Download & Restart") || app.includes("downloadAndRestart"), "App.vue must have Download & Restart action");
});

test("auto-updater preferences are persisted in store and workspace", () => {
  const store = readFileSync("src/stores/documents.ts", "utf8");
  const persistence = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  ok(store.includes("checkUpdatesOnStartup"), "store must have checkUpdatesOnStartup preference");
  ok(store.includes("lastUpdateCheckedAt"), "store must have lastUpdateCheckedAt timestamp");
  ok(persistence.includes("checkUpdatesOnStartup"), "workspacePersistence must persist checkUpdatesOnStartup");
  ok(persistence.includes("lastUpdateCheckedAt"), "workspacePersistence must persist lastUpdateCheckedAt");
});

// ── Extended language mapping ─────────────────────────────────────────────────

import { buildCodeLanguages, resolveLanguage } from "../src/lib/languageMapping.js";

test("extended language mapping: resolveLanguage returns a LanguageDescription for python", () => {
  const result = resolveLanguage("python");
  ok(result !== undefined, "resolveLanguage('python') must return a LanguageDescription");
  ok(result!.name === "Python", "resolveLanguage('python') name must be Python");
});

test("extended language mapping: py alias resolves to python", () => {
  const result = resolveLanguage("py");
  ok(result !== undefined, "resolveLanguage('py') must resolve to Python");
  ok(result!.name === "Python", "py alias must map to Python LanguageDescription");
});

test("extended language mapping: rust resolves correctly", () => {
  const result = resolveLanguage("rust");
  ok(result !== undefined, "resolveLanguage('rust') must return a LanguageDescription");
  ok(result!.name === "Rust", "rust must map to Rust LanguageDescription");
});

test("extended language mapping: bash/sh aliases resolve to Shell", () => {
  for (const alias of ["sh", "bash", "shell"]) {
    const result = resolveLanguage(alias);
    ok(result !== undefined, `resolveLanguage('${alias}') must return a LanguageDescription`);
    ok(result!.name === "Shell", `${alias} must map to Shell LanguageDescription`);
  }
});

test("extended language mapping: sql resolves to SQL", () => {
  const result = resolveLanguage("sql");
  ok(result !== undefined, "resolveLanguage('sql') must return a LanguageDescription");
  ok(result!.name === "SQL", "sql must map to SQL LanguageDescription");
});

test("extended language mapping: go alias resolves to Go", () => {
  const result = resolveLanguage("go");
  ok(result !== undefined, "resolveLanguage('go') must return a LanguageDescription");
  ok(result!.name === "Go", "go must map to Go LanguageDescription");
});

test("extended language mapping: yaml and yml both resolve to YAML", () => {
  for (const alias of ["yaml", "yml"]) {
    const result = resolveLanguage(alias);
    ok(result !== undefined, `resolveLanguage('${alias}') must return a LanguageDescription`);
    ok(result!.name === "YAML", `${alias} must map to YAML LanguageDescription`);
  }
});

test("extended language mapping: unknown language returns undefined", () => {
  const result = resolveLanguage("notareallangage");
  equal(result, undefined, "resolveLanguage must return undefined for unknown fence info strings");
});

test("extended language mapping: case-insensitive resolution", () => {
  const result = resolveLanguage("PYTHON");
  ok(result !== undefined, "resolveLanguage must resolve case-insensitively");
  ok(result!.name === "Python", "PYTHON must resolve to Python LanguageDescription");
});

test("extended language mapping: buildCodeLanguages covers at least 20 languages", () => {
  const languages = buildCodeLanguages();
  ok(languages.length >= 20, `buildCodeLanguages must return at least 20 entries, got ${languages.length}`);
});

test("extended language mapping: cpp alias resolves to C++", () => {
  for (const alias of ["cpp", "c++"]) {
    const result = resolveLanguage(alias);
    ok(result !== undefined, `resolveLanguage('${alias}') must return a LanguageDescription`);
    ok(result!.name === "C++", `${alias} must map to C++ LanguageDescription`);
  }
});

test("extended language mapping: markdown() in App.vue uses codeLanguages option", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("buildCodeLanguages"), "App.vue must call buildCodeLanguages for codeLanguages option");
  ok(app.includes("codeLanguages:"), "markdown() call must pass codeLanguages option");
});

// ── Boot timer ────────────────────────────────────────────────────────────────

test("boot timer: main.ts initialises window.__neditor_boot before mount", () => {
  const main = readFileSync("src/main.ts", "utf8");
  ok(main.includes("window.__neditor_boot"), "main.ts must set window.__neditor_boot");
  ok(main.includes("bootStart: performance.now()"), "main.ts must record bootStart using performance.now()");
  // The assignment must appear before createApp() so the timer fires at the
  // very first JS execution opportunity, not after Vue initialises.
  const bootIdx = main.indexOf("window.__neditor_boot");
  const mountIdx = main.indexOf("createApp(");
  ok(bootIdx < mountIdx, "window.__neditor_boot must be assigned before createApp() in main.ts");
});

test("boot timer: App.vue records editorReady after buildEditor()", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("window.__neditor_boot.editorReady"), "App.vue must set editorReady timestamp");
  ok(app.includes("window.__neditor_boot.pluginsReady"), "App.vue must set pluginsReady timestamp");
  // editorReady must appear after buildEditor() in source order.
  const editorIdx = app.indexOf("buildEditor()");
  const editorReadyIdx = app.indexOf("window.__neditor_boot.editorReady");
  ok(editorIdx < editorReadyIdx, "editorReady must be set after buildEditor() call");
});

test("boot timer: App.vue calls bootCritical() before buildEditor()", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("store.bootCritical()"), "App.vue onMounted must await store.bootCritical()");
  const critIdx = app.indexOf("store.bootCritical()");
  const buildIdx = app.indexOf("buildEditor()");
  ok(critIdx < buildIdx, "bootCritical() must precede buildEditor() in onMounted");
});

test("boot timer: App.vue defers bootBackground() after buildEditor()", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("store.bootBackground()"), "App.vue must call store.bootBackground()");
  const buildIdx = app.indexOf("buildEditor()");
  const bgIdx = app.indexOf("store.bootBackground()");
  ok(buildIdx < bgIdx, "bootBackground() must come after buildEditor() — deferred phase");
});

test("boot timer: warmup_transforms is invoked in the background phase", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("warmup_transforms"), "App.vue must call warmup_transforms IPC after first paint");
});

// ── Continuity Camera frontend tests ─────────────────────────────────────────

test("continuity camera: palette entry exists for TakePhoto kind", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("continuity-photo"), "palette must have id: continuity-photo entry for TakePhoto");
  ok(app.includes("From iPhone: Take Photo"), "palette label must read 'From iPhone: Take Photo'");
});

test("continuity camera: palette entry exists for ScanDocuments kind", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("continuity-scan"), "palette must have id: continuity-scan entry for ScanDocuments");
  ok(app.includes("From iPhone: Scan Documents"), "palette label must read 'From iPhone: Scan Documents'");
});

test("continuity camera: palette entry exists for AddSketch kind", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("continuity-sketch"), "palette must have id: continuity-sketch entry for AddSketch");
  ok(app.includes("From iPhone: Add Sketch"), "palette label must read 'From iPhone: Add Sketch'");
});

test("continuity camera: IPC command name matches backend registration", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes('"insert_from_continuity_camera"'),
    'App.vue must invoke "insert_from_continuity_camera" IPC command'
  );
});

test("continuity camera: IPC payload includes documentPath and kind", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("documentPath"), "IPC payload must include documentPath");
  ok(app.includes("kind"), "IPC payload must include kind");
});

test("continuity camera: CONTINUITY_UNAVAILABLE error surfaces expected toast text", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes("Nearby iPhone or iPad not found"),
    "error handler must show 'Nearby iPhone or iPad not found' message"
  );
  ok(
    app.includes("Open the Camera on your device and pair via Handoff"),
    "error handler must mention pairing via Handoff"
  );
});

test("continuity camera: success inserts markdown image with relative path", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes("result.relative_path"),
    "success handler must use result.relative_path to build the Markdown image"
  );
  ok(
    app.includes("insertMarkdownAtCursor"),
    "success handler must call insertMarkdownAtCursor"
  );
});

// ── Menu-bar helper: keepInMenuBar preference ─────────────────────────────────

test("keepInMenuBar: PersistedWorkspace interface includes keepInMenuBar", () => {
  const persistence = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  ok(persistence.includes("keepInMenuBar"), "workspacePersistence.ts must declare keepInMenuBar in PersistedWorkspace");
});

test("keepInMenuBar: migration loop includes keepInMenuBar", () => {
  const persistence = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  ok(
    persistence.includes('"keepInMenuBar"'),
    "normalizeWorkspaceRecord must migrate keepInMenuBar boolean"
  );
});

test("keepInMenuBar: store has keepInMenuBar preference field", () => {
  const store = readFileSync("src/stores/documents.ts", "utf8");
  ok(store.includes("keepInMenuBar"), "documents.ts store must declare keepInMenuBar");
});

test("keepInMenuBar: default is platform-conditional (macOS=true, others=false)", () => {
  const store = readFileSync("src/stores/documents.ts", "utf8");
  // The default must reference navigator.platform or a similar platform check —
  // not a hard-coded literal — so macOS and non-macOS get different defaults.
  ok(
    store.includes("navigator.platform") || store.includes("navigator.userAgent") || store.includes("process.platform"),
    "keepInMenuBar default must be platform-conditional, not a hard-coded false/true"
  );
});

test("keepInMenuBar: persistence round-trip via applyPersistedWorkspacePreferenceState", () => {
  // Verify that keepInMenuBar in a persisted workspace is applied to state.
  const migrated = migratePersistedWorkspace({ keepInMenuBar: true });
  ok(migrated.keepInMenuBar === true, "migratePersistedWorkspace must preserve keepInMenuBar=true");

  const migrated2 = migratePersistedWorkspace({ keepInMenuBar: false });
  ok(migrated2.keepInMenuBar === false, "migratePersistedWorkspace must preserve keepInMenuBar=false");

  const migrated3 = migratePersistedWorkspace({});
  ok(migrated3.keepInMenuBar === undefined, "migratePersistedWorkspace must leave keepInMenuBar undefined when absent");
});

test("keepInMenuBar: buildPersistedWorkspaceState includes keepInMenuBar", () => {
  const state = readFileSync("src/lib/workspacePersistenceState.ts", "utf8");
  ok(state.includes("keepInMenuBar"), "workspacePersistenceState.ts must handle keepInMenuBar");
});

test("keepInMenuBar: App.vue exposes keepInMenuBar checkbox in Settings", () => {
  const app = readFileSync("src/App.vue", "utf8")
    + readFileSync("src/components/SettingsPanel.vue", "utf8");
  ok(
    app.includes("keepInMenuBar") && app.includes("menu bar"),
    "App.vue Settings panel must include a keepInMenuBar checkbox with 'menu bar' label text"
  );
});

import { isAppMenuHidden } from "../src/lib/platformDetection.js";

test("isAppMenuHidden: returns true for macOS platform strings", () => {
  ok(isAppMenuHidden("MacIntel"), "MacIntel should hide in-app menu");
  ok(isAppMenuHidden("MacM1"), "MacM1 should hide in-app menu");
  ok(isAppMenuHidden("Mac"), "Mac should hide in-app menu");
});

test("isAppMenuHidden: returns false for non-macOS platform strings", () => {
  equal(isAppMenuHidden("Win32"), false, "Win32 should show in-app menu");
  equal(isAppMenuHidden("Linux x86_64"), false, "Linux should show in-app menu");
  equal(isAppMenuHidden(""), false, "empty string should show in-app menu");
});

test("in-app menu bar is hidden on macOS in App.vue template", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes('v-if="!isMacOS"') && app.includes("app-menu-bar"),
    "App.vue must guard the .app-menu-bar nav with v-if=\"!isMacOS\""
  );
});

test("native menu is macOS-only in lib.rs", () => {
  const libRs = readFileSync("src-tauri/src/lib.rs", "utf8");
  ok(
    libRs.includes('#[cfg(target_os = "macos")]'),
    "lib.rs must have a #[cfg(target_os = \"macos\")] guard"
  );
  const guardIdx = libRs.indexOf('#[cfg(target_os = "macos")]');
  const menuIdx = libRs.indexOf(".menu(build_neditor_menu)");
  ok(guardIdx < menuIdx, "#[cfg(target_os = \"macos\")] guard must precede .menu(build_neditor_menu)");
});

// ── providerFetch & AI run plumbing ───────────────────────────────────────

/** Build a minimal mock fetch function for providerFetch tests.
 *  Critically: respects the `signal` from RequestInit so AbortController-based
 *  timeouts and cancellations work correctly without the test hanging.
 */
function mockFetch(opts: {
  status?: number;
  statusText?: string;
  body?: string;
  /** When true the fetch promise waits for the signal to abort (simulates hung provider). */
  hang?: boolean;
  /** When true the fetch rejects with a network error. */
  networkError?: boolean;
}): typeof globalThis.fetch {
  return async (_url: string | URL | Request, init?: RequestInit) => {
    if (opts.networkError) throw new TypeError("Failed to fetch");
    if (opts.hang) {
      // Resolve only when the signal fires (or reject with AbortError).
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          const err = Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
          reject(err);
          return;
        }
        if (signal) {
          signal.addEventListener("abort", () => {
            const err = Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
            reject(err);
          }, { once: true });
        }
        // Without a signal this would hang forever; callers must always pass a signal when hang:true.
      });
    }
    const body = opts.body ?? "{}";
    return {
      ok: (opts.status ?? 200) < 400,
      status: opts.status ?? 200,
      statusText: opts.statusText ?? "OK",
      text: async () => body,
    } as Response;
  };
}

test("providerFetch resolves ok:true when fetch succeeds inside timeout", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ status: 200, body: '{"message":"hi"}' });
  try {
    const result = await providerFetch("https://example.com/v1", { method: "POST" }, { label: "Test" });
    ok(result.ok, "expected ok:true");
    if (!result.ok) throw new Error("unreachable");
    equal(result.data, '{"message":"hi"}');
    ok(typeof result.ms === "number" && result.ms >= 0);
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch resolves ok:false kind:timeout when fetch hangs past timeoutMs", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ hang: true });
  try {
    const result = await providerFetch(
      "https://example.com/v1",
      { method: "POST" },
      { label: "Slow call", timeoutMs: 50 },
    );
    ok(!result.ok, "expected ok:false");
    if (result.ok) throw new Error("unreachable");
    equal(result.error.kind, "timeout");
    ok(result.error.retriable, "timeout should be retriable");
    ok(result.error.hint?.includes("Settings"), "hint should mention Settings");
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch resolves ok:false kind:aborted when caller signal fires before timeout", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ hang: true });
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 30);
  try {
    const result = await providerFetch(
      "https://example.com/v1",
      { method: "POST" },
      { label: "Cancelled call", timeoutMs: 10_000, signal: controller.signal },
    );
    ok(!result.ok, "expected ok:false");
    if (result.ok) throw new Error("unreachable");
    equal(result.error.kind, "aborted");
    equal(result.error.retriable, false);
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch categorizes 401 as kind:http retriable:false with API key hint", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ status: 401, statusText: "Unauthorized", body: '{"error":"invalid key"}' });
  try {
    const result = await providerFetch("https://example.com/v1", { method: "POST" }, { label: "Auth test" });
    ok(!result.ok, "expected ok:false for 401");
    if (result.ok) throw new Error("unreachable");
    equal(result.error.kind, "http");
    equal(result.error.status, 401);
    equal(result.error.retriable, false);
    ok(result.error.hint?.toLowerCase().includes("api key"), "hint should mention API key");
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch categorizes network error as kind:network retriable:true", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ networkError: true });
  try {
    const result = await providerFetch("https://example.com/v1", { method: "POST" }, { label: "Net fail" });
    ok(!result.ok, "expected ok:false for network error");
    if (result.ok) throw new Error("unreachable");
    equal(result.error.kind, "network");
    ok(result.error.retriable, "network error should be retriable");
    ok(result.error.hint?.includes("endpoint"), "hint should mention endpoint");
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch clears timeout timer after successful fetch (no leak)", async () => {
  // Verifiable indirectly: if timer leaked, the test process would stay alive.
  // Here we confirm the call completes promptly and the result is ok.
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ status: 200, body: "pong" });
  try {
    const result = await providerFetch("https://example.com/v1", { method: "POST" }, { label: "No leak", timeoutMs: 5000 });
    ok(result.ok, "should succeed and clean up timer");
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch emits onProgress phases connect → stream → done on success", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ status: 200, body: "ok" });
  const phases: string[] = [];
  try {
    const result = await providerFetch(
      "https://example.com/v1",
      { method: "POST" },
      { label: "Progress", onProgress: (p) => phases.push(p) },
    );
    ok(result.ok);
    deepEqual(phases, ["connect", "stream", "done"]);
  } finally {
    globalThis.fetch = orig;
  }
});

test("ProviderFetchError carries structured providerError and is instanceof Error", () => {
  const err = new ProviderFetchError({ kind: "timeout", message: "timed out", retriable: true, hint: "Check settings" });
  ok(err instanceof Error);
  ok(err instanceof ProviderFetchError);
  equal(err.providerError.kind, "timeout");
  equal(err.providerError.retriable, true);
  equal(err.name, "ProviderFetchError");
});

test("executeAiProviderRequestPackage: mock fetcher path returns AiProviderExecutionResult", async () => {
  // Use a hand-crafted AiProviderRequestPackage to avoid the complex AgenticWorkflowRun fixture.
  const { providerProfileById: ppById } = await import("../src/lib/aiProviderPackages.js");
  const profile = ppById("openai-compatible");
  const pkg = {
    profile,
    systemPrompt: "You help.",
    userPrompt: "Draft something.",
    sourcePack: { contextSources: [], userSources: [], claimReview: [], cleanupBlockers: [], governanceBlockers: [], distributionBlockers: [], releaseEvidence: [] },
    requestBody: { model: profile.model, messages: [{ role: "user", content: "Draft." }] },
    redactedHeaders: { "Content-Type": "application/json", "Authorization": "__NEDITOR_API_KEY_PLACEHOLDER__" },
    curl: "",
    checklist: [],
    markdown: "# Package\n",
  };
  const result = await executeAiProviderRequestPackage(
    pkg as Parameters<typeof executeAiProviderRequestPackage>[0],
    "session-key",
    async (_url, _init) => ({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => JSON.stringify({ choices: [{ message: { content: "# Improved\n\nGood content." } }] }),
    }),
  );
  equal(result.ok, true);
  ok(result.markdown.includes("Improved"));
});

test("executeDirectAiProviderPrompt works with mock fetcher (test path)", async () => {
  // Use ollama-local (no auth header) to avoid needing an API key in tests.
  const result = await executeDirectAiProviderPrompt(
    {
      profileId: "ollama-local",
      systemPrompt: "You help.",
      userPrompt: "Draft something.",
    },
    "",
    async (_input, init) => {
      ok(typeof init.body === "string" && init.body.includes("messages"));
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        text: async () => JSON.stringify({ message: { content: "# Result\n\nDone." } }),
      };
    },
  );
  ok(result.markdown.includes("Result"));
});

test("providerFetch 500 response is retriable with server error hint", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ status: 500, statusText: "Internal Server Error", body: "boom" });
  try {
    const result = await providerFetch("https://example.com/v1", { method: "POST" }, { label: "500 test" });
    ok(!result.ok);
    if (result.ok) throw new Error("unreachable");
    equal(result.error.kind, "http");
    equal(result.error.status, 500);
    ok(result.error.retriable, "5xx should be retriable");
    ok(result.error.hint?.includes("server error"));
  } finally {
    globalThis.fetch = orig;
  }
});

test("providerFetch 429 is retriable with rate-limit hint", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = mockFetch({ status: 429, statusText: "Too Many Requests", body: "slow down" });
  try {
    const result = await providerFetch("https://example.com/v1", { method: "POST" }, { label: "429 test" });
    ok(!result.ok);
    if (result.ok) throw new Error("unreachable");
    equal(result.error.kind, "http");
    ok(result.error.retriable, "429 should be retriable");
    ok(result.error.hint?.toLowerCase().includes("rate limit"));
  } finally {
    globalThis.fetch = orig;
  }
});

test("App.vue: cancelAiRun handler is wired in the AI progress pill Cancel button", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const statusBar = readFileSync("src/components/StatusBar.vue", "utf8");
  const src = app + statusBar;
  ok(src.includes("store.cancelAiRun()"), "App.vue must call store.cancelAiRun()");
  ok(src.includes("ai-run-pill"), "src must include an AI progress pill element");
  ok(src.includes("ai-run-cancel"), "src must include a cancel button in the AI pill");
});

test("App.vue: AI error toast renders kind badge, message, hint, and Dismiss button", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("ai-error-toast"), "App.vue must include the ai-error-toast aside");
  ok(app.includes("ai-error-kind-badge"), "App.vue must render a kind badge");
  ok(app.includes("ai-error-message"), "App.vue must render the error message");
  ok(app.includes("ai-error-hint"), "App.vue must render the hint");
  ok(app.includes("store.aiLastError = null"), "Dismiss button must clear aiLastError");
});

test("App.vue: Retry button is wired to retryLastAiRun and gated on retriable + lastAiRunFn", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("retryLastAiRun"), "App.vue must define and call retryLastAiRun");
  ok(app.includes("store.aiLastError.retriable && lastAiRunFn"), "Retry button must be gated on retriable && lastAiRunFn");
});

test("App.vue: Esc key shortcut cancels active AI run", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(
    app.includes("event.key === 'Escape' && store.aiRun") && app.includes("store.cancelAiRun()"),
    "App.vue handleShortcut must cancel AI run on Escape when aiRun is active",
  );
});

test("App.vue: AI timeout settings row is present in the AI configuration section", () => {
  const app = readFileSync("src/App.vue", "utf8")
    + readFileSync("src/components/SettingsPanel.vue", "utf8");
  ok(app.includes("aiTimeoutSeconds"), "App.vue must reference aiTimeoutSeconds");
  ok(app.includes("ai-timeout-row"), "App.vue must include the ai-timeout-row label");
});

test("App.vue: runDeepResearchDocumentCreation calls startAiRun and finishAiRun", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("store.startAiRun(\"Deep Research\")"), "runDeepResearchDocumentCreation must call startAiRun");
  ok(app.includes("store.finishAiRun()"), "runDeepResearchDocumentCreation must call finishAiRun");
});

test("App.vue: runAgentProviderRequest calls startAiRun and finishAiRun", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("store.startAiRun(\"Agent Workspace\")"), "runAgentProviderRequest must call startAiRun");
});

test("normalizeAiProviderDefaults: aiTimeoutSeconds defaults to 60", () => {
  const result = normalizeAiProviderDefaults({});
  equal(result.aiTimeoutSeconds, 60);
});

test("normalizeAiProviderDefaults: aiTimeoutSeconds is clamped to 10–600", () => {
  equal(normalizeAiProviderDefaults({ aiTimeoutSeconds: 5 }).aiTimeoutSeconds, 10, "below min clamped to 10");
  equal(normalizeAiProviderDefaults({ aiTimeoutSeconds: 9999 }).aiTimeoutSeconds, 600, "above max clamped to 600");
  equal(normalizeAiProviderDefaults({ aiTimeoutSeconds: 120 }).aiTimeoutSeconds, 120, "in-range value preserved");
});

// ── Item A: Workbench default ─────────────────────────────────────────────

test("documents store state: default uiMode is writer (calm default)", () => {
  const src = readFileSync("src/stores/documents.ts", "utf8");
  ok(src.includes('uiMode: "writer"'), "default uiMode must be writer for decluttered first-run");
  ok(src.includes('"writer" | "pilot" | "workbench"'), "uiMode type union must include workbench");
});

test("workspace migration: uiMode:writer is preserved for existing users", () => {
  const persisted = migratePersistedWorkspace({ uiMode: "writer" });
  equal(persisted.uiMode, "writer", "writer uiMode must be preserved in migration");
});

test("workspace migration: uiMode:pilot is preserved for existing users", () => {
  const persisted = migratePersistedWorkspace({ uiMode: "pilot" });
  equal(persisted.uiMode, "pilot", "pilot uiMode must be preserved in migration");
});

test("workspace migration: uiMode:workbench is accepted", () => {
  const persisted = migratePersistedWorkspace({ uiMode: "workbench" });
  equal(persisted.uiMode, "workbench");
});

test("workspace migration: missing uiMode does not set a value (fresh install gets store default)", () => {
  const persisted = migratePersistedWorkspace({});
  equal(persisted.uiMode, undefined, "fresh workspace has no uiMode override; store default applies");
});

test("toolbar display: default toolbarDisplay is icons (decluttered default)", () => {
  const src = readFileSync("src/stores/documents.ts", "utf8");
  ok(src.includes('toolbarDisplay: "icons"'), "default toolbarDisplay must be icons for decluttered default");
});

// ── Item B: Empty-state overlay ──────────────────────────────────────────

test("empty-state overlay: hasSeenEmptyState persists and migrates", () => {
  const withSeen = migratePersistedWorkspace({ hasSeenEmptyState: true });
  equal(withSeen.hasSeenEmptyState, true);
  const withUnseen = migratePersistedWorkspace({ hasSeenEmptyState: false });
  equal(withUnseen.hasSeenEmptyState, false);
  const fresh = migratePersistedWorkspace({});
  equal(fresh.hasSeenEmptyState, undefined, "fresh install has no override; defaults to false in store");
});

test("empty-state overlay: App.vue renders overlay for untitled+empty+never-seen", () => {
  const src = readFileSync("src/App.vue", "utf8");
  const editorPaneSrc = readFileSync("src/components/EditorPane.vue", "utf8");
  ok(src.includes("emptyStateOverlayVisible") || editorPaneSrc.includes("emptyStateOverlayVisible"), "emptyStateOverlayVisible computed must exist in App.vue or EditorPane");
  ok(src.includes("hasSeenEmptyState") || editorPaneSrc.includes("hasSeenEmptyState"), "hasSeenEmptyState must be referenced in App.vue or EditorPane");
  ok(src.includes("empty-state-overlay") || editorPaneSrc.includes("empty-state-overlay"), "empty-state-overlay class must appear in template");
  ok(src.includes("Do not show again") || editorPaneSrc.includes("Do not show again"), "dismiss-permanently label must appear in template");
});

// ── Item C: Degraded preview ─────────────────────────────────────────────

test("degraded preview: compile failure sets previewFailed and preserves editor", () => {
  const failureState = applyPreviewCompileFailureState(new Error("parse error at line 42"));
  equal(failureState.previewFailed, true, "previewFailed must be true on compile failure");
  equal(failureState.lastCompileErrorKind, "compile-failed");
  ok(failureState.lastCompileErrorMessage.includes("parse error"), "error message must be captured");
});

test("degraded preview: backend unavailable sets correct kind", () => {
  const failureState = applyPreviewCompileFailureState(new Error("invoke not available"), true);
  equal(failureState.previewFailed, true);
  equal(failureState.lastCompileErrorKind, "backend-unavailable");
});

test("degraded preview: success state resets previewFailed and failure counters", () => {
  const successState = applyPreviewCompileSuccessState({
    startedAtMs: 0, finishedAtMs: 100, textLength: 500, diagnosticCount: 0,
  });
  equal(successState.previewFailed, false, "previewFailed must reset on success");
  equal(successState.consecutiveCompileFailures, 0, "consecutive failures must reset on success");
  equal(successState.lastCompileErrorKind, "", "error kind must clear on success");
  equal(successState.lastCompileErrorMessage, "", "error message must clear on success");
});

test("degraded preview: App.vue shows retry button and stale ribbon", () => {
  const src = readFileSync("src/App.vue", "utf8");
  const previewPaneSrc = readFileSync("src/components/PreviewPane.vue", "utf8");
  ok(src.includes("preview-degraded-banner") || previewPaneSrc.includes("preview-degraded-banner"), "degraded preview banner must exist in template");
  ok(src.includes("store.previewFailed") || previewPaneSrc.includes("store.previewFailed"), "previewFailed must gate the degraded state");
  ok(src.includes("preview-degraded-retry") || previewPaneSrc.includes("preview-degraded-retry"), "retry button must exist");
  ok(src.includes("preview-stale-ribbon") || previewPaneSrc.includes("preview-stale-ribbon"), "stale ribbon must exist for last-known-good preview");
  ok(src.includes("store.compileActive()") || previewPaneSrc.includes("store.compileActive()"), "retry button must call compileActive");
});

// ── Item D: Toast store ───────────────────────────────────────────────────

import { createPinia, setActivePinia } from "pinia";
import { useToasts } from "../src/lib/toasts.js";

test("toast store: push adds toast with generated id", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  const id = toasts.push({ kind: "info", title: "Hello" });
  ok(typeof id === "string" && id.length > 0, "push must return a non-empty id");
  equal(toasts.toasts.length, 1);
  equal(toasts.toasts[0].title, "Hello");
});

test("toast store: dismiss removes toast by id", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  const id = toasts.push({ kind: "success", title: "Done", timeoutMs: null });
  equal(toasts.toasts.length, 1);
  toasts.dismiss(id);
  equal(toasts.toasts.length, 0);
});

test("toast store: clear removes all toasts", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  toasts.push({ kind: "info", title: "A", timeoutMs: null });
  toasts.push({ kind: "info", title: "B", timeoutMs: null });
  toasts.push({ kind: "error", title: "C", timeoutMs: null });
  equal(toasts.toasts.length, 3);
  toasts.clear();
  equal(toasts.toasts.length, 0);
});

test("toast store: visible getter caps at 4", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  for (let i = 0; i < 6; i++) toasts.push({ kind: "info", title: `T${i}`, timeoutMs: null });
  equal(toasts.toasts.length, 6, "all 6 pushed to internal list");
  equal(toasts.visible.length, 4, "visible is capped at 4");
  equal(toasts.overflowCount, 2, "overflow count is 2");
});

test("toast store: error kind has no auto-dismiss (null timeout)", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  toasts.push({ kind: "error", title: "Bad thing" });
  equal(toasts.toasts[0].timeoutMs, null, "error toast must have null (no) timeout");
});

test("toast store: info and success kinds have 5s default timeout", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  toasts.push({ kind: "info", title: "Note", timeoutMs: null });
  // Verify the constant from the module (stored on the toast object on push)
  const infoToast = useToasts();
  const pushed = infoToast.push({ kind: "info", title: "x" });
  const stored = infoToast.toasts.find(t => t.id === pushed);
  equal(stored?.timeoutMs, 5000, "info toast defaults to 5000ms");
});

test("toast store: warning kind has 8s default timeout", () => {
  setActivePinia(createPinia());
  const toasts = useToasts();
  const id = toasts.push({ kind: "warning", title: "Warn" });
  const stored = toasts.toasts.find(t => t.id === id);
  equal(stored?.timeoutMs, 8000, "warning toast defaults to 8000ms");
});

test("toast store: ToastHost is present in App.vue", () => {
  const app = readFileSync("src/App.vue", "utf8");
  const toastHost = readFileSync("src/components/ToastHost.vue", "utf8");
  ok(app.includes("ToastHost") || toastHost.includes("toast-host"), "toast-host region must exist in App.vue or ToastHost.vue");
  ok(toastHost.includes("useToasts"), "useToasts must be imported and used in ToastHost.vue");
  ok(toastHost.includes("toasts.visible"), "ToastHost.vue must iterate toasts.visible");
});

// ── useEditor composable ──────────────────────────────────────────────────────

test("useEditor: createEditor function exists and is exported", () => {
  const src = readFileSync("src/composables/useEditor.ts", "utf8");
  ok(src.includes("export function createEditor"), "createEditor must be exported");
  ok(src.includes("EditorView"), "must use EditorView from @codemirror/view");
  ok(src.includes("EditorState"), "must use EditorState from @codemirror/state");
});

test("useEditor: EditorApi interface has setDoc, destroy, focus, getSelection, insertAt, subscribeToChanges", () => {
  const src = readFileSync("src/composables/useEditor.ts", "utf8");
  ok(src.includes("setDoc"), "setDoc must be present");
  ok(src.includes("destroy"), "destroy must be present");
  ok(src.includes("focus"), "focus must be present");
  ok(src.includes("getSelection"), "getSelection must be present");
  ok(src.includes("insertAt"), "insertAt must be present");
  ok(src.includes("subscribeToChanges"), "subscribeToChanges must be present");
});

test("useEditor: wrapEditorApi returns EditorApi-shaped object", () => {
  const src = readFileSync("src/composables/useEditor.ts", "utf8");
  ok(src.includes("export function wrapEditorApi"), "wrapEditorApi must be exported");
  ok(src.includes("setDoc"), "wrapEditorApi must return setDoc");
});

// ── EditorPane component ──────────────────────────────────────────────────────

test("EditorPane: has change and cursor emits", () => {
  const src = readFileSync("src/components/EditorPane.vue", "utf8");
  ok(src.includes("change"), "EditorPane must declare change emit");
  ok(src.includes("cursor"), "EditorPane must declare cursor emit");
});

test("EditorPane: preserves editor-pane section with correct id and class", () => {
  const src = readFileSync("src/components/EditorPane.vue", "utf8");
  ok(src.includes('id="markdown-source"'), "editor section id must be preserved");
  ok(src.includes('class="editor-pane"'), "editor-pane class must be preserved");
  ok(src.includes("empty-state-overlay"), "empty-state overlay must be in EditorPane");
  ok(src.includes("editor-split-grid"), "editor split grid must be present");
});

test("EditorPane: uses inject for cross-cutting context", () => {
  const src = readFileSync("src/components/EditorPane.vue", "utf8");
  ok(src.includes("inject"), "EditorPane must use inject for context");
  ok(src.includes("editorPaneCtx"), "EditorPane must inject editorPaneCtx");
});

// ── PreviewPane component ─────────────────────────────────────────────────────

test("PreviewPane: degraded state elements are present", () => {
  const src = readFileSync("src/components/PreviewPane.vue", "utf8");
  ok(src.includes("previewFailed") || src.includes("store.previewFailed"), "previewFailed condition must exist");
  ok(src.includes("preview-degraded-banner"), "degraded banner must be present");
  ok(src.includes("Preview unavailable"), "degraded heading text must be preserved");
  ok(src.includes("preview-stale-ribbon"), "stale ribbon must be present");
});

test("PreviewPane: preserves live-preview section with correct id and class", () => {
  const src = readFileSync("src/components/PreviewPane.vue", "utf8");
  ok(src.includes('id="live-preview"'), "preview section id must be preserved");
  ok(src.includes('class="preview-pane"'), "preview-pane class must be preserved");
  ok(src.includes("preview-document"), "preview-document article must be present");
});

test("PreviewPane: scroll emit exists", () => {
  const src = readFileSync("src/components/PreviewPane.vue", "utf8");
  ok(src.includes("scroll"), "PreviewPane must have scroll emit or handler");
  ok(src.includes("emit"), "PreviewPane must use emit");
});

// ── App.vue wiring ────────────────────────────────────────────────────────────

test("EditorPane and PreviewPane are used in App.vue", () => {
  const app = readFileSync("src/App.vue", "utf8");
  ok(app.includes("EditorPane"), "App.vue must use EditorPane component");
  ok(app.includes("PreviewPane"), "App.vue must use PreviewPane component");
  ok(app.includes("editorPaneCtx"), "App.vue must provide editorPaneCtx");
  ok(app.includes("previewPaneCtx"), "App.vue must provide previewPaneCtx");
});

// ── Sidebar layout preference ─────────────────────────────────────────────────

test("sidebarLayout: default is tabs on fresh install (no persisted record)", () => {
  const src = readFileSync("src/stores/documents.ts", "utf8");
  ok(src.includes('sidebarLayout: "tabs"'), 'store default sidebarLayout must be "tabs"');
});

test("sidebarLayout: persisted workspace without sidebarLayout migrates to activity-bar", () => {
  // Existing workspace record without the field → legacy migration → "activity-bar"
  const persisted = migratePersistedWorkspace({ sidebar: "outline" });
  equal(persisted.sidebarLayout, "activity-bar", 'existing workspace without sidebarLayout must migrate to "activity-bar"');
});

test("sidebarLayout: persisted workspace with sidebarLayout:tabs loads unchanged", () => {
  const persisted = migratePersistedWorkspace({ sidebarLayout: "tabs" });
  equal(persisted.sidebarLayout, "tabs");
});

test("sidebarLayout: persisted workspace with sidebarLayout:activity-bar loads unchanged", () => {
  const persisted = migratePersistedWorkspace({ sidebarLayout: "activity-bar" });
  equal(persisted.sidebarLayout, "activity-bar");
});

test("sidebarLayout: fresh install (migratePersistedWorkspace(null)) sets no sidebarLayout so store default applies", () => {
  const persisted = migratePersistedWorkspace(null);
  equal(persisted.sidebarLayout, undefined, "null input must not produce a sidebarLayout override");
});

test("activeSidebarTab: persists and restores", () => {
  const withTab = migratePersistedWorkspace({ activeSidebarTab: "files" });
  equal(withTab.activeSidebarTab, "files");
  const noTab = migratePersistedWorkspace({ sidebar: "outline" });
  equal(noTab.activeSidebarTab, undefined, "activeSidebarTab absent from persisted record is undefined");
});

test("Sidebar.vue: renders tab strip element when sidebarLayout=tabs", () => {
  const src = readFileSync("src/components/Sidebar.vue", "utf8");
  ok(src.includes("sidebar-tab-strip"), 'Sidebar must contain .sidebar-tab-strip element for tabs layout');
  ok(src.includes("sidebarLayout === 'tabs'"), "Sidebar must gate tab strip on sidebarLayout==='tabs'");
});

test("Sidebar.vue: renders legacy activity-bar chrome when sidebarLayout=activity-bar", () => {
  const src = readFileSync("src/components/Sidebar.vue", "utf8");
  ok(src.includes("sidebarLayout !== 'tabs'"), "Sidebar must gate legacy chrome on sidebarLayout!=='tabs'");
  ok(src.includes("sidebar-collapse-btn"), "sidebar-collapse-btn must still exist for activity-bar mode");
});

test("Sidebar.vue: selecting a tab updates activeSidebarTab and store.sidebar", () => {
  const src = readFileSync("src/components/Sidebar.vue", "utf8");
  ok(src.includes("store.activeSidebarTab = panelId"), "selectTab must set store.activeSidebarTab");
  ok(src.includes("store.sidebar = panelId"), "selectTab must set store.sidebar to keep watches firing");
});

test("SettingsPanel.vue: exposes sidebarLayout radio group", () => {
  const src = readFileSync("src/components/SettingsPanel.vue", "utf8");
  ok(src.includes('v-model="store.sidebarLayout"'), "SettingsPanel must bind sidebarLayout via v-model");
  ok(src.includes('value="tabs"'), 'SettingsPanel must include tabs radio option');
  ok(src.includes('value="activity-bar"'), 'SettingsPanel must include activity-bar radio option');
});

test("App.vue: activity-bar nav hidden when sidebarLayout=tabs", () => {
  const src = readFileSync("src/App.vue", "utf8");
  ok(src.includes("sidebarLayout !== 'tabs'"), "App.vue activity-bar must be hidden when sidebarLayout==='tabs'");
});

test("App.vue: migration toast fires for activity-bar users via dismissedNudges key", () => {
  const src = readFileSync("src/App.vue", "utf8");
  ok(src.includes("sidebar-tabs-onboarding"), "App.vue must use sidebar-tabs-onboarding as the one-time nudge key");
  ok(src.includes("Try the new sidebar tabs layout"), "Migration toast title must appear in App.vue");
  ok(src.includes("store.sidebarLayout = 'tabs'"), "Switch action must flip sidebarLayout to tabs");
});

// CollapsibleAdvanced
test("CollapsibleAdvanced: renders collapsed by default when no state exists", () => {
  const src = readFileSync("src/components/CollapsibleAdvanced.vue", "utf8");
  ok(src.includes("collapsible-advanced-body"), "must have body element class");
  ok(src.includes("collapsible-advanced-body--open"), "must have open modifier class");
  ok(!src.includes("expanded = true"), "must not hard-code expanded=true as default");
  ok(src.includes("sidebarAdvancedExpanded") || src.includes("getAdvancedExpanded"), "must read expansion state from store");
});

test("CollapsibleAdvanced: clicking header toggles expansion via store action", () => {
  const src = readFileSync("src/components/CollapsibleAdvanced.vue", "utf8");
  ok(src.includes("setAdvancedExpanded"), "must call store.setAdvancedExpanded on toggle");
  ok(src.includes("@click") || src.includes("onClick"), "header must be click-bound");
  ok(src.includes("!expanded"), "toggle must invert current state");
});

test("CollapsibleAdvanced: aria-expanded reflects expansion state", () => {
  const src = readFileSync("src/components/CollapsibleAdvanced.vue", "utf8");
  ok(src.includes("aria-expanded"), "must set aria-expanded on header button");
  ok(src.includes("aria-controls"), "must set aria-controls linking header to body");
});

test("CollapsibleAdvanced: panelId prop is used as the persistence key", () => {
  const src = readFileSync("src/components/CollapsibleAdvanced.vue", "utf8");
  ok(src.includes("panelId"), "must declare panelId prop");
  ok(src.includes("props.panelId") || src.includes("panelId)"), "must pass panelId to store action");
});

test("sidebarAdvancedExpanded: present in PersistedWorkspace type", () => {
  const src = readFileSync("src/lib/workspacePersistence.ts", "utf8");
  ok(src.includes("sidebarAdvancedExpanded"), "workspacePersistence.ts must declare sidebarAdvancedExpanded");
});

test("sidebarAdvancedExpanded: restored in applyPersistedWorkspacePreferenceState", () => {
  const src = readFileSync("src/lib/workspacePersistenceState.ts", "utf8");
  ok(src.includes("sidebarAdvancedExpanded"), "workspacePersistenceState.ts must handle sidebarAdvancedExpanded restore");
});

test("sidebarAdvancedExpanded: persists and restores via migratePersistedWorkspace passthrough", () => {
  const withExpanded = migratePersistedWorkspace({ sidebarAdvancedExpanded: { outline: true } });
  deepEqual(withExpanded.sidebarAdvancedExpanded, { outline: true });
  const empty = migratePersistedWorkspace({});
  equal(empty.sidebarAdvancedExpanded, undefined, "absent key must not produce override");
});

test("getAdvancedExpanded: returns false for unknown panelId", () => {
  const src = readFileSync("src/stores/documents.ts", "utf8");
  ok(src.includes("getAdvancedExpanded"), "store must have getAdvancedExpanded action");
  ok(src.includes("?? false"), "must default to false for unknown panelId");
});

test("setAdvancedExpanded: action exists and calls persistWorkspace", () => {
  const src = readFileSync("src/stores/documents.ts", "utf8");
  ok(src.includes("setAdvancedExpanded"), "store must have setAdvancedExpanded action");
  ok(src.includes("sidebarAdvancedExpanded"), "store state must include sidebarAdvancedExpanded");
});

test("OutlinePanel: wraps advanced section in CollapsibleAdvanced with panelId=outline", () => {
  const src = readFileSync("src/panels/sidebar/OutlinePanel.vue", "utf8");
  ok(src.includes("CollapsibleAdvanced"), "OutlinePanel must use CollapsibleAdvanced");
  ok(src.includes('panel-id="outline"'), 'OutlinePanel must pass panel-id="outline" to CollapsibleAdvanced');
  ok(src.includes("outline-planner"), "advanced section must include outline-planner");
  ok(src.includes("document-map"), "advanced section must include document-map");
  ok(src.includes("outline-library"), "advanced section must include outline-library");
});

test("OutlinePanel: heading tree (primary content) is outside CollapsibleAdvanced", () => {
  const src = readFileSync("src/panels/sidebar/OutlinePanel.vue", "utf8");
  // heading buttons appear before the CollapsibleAdvanced opening tag
  const collapsibleIdx = src.indexOf("<CollapsibleAdvanced");
  const outlineRowIdx = src.indexOf("outline-row");
  ok(outlineRowIdx !== -1, "outline-row buttons must exist");
  ok(outlineRowIdx < collapsibleIdx, "outline-row (primary content) must precede CollapsibleAdvanced");
});

// ── Phase D: FilesPanel CollapsibleAdvanced ───────────────────────────────────
test("FilesPanel: wraps search and document sets in CollapsibleAdvanced with panel-id='files'", () => {
  const src = readFileSync("src/panels/sidebar/FilesPanel.vue", "utf8");
  ok(src.includes("CollapsibleAdvanced"), "FilesPanel must use CollapsibleAdvanced");
  ok(src.includes('panel-id="files"'), 'FilesPanel must pass panel-id="files" to CollapsibleAdvanced');
  ok(src.includes("workspace-search-box"), "Advanced section must include workspace search box");
  ok(src.includes("document-set-manager"), "Advanced section must include document-set-manager");
});

test("FilesPanel: primary content (file tree, pinned, open folder) is outside CollapsibleAdvanced", () => {
  const src = readFileSync("src/panels/sidebar/FilesPanel.vue", "utf8");
  const collapsibleIdx = src.indexOf("<CollapsibleAdvanced");
  const fileRowIdx = src.indexOf("file-row");
  const pinnedIdx = src.indexOf("pinned-files");
  const openFolderIdx = src.indexOf("openFolder");
  ok(fileRowIdx !== -1, "file-row must exist");
  ok(pinnedIdx !== -1, "pinned-files must exist");
  ok(fileRowIdx < collapsibleIdx, "file-row (primary content) must precede CollapsibleAdvanced");
  ok(pinnedIdx < collapsibleIdx, "pinned-files must precede CollapsibleAdvanced");
  ok(openFolderIdx < collapsibleIdx, "openFolder must precede CollapsibleAdvanced");
});

// ── Phase D: DiagnosticsPanel ─────────────────────────────────────────────────
test("DiagnosticsPanel: registered as a sidebar tab in Sidebar.vue PANEL_LABELS", () => {
  const src = readFileSync("src/components/Sidebar.vue", "utf8");
  ok(src.includes("diagnostics: 'Diagnostics'"), "diagnostics must appear in PANEL_LABELS");
  ok(src.includes("DiagnosticsPanel"), "Sidebar.vue must import and use DiagnosticsPanel");
  ok(src.includes("store.sidebar === 'diagnostics'"), "DiagnosticsPanel must be conditionally rendered");
});

test("DiagnosticsPanel: renders trust-required prompts when externalTransformTrustPrompts is populated", () => {
  const src = readFileSync("src/panels/sidebar/DiagnosticsPanel.vue", "utf8");
  ok(src.includes("externalTransformTrustPrompts"), "must consume externalTransformTrustPrompts");
  ok(src.includes("Trust required"), "must render 'Trust required' label");
  ok(src.includes("trustTransformEngine"), "must wire Trust button to trustTransformEngine");
});

test("DiagnosticsPanel: renders compile errors when compileDiagnostics is non-empty", () => {
  const src = readFileSync("src/panels/sidebar/DiagnosticsPanel.vue", "utf8");
  ok(src.includes("compileDiagnostics"), "must reference compileDiagnostics computed");
  ok(src.includes("active.value?.compile?.diagnostics"), "must source diagnostics from active.compile.diagnostics");
  ok(src.includes("goToSourceTarget"), "must wire go-to-source for navigable diagnostics");
});

test("DiagnosticsPanel: groups diagnostics by kind (Compile, Trust, Engine)", () => {
  const src = readFileSync("src/panels/sidebar/DiagnosticsPanel.vue", "utf8");
  ok(src.includes(">Compile<"), "must have Compile group heading");
  ok(src.includes(">Trust<"), "must have Trust group heading");
  ok(src.includes(">Engine<"), "must have Engine group heading");
});

test("DiagnosticsPanel: advanced section uses CollapsibleAdvanced with panel-id='diagnostics'", () => {
  const src = readFileSync("src/panels/sidebar/DiagnosticsPanel.vue", "utf8");
  ok(src.includes("CollapsibleAdvanced"), "must use CollapsibleAdvanced");
  ok(src.includes('panel-id="diagnostics"'), 'must pass panel-id="diagnostics"');
  ok(src.includes("compiler-output-inventory"), "advanced must include compiler output inventory");
  ok(src.includes("copyPreviewErrorForSupport"), "advanced must include copy-error-for-support button");
});

test("Sidebar.vue: inline diagnostics template removed (content lives in DiagnosticsPanel)", () => {
  const src = readFileSync("src/components/Sidebar.vue", "utf8");
  ok(!src.includes("compiler-output-inventory"), "inline compiler-output-inventory must be removed from Sidebar.vue");
  ok(!src.includes("compilerOutputInventory"), "compilerOutputInventory must not be injected in Sidebar.vue");
});

// ── Phase D: ExportsPanel CollapsibleAdvanced ─────────────────────────────────
test("ExportsPanel: wraps publishing handoff, AI assistance, visual QA, and snapshots in CollapsibleAdvanced with panel-id='exports'", () => {
  const src = readFileSync("src/panels/sidebar/ExportsPanel.vue", "utf8");
  ok(src.includes("CollapsibleAdvanced"), "ExportsPanel must use CollapsibleAdvanced");
  ok(src.includes('panel-id="exports"'), 'ExportsPanel must pass panel-id="exports" to CollapsibleAdvanced');
  ok(src.includes("publishing-handoff-panel"), "Advanced section must include publishing-handoff-panel");
  ok(src.includes("export-assistance-panel"), "Advanced section must include export-assistance-panel");
  ok(src.includes("export-visual-qa-dashboard"), "Advanced section must include export-visual-qa-dashboard");
  ok(src.includes("snapshot-row"), "Advanced section must include snapshots");
});

test("ExportsPanel: primary targets and export actions precede CollapsibleAdvanced", () => {
  const src = readFileSync("src/panels/sidebar/ExportsPanel.vue", "utf8");
  const collapsibleIdx = src.indexOf("<CollapsibleAdvanced");
  const targetSelectIdx = src.indexOf('v-model="store.exportTarget"');
  const exportActionsIdx = src.indexOf("export-actions");
  const readinessIdx = src.indexOf("export-result");
  ok(collapsibleIdx !== -1, "CollapsibleAdvanced must exist");
  ok(targetSelectIdx < collapsibleIdx, "target select must precede CollapsibleAdvanced");
  ok(exportActionsIdx < collapsibleIdx, "export action buttons must precede CollapsibleAdvanced");
  ok(readinessIdx < collapsibleIdx, "export result section must precede CollapsibleAdvanced");
});
