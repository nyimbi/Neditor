import type { Page } from "@playwright/test";
import type { StreamEvent } from "../../src/lib/ipc/ai.js";

/**
 * Wrap the Tauri invoke mock so `ai_generate` streams the given events into
 * the caller's channel with a delay between them, and `ai_cancel` stops the
 * stream (the generate promise then rejects with `ai.cancelled`, like the
 * real gateway). Install after the base Tauri mock.
 */
export async function installAiMock(
  page: Page,
  events: StreamEvent[],
  delayMs = 10,
): Promise<void> {
  await page.addInitScript(
    (config: { events: StreamEvent[]; delayMs: number }) => {
      const internals = (
        window as unknown as {
          __TAURI_INTERNALS__: {
            invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
          };
        }
      ).__TAURI_INTERNALS__;
      if (!internals) return;
      const original = internals.invoke.bind(internals);
      let cancelled = false;
      internals.invoke = async (cmd: string, args: Record<string, unknown> = {}) => {
        if (cmd === "ai_cancel") {
          cancelled = true;
          return null;
        }
        if (cmd === "ai_generate") {
          cancelled = false;
          const channel = args.onEvent as
            | { onmessage?: (event: StreamEvent) => void }
            | undefined;
          for (const event of config.events) {
            if (cancelled) {
              throw {
                code: "ai.cancelled",
                message: "The run was cancelled.",
                retriable: false,
              };
            }
            if (config.delayMs > 0) {
              await new Promise((resolve) => setTimeout(resolve, config.delayMs));
            }
            if (cancelled) {
              throw {
                code: "ai.cancelled",
                message: "The run was cancelled.",
                retriable: false,
              };
            }
            channel?.onmessage?.(event);
          }
          return null;
        }
        return original(cmd, args);
      };
    },
    { events, delayMs },
  );
}
