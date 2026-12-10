/** Token estimate: ceil(utf8 bytes / 3). Overestimates English and is safe for CJK. */
export function estimateTokens(text: string): number {
  return Math.ceil(new TextEncoder().encode(text).length / 3);
}

interface SentenceSegmenter {
  segment(text: string): Iterable<{ segment: string }>;
}

function sentenceSegments(text: string): string[] {
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale: string | undefined,
        options: { granularity: string },
      ) => SentenceSegmenter;
    }
  ).Segmenter;
  if (SegmenterCtor) {
    const segmenter = new SegmenterCtor(undefined, { granularity: "sentence" });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
}

function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      current.push(line);
      continue;
    }
    if (!inFence && line.trim() === "") {
      if (current.length > 0) {
        blocks.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length > 0) blocks.push(current.join("\n"));
  return blocks;
}

function truncateBlockBySentences(
  block: string,
  maxTokens: number,
  keep: "start" | "end",
): string {
  // A fenced block is kept whole or dropped whole, never split.
  if (block.includes("```")) return "";
  const sentences = sentenceSegments(block);
  if (keep === "start") {
    let result = "";
    for (const sentence of sentences) {
      const candidate = result + sentence;
      if (estimateTokens(candidate) > maxTokens) break;
      result = candidate;
    }
    return result.trimEnd();
  }
  let result = "";
  for (let index = sentences.length - 1; index >= 0; index -= 1) {
    const candidate = sentences[index] + result;
    if (estimateTokens(candidate) > maxTokens) break;
    result = candidate;
  }
  return result.trimStart();
}

/**
 * Truncate `text` to `maxTokens` estimated tokens, taking whole blocks from
 * the kept side while they fit. When the edge block alone does not fit it is
 * split on sentence boundaries; when one sentence alone does not fit the
 * result is empty. Fenced code blocks are never split.
 */
export function truncateToTokens(
  text: string,
  max: number,
  keep: "start" | "end",
): { text: string; truncated: boolean } {
  if (estimateTokens(text) <= max) return { text, truncated: false };
  const blocks = splitBlocks(text);
  if (blocks.length === 0) return { text: "", truncated: true };
  const separator = "\n\n";
  const selected: string[] = [];
  if (keep === "start") {
    for (const block of blocks) {
      const candidate = [...selected, block].join(separator);
      if (estimateTokens(candidate) > max) break;
      selected.push(block);
    }
    if (selected.length > 0) {
      return { text: selected.join(separator), truncated: true };
    }
    const partial = truncateBlockBySentences(blocks[0], max, keep);
    return { text: partial, truncated: true };
  }
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const candidate = [blocks[index], ...selected].join(separator);
    if (estimateTokens(candidate) > max) break;
    selected.unshift(blocks[index]);
  }
  if (selected.length > 0) {
    return { text: selected.join(separator), truncated: true };
  }
  const partial = truncateBlockBySentences(blocks[blocks.length - 1], max, keep);
  return { text: partial, truncated: true };
}
