import type { Page } from "@playwright/test";

/**
 * Mock `ai_complete` for ghost text: sends the given suggestion on the event
 * channel after `delayMs`, and counts calls in `window.__GHOST_CALLS__`.
 * `ai_cancel` marks the in-flight request cancelled.
 */
export async function installGhostMock(
  page: Page,
  options: { text: string; delayMs?: number },
): Promise<void> {
  await page.addInitScript(
    (config: { text: string; delayMs: number }) => {
      const internals = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      if (!internals) return;
      const original = internals.invoke.bind(internals);
      const state = window as unknown as { __GHOST_CALLS__: number };
      state.__GHOST_CALLS__ = 0;
      let cancelled = false;
      internals.invoke = async (cmd: string, args: Record<string, unknown> = {}) => {
        if (cmd === "ai_cancel") {
          cancelled = true;
          return null;
        }
        if (cmd === "ai_complete") {
          cancelled = false;
          state.__GHOST_CALLS__ += 1;
          const channel = args.onEvent as
            | { onmessage?: (event: { type: string; [key: string]: unknown }) => void }
            | undefined;
          channel?.onmessage?.({ type: "started", model: "ghost-model" });
          await new Promise((resolve) => setTimeout(resolve, config.delayMs));
          if (cancelled) {
            throw { code: "ai.cancelled", message: "The run was cancelled.", retriable: false };
          }
          channel?.onmessage?.({ type: "text", delta: config.text });
          channel?.onmessage?.({ type: "done", stop: "end" });
          return null;
        }
        return original(cmd, args);
      };
    },
    { text: options.text, delayMs: options.delayMs ?? 10 },
  );
}
