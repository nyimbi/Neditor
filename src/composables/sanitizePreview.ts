import DOMPurify from "dompurify";

const ALLOWED_URI_REGEXP =
  /^(?:(?:https?|mailto|tel|asset|blob):|data:image\/|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;

interface Purifier {
  sanitize: (html: string, config?: Record<string, unknown>) => string;
}

// DOMPurify binds to `window` when it loads. Under the happy-dom test setup the
// globals are installed after the module loads, so the default export can be
// the factory rather than a bound instance; bind lazily on first use.
const factory = DOMPurify as unknown as Purifier & ((win: Window) => Purifier);
let purifier: Purifier | null = null;

function getPurifier(): Purifier {
  if (purifier) return purifier;
  purifier = typeof factory.sanitize === "function" ? factory : factory(window);
  return purifier;
}

/**
 * Sanitise compiled preview HTML before it reaches `v-html`.
 *
 * The compiled HTML includes raw document HTML, so it is untrusted. `data-*`
 * attributes stay because source mapping needs `data-source-line`.
 */
export function sanitizePreview(html: string): string {
  return getPurifier().sanitize(html, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
    FORBID_TAGS: [
      "script",
      "iframe",
      "frame",
      "object",
      "embed",
      "form",
      "meta",
      "base",
      "link",
    ],
    ALLOWED_URI_REGEXP,
  });
}
