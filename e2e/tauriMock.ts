import type { Page } from "@playwright/test";

export async function installTauriMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const callbacks = new Map<number, unknown>();
    const eventListeners = new Map<string, number[]>();
    const files = new Map<string, { text: string; hash: string; modified: string }>();
    const snapshots: Array<{ text: string; label: string; path: string }> = [];
    const dialogSelections: Array<string | null> = [];
    const storeResources = new Map<number, Map<string, unknown>>();
    let callbackId = 1;
    let aiEvents: unknown[] = [];
    let aiResponses: unknown[][] = [];
    let aiGenerateCalls = 0;
    let stallAiGenerateOnCall = 0;
    let pendingAiCancellation: (() => void) | null = null;
    let aiRemoteBlocked = false;
    let aiRemoteConsented = false;
    let aiConsentRequests = 0;
    let localModels: unknown[] | null = null;
    let localModelsAvailable = true;
    let localProbeHealth: unknown = { ok: true, error: null, output: null };
    let systemMemoryBytes = 64_000_000_000;
    let detectedRuntimes: unknown[] = [];
    let trustedLocalUrls: string[] = [];
    let pullEvents: unknown[] = [];
    let aiDeleteCalls = 0;
    let recommendedModels: unknown[] = [];
    let storeId = 1;
    const reviewFiles = new Map<string, string>();
    let snapshotList: unknown[] = [];
    let searchHits: unknown[] = [
      {
        id: 1,
        path: "notes/source-a.md",
        title: "Source A",
        headingPath: "Intro",
        startLine: 1,
        endLine: 2,
        text: "Alpha background text.",
        chunkHash: "hash-a",
        ranks: { lexical: 1, vector: null, link: null },
      },
    ];

    function hash(text: string) {
      let value = 0;
      for (let index = 0; index < text.length; index += 1) {
        value = (value * 31 + text.charCodeAt(index)) >>> 0;
      }
      return `mock-${value.toString(16)}`;
    }

    function normalizePath(path: string) {
      return path.replace(/\\/g, "/");
    }

    function setFile(path: string, text: string, fileHash = hash(text)) {
      files.set(normalizePath(path), { text, hash: fileHash, modified: new Date(0).toISOString() });
    }

    function readMockFile(path: string) {
      const normalized = normalizePath(path);
      const file = files.get(normalized);
      if (!file) throw new Error(`Mock file not found: ${normalized}`);
      return { path: normalized, ...file };
    }

    const EMPTY_COMPILE = {
      compiled_markdown: "",
      html: "",
      semantic: {
        title: "",
        status: "",
        headings: [],
        outline: [],
        tables: 0,
        table_summaries: [],
        figures: 0,
        equations: 0,
        citations: [],
        citation_references: [],
        duplicate_bibliography_keys: [],
        glossary: {},
        layout_directives: [],
        comments: [],
        change_notes: [],
        ai_sources: [],
        ai_assisted_sections: [],
        labels: [],
        cross_references: [],
      },
      document_ast: { blocks: [] },
      paged_document: { pages: [] },
      diagnostics: [],
      include_graph: [],
      source_map: [],
      metadata: {},
      bibliography: [],
      index_terms: [],
      formula_graph: [],
      formula_dependency_edges: [],
      transform_artifacts: [],
      knowledge_graph_nodes: [],
      knowledge_graph_edges: [],
      canvas_nodes: [],
      block_references: [],
      abscribe_branches: [],
    };

    async function invoke(cmd: string, args: Record<string, unknown> = {}) {
      if (cmd === "plugin:store|load") {
        const rid = storeId;
        storeId += 1;
        storeResources.set(rid, new Map());
        return rid;
      }
      if (cmd === "plugin:store|get") {
        const store = storeResources.get(args.rid as number);
        const key = String(args.key || "");
        return [store?.get(key), Boolean(store?.has(key))];
      }
      if (cmd === "plugin:store|set") {
        storeResources.get(args.rid as number)?.set(String(args.key || ""), args.value);
        return null;
      }
      if (cmd.startsWith("plugin:store|")) return null;
      if (cmd === "plugin:event|listen") {
        const eventName = args.event as string;
        eventListeners.set(eventName, [...(eventListeners.get(eventName) || []), args.handler as number]);
        return args.handler;
      }
      if (cmd === "plugin:event|unlisten") return null;
      if (cmd === "plugin:window|set_title") return null;
      if (cmd === "plugin:dialog|open") return dialogSelections.length ? dialogSelections.shift() : null;
      if (cmd === "plugin:dialog|save") return dialogSelections.length ? dialogSelections.shift() : null;
      if (cmd === "plugin:dialog|confirm") return true;
      if (cmd === "plugin:dialog|message") return "Ok";
      if (cmd === "read_file") return readMockFile(args.path as string);
      if (cmd === "index_status") {
        return {
          files: 1,
          chunks: 1,
          embedded: 0,
          embeddingModel: null,
          running: false,
          lastError: null,
        };
      }
      if (cmd === "ai_search") {
        return { hits: searchHits, mode: "lexical", reranked: false };
      }
      if (cmd === "review_load") {
        const docPath = (args.request as { docPath?: string })?.docPath ?? "";
        const text = reviewFiles.get(docPath);
        return text ? { file: JSON.parse(text), hash: hash(text) } : { file: null, hash: null };
      }
      if (cmd === "review_save") {
        const request = args.request as { docPath?: string; file?: unknown };
        const text = JSON.stringify(request?.file ?? {});
        reviewFiles.set(request?.docPath ?? "", text);
        return { hash: hash(text) };
      }
      if (cmd === "review_move") {
        const request = args.request as { fromPath?: string; toPath?: string; copy?: boolean };
        const text = reviewFiles.get(request?.fromPath ?? "");
        if (text) {
          reviewFiles.set(request?.toPath ?? "", text);
          if (!request?.copy) reviewFiles.delete(request?.fromPath ?? "");
        }
        return null;
      }
      if (cmd === "ai_generate") {
        aiGenerateCalls += 1;
        const callNumber = aiGenerateCalls;
        if (aiRemoteBlocked && !aiRemoteConsented) {
          throw { code: "ai.remoteBlocked", message: "Remote AI is not enabled.", retriable: false };
        }
        if (callNumber === stallAiGenerateOnCall) {
          await new Promise<void>((_resolve, reject) => {
            pendingAiCancellation = () =>
              reject({ code: "ai.cancelled", message: "The run was cancelled.", retriable: false });
          });
        }
        const channel = args.onEvent;
        const serialized =
          channel && typeof channel === "object" && "toJSON" in channel
            ? (channel as { toJSON: () => string }).toJSON()
            : channel;
        const channelId =
          typeof serialized === "string" && serialized.startsWith("__CHANNEL__:")
            ? Number(serialized.slice("__CHANNEL__:".length))
            : null;
        const emit = channelId === null ? undefined : callbacks.get(channelId);
        const events = aiResponses.length > 0 ? aiResponses.shift() : aiEvents;
        if (typeof emit === "function") {
          events?.forEach((event, index) => emit({ index, message: event }));
        }
        return null;
      }
      if (cmd === "ai_cancel") {
        const cancel = pendingAiCancellation;
        pendingAiCancellation = null;
        cancel?.();
        return null;
      }
      if (cmd === "ai_local_models") {
        if (!localModelsAvailable) {
          throw { code: "ai.network", message: "Connection refused", retriable: true };
        }
        return localModels ?? [];
      }
      if (cmd === "ai_probe_model") {
        return localProbeHealth;
      }
      if (cmd === "ai_system_memory") {
        return systemMemoryBytes;
      }
      if (cmd === "ai_detect_runtimes") {
        return detectedRuntimes;
      }
      if (cmd === "ai_pull_model") {
        const channel = args.onEvent;
        const serialized =
          channel && typeof channel === "object" && "toJSON" in channel
            ? (channel as { toJSON: () => string }).toJSON()
            : channel;
        const channelId =
          typeof serialized === "string" && serialized.startsWith("__CHANNEL__:")
            ? Number(serialized.slice("__CHANNEL__:".length))
            : null;
        const emit = channelId === null ? undefined : callbacks.get(channelId);
        if (typeof emit === "function") {
          pullEvents.forEach((event, index) => emit({ index, message: event }));
        }
        return null;
      }
      if (cmd === "ai_recommended_models") {
        return recommendedModels;
      }
      if (cmd === "ai_delete_model") {
        aiDeleteCalls += 1;
        return null;
      }
      if (cmd === "ai_get_policy") {
        return { remoteAllowed: false, localOnly: false, trustedLocalUrls: [...trustedLocalUrls] };
      }
      if (cmd === "ai_set_url_trust") {
        const url = String(args.url || "");
        trustedLocalUrls = args.trusted
          ? [...new Set([...trustedLocalUrls, url])]
          : trustedLocalUrls.filter((existing) => existing !== url);
        return null;
      }
      if (cmd === "ai_request_remote_consent") {
        aiConsentRequests += 1;
        aiRemoteConsented = true;
        return true;
      }
      if (cmd === "save_file" || cmd === "save_file_as") {
        const request = args.request as { path: string; text: string; expected_hash?: string | null };
        const path = normalizePath(request.path);
        const current = files.get(path);
        if (request.expected_hash && current && request.expected_hash !== current.hash) {
          throw { code: "save.conflict", message: "File changed on disk.", retriable: false };
        }
        setFile(path, request.text);
        return readMockFile(path);
      }
      if (cmd === "preview_mail_merge") {
        return {
          total: 2,
          records: [
            { filename: "Ada", text: "Hello Ada." },
            { filename: "Bob", text: "Hello Bob." },
          ],
          unresolved: [],
          duplicates: [],
        };
      }
      if (cmd === "run_mail_merge") return { generated: 2, outputPaths: [], errors: [] };
      if (cmd === "format_profile_apply") {
        const { slug, documentPath } = args as { slug: string; documentPath: string };
        const path = normalizePath(documentPath);
        const file = files.get(path);
        if (!file) throw new Error(`Mock file not found: ${path}`);
        const text = file.text;
        let next: string;
        if (text.startsWith("---\n") || text.startsWith("---\r\n")) {
          const newline = text.startsWith("---\r\n") ? "\r\n" : "\n";
          const end = text.indexOf(`${newline}---`, 3);
          const front = text.slice(0, end);
          next = front.includes("formatProfile:")
            ? front.replace(/formatProfile:.*/, `formatProfile: ${slug}`) + text.slice(end)
            : `${front}${newline}formatProfile: ${slug}${text.slice(end)}`;
        } else {
          next = `---\nformatProfile: ${slug}\n---\n${text}`;
        }
        setFile(path, next);
        return null;
      }
      if (cmd === "format_profile_save") return "/workspace/.neditor/profiles/saved.json";
      if (cmd === "file_metadata") {
        const path = normalizePath(args.path as string);
        const file = files.get(path);
        return { path, exists: Boolean(file), hash: file?.hash || null, modified: file?.modified || null };
      }
      if (cmd === "create_snapshot") {
        const request = args.request as { text: string; label?: string; file_path?: string | null };
        snapshots.push({ text: request.text, label: request.label || "manual", path: request.file_path || "" });
        return { snapshot_path: `/app-data/neditor/snapshots/${snapshots.length}.md` };
      }
      if (cmd === "list_snapshots") return snapshotList;
      if (cmd === "compile_document_with_options" || cmd === "compile_document") {
        const text = ((args.request as { text?: string })?.text ?? "");
        const bibliography = /@book\{porter1985/.test(text)
          ? [
              {
                key: "porter1985",
                title: "Competitive Advantage",
                author: "Porter, Michael",
                issued: "1985",
                fields: {},
                raw: "",
              },
            ]
          : [];
        const citation_references = [...text.matchAll(/\[@([\w:.-]+)/g)].map((match) => ({
          key: match[1],
          locator: null,
          raw: match[0],
          line: 1,
          column: 1,
          end_column: 2,
        }));
        const mermaid = /```mermaid\n([\s\S]*?)```/.exec(text);
        const mermaidHtml = mermaid
          ? `<section class="transform transform-mermaid" data-mermaid-hash="abcdef1234567890"><pre>${mermaid[1]
              .trim()
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;")}</pre></section>`
          : "";
        // A deterministic source-line preview for the scroll-sync tests.
        const lineHtml = text.includes("scroll-map-fixture")
          ? text
              .split("\n")
              .map((line, index) =>
                line.trim()
                  ? `<p data-source-line="${index + 1}" data-source-file="0">${line
                      .replace(/&/g, "&amp;")
                      .replace(/</g, "&lt;")
                      .replace(/>/g, "&gt;")}</p>`
                  : "",
              )
              .join("")
          : "";
        return {
          ...EMPTY_COMPILE,
          format: {
            version: 1,
            name: "default",
            page: {
              size: "A4",
              orientation: "portrait",
              marginsMm: [25.4, 25.4, 25.4, 25.4],
              columns: 1,
            },
            styles: {
              body: { sizePt: 11, lineHeight: 1.4 },
              h1: { sizePt: 22 },
              h2: { sizePt: 17 },
            },
            brand: {},
            citations: {},
          },
          html: mermaidHtml + lineHtml,
          bibliography,
          semantic: { ...EMPTY_COMPILE.semantic, citation_references },
        };
      }
      if (cmd === "list_workspace_files") return [];
      if (cmd === "list_preview_themes") return [];
      if (cmd === "read_workspace_settings") return { theme: null, preview_theme: null };
      if (cmd === "drain_cli_open_queue" || cmd === "pending_cli_open_paths") return [];
      if (cmd === "get_git_status") return null;
      if (cmd === "list_transform_engines") return [];
      if (cmd === "list_citation_sources") return { associated_dir: "", manifest_path: "", sources: [] };
      if (cmd.startsWith("list_")) return [];
      if (["collect_workspace_tasks", "find_backlinks", "find_unlinked_mentions", "search_workspace", "read_audit_log", "warmup_transforms"].includes(cmd)) return [];
      return null;
    }

    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: { label: "main" },
        currentWebview: { label: "main" },
      },
      transformCallback(callback: unknown) {
        const id = callbackId;
        callbackId += 1;
        callbacks.set(id, callback);
        return id;
      },
      unregisterCallback(id: number) {
        callbacks.delete(id);
      },
      invoke,
      convertFileSrc(path: string) {
        return path;
      },
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
      unregisterListener() {},
    };
    (window as unknown as { __NEDITOR_E2E__: unknown }).__NEDITOR_E2E__ = {
      queueAiEvents(events: unknown[]) {
        aiEvents = events;
        aiResponses = [];
      },
      queueAiResponses(responses: unknown[][]) {
        aiResponses = responses;
        aiEvents = [];
      },
      stallAiGenerateCall(callNumber: number) {
        stallAiGenerateOnCall = callNumber;
      },
      aiGenerateCallCount() {
        return aiGenerateCalls;
      },
      setAiRemoteBlocked(value: boolean) {
        aiRemoteBlocked = value;
        aiRemoteConsented = false;
      },
      aiConsentRequestCount() {
        return aiConsentRequests;
      },
      queueLocalModels(models: unknown[]) {
        localModels = models;
        localModelsAvailable = true;
      },
      setLocalModelsAvailable(value: boolean) {
        localModelsAvailable = value;
      },
      queueLocalProbeHealth(health: unknown) {
        localProbeHealth = health;
      },
      queueSystemMemory(bytes: number) {
        systemMemoryBytes = bytes;
      },
      queueDetectedRuntimes(runtimes: unknown[]) {
        detectedRuntimes = runtimes;
      },
      queueTrustedLocalUrls(urls: string[]) {
        trustedLocalUrls = urls;
      },
      queuePullEvents(events: unknown[]) {
        pullEvents = events;
      },
      aiDeleteCallCount() {
        return aiDeleteCalls;
      },
      queueRecommendedModels(models: unknown[]) {
        recommendedModels = models;
      },
      queueDialogSelection(path: string | null) {
        dialogSelections.push(path);
      },
      setReviewFile(path: string, file: unknown) {
        reviewFiles.set(path, JSON.stringify(file));
      },
      setSearchHits(hits: unknown[]) {
        searchHits = hits;
      },
      queueSnapshotList(items: unknown[]) {
        snapshotList = items;
      },
      setFile(path: string, text: string, fileHash?: string) {
        setFile(path, text, fileHash);
      },
      getFile(path: string) {
        return readMockFile(path).text;
      },
      snapshotTexts() {
        return snapshots.map((snapshot) => `${snapshot.label}:${snapshot.text}`);
      },
    };
  });
}
