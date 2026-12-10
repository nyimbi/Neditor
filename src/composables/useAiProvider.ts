import { invoke } from "@tauri-apps/api/core";
import { providerProfileById } from "../lib/aiProviderPackages";
import { uuid7 } from "../lib/ids";
import { toIpcError } from "../lib/ipc/error";
import type { GenerateRequest, ProviderKind, Role, StopKind, StreamEvent } from "../lib/ipc/ai";
import { useDocumentsStore } from "../stores/documents";
import { aiStream } from "./useAiStream";

export interface GenerateTextInput {
  system: string;
  prompt: string;
  maxOutputTokens: number;
  /** Override the saved provider defaults, for callers with their own settings. */
  profileId?: string;
  endpoint?: string | null;
  model?: string;
  /** Aborting this cancels the in-flight gateway run and fails the next call. */
  signal?: AbortSignal;
  /** Named model role for request-shaping rules in the gateway. */
  role?: Role | null;
}

export interface GenerateTextResult {
  text: string;
  stop: StopKind;
}

/** The gateway provider behind each frontend provider profile. */
export function providerKindForProfile(profileId: string): ProviderKind | null {
  switch (profileId) {
    case "anthropic-compatible":
      return "anthropic";
    case "gemini-compatible":
      return "gemini";
    case "ollama-local":
      return "ollama";
    case "openai-compatible":
    case "local-http":
      return "openaiCompatible";
    default:
      return null;
  }
}

export function useAiProvider() {
  const store = useDocumentsStore();

  async function generateText(
    input: GenerateTextInput,
    onDelta?: (delta: string) => void,
  ): Promise<GenerateTextResult> {
    const defaults = store.aiProviderDefaults;
    const profileId = input.profileId ?? defaults.profileId;
    const endpoint = input.endpoint ?? defaults.endpoint;
    const model = input.model ?? defaults.model;
    const provider = providerKindForProfile(profileId);
    if (!provider) {
      throw toIpcError({ code: "ai.request", message: "Choose an AI provider in Settings.", retriable: false });
    }
    const request: GenerateRequest = {
      runId: uuid7(),
      provider,
      endpoint: endpoint || null,
      workspaceRoot: store.workspaceRoot || null,
      model: model || providerProfileById(profileId).model,
      system: input.system,
      user: [{ type: "text", text: input.prompt }],
      history: [],
      maxOutputTokens: input.maxOutputTokens,
      contextTokens: null,
      effort: "medium",
      temperature: null,
      raw: false,
      jsonSchema: null,
      tools: [],
      timeoutIdleSecs: Math.min(Math.max(defaults.aiTimeoutSeconds || 60, 10), 600),
      role: input.role ?? null,
    };
    let text = "";
    let startedAt = Date.now();
    const outcome: { stop: StopKind } = { stop: "end" };
    const collect = (event: StreamEvent) => {
      if (event.type === "text") {
        text += event.delta;
        onDelta?.(event.delta);
      } else if (event.type === "usage") {
        const elapsedSeconds = (Date.now() - startedAt) / 1000;
        if (event.outputTokens > 0 && elapsedSeconds > 0) {
          store.recordModelUsage(model, event.outputTokens / elapsedSeconds);
        }
      } else if (event.type === "done") {
        outcome.stop = event.stop;
      }
    };
    const start = async () => {
      text = "";
      startedAt = Date.now();
      outcome.stop = "end";
      if (input.signal?.aborted) throw toIpcError({ code: "ai.cancelled", message: "The run was cancelled.", retriable: false });
      const handle = aiStream(request, collect);
      const onAbort = () => void handle.cancel();
      input.signal?.addEventListener("abort", onAbort, { once: true });
      try {
        await handle.done;
      } finally {
        input.signal?.removeEventListener("abort", onAbort);
      }
    };
    try {
      await start();
    } catch (error) {
      const ipc = toIpcError(error);
      if (ipc.code !== "ai.remoteBlocked") throw ipc;
      const host = endpoint ? new URL(endpoint).host : "";
      const approved = await invoke<boolean>("ai_request_remote_consent", {
        workspaceRoot: store.workspaceRoot || null,
        host,
      });
      if (!approved) throw ipc;
      await start();
    }
    if (outcome.stop === "refusal") text = "";
    return { text, stop: outcome.stop };
  }

  return { generateText };
}
