import { estimateTokens } from "../ai/tokens.js";
import type { SearchHit } from "../ipc/index.js";
import type { RfpRequirement } from "../businessDocuments.js";

export interface SourceLocator {
  path?: string;
  headingPath?: string;
  startLine?: number;
  endLine?: number;
  page?: string;
  url?: string;
}

export type SourceKind =
  | "chunk"
  | "file"
  | "note"
  | "citation"
  | "annotation"
  | "requirement";

export interface Source {
  /** "S1", "S2" ... assigned per run by `assembleSources`. */
  id: string;
  kind: SourceKind;
  title: string;
  locator: SourceLocator;
  text: string;
  hash: string;
  bibKey?: string;
  trusted: false;
}

export interface AssembleResult {
  used: Source[];
  omitted: Source[];
}

/** A bibliography entry, flattened for the sources panel. */
export interface CitationInput {
  bibKey: string;
  title: string;
  author?: string;
  issued?: string;
  abstract?: string;
  url?: string;
}

const ANNOTATIONS_SUFFIX = ".annotations.md";

/** Search hit to source: `annotation` for annotation files, else `chunk`. */
export function sourceFromHit(hit: SearchHit): Source {
  const kind: SourceKind = hit.path.endsWith(ANNOTATIONS_SUFFIX) ? "annotation" : "chunk";
  return {
    id: "",
    kind,
    title: hit.title,
    locator: {
      path: hit.path,
      headingPath: hit.headingPath,
      startLine: hit.startLine,
      endLine: hit.endLine,
    },
    text: hit.text,
    hash: hit.chunkHash,
    trusted: false,
  };
}

/** A pinned workspace file. */
export function sourceFromFile(path: string, title: string, text: string, hash: string): Source {
  return { id: "", kind: "file", title, locator: { path }, text, hash, trusted: false };
}

/** Pasted text. */
export function sourceFromNote(title: string, text: string, hash: string): Source {
  return { id: "", kind: "note", title, locator: {}, text, hash, trusted: false };
}

/** A bibliography entry: `title, author, issued` plus its abstract. */
export function sourceFromCitation(entry: CitationInput): Source {
  const line = [entry.title, entry.author, entry.issued].filter(Boolean).join(", ");
  const text = entry.abstract ? `${line}\n\n${entry.abstract}` : line;
  const hash = `bib:${entry.bibKey}`;
  return {
    id: "",
    kind: "citation",
    title: entry.title,
    locator: entry.url ? { url: entry.url } : {},
    text,
    hash,
    bibKey: entry.bibKey,
    trusted: false,
  };
}

/** An extracted RFP requirement. */
export function sourceFromRequirement(requirement: RfpRequirement): Source {
  return {
    id: "",
    kind: "requirement",
    title: `${requirement.requirementType}: ${requirement.category}`,
    locator: { startLine: requirement.sourceLine },
    text: requirement.text,
    hash: `req:${requirement.id}`,
    trusted: false,
  };
}

function cost(source: Source): number {
  return estimateTokens(`${source.title}\n${source.text}`);
}

/**
 * Assemble the sources for one run.
 *
 * Pinned sources come first, then retrieved sources in rank order. Excluded
 * hashes and duplicates are dropped, and the list stops at `budgetTokens`
 * (counted over title plus text). Every remaining candidate is `omitted`.
 * Ids are assigned sequentially over `used`.
 */
export function assembleSources(
  pinned: Source[],
  retrieved: Source[],
  excluded: Set<string>,
  budgetTokens: number,
): AssembleResult {
  const used: Source[] = [];
  const omitted: Source[] = [];
  const seen = new Set<string>();
  let spent = 0;
  for (const source of [...pinned, ...retrieved]) {
    if (excluded.has(source.hash) || seen.has(source.hash)) continue;
    seen.add(source.hash);
    const tokens = cost(source);
    if (spent + tokens > budgetTokens) {
      omitted.push(source);
      continue;
    }
    spent += tokens;
    used.push({ ...source, id: `S${used.length + 1}` });
  }
  return { used, omitted };
}
