import type { ExportTarget } from "./workspacePersistence.js";
import type { DocumentMapFilter } from "../types.js";

export const agentPlaybookFocusOptions = [
  { value: "all", label: "All workflows" },
  { value: "approval", label: "Approval and governance" },
  { value: "proposal", label: "Proposals and funding" },
  { value: "operations", label: "Operations and policy" },
  { value: "strategy", label: "Strategy and research" },
  { value: "technical", label: "Technical and LaTeX" },
  { value: "publishing", label: "Publishing and release" },
  { value: "revision", label: "Revision and polishing" },
] as const;
export const agentPlaybookTargetOptions: Array<{ value: "all" | ExportTarget; label: string }> = [
  { value: "all", label: "All output targets" },
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "DOCX" },
  { value: "html", label: "HTML" },
  { value: "blog", label: "Blog" },
  { value: "substack", label: "Substack" },
  { value: "latex", label: "LaTeX" },
  { value: "google-docs", label: "Google Docs" },
  { value: "epub", label: "EPUB" },
];

export const documentMapFilterOptions: { id: DocumentMapFilter; label: string; shortLabel: string }[] = [
  { id: "all", label: "All map items", shortLabel: "All" },
  { id: "structure", label: "Structure", shortLabel: "Heads" },
  { id: "review", label: "Review", shortLabel: "Review" },
  { id: "evidence", label: "Evidence", shortLabel: "Cites" },
  { id: "references", label: "References and includes", shortLabel: "Refs" },
  { id: "media", label: "Media, tables, equations", shortLabel: "Media" },
  { id: "diagnostics", label: "Diagnostics", shortLabel: "Issues" },
];
