import { ref } from "vue";

export interface MermaidResult {
  svg?: string;
  error?: string;
}

const cache = new Map<string, MermaidResult>();
const initialized = ref(false);

/** Load Mermaid only when a document needs it. */
async function loadMermaid() {
  const module = await import("mermaid");
  const mermaid = module.default;
  if (!initialized.value) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      htmlLabels: false,
      suppressErrorRendering: true,
      deterministicIds: true,
      maxTextSize: 50_000,
      maxEdges: 500,
    });
    initialized.value = true;
  }
  return mermaid;
}

/** Render one diagram, cached by its hash. Errors carry the message. */
export async function renderMermaid(source: string, hash: string): Promise<MermaidResult> {
  const cached = cache.get(hash);
  if (cached) return cached;
  try {
    const mermaid = await loadMermaid();
    const id = `m${hash.slice(-12).replace(/[^a-zA-Z0-9]/g, "")}`;
    const { svg } = await mermaid.render(id, source);
    const result: MermaidResult = { svg };
    cache.set(hash, result);
    return result;
  } catch (error) {
    const result: MermaidResult = {
      error: error instanceof Error ? error.message : String(error),
    };
    // Errors are not cached: a fixed diagram should render next time.
    return result;
  }
}

/** Test hook. */
export function clearMermaidCache(): void {
  cache.clear();
}
