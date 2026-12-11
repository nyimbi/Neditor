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

export interface MathDiagnostic {
  severity: "warning";
  message: string;
  related: string[];
  line: number;
  generatedLine: number;
}

/**
 * Render every `[data-katex]` element in the preview. On a KaTeX error the
 * TeX stays visible and the element gets `math-error`; one warning per error
 * is returned, at the element's `data-source-line`.
 */
export function renderPreviewMath(
  container: HTMLElement,
  macros: Record<string, string>,
): MathDiagnostic[] {
  const diagnostics: MathDiagnostic[] = [];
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
      diagnostics.push({
        severity: "warning",
        message: `Math error: ${result.error}`,
        related: [],
        line,
        generatedLine: line || 1,
      });
    }
  }
  return diagnostics;
}
