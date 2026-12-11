import katex from "katex";

export interface MathHtml {
  html: string;
}

export interface MathRenderError {
  error: string;
}

export type MathResult = MathHtml | MathRenderError;

/**
 * The one KaTeX entry point. `macros` is copied because KaTeX mutates it;
 * `trust: false` refuses \href and friends, and `maxExpand` bounds recursive
 * macros.
 */
export function renderMath(
  tex: string,
  display: boolean,
  macros: Record<string, string>,
  output: "htmlAndMathml" | "mathml",
): MathResult {
  try {
    const html = katex.renderToString(tex, {
      displayMode: display,
      output,
      macros: { ...macros },
      trust: false,
      maxExpand: 1000,
      throwOnError: true,
      strict: "ignore",
    });
    return { html };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** Macros from front matter `math.macros`, a map of `\name` to expansion. */
export function mathMacrosFromMetadata(metadata: unknown): Record<string, string> {
  const macros = (metadata as { math?: { macros?: unknown } } | undefined)?.math?.macros;
  if (!macros || typeof macros !== "object") return {};
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(macros as Record<string, unknown>)) {
    if (typeof value === "string") out[name] = value;
  }
  return out;
}

/**
 * Render every `[data-katex]` element in the preview. On a KaTeX error the
 * TeX stays visible, the element gets `math-error`, and `onError` receives
 * its `data-source-line` and the message.
 */
export function renderPreviewMath(
  container: HTMLElement,
  macros: Record<string, string>,
  onError: (line: number, message: string) => void,
): void {
  for (const el of container.querySelectorAll<HTMLElement>("[data-katex]")) {
    const tex = el.dataset.katex ?? "";
    if (!tex) continue;
    const display = el.hasAttribute("data-katex-display");
    const result = renderMath(tex, display, macros, "htmlAndMathml");
    if ("html" in result) {
      el.innerHTML = result.html;
    } else {
      el.classList.add("math-error");
      el.title = result.error;
      const line = Number(el.dataset.sourceLine ?? 0);
      onError(line, result.error);
    }
  }
}
