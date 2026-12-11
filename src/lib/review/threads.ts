import type { Block, Section } from "../editor/structure.js";
import { uuid7 } from "../ids.js";
import { makeAnchor, resolveAnchor, type Anchor, type Resolution } from "./anchors.js";
import type { MemoryEntry } from "./memory.js";
import { parseReviewCommentMarker, type ParsedReviewMarker } from "../reviewMarkers.js";

export interface Message {
  id: string;
  author: { kind: "human" | "ai" | "system"; name: string };
  at: string;
  body: string;
  kind: "comment" | "suggestion" | "resolution" | "system";
}

export type ThreadStatus = "open" | "inProgress" | "resolved" | "deferred";

export interface Thread {
  id: string;
  anchor: Anchor;
  status: ThreadStatus;
  assignee?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  messages: Message[];
}

export interface ReviewFile {
  version: 1;
  docPath: string;
  threads: Thread[];
  /** Document-scope memory. */
  memory: MemoryEntry[];
  /** C06 finding hashes the reader dismissed. */
  dismissed: string[];
}

export interface ReconcileResult {
  file: ReviewFile;
  resolutions: Map<string, Resolution>;
  markerless: string[];
}

interface Marker {
  line: number;
  from: number;
  to: number;
  parsed: ParsedReviewMarker;
}

function emptyFile(): ReviewFile {
  return { version: 1, docPath: "", threads: [], memory: [], dismissed: [] };
}

function markers(doc: string): Marker[] {
  const out: Marker[] = [];
  let offset = 0;
  doc.split("\n").forEach((line, index) => {
    const from = offset;
    const to = offset + line.length;
    offset = to + 1;
    if (!line.includes("<!-- comment:") || !line.trimEnd().endsWith("-->")) return;
    const parsed = parseReviewCommentMarker(line);
    if (!parsed) return;
    out.push({ line: index + 1, from, to, parsed });
  });
  return out;
}

/** The sanitisation the marker writer applies to a body. */
function sanitized(body: string): string {
  return body.replace(/\r?\n/g, " ").replace(/\|/g, "/");
}

function precedingBlock(blocks: Block[], from: number): Block | null {
  let best: Block | null = null;
  for (const block of blocks) {
    if (block.kind === "frontMatter") continue;
    if (block.to <= from && (!best || block.to > best.to)) best = block;
  }
  return best;
}

/**
 * Merge comment markers with their sidecar file.
 *
 * The marker wins for existence, resolved state and the first body; the
 * sidecar wins for everything else. A marker without a sidecar thread creates
 * one anchored to the preceding block. A sidecar thread without a marker is
 * reported in `markerless` and kept. `stale` is never stored: it is the live
 * `Resolution` returned in `resolutions`.
 */
export function reconcile(
  doc: string,
  sections: Section[],
  blocks: Block[],
  file: ReviewFile | null,
): ReconcileResult {
  const source: ReviewFile = file ?? emptyFile();
  const threads = source.threads.map((thread) => ({
    ...thread,
    messages: thread.messages.map((message) => ({ ...message })),
  }));
  const found = markers(doc);
  const seen = new Set<string>();

  for (const marker of found) {
    let thread = marker.parsed.id
      ? threads.find((candidate) => candidate.id === marker.parsed.id)
      : threads.find(
          (candidate) =>
            candidate.id.startsWith("legacy-") &&
            candidate.messages[0] !== undefined &&
            sanitized(candidate.messages[0].body) === marker.parsed.text,
        );
    if (!thread) {
      const block = precedingBlock(blocks, marker.from);
      const from = block?.from ?? 0;
      const to = block?.to ?? 0;
      thread = {
        id: marker.parsed.id ?? `legacy-${marker.line}`,
        anchor: makeAnchor(doc, from, to, block?.sectionId ?? ""),
        status: marker.parsed.state === "resolved" ? "resolved" : "open",
        tags: [],
        createdAt: marker.parsed.createdAt,
        updatedAt: marker.parsed.createdAt,
        messages: [
          {
            id: uuid7(),
            author: { kind: "human", name: marker.parsed.author },
            at: marker.parsed.createdAt,
            body: marker.parsed.text,
            kind: "comment",
          },
        ],
      };
      threads.push(thread);
    } else {
      if (marker.parsed.state === "resolved") {
        thread.status = "resolved";
      } else if (thread.status === "resolved") {
        thread.status = "open";
      }
      const first = thread.messages[0];
      const body = first?.body ?? "";
      if (first && sanitized(body) !== marker.parsed.text) {
        first.body = marker.parsed.text;
      }
    }
    seen.add(thread.id);
  }

  const markerless = threads
    .filter((thread) => !seen.has(thread.id))
    .map((thread) => thread.id);
  const resolutions = new Map<string, Resolution>();
  for (const thread of threads) {
    resolutions.set(thread.id, resolveAnchor(thread.anchor, doc, sections));
  }
  return {
    file: { ...source, threads },
    resolutions,
    markerless,
  };
}
