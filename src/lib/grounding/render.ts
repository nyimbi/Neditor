import type { CapturedCite } from "./capture.js";
import type { Source } from "./sources.js";

export interface RenderedCitations {
  text: string;
  footnoteDefs: string;
}

/** Lowercase, drop everything but letters, numbers, spaces and hyphens. */
export function slugifyHeading(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** Relative path from the directory of `from` to `to` (both workspace paths). */
export function relativePath(from: string, to: string): string {
  const fromParts = from.split("/").slice(0, -1);
  const toParts = to.split("/");
  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common += 1;
  }
  const up = fromParts.length - common;
  return [...Array<string>(up).fill(".."), ...toParts.slice(common)].join("/");
}

function targetFor(source: Source, currentPath: string): string | null {
  if (source.locator.url) return source.locator.url;
  if (!source.locator.path) return null;
  const path = relativePath(currentPath, source.locator.path);
  const slug = slugifyHeading(source.locator.headingPath ?? "");
  return slug ? `${path}#${slug}` : path;
}

function definitionHasTarget(definition: string, target: string): boolean {
  return definition.includes(`](${target})`);
}

/**
 * Render citations into the response text.
 *
 * A source with a bib key becomes `[@key]`. Anything else becomes a footnote
 * `[^ne-S1]` whose definition links the title to the path relative to the
 * current document plus the heading slug, or to the source URL. An existing
 * label with a different target gets `-2`, then `-3`; the same target is
 * reused. The model never writes a key or target.
 */
export function renderCitations(
  doc: string,
  text: string,
  cites: CapturedCite[],
  sources: Source[],
  currentPath: string,
): RenderedCitations {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const existing = new Map<string, string>();
  for (const match of doc.matchAll(/^\[\^([^\]]+)\]:\s*(.*)$/gm)) {
    existing.set(match[1], match[2].trim());
  }
  const generated = new Map<string, string>();
  const bySentence = new Map<number, string[]>();

  for (const cite of cites) {
    const source = byId.get(cite.sourceId);
    if (!source) continue;
    let marker: string;
    if (source.bibKey) {
      marker = `[@${source.bibKey}]`;
    } else {
      const target = targetFor(source, currentPath);
      if (!target) continue;
      const base = `ne-${cite.sourceId}`;
      let label = base;
      let suffix = 2;
      for (;;) {
        const known = existing.get(label) ?? generated.get(label);
        if (!known) break;
        if (definitionHasTarget(known, target)) break;
        label = `${base}-${suffix}`;
        suffix += 1;
      }
      marker = `[^${label}]`;
      if (!existing.has(label) && !generated.has(label)) {
        generated.set(label, `[^${label}]: [${source.title}](${target})`);
      }
    }
    const markers = bySentence.get(cite.sentence.to) ?? [];
    markers.push(marker);
    bySentence.set(cite.sentence.to, markers);
  }

  let out = text;
  for (const at of [...bySentence.keys()].sort((a, b) => b - a)) {
    const markers = (bySentence.get(at) ?? []).reverse().join("");
    out = out.slice(0, at) + markers + out.slice(at);
  }
  return { text: out, footnoteDefs: [...generated.values()].join("\n") };
}
