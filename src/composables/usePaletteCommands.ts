import { computed, type ComputedRef } from "vue";
import { compactCommandKeywords, joinCommandDescription, type CommandPaletteSearchable } from "../lib/commandPalette";
import { listCommands, runCommand } from "../lib/commands/registry";
import { useDocumentsStore } from "../stores/documents";
import type { DocumentDiagnostic, OpenDocument } from "../types";

interface CommandPaletteCommand extends CommandPaletteSearchable {
  /** Registry id, for recents. */
  id?: string;
  run: () => unknown;
}

export interface IncludeGraphItem {
  parent: string;
  child: string;
  depth: number;
  parentLabel: string;
  childLabel: string;
  commandLabel: string;
}

export interface SourceTarget {
  line?: number | null;
  column?: number | null;
  end_line?: number | null;
  end_column?: number | null;
  source_file?: string | null;
}

export interface PaletteCommandDependencies {
  active: () => OpenDocument;
  bibliographyByKey: () => ReadonlyMap<string, string>;
  includeGraphItems: () => ReadonlyArray<IncludeGraphItem>;
  activate: (id: string) => void;
  openIncludeChild: (edge: IncludeGraphItem) => void;
  goToSourceTarget: (target: SourceTarget) => void;
  documentSetName: (document: OpenDocument) => string | null;
  diagnosticLocation: (diagnostic: DocumentDiagnostic) => string;
  goToSearchTerm: (term: string) => void;
  hasSelection: () => boolean;
  workspaceOpen: () => boolean;
}

/**
 * The palette rows that depend on the active document, its compile result or
 * the workspace. They stay reactive; static commands live in the registry.
 */
export function usePaletteCommands(deps: PaletteCommandDependencies): ComputedRef<CommandPaletteCommand[]> {
  const store = useDocumentsStore();
  return computed<CommandPaletteCommand[]>(() => [
    ...listCommands().filter((command) => !command.slash).map((command) => ({
      id: command.id,
      name: command.title,
      group: command.category,
      description: command.description,
      keywords: command.keywords,
      run: () =>
        void runCommand(command.id, {
          docId: deps.active().id,
          hasSelection: deps.hasSelection(),
          workspaceOpen: deps.workspaceOpen(),
        }),
    })),
    {
      name: deps.active().pinned ? "Unpin active tab" : "Pin active tab",
      group: "Workspace",
      run: () => store.togglePin(deps.active().id),
    },
    ...store.documents.map((document) => ({
      name: document.title,
      group: "Open document",
      description: joinCommandDescription([
        document.path || "Untitled document",
        deps.documentSetName(document) ? `set: ${deps.documentSetName(document)}` : "",
        document.pinned ? "pinned" : "",
        document.dirty ? "unsaved changes" : "saved",
      ]),
      keywords: compactCommandKeywords([
        document.path || "",
        document.title,
        deps.documentSetName(document),
        document.compile?.semantic.title || "",
        document.compile?.metadata.status ? `status ${document.compile.metadata.status}` : "",
        document.pinned ? "pinned tab" : "",
        document.dirty ? "dirty unsaved" : "clean saved",
      ]),
      run: () => deps.activate(document.id),
    })),
    ...store.workspaceFiles
      .filter((entry) => entry.kind !== "directory")
      .map((entry) => ({
        name: entry.relative_path,
        group: "Workspace file",
        description: `${entry.name} | ${entry.path}`,
        keywords: [entry.name, entry.path, entry.relative_path, entry.kind, `depth ${entry.depth}`],
        run: () => void store.openPath(entry.path),
      })),
    ...deps.includeGraphItems().map((edge) => ({
      name: edge.commandLabel,
      group: `Include depth ${edge.depth}`,
      description: `${edge.parentLabel} includes ${edge.childLabel}`,
      keywords: [edge.parent, edge.child, edge.parentLabel, edge.childLabel, "include graph included file nested document"],
      run: () => void deps.openIncludeChild(edge),
    })),
    ...((deps.active().compile?.document_ast.blocks || []).flatMap((block) => {
      if (block.kind !== "heading") return [];
      const line = block.source?.source_line || block.line;
      return [
        {
          name: block.text,
          group: `Heading line ${line}`,
          description: `Level ${block.level} heading in ${block.source?.source_file || deps.active().title}`,
          keywords: [block.anchor, `heading level ${block.level}`, `h${block.level}`, `line ${line}`, "outline section navigation"],
          run: () =>
            void deps.goToSourceTarget({
              line,
              end_line: block.source?.end_source_line || block.end_line,
              source_file: block.source?.source_file || null,
            }),
        },
      ];
    })),
    ...((deps.active().compile?.semantic.citation_references || []).map((citation) => {
      const bibliographyTitle = deps.bibliographyByKey().get(citation.key);
      return {
        name: `[@${citation.key}${citation.locator ? `, ${citation.locator}` : ""}]`,
        group: "Citation",
        description: bibliographyTitle || "Missing bibliography entry",
        keywords: compactCommandKeywords([
          citation.key,
          citation.locator || "",
          citation.raw,
          bibliographyTitle || "",
          deps.bibliographyByKey().has(citation.key) ? "bibliography cited source" : "missing bibliography entry citation todo",
        ]),
        run: () => {
          store.sidebar = "references";
          void deps.goToSourceTarget(citation);
        },
      };
    })),
    ...Object.entries(deps.active().compile?.semantic.glossary || {}).map(([term, definition]) => ({
      name: term,
      group: "Glossary",
      description: definition,
      keywords: [term, definition, "definition glossary term"],
      run: () => {
        store.sidebar = "references";
        deps.goToSearchTerm(term);
      },
    })),
    ...((deps.active().compile?.index_terms || []).map((term) => ({
      name: term,
      group: "Index",
      description: `Indexed term in ${deps.active().compile?.semantic.title || deps.active().title}`,
      keywords: [term, "index term marker indexed generated index"],
      run: () => {
        store.sidebar = "references";
        deps.goToSearchTerm(term);
      },
    }))),
    ...((deps.active().compile?.diagnostics || []).map((diagnostic) => ({
      name: diagnostic.message,
      group: `Diagnostic ${diagnostic.severity}`,
      description: diagnostic.suggestion || deps.diagnosticLocation(diagnostic) || "Document diagnostic",
      keywords: compactCommandKeywords([
        diagnostic.message,
        diagnostic.severity,
        diagnostic.source_file || "",
        diagnostic.suggestion || "",
        deps.diagnosticLocation(diagnostic),
        ...diagnostic.related,
      ]),
      run: () => {
        store.sidebar = "diagnostics";
        if (diagnostic.line) void deps.goToSourceTarget(diagnostic);
      },
    }))),
  ]);
}
