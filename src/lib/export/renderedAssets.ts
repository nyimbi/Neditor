import { renderMath } from "../math/render.js";
import type { DocumentBlock } from "../../types.js";

export interface MathSource {
  tex: string;
  display: boolean;
}

/** MathML keyed by hash; the Rust exporter looks up the same hashes. */
export type RenderedAssets = Record<string, string>;

/**
 * FNV-1a over `D:` or `I:` plus the TeX. The Rust side computes the same
 * hash from a `data-katex` element.
 */
export function mathHash(source: MathSource): string {
  let hash = 0x811c9dc5;
  const input = `${source.display ? "D:" : "I:"}${source.tex}`;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Inline and block math from a compiled document AST. */
export function collectMathSources(blocks: DocumentBlock[]): MathSource[] {
  const sources: MathSource[] = [];
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      for (const inline of block.inlines) {
        if (inline.kind === "math") sources.push({ tex: inline.tex, display: inline.display });
      }
    } else if (block.kind === "equation") {
      sources.push({ tex: block.text.trim(), display: true });
    }
  }
  return sources;
}

/**
 * Render each math source to MathML. Only the `<math>...</math>` substring is
 * kept; TeX that fails to render is omitted.
 */
export function buildRenderedAssets(
  math: MathSource[],
  macros: Record<string, string>,
): RenderedAssets {
  const assets: RenderedAssets = {};
  for (const source of math) {
    const result = renderMath(source.tex, source.display, macros, "mathml");
    if (!("html" in result)) continue;
    const match = /<math[\s\S]*<\/math>/.exec(result.html);
    if (match) assets[mathHash(source)] = match[0];
  }
  return assets;
}
