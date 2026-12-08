import { expect, test, type Page } from "@playwright/test";

async function installTauriMock(page: Page) {
  await page.addInitScript(() => {
    const callbacks = new Map<number, unknown>();
    const eventListeners = new Map<string, number[]>();
    const files = new Map<string, { text: string; hash: string; modified: string }>();
    const snapshots: Array<{ text: string; label: string; path: string }> = [];
    const dialogSelections: Array<string | null> = [];
    const storeResources = new Map<number, Map<string, unknown>>();
    let callbackId = 1;
    let storeId = 1;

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
      if (cmd === "save_file") {
        const request = args.request as { path: string; text: string; expected_hash?: string | null };
        const path = normalizePath(request.path);
        const current = files.get(path);
        if (request.expected_hash && current && request.expected_hash !== current.hash) {
          throw { code: "save.conflict", message: "File changed on disk.", retriable: false };
        }
        setFile(path, request.text);
        return readMockFile(path);
      }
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
      if (cmd === "list_snapshots") return [];
      if (cmd === "compile_document_with_options" || cmd === "compile_document") return EMPTY_COMPILE;
      if (cmd === "list_workspace_files") return [];
      if (cmd === "list_preview_themes") return [];
      if (cmd === "read_workspace_settings") return { theme: null, preview_theme: null };
      if (cmd === "drain_cli_open_queue" || cmd === "pending_cli_open_paths") return [];
      if (cmd === "get_git_status") return null;
      if (cmd === "list_transform_engines") return [];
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
      queueDialogSelection(path: string | null) {
        dialogSelections.push(path);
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

test.beforeEach(async ({ page }) => {
  await installTauriMock(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }));
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
});

async function openDocument(page: Page, path: string, text: string, fileHash?: string) {
  await page.evaluate(
    ({ selectedPath, content, hash }) => window.__NEDITOR_E2E__.setFile(selectedPath, content, hash),
    { selectedPath: path, content: text, hash: fileHash },
  );
  await page.evaluate((selectedPath) => window.__NEDITOR_E2E__.queueDialogSelection(selectedPath), path);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText(text.split("\n").pop() || text);
}

async function appendToEditor(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

function fileText(page: Page, path: string) {
  return page.evaluate((selectedPath) => window.__NEDITOR_E2E__.getFile(selectedPath), path);
}

function snapshotTexts(page: Page) {
  return page.evaluate(() => window.__NEDITOR_E2E__.snapshotTexts());
}

test("a document without diskHash whose file changed is not overwritten", async ({ page }) => {
  await openDocument(page, "/workspace/hashless.md", "Hashless note", "");

  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/hashless.md", "External writer content"));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect
    .poll(() => fileText(page, "/workspace/hashless.md"))
    .toBe("External writer content");
});

test("a dirty buffer plus an external change shows the dialog", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");

  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("dialog", { name: "External file conflict" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "External file conflict" })).toContainText("External edit.");
});

test("Keep mine writes the buffer and snapshots the external text", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "External file conflict" });
  await dialog.getByRole("button", { name: "Keep mine" }).click();

  await expect.poll(() => fileText(page, "/workspace/market.md")).toContain("Local start. Local edit.");
  await expect.poll(() => snapshotTexts(page)).toContain("pre-keep-mine:External edit.");
});

test("Take theirs loads the external text", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "External file conflict" });
  await dialog.getByRole("button", { name: "Take theirs" }).click();

  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("External edit.");
  await expect.poll(() => fileText(page, "/workspace/market.md")).toBe("External edit.");
});

test("Save copy leaves the original file alone", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.evaluate(() => window.__NEDITOR_E2E__.queueDialogSelection("/workspace/market copy.md"));
  const dialog = page.getByRole("dialog", { name: "External file conflict" });
  await dialog.getByRole("button", { name: "Save copy" }).click();

  await expect.poll(() => fileText(page, "/workspace/market.md")).toBe("External edit.");
  await expect.poll(() => fileText(page, "/workspace/market copy.md")).toContain("Local start. Local edit.");
});
