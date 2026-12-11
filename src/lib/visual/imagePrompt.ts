export interface BrandPalette {
  primary?: string;
  accent?: string;
}

/** Remove Markdown syntax, keeping the words. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, "$1")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\[[^\]]*\]:\s*\S+/g, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A raster image prompt: the first 600 characters of the selection without
 * Markdown, a no-text instruction, and the brand palette when set.
 */
export function composeImagePrompt(selection: string, brand?: BrandPalette): string {
  const clean = stripMarkdown(selection).slice(0, 600).trim();
  const parts = [clean, "Illustration, no text, no lettering."];
  const palette = [brand?.primary, brand?.accent].filter(
    (value): value is string => Boolean(value && value.trim()),
  );
  if (palette.length > 0) parts.push(`Palette: ${palette.join(", ")}`);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

const LABEL_WORDS = [
  "diagram",
  "flowchart",
  "chart",
  "graph",
  "table",
  "org chart",
  "timeline",
  "labelled",
  "labeled",
];

/**
 * True when the request needs text labels, so the UI offers the diagram path
 * and not raster generation.
 */
export function needsLabels(request: string): boolean {
  const lower = request.toLowerCase();
  if (LABEL_WORDS.some((word) => lower.includes(word))) return true;
  return /"[^"]+"|'[^']+'|“[^”]+”/.test(request);
}
