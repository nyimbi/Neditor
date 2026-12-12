export interface AnnotationInput {
  text?: string;
  annotationText?: string;
  comment?: string;
  annotationComment?: string;
  page?: number | string;
  annotationPageLabel?: string;
}

export interface AnnotationMeta {
  /** The annotated source, as written in front matter. */
  source: string;
  /** The annotated document's path. */
  path: string;
  importedAt: string;
}

function parseAnnotations(input: string): AnnotationInput[] {
  const trimmed = input.trim();
  if (trimmed.startsWith("[")) {
    try {
      const value = JSON.parse(trimmed);
      if (Array.isArray(value)) return value as AnnotationInput[];
    } catch {
      // Fall through to the Markdown form.
    }
  }
  const out: AnnotationInput[] = [];
  let current: { lines: string[]; page?: string } | null = null;
  const flush = () => {
    if (!current) return;
    out.push({
      annotationText: current.lines.join(" ").trim(),
      annotationPageLabel: current.page,
    });
    current = null;
  };
  for (const line of trimmed.split("\n")) {
    const quote = line.trim().match(/^>\s?(.*)$/);
    if (quote) {
      current ??= { lines: [] };
      current.lines.push(quote[1]);
      continue;
    }
    const page = line.trim().match(/^\(p\.\s*([^)]+)\)$/i);
    if (page && current) {
      current.page = page[1].trim();
      flush();
      continue;
    }
    if (line.trim() !== "") flush();
  }
  flush();
  return out;
}

/** `sources/<slug>.annotations.md`. */
export function annotationNotePath(slug: string): string {
  return `sources/${slug}.annotations.md`;
}

/**
 * One note per annotated source: front matter plus a `## p. N` section per
 * page, so every chunk carries its page.
 */
export function annotationsToNote(input: string, meta: AnnotationMeta): string {
  const pages = new Map<string, string[]>();
  for (const annotation of parseAnnotations(input)) {
    const page = String(annotation.page ?? annotation.annotationPageLabel ?? "1").trim() || "1";
    const text = (annotation.text ?? annotation.annotationText ?? "").trim();
    const comment = (annotation.comment ?? annotation.annotationComment ?? "").trim();
    const block = [text, comment ? `**Comment:** ${comment}` : ""].filter(Boolean).join("\n\n");
    if (!block) continue;
    pages.set(page, [...(pages.get(page) ?? []), block]);
  }
  const front = [
    "---",
    `source: ${meta.source}`,
    `path: ${meta.path}`,
    `importedAt: ${meta.importedAt}`,
    "---",
    "",
  ].join("\n");
  const body = [...pages.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]))
    .map(([page, blocks]) => `## p. ${page}\n\n${blocks.join("\n\n")}`)
    .join("\n\n");
  return `${front}\n${body}\n`;
}
