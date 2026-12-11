import { computed, nextTick, ref, type ComputedRef, type Ref } from "vue";
import { mathMacrosFromMetadata, renderPreviewMath, type MathDiagnostic } from "./render.js";

/** Renders preview math and collects its warnings, for the App mount. */
export function usePreviewMath(
  previewPane: Ref<HTMLElement | null>,
  active: ComputedRef<{ compile?: { metadata?: unknown } } | null>,
) {
  const mathMacros = computed(() => mathMacrosFromMetadata(active.value?.compile?.metadata));
  const mathDiagnostics = ref<MathDiagnostic[]>([]);
  async function renderKatex(): Promise<void> {
    await nextTick();
    const container = previewPane.value?.querySelector<HTMLElement>(".preview-document");
    if (!container) return;
    mathDiagnostics.value = renderPreviewMath(container, mathMacros.value);
  }
  return { mathDiagnostics, renderKatex };
}
