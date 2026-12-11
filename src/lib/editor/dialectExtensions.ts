import { GFM, type InlineContext, type MarkdownExtension } from "@lezer/markdown";

export type EditorDialect = "commonmark" | "gfm" | "neditor";

const WIKI_LINK: MarkdownExtension = {
  defineNodes: [{ name: "WikiLink" }],
  parseInline: [
    {
      name: "WikiLink",
      before: "Link",
      parse(cx: InlineContext, next: number, pos: number): number {
        // "[["
        if (next !== 91 || cx.char(pos + 1) !== 91) return -1;
        const close = cx.slice(pos + 2, cx.end).indexOf("]]");
        if (close < 0) return -1;
        return cx.addElement(cx.elt("WikiLink", pos, pos + close + 4));
      },
    },
  ],
};

const INLINE_MATH: MarkdownExtension = {
  defineNodes: [{ name: "InlineMath" }],
  parseInline: [
    {
      name: "InlineMath",
      parse(cx: InlineContext, next: number, pos: number): number {
        // "$"
        if (next !== 36) return -1;
        const close = cx.slice(pos + 1, cx.end).indexOf("$");
        if (close < 0) return -1;
        return cx.addElement(cx.elt("InlineMath", pos, pos + close + 2));
      },
    },
  ],
};

/** Lezer Markdown extensions matching the document dialect. */
export function markdownExtensionsFor(dialect: EditorDialect): MarkdownExtension[] {
  if (dialect === "commonmark") return [];
  if (dialect === "gfm") return [GFM];
  return [GFM, INLINE_MATH, WIKI_LINK];
}
