import type { AiIntent, Warning } from "./runTypes.js";

export interface ValidateOutputInput {
  original: string;
  output: string;
  bundleText: string;
  intent: AiIntent;
  stop: "end" | "maxTokens";
}

const LENGTH_GUARDS: Partial<Record<AiIntent, { lower: number; upper: number }>> = {
  rewrite: { lower: 0.7, upper: 1.4 },
  tighten: { lower: 0.3, upper: 0.9 },
  expand: { lower: 1.2, upper: 3.0 },
  tone: { lower: 0.7, upper: 1.4 },
  summarize: { lower: 0.05, upper: 0.5 },
  augment: { lower: 0.9, upper: 2.0 },
};

const LONG_PART_LIMIT = 32;

function stripOuterFence(output: string, original: string): string {
  if (original.trimStart().startsWith("```")) return output;
  const lines = output.split("\n");
  const isFenceLine = (line: string) => /^\s*```/.test(line);
  let first = 0;
  while (first < lines.length && lines[first].trim() === "") first += 1;
  let last = lines.length - 1;
  while (last > first && lines[last].trim() === "") last -= 1;
  if (last <= first) return output;
  if (!isFenceLine(lines[first]) || lines[last].trim() !== "```") return output;
  return lines.slice(first + 1, last).join("\n");
}

function applyOuterNewlines(text: string, original: string): string {
  if (original.trim() === "") return text;
  const leading = original.match(/^\n*/)?.[0].length ?? 0;
  const trailing = original.match(/\n*$/)?.[0].length ?? 0;
  const core = text.replace(/^\n+/, "").replace(/\n+$/, "");
  if (core === "") return "\n".repeat(leading + trailing);
  return "\n".repeat(leading) + core + "\n".repeat(trailing);
}

function inlineCode(source: string): string {
  let longestRun = 0;
  let run = 0;
  for (const ch of source) {
    run = ch === "`" ? run + 1 : 0;
    longestRun = Math.max(longestRun, run);
  }
  const fence = "`".repeat(longestRun + 1);
  return source.includes("`") ? `${fence} ${source} ${fence}` : `${fence}${source}${fence}`;
}

function extractCitations(text: string): string[] {
  const keys: string[] = [];
  for (const match of text.matchAll(/\[[^\]]*\]/g)) {
    for (const key of match[0].matchAll(/@([A-Za-z0-9_][\w:.-]*)/g)) {
      keys.push(key[1]);
    }
  }
  return keys;
}

function extractFootnotes(text: string): string[] {
  return Array.from(text.matchAll(/\[\^([^\]]+)\]/g), (match) => match[1]);
}

function stripAngle(url: string): string {
  return url.startsWith("<") && url.endsWith(">") ? url.slice(1, -1) : url;
}

function referenceDefinitions(text: string): Map<string, string> {
  const definitions = new Map<string, string>();
  for (const match of text.matchAll(/^\[([^\]]+)\]:\s*(\S+)/gm)) {
    definitions.set(match[1].trim().toLowerCase(), stripAngle(match[2]));
  }
  return definitions;
}

function extractUrls(text: string): string[] {
  const urls: string[] = [];
  for (const match of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    urls.push(stripAngle(match[1]));
  }
  for (const url of referenceDefinitions(text).values()) urls.push(url);
  for (const match of text.matchAll(/<((?:https?|mailto):[^>\s]+)>/gi)) {
    urls.push(match[1]);
  }
  for (const match of text.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) urls.push(match[1]);
  for (const match of text.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/gi)) urls.push(match[1]);
  return urls;
}

function extractDirectives(text: string): string[] {
  return Array.from(text.matchAll(/\{\{[^}]+\}\}/g), (match) => match[0]);
}

function extractNumbers(text: string): string[] {
  return Array.from(text.matchAll(/-?\d[\d,]*(?:\.\d+)?/g), (match) => match[0]);
}

function countOccurrences(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

function missingValues(originalValues: string[], outputValues: string[], normalize: (value: string) => string = (value) => value): string[] {
  const outputCounts = countOccurrences(outputValues.map(normalize));
  const missing: string[] = [];
  const reported = new Set<string>();
  for (const value of originalValues) {
    const key = normalize(value);
    const available = outputCounts.get(key) ?? 0;
    if (available > 0) {
      outputCounts.set(key, available - 1);
    } else if (!reported.has(key)) {
      reported.add(key);
      missing.push(value);
    }
  }
  return missing;
}

interface WordSegmenter {
  segment(text: string): Iterable<{ segment: string; isWordLike?: boolean }>;
}

function countWords(text: string): number {
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (locale: string | undefined, options: { granularity: string }) => WordSegmenter;
    }
  ).Segmenter;
  if (SegmenterCtor) {
    const segmenter = new SegmenterCtor(undefined, { granularity: "word" });
    let count = 0;
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike) count += 1;
    }
    return count;
  }
  return text.split(/\s+/).filter(Boolean).length;
}

function hasLongQueryOrFragment(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.search.length > LONG_PART_LIMIT || parsed.hash.length > LONG_PART_LIMIT;
  } catch {
    const queryIndex = url.indexOf("?");
    const hashIndex = url.indexOf("#");
    const queryLength = queryIndex >= 0 ? url.length - queryIndex : 0;
    const hashLength = hashIndex >= 0 ? url.length - hashIndex : 0;
    return queryLength > LONG_PART_LIMIT || hashLength > LONG_PART_LIMIT;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

const INLINE_IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/;
const INLINE_LINK = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/;
const REFERENCE_LINK = /^(!?)\[([^\]]+)\]\[([^\]]*)\]/;
const AUTOLINK = /^<((?:https?|mailto):[^>\s]+)>/i;
const RAW_IMAGE = /^<img\b[^>]*>/i;
const RAW_LINK = /^<a\b[^>]*>([\s\S]*?)<\/a>/i;

function attribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`, "i"));
  return match ? match[1] : null;
}

function neutraliseNewLinks(
  text: string,
  bundleText: string,
  warnings: Warning[],
): string {
  const definitions = referenceDefinitions(text);
  const blockedDefinitionIds = new Set<string>();
  let result = "";
  let index = 0;
  const decide = (source: string, url: string, isImage: boolean, definitionId?: string): string => {
    const isNew = !bundleText.includes(url);
    if (!isNew) return source;
    if (isImage || hasLongQueryOrFragment(url)) {
      if (definitionId) blockedDefinitionIds.add(definitionId);
      warnings.push({
        code: "newUrl",
        detail: "Blocked a new link or image the model added",
        blocked: true,
      });
      return inlineCode(source);
    }
    warnings.push({ code: "newUrl", detail: `New link added: ${hostOf(url)}`, blocked: false });
    return source;
  };
  while (index < text.length) {
    const rest = text.slice(index);
    if (rest.startsWith("<!--")) {
      const close = rest.indexOf("-->");
      const end = close < 0 ? rest.length : close + 3;
      result += rest.slice(0, end);
      index += end;
      continue;
    }
    if (rest.startsWith("`")) {
      const tickRun = /^`+/.exec(rest)?.[0] ?? "`";
      const closeAt = rest.indexOf(tickRun, tickRun.length);
      const end = closeAt < 0 ? rest.length : closeAt + tickRun.length;
      result += rest.slice(0, end);
      index += end;
      continue;
    }
    let matched: string | null = null;
    let imageMatch: RegExpExecArray | null;
    if ((imageMatch = INLINE_IMAGE.exec(rest))) {
      matched = imageMatch[0];
      result += decide(matched, stripAngle(imageMatch[2]), true);
    } else if ((imageMatch = INLINE_LINK.exec(rest))) {
      matched = imageMatch[0];
      result += decide(matched, stripAngle(imageMatch[2]), false);
    } else {
      const reference = REFERENCE_LINK.exec(rest);
      const rawImage = RAW_IMAGE.exec(rest);
      const rawLink = RAW_LINK.exec(rest);
      const autolink = AUTOLINK.exec(rest);
      if (reference && (!rawLink || reference[0].length <= rawLink[0].length)) {
        matched = reference[0];
        const isImage = reference[1] === "!";
        const rawId = reference[3] || reference[2];
        const definitionId = rawId.trim().toLowerCase();
        const url = definitions.get(definitionId);
        result += url
          ? decide(matched, url, isImage, definitionId)
          : matched;
      } else if (rawImage) {
        matched = rawImage[0];
        const src = attribute(matched, "src");
        result += src ? decide(matched, src, true) : matched;
      } else if (rawLink) {
        matched = rawLink[0];
        const openTag = matched.slice(0, matched.indexOf(">") + 1);
        const href = attribute(openTag, "href");
        result += href ? decide(matched, href, false) : matched;
      } else if (autolink) {
        matched = autolink[0];
        result += decide(matched, autolink[1], false);
      }
    }
    if (matched) {
      index += matched.length;
      continue;
    }
    result += text[index];
    index += 1;
  }
  let output = result;
  for (const id of blockedDefinitionIds) {
    output = output.replace(
      new RegExp(`^\\[${escapeRegExp(id)}\\]:\\s*\\S+.*$`, "m"),
      (definition) => inlineCode(definition),
    );
  }
  return output;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The front matter status, if the text starts with front matter. */
function frontMatterStatus(text: string): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  for (const line of match[1].split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("status:")) {
      return trimmed.slice("status:".length).trim().replace(/^["']|["']$/g, "").toLowerCase();
    }
  }
  return null;
}

/**
 * True when the output sets an approval status the original did not have.
 * Approval is a human action and is never taken from model output.
 */
export function hasApprovalChange(original: string, output: string): boolean {
  const before = frontMatterStatus(original);
  const after = frontMatterStatus(output);
  if (after !== "approved" && after !== "signed") return false;
  return before !== after;
}

export function validateOutput(input: {
  original: string;
  output: string;
  bundleText: string;
  intent: AiIntent;
  stop: "end" | "maxTokens";
}): { text: string; warnings: Warning[] } {
  const warnings: Warning[] = [];
  let text = stripOuterFence(input.output, input.original);

  for (const key of missingValues(extractCitations(input.original), extractCitations(text))) {
    warnings.push({ code: "lostCitation", detail: `Citation removed: @${key}`, blocked: false });
  }
  for (const id of missingValues(extractFootnotes(input.original), extractFootnotes(text))) {
    warnings.push({ code: "lostFootnote", detail: `Footnote removed: ${id}`, blocked: false });
  }
  for (const url of missingValues(extractUrls(input.original), extractUrls(text))) {
    warnings.push({ code: "lostLink", detail: `Link removed: ${url}`, blocked: false });
  }
  for (const directive of missingValues(extractDirectives(input.original), extractDirectives(text))) {
    warnings.push({ code: "lostDirective", detail: `Directive removed: ${directive}`, blocked: false });
  }
  for (const number of missingValues(
    extractNumbers(input.original),
    extractNumbers(text),
    (value) => value.replace(/,/g, ""),
  )) {
    warnings.push({ code: "lostNumber", detail: `Number removed: ${number}`, blocked: false });
  }

  if (hasApprovalChange(input.original, text)) {
    warnings.push({
      code: "approval",
      detail: "AI output cannot set document approval.",
      blocked: true,
    });
  }

  const linkWarnings: Warning[] = [];
  text = neutraliseNewLinks(text, input.bundleText, linkWarnings);
  warnings.push(...linkWarnings);

  const fenceLines = text.split("\n").filter((line) => /^\s*```/.test(line)).length;
  if (fenceLines % 2 === 1) {
    warnings.push({ code: "unbalancedFence", detail: "Unclosed code block", blocked: false });
  }

  const guard = LENGTH_GUARDS[input.intent];
  if (guard) {
    const originalWords = countWords(input.original);
    if (originalWords > 0) {
      const ratio = countWords(text) / originalWords;
      if (ratio < guard.lower || ratio > guard.upper) {
        warnings.push({
          code: "length",
          detail: `Length is ${ratio.toFixed(2)}x the original`,
          blocked: false,
        });
      }
    }
  }

  if (input.stop === "maxTokens") {
    warnings.push({ code: "truncated", detail: "Output was cut off", blocked: false });
  }

  return { text: applyOuterNewlines(text, input.original), warnings };
}
