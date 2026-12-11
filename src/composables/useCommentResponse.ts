import { ref } from "vue";
import { buildContext } from "../lib/ai/context.js";
import { buildPrompt, makeNonce } from "../lib/ai/prompts.js";
import { parseResponse, respondContextInput, RESPOND_SCHEMA, RESPOND_SYSTEM_PROMPT } from "../lib/review/respond.js";
import { toIpcError } from "../lib/ipc/error.js";
import { uuid7 } from "../lib/ids.js";
import { useDocumentsStore } from "../stores/documents.js";
import { providerKindForProfile } from "./useAiProvider.js";
import { aiStream } from "./useAiStream.js";
import type { GenerateRequest } from "../lib/ipc/ai.js";
import type { Thread } from "../lib/review/threads.js";

export interface ResponseDraftState {
  reply: string;
  edit: { before: string; after: string } | null;
  unaddressed: string[];
  notice: string | null;
}

/** Ask the model to answer one review thread; nothing is applied here. */
export function useCommentResponse() {
  const store = useDocumentsStore();
  const busy = ref(false);
  const draft = ref<ResponseDraftState | null>(null);

  async function respond(
    thread: Thread,
    sectionText: string,
    target: { from: number; to: number },
  ): Promise<void> {
    busy.value = true;
    draft.value = null;
    try {
      const input = respondContextInput({
        docText: sectionText,
        sections: [],
        target,
        thread,
      });
      const bundle = buildContext(input);
      if (!bundle.ok) throw new Error(bundle.code);
      const nonce = makeNonce(sectionText);
      const prompt = buildPrompt(bundle.bundle, "Respond to the review comment.", nonce);
      const model =
        store.aiProviderDefaults.model.trim() || "provider-default";
      const request: GenerateRequest = {
        runId: uuid7(),
        provider: providerKindForProfile(store.aiProviderDefaults.profileId) ?? "ollama",
        endpoint: store.aiProviderDefaults.endpoint ?? null,
        workspaceRoot: store.workspaceRoot || null,
        model,
        system: RESPOND_SYSTEM_PROMPT,
        user: prompt.user,
        history: [],
        maxOutputTokens: prompt.maxOutputTokens,
        contextTokens: null,
        effort: "low",
        temperature: null,
        raw: false,
        jsonSchema: RESPOND_SCHEMA as unknown as Record<string, unknown>,
        tools: [],
        timeoutIdleSecs: 120,
        role: null,
      };
      let text = "";
      const handle = aiStream(request, (event) => {
        if (event.type === "text") text += event.delta;
      });
      await handle.done;
      const parsed = parseResponse(text, sectionText);
      if ("error" in parsed) {
        draft.value = { reply: "", edit: null, unaddressed: [], notice: parsed.error };
      } else {
        draft.value = {
          reply: parsed.reply,
          edit: parsed.edit ? { before: parsed.edit.find, after: parsed.edit.replace } : null,
          unaddressed: parsed.unaddressed,
          notice: parsed.notice ?? null,
        };
      }
    } catch (error) {
      draft.value = {
        reply: "",
        edit: null,
        unaddressed: [],
        notice: toIpcError(error).message,
      };
    } finally {
      busy.value = false;
    }
  }

  function discard(): void {
    draft.value = null;
  }

  return { busy, draft, respond, discard };
}
