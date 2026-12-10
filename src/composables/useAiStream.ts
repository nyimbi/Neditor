import { Channel, invoke } from "@tauri-apps/api/core";
import { toIpcError } from "../lib/ipc/error";
import type { GenerateRequest, StreamEvent } from "../lib/ipc/ai";

export interface AiStreamHandle {
  done: Promise<void>;
  cancel(): Promise<void>;
}

/** Start a provider run and forward each stream event to `onEvent`. */
export function aiStream(request: GenerateRequest, onEvent: (event: StreamEvent) => void): AiStreamHandle {
  const channel = new Channel<StreamEvent>();
  channel.onmessage = onEvent;
  const done = invoke<void>("ai_generate", { request, onEvent: channel }).catch((error) => {
    throw toIpcError(error);
  });
  return {
    done,
    async cancel() {
      await invoke("ai_cancel", { runId: request.runId });
    },
  };
}
