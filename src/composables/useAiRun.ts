import { invoke } from "@tauri-apps/api/core";
import type { EditorSession } from "../lib/editor/session.js";
import { outline } from "../lib/editor/structure.js";
import { trackRange, trackedRanges, untrackRange } from "../lib/editor/trackedRanges.js";
import { buildContext } from "../lib/ai/context.js";
import { computeHunks, planApply } from "../lib/ai/hunks.js";
import { suggestionMarkers } from "../lib/review/suggestions.js";
import { hasApprovalChange } from "../lib/ai/validateOutput.js";
import { buildPrompt, makeNonce } from "../lib/ai/prompts.js";
import { structuredPrompt } from "../lib/ai/structured.js";
import { type Issue, runDocumentIssues } from "../lib/ai/documentIssues.js";
import { resolveRole } from "../lib/ai/modelRoles.js";
import { resolveTarget } from "../lib/ai/scope.js";
import { StreamBuffer } from "../lib/ai/streamBuffer.js";
import { validateOutput } from "../lib/ai/validateOutput.js";
import { uuid7 } from "../lib/ids.js";
import type { GenerateRequest, Role, StopKind } from "../lib/ipc/ai.js";
import { toIpcError } from "../lib/ipc/error.js";
import type { LocalModel } from "../lib/ipc/localModels.js";
import type { Proposal, RunEvent } from "../lib/ai/runTypes.js";
import type { PartKind } from "../lib/ai/context.js";
import { ref } from "vue";
import { useAiStore } from "../stores/ai.js";
import { useDocumentsStore } from "../stores/documents.js";
import { useSourcesStore } from "../stores/sources.js";
import { assembleSources, sourceFromHit, type Source } from "../lib/grounding/sources.js";
import { captureCitations } from "../lib/grounding/capture.js";
import { verify } from "../lib/grounding/verify.js";
import { renderCitations } from "../lib/grounding/render.js";
import type { IndexStatus, SearchResponse } from "../lib/ipc/index.js";
import { aiStream } from "./useAiStream.js";
import { providerKindForProfile } from "./useAiProvider.js";

export interface AiRunStartRequest {
  intent: import("../lib/ai/runTypes.js").AiIntent;
  scope: import("../lib/ai/runTypes.js").AiScope;
  instruction: string;
  includeRedacted: boolean;
  excluded?: PartKind[];
}

const INTENT_ROLES: Record<AiRunStartRequest["intent"], Role | null> = {
  continue: "writing",
  rewrite: "writing",
  tighten: "writing",
  expand: "writing",
  tone: "writing",
  summarize: "writing",
  augment: "writing",
  custom: null,
};

function parseFrontMatter(docText: string): Record<string, string> {
  if (!docText.startsWith("---\n")) return {};
  const end = docText.indexOf("\n---", 4);
  if (end < 0) return {};
  const out: Record<string, string> = {};
  for (const line of docText.slice(4, end).split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) out[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return out;
}

function askLocality(
  choiceModel: LocalModel | undefined,
  endpoint: string | null,
): "local" | "remote" {
  if (choiceModel?.remoteHost) return "remote";
  if (!endpoint) return "remote";
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === "localhost" || host === "::1" || host.startsWith("127.")
      ? "local"
      : "remote";
  } catch {
    return "remote";
  }
}

/**
 * Runs inline-AI generations against an editor session: builds context and
 * prompts, streams through the run reducer, validates output into hunks,
 * and applies accepted hunks safely. The document is never touched until
 * `accept`, so pending proposals are never written to disk.
 */
export function useAiRun(session: EditorSession) {
  const store = useDocumentsStore();
  const aiStore = useAiStore();
  const sourcesStore = useSourcesStore();
  const startRequests = new Map<string, AiRunStartRequest>();

  function safeDispatch(runId: string, event: RunEvent) {
    void issueState;
    try {
      aiStore.dispatch(runId, event);
    } catch {
      // Illegal transitions (for example deltas after cancel) are dropped:
      // the terminal dispatch (cancel/fail) already recorded the outcome.
    }
  }

  function untrack(ids: string | string[]) {
    const list = Array.isArray(ids) ? ids : [ids];
    if (list.length === 0) return;
    session.apply({
      changes: [],
      userEvent: "input.ai",
      effects: list.map((id) => untrackRange.of(id)),
    });
  }

  function failRun(runId: string, code: string, message: string, retriable: boolean) {
    const record = aiStore.runs[runId];
    if (!record) return;
    if (record.state.s === "preparing" || record.state.s === "streaming") {
      safeDispatch(runId, { e: "fail", code, message, retriable });
    }
    untrack(runId);
  }

  async function loadModels(): Promise<LocalModel[]> {
    try {
      return (
        (await invoke<LocalModel[]>("ai_local_models", {
          endpoint: store.aiProviderDefaults.endpoint || null,
          workspaceRoot: store.workspaceRoot || null,
        })) ?? []
      );
    } catch {
      return [];
    }
  }

  const issueState = ref<{ issues: Issue[]; pending: boolean; categories: string[] }>({
    issues: [],
    pending: false,
    categories: [],
  });

  async function start(req: AiRunStartRequest): Promise<string> {
    const snapshot = session.snapshot();
    const target = resolveTarget(snapshot.state, req.scope);
    const runId = uuid7();
    const previous = aiStore.start(runId, snapshot.docId);
    if (previous) {
      void invoke("ai_cancel", { runId: previous }).catch(() => {});
    }
    startRequests.set(runId, req);
    session.apply({
      changes: [],
      userEvent: "input.ai",
      effects: [trackRange.of({ id: runId, from: target.from, to: target.to })],
    });
    aiStore.dispatch(runId, { e: "started" });

    const models = await loadModels();
    const choice = resolveRole(store.modelRoles, "writing", models);
    const provider =
      choice?.provider ??
      providerKindForProfile(store.aiProviderDefaults.profileId) ??
      "ollama";
    const endpoint = choice?.endpoint ?? store.aiProviderDefaults.endpoint ?? null;
    const modelName = choice?.model ?? store.aiProviderDefaults.model ?? "";
    const matched = models.find((model) => model.name === modelName);
    const locality = askLocality(matched, endpoint);
    const baseModelContext =
      matched?.contextLength ?? (locality === "local" ? 8192 : 128000);
    const docText = snapshot.state.doc.toString();
    const original = snapshot.state.doc.sliceString(target.from, target.to);
    const retrieval = await retrieveSources(docText, original, req.instruction);
    const groundingMode = store.ai.grounding;
    if (groundingMode === "strict" && retrieval.used.length === 0) {
      failRun(
        runId,
        "ai.noSources",
        "No approved sources found. Add sources or switch off strict grounded mode.",
        false,
      );
      return runId;
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const effectiveContext = Math.max(
        1024,
        Math.floor(baseModelContext * (attempt === 0 ? 1 : 0.5)),
      );
      const bundleResult = buildContext({
        docText,
        sections: outline(snapshot.state),
        target,
        intent: req.intent,
        scope: req.scope,
        instruction: req.instruction,
        frontMatter: parseFrontMatter(docText),
        locality,
        modelContext: effectiveContext,
        maxOutput: 512,
        localCap: 16384,
        includeRedacted: req.includeRedacted,
        rules: [],
        sources: retrieval.used,
        thread: "",
        excluded: req.excluded ?? [],
      });
      if (!bundleResult.ok) {
        failRun(
          runId,
          bundleResult.code,
          bundleResult.code === "ai.redacted"
            ? "The target contains redacted text."
            : "The target does not fit the model context.",
          false,
        );
        return runId;
      }
      const bundle = bundleResult.bundle;
      const nonce = makeNonce(docText);
      const prompt = buildPrompt(bundle, req.instruction, nonce);
      const request: GenerateRequest = {
        runId,
        provider,
        endpoint,
        workspaceRoot: store.workspaceRoot || null,
        model: modelName,
        system: prompt.system,
        user: prompt.user,
        history: [],
        maxOutputTokens: prompt.maxOutputTokens,
        contextTokens: null,
        effort: prompt.effort,
        temperature: 0.2,
        raw: false,
        jsonSchema: null,
        tools: [],
        timeoutIdleSecs: Math.min(
          Math.max(store.aiProviderDefaults.aiTimeoutSeconds || 60, 10),
          600,
        ),
        role: INTENT_ROLES[req.intent],
      };

      let streamed = "";
      const stopRef: { stop: StopKind } = { stop: "end" };
      const buffer = new StreamBuffer((chunk) => {
        streamed += chunk;
        safeDispatch(runId, { e: "delta", text: chunk });
      });
      try {
        const handle = aiStream(request, (event) => {
          if (event.type === "text") {
            buffer.push(event.delta);
          } else if (event.type === "done") {
            stopRef.stop = event.stop;
          }
        });
        await handle.done;
      } catch (error) {
        buffer.dispose();
        const ipc = toIpcError(error);
        if (ipc.code === "ai.tooLong" && attempt === 0) {
          continue;
        }
        failRun(runId, ipc.code, ipc.message, ipc.retriable);
        return runId;
      }
      buffer.flush();
      buffer.dispose();

      if (stopRef.stop === "refusal") {
        failRun(runId, "ai.refusal", "The provider refused this request.", false);
        return runId;
      }

      const bundleText = [
        ...bundle.parts.map((part) => part.text),
        ...bundle.sources.map((source) => source.text),
      ].join("\n\n");
      const validated = validateOutput({
        original,
        output: streamed,
        bundleText,
        intent: req.intent,
        stop: stopRef.stop === "maxTokens" ? "maxTokens" : "end",
      });
      let finalText = validated.text;
      const groundedWarnings = [...validated.warnings];
      let footnoteDefinitions: string | null = null;
      if (retrieval.used.length > 0 && req.scope !== "document") {
        const captured = captureCitations(streamed);
        const verified = verify(captured.clean, captured.cites, retrieval.used, groundingMode);
        const rendered = renderCitations(
          docText,
          verified.text,
          captured.cites,
          retrieval.used,
          store.activeDocument?.path ?? "",
        );
        finalText = rendered.text;
        footnoteDefinitions = rendered.footnoteDefs || null;
        for (const issue of verified.issues) {
          groundedWarnings.push({
            code: "grounding",
            detail: `${issue.kind}: ${issue.detail}`,
            blocked: groundingMode === "strict" && issue.severity === "blocker",
          });
        }
      }
      const hunks = computeHunks(original, finalText);
      if (footnoteDefinitions) {
        // Footnote definitions ride at the end of the document.
        const from = docText.length - target.from;
        hunks.push({
          id: uuid7(),
          from,
          to: from,
          before: "",
          after: `\n\n${footnoteDefinitions}\n`,
          status: "pending",
        });
      }
      const proposal: Proposal = {
        id: uuid7(),
        runId,
        docId: snapshot.docId,
        baseRevision: snapshot.revision,
        target,
        original,
        replacement: finalText,
        hunks,
        warnings: groundedWarnings,
      };
      if (hunks.length > 0) {
        session.apply({
          changes: [],
          userEvent: "input.ai",
          effects: hunks.map((hunk) =>
            trackRange.of({
              id: hunk.id,
              from: target.from + hunk.from,
              to: target.from + hunk.to,
            }),
          ),
        });
      }
      safeDispatch(runId, { e: "proposed", proposal });
      return runId;
    }
    if (req.scope === "document") {
      const snapshot = session.snapshot();
      const sections = outline(snapshot.state);
      const sectionIds = new Set(sections.map((section) => section.id));
      const schema = {
        type: "object",
        properties: {
          issues: {
            type: "array",
            items: {
              type: "object",
              properties: {
                sectionId: { type: "string" },
                category: { type: "string", enum: ["clarity", "structure", "consistency", "redundancy", "tone"] },
                severity: { type: "string", enum: ["low", "medium", "high"] },
                summary: { type: "string" },
              },
              required: ["sectionId", "category", "severity", "summary"],
            },
          },
        },
        required: ["issues"],
      };
      const request: GenerateRequest = {
        runId,
        provider,
        endpoint,
        workspaceRoot: store.workspaceRoot || null,
        model: modelName,
        system: "Return JSON only.",
        user: [{ type: "text", text: structuredPrompt("List the document issues.", schema) }],
        history: [],
        maxOutputTokens: 1024,
        contextTokens: null,
        effort: "medium",
        temperature: 0.2,
        raw: false,
        jsonSchema: schema,
        tools: [],
        timeoutIdleSecs: Math.min(Math.max(store.aiProviderDefaults.aiTimeoutSeconds || 60, 10), 600),
        role: null,
      };
      let streamed = "";
      try {
        const handle = aiStream(request, (event) => {
          if (event.type === "text") streamed += event.delta;
        });
        await handle.done;
      } catch (error) {
        const ipc = toIpcError(error);
        failRun(runId, ipc.code, ipc.message, ipc.retriable);
        return runId;
      }
      const issues = await runDocumentIssues(
        async () => streamed,
        async () => "",
        sectionIds,
      );
      issueState.value = { issues, pending: true, categories: [] };
      return runId;
    }
    return runId;
  }

  async function cancel(runId: string): Promise<void> {
    try {
      await invoke("ai_cancel", { runId });
    } catch {
      // The stream surfaces the cancellation error itself.
    }
    const record = aiStore.runs[runId];
    if (record && (record.state.s === "preparing" || record.state.s === "streaming")) {
      safeDispatch(runId, { e: "cancel" });
    }
    untrack(runId);
  }

  function finishIfSettled(runId: string) {
    const record = aiStore.runs[runId];
    if (!record || record.state.s !== "review") return;
    const pending = record.state.proposal.hunks.some((hunk) => hunk.status === "pending");
    if (pending) return;
    safeDispatch(runId, { e: "finish" });
    untrack(runId);
  }

  async function accept(runId: string, hunkIds: string[]): Promise<void> {
    const record = aiStore.runs[runId];
    if (!record || record.state.s !== "review") return;
    const proposal = record.state.proposal;
    // Document approval is a human action: model output never sets it.
    const blocked = hunkIds.filter((id) => {
      const hunk = proposal.hunks.find((candidate) => candidate.id === id);
      return hunk ? hasApprovalChange(hunk.before, hunk.after) : false;
    });
    if (blocked.length > 0) {
      store.statusMessage = "Document approval is a human action; the AI change was blocked.";
      for (const id of blocked) safeDispatch(runId, { e: "hunk", id, status: "conflicted" });
      hunkIds = hunkIds.filter((id) => !blocked.includes(id));
      if (hunkIds.length === 0) {
        finishIfSettled(runId);
        return;
      }
    }
    const snapshot = session.snapshot();
    const tracked = snapshot.state.field(trackedRanges, false);
    const plan = planApply({
      doc: snapshot.state.doc,
      proposal,
      ids: hunkIds,
      lookup: (id) => tracked?.get(id) ?? null,
    });
    if (plan.snapshotFirst) {
      const path = store.documents.find((doc) => doc.id === snapshot.docId)?.path ?? "";
      try {
        await invoke("create_snapshot", {
          request: {
            text: snapshot.state.doc.toString(),
            file_path: path,
            label: "before-ai-apply",
          },
        });
      } catch (error) {
        store.statusMessage = `Snapshot failed, apply aborted: ${toIpcError(error).message}`;
        return;
      }
    }
    const conflicted = new Set(plan.conflicted);
    if (plan.changes.length > 0 || plan.conflicted.length > 0) {
      session.apply({
        changes: plan.changes,
        userEvent: "input.ai",
          effects: hunkIds.map((id) => untrackRange.of(id)),
      });
    }
    for (const id of hunkIds) {
      safeDispatch(runId, {
        e: "hunk",
        id,
        status: conflicted.has(id) ? "conflicted" : "accepted",
      });
    }
    finishIfSettled(runId);
  }

  /**
   * Keep hunks as tracked suggestions: the hunk range becomes a delete marker
   * around `before` and an insert marker around `after`, authored "AI".
   * Conflict checks are the same as accept.
   */
  async function keepAsSuggestion(runId: string, hunkIds: string[]): Promise<void> {
    const record = aiStore.runs[runId];
    if (!record || record.state.s !== "review") return;
    const proposal = record.state.proposal;
    const snapshot = session.snapshot();
    const tracked = snapshot.state.field(trackedRanges, false);
    const changes: { from: number; to: number; insert: string }[] = [];
    const conflicted = new Set<string>();
    const at = new Date().toISOString();
    for (const id of hunkIds) {
      const hunk = proposal.hunks.find((candidate) => candidate.id === id);
      const located = tracked?.get(id);
      if (
        !hunk ||
        !located ||
        located.touched ||
        snapshot.state.doc.sliceString(located.from, located.to) !== hunk.before ||
        hasApprovalChange(hunk.before, hunk.after)
      ) {
        conflicted.add(id);
        continue;
      }
      try {
        const insert =
          (hunk.before
            ? suggestionMarkers("delete", hunk.before, uuid7(), "AI", at)
            : "") +
          (hunk.after ? suggestionMarkers("insert", hunk.after, uuid7(), "AI", at) : "");
        changes.push({ from: located.from, to: located.to, insert });
      } catch {
        conflicted.add(id);
      }
    }
    if (changes.length > 0) {
      session.apply({ changes, userEvent: "input.ai" });
    }
    untrack(hunkIds);
    for (const id of hunkIds) {
      safeDispatch(runId, {
        e: "hunk",
        id,
        status: conflicted.has(id) ? "conflicted" : "accepted",
      });
    }
    finishIfSettled(runId);
  }

  function reject(runId: string, hunkIds: string[]): void {
    const record = aiStore.runs[runId];
    if (!record || record.state.s !== "review") return;
    for (const id of hunkIds) {
      safeDispatch(runId, { e: "hunk", id, status: "rejected" });
    }
    untrack(hunkIds);
    finishIfSettled(runId);
  }

  function regenerate(runId: string): Promise<string> {
    const req = startRequests.get(runId);
    if (!req) return Promise.resolve(runId);
    return start(req);
  }

  function confirmIssues(categories: string[]) {
    issueState.value = { ...issueState.value, pending: false, categories };
  }

  function closeIssues() {
    issueState.value = { issues: [], pending: false, categories: [] };
  }

  /** Workspace retrieval for this run: pinned plus searched sources. */
  async function retrieveSources(
    docText: string,
    targetText: string,
    instruction: string,
  ): Promise<{ used: Source[]; omitted: Source[] }> {
    const root = store.workspaceRoot;
    if (!root) return { used: [], omitted: [] };
    try {
      const status = await invoke<IndexStatus>("index_status", { workspaceRoot: root });
      const words = targetText.split(/\s+/).filter(Boolean).slice(0, 200).join(" ");
      const query = `${instruction} ${words}`.trim();
      const included = (store.activeDocument?.compile?.include_graph ?? []).map(
        (edge) => edge.child,
      );
      const wikiTargets = [...docText.matchAll(/\[\[([^\]|#]+)/g)].map((match) => match[1].trim());
      const response = await invoke<SearchResponse>("ai_search", {
        query: {
          workspaceRoot: root,
          query,
          currentPath: store.activeDocument?.path ?? null,
          headingPath: null,
          linkedPaths: [...included, ...wikiTargets],
          limit: 8,
          rerank: false,
        },
      });
      const retrieved: Source[] = response.hits.map((hit) => sourceFromHit(hit as never));
      const docId = store.activeId;
      const pinned = sourcesStore
        .pinsFor(docId)
        .map((hash) => retrieved.find((source) => source.hash === hash))
        .filter((source): source is Source => Boolean(source));
      const excluded = sourcesStore.excludedFor(docId);
      const { used, omitted } = assembleSources(pinned, retrieved, excluded, 8000);
      sourcesStore.setSearchResult({ used, omitted, status });
      return { used, omitted };
    } catch {
      sourcesStore.setSearchResult({ used: [], omitted: [], status: null });
      return { used: [], omitted: [] };
    }
  }

  return {
    start,
    cancel,
    accept,
    keepAsSuggestion,
    reject,
    regenerate,
    issues: issueState,
    confirmIssues,
    closeIssues,
  };
}
