/** A citation reported by a provider's API while streaming. */
export interface CitationEvent {
  sourceId: string;
  citedText?: string | null;
  /** Offset in the response text where the event arrived, when known. */
  position?: number;
}

export interface SentenceRange {
  from: number;
  to: number;
}

export interface CapturedCite {
  sourceId: string;
  sentence: SentenceRange;
  citedText: string | null;
}

export interface CaptureResult {
  /** The response text with `[[S<n>]]` tags outside code removed. */
  clean: string;
  cites: CapturedCite[];
}

const TAG = /\[\[S(\d+)\]\]/g;

interface RawTag {
  index: number;
  length: number;
  sourceId: string;
}

/** Tags outside fenced and inline code, in document order. */
function findTags(text: string): RawTag[] {
  const tags: RawTag[] = [];
  let offset = 0;
  let inFence = false;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      offset += line.length + 1;
      continue;
    }
    if (!inFence) {
      for (const match of line.matchAll(TAG)) {
        const index = match.index ?? 0;
        const backticks = (line.slice(0, index).match(/`/g) ?? []).length;
        if (backticks % 2 === 1) continue;
        tags.push({ index: offset + index, length: match[0].length, sourceId: `S${match[1]}` });
      }
    }
    offset += line.length + 1;
  }
  return tags;
}

interface Segmenter {
  segment(text: string): Iterable<{ segment: string; index: number }>;
}

export function sentenceRanges(text: string): SentenceRange[] {
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale: string | undefined,
        options: { granularity: string },
      ) => Segmenter;
    }
  ).Segmenter;
  if (SegmenterCtor) {
    const segmenter = new SegmenterCtor(undefined, { granularity: "sentence" });
    return Array.from(segmenter.segment(text), (part) => ({
      from: part.index,
      to: part.index + part.segment.length,
    }));
  }
  const ranges: SentenceRange[] = [];
  const pattern = /[^.!?]+[.!?]*\s*/g;
  for (const match of text.matchAll(pattern)) {
    const from = match.index ?? 0;
    ranges.push({ from, to: from + match[0].length });
  }
  return ranges;
}

function sentenceAt(
  sentences: SentenceRange[],
  position: number,
  inclusive: boolean,
): SentenceRange {
  for (const sentence of sentences) {
    const hit = inclusive
      ? sentence.to >= position
      : sentence.from <= position && position < sentence.to;
    if (hit) return sentence;
  }
  return sentences[sentences.length - 1] ?? { from: 0, to: 0 };
}

/**
 * Strip `[[S<n>]]` tags outside code and attach each to the sentence it
 * follows, then attach API citation events to the sentence at their position.
 */
export function captureCitations(text: string, events: CitationEvent[] = []): CaptureResult {
  const tags = findTags(text);
  let clean = "";
  let cursor = 0;
  const placed: { index: number; sourceId: string }[] = [];
  for (const tag of tags) {
    let start = tag.index;
    const end = tag.index + tag.length;
    const before = text[start - 1];
    const after = text[end];
    if (before === " " && (after === undefined || /[\s.,;:!?)\]}]/.test(after))) {
      start -= 1;
    }
    clean += text.slice(cursor, start);
    placed.push({ index: clean.length, sourceId: tag.sourceId });
    cursor = end;
  }
  clean += text.slice(cursor);

  const sentences = sentenceRanges(clean);
  const cites: CapturedCite[] = placed.map((tag) => ({
    sourceId: tag.sourceId,
    sentence: sentenceAt(sentences, tag.index, true),
    citedText: null,
  }));
  for (const event of events) {
    const position =
      event.position ?? (event.citedText ? clean.indexOf(event.citedText) : -1);
    cites.push({
      sourceId: event.sourceId,
      sentence: sentenceAt(sentences, position >= 0 ? position : clean.length, false),
      citedText: event.citedText ?? null,
    });
  }
  return { clean, cites };
}
