import { onBeforeUnmount, ref, watch, type Ref } from "vue";
import type { EditorView } from "@codemirror/view";
import { buildScrollMap, lineForTop, topForLine, type Anchor } from "../lib/preview/scrollMap.js";

/** Which pane the user is driving; only the driver moves the follower. */
type Driver = "editor" | "preview";

export interface ScrollSyncOptions {
  editorView: () => EditorView | null;
  previewScroll: () => HTMLElement | null;
  previewContent: () => HTMLElement | null;
  enabled: Ref<boolean>;
  /** Changes whenever the preview HTML does. */
  previewRevision: Ref<unknown>;
}

/**
 * Two-way scroll synchronisation through the line map.
 *
 * Anchors are `[data-source-line][data-source-file="0"]` elements; the map is
 * rebuilt on preview updates and on content resizes. The pane that last
 * received wheel, pointerdown, touchstart or keydown drives; the other
 * follows, coalesced into one animation frame.
 */
export function useScrollSync(options: ScrollSyncOptions) {
  const anchors = ref<Anchor[]>([]);
  let driver: Driver = "editor";
  let frame: number | null = null;
  let resizeObserver: ResizeObserver | null = null;

  function rebuild(): void {
    const content = options.previewContent();
    const view = options.editorView();
    if (!content || !view) return;
    const raw: Anchor[] = [];
    // Positions relative to the scroll content, not to the offsetParent.
    const contentTop = content.getBoundingClientRect().top - content.scrollTop;
    for (const element of content.querySelectorAll<HTMLElement>(
      "[data-source-line][data-source-file='0']",
    )) {
      const line = Number(element.dataset.sourceLine);
      const top = element.getBoundingClientRect().top - contentTop;
      if (Number.isFinite(line) && Number.isFinite(top)) raw.push({ line, top });
    }
    anchors.value = buildScrollMap(raw, view.state.doc.lines, content.scrollHeight);
  }

  /** The editor's fractional top line. */
  function editorLine(): number {
    const view = options.editorView();
    if (!view) return 1;
    // `lineBlockAtHeight` is relative to the top of the document.
    // `documentTop` is in screen coordinates, and
    // `rect.top - documentTop` is the distance from the document top to the
    // viewport top (the plan's expression had the sign wrong).
    const height = view.scrollDOM.getBoundingClientRect().top - view.documentTop;
    const block = view.lineBlockAtHeight(height);
    const line = view.state.doc.lineAt(block.from);
    const offset = height - block.top;
    const fraction = block.height > 0 ? Math.min(1, Math.max(0, offset / block.height)) : 0;
    return line.number + fraction;
  }

  function syncFromEditor(): void {
    const view = options.editorView();
    const scroll = options.previewScroll();
    if (!view || !scroll) return;
    // At the driver's top or bottom, pin the follower to the same end.
    const editorMax = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
    if (view.scrollDOM.scrollTop <= 0) {
      scroll.scrollTop = 0;
      return;
    }
    if (view.scrollDOM.scrollTop >= editorMax - 1) {
      scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight;
      return;
    }
    scroll.scrollTop = topForLine(anchors.value, editorLine());
  }

  function syncFromPreview(): void {
    const view = options.editorView();
    const scroll = options.previewScroll();
    if (!view || !scroll) return;
    const previewMax = scroll.scrollHeight - scroll.clientHeight;
    if (scroll.scrollTop <= 0) {
      view.scrollDOM.scrollTop = 0;
      return;
    }
    if (scroll.scrollTop >= previewMax - 1) {
      view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
      return;
    }
    const line = lineForTop(anchors.value, scroll.scrollTop);
    const lineNumber = Math.min(view.state.doc.lines, Math.max(1, Math.floor(line)));
    view.scrollDOM.scrollTop = view.lineBlockAt(view.state.doc.line(lineNumber).from).top;
  }

  function schedule(): void {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (!options.enabled.value) return;
      if (driver === "editor") syncFromEditor();
      else syncFromPreview();
    });
  }

  function mark(driverName: Driver): void {
    driver = driverName;
  }

  const cleanups: Array<() => void> = [];
  function listen(element: HTMLElement | null, onScroll: () => void, driverName: Driver) {
    if (!element) return;
    const markDriver = () => mark(driverName);
    const events: Array<keyof HTMLElementEventMap> = ["wheel", "pointerdown", "touchstart", "keydown"];
    element.addEventListener("scroll", onScroll, { passive: true });
    for (const event of events) element.addEventListener(event, markDriver, { passive: true });
    cleanups.push(() => {
      element.removeEventListener("scroll", onScroll);
      for (const event of events) element.removeEventListener(event, markDriver);
    });
  }

  function attach(): void {
    while (cleanups.length) cleanups.pop()?.();
    listen(options.editorView()?.scrollDOM ?? null, schedule, "editor");
    listen(options.previewScroll(), schedule, "preview");
    const content = options.previewContent();
    if (content && typeof ResizeObserver !== "undefined") {
      resizeObserver?.disconnect();
      resizeObserver = new ResizeObserver(() => rebuild());
      resizeObserver.observe(content);
    }
    rebuild();
  }

  watch(options.previewRevision, () => attach());

  onBeforeUnmount(() => {
    while (cleanups.length) cleanups.pop()?.();
    resizeObserver?.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
  });

  return { anchors, rebuild };
}
