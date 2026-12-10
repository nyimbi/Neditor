import type { Page } from "@playwright/test";

export async function installTauriMock(page: Page, stateKey: string) {
  await page.addInitScript((e2eStateKey) => {
    const callbacks = new Map<number, unknown>();
    const eventListeners = new Map<string, number[]>();
    const trustedEnginePaths = new Set<string>();
    const persistentState = (() => {
      try {
        const encoded = window.sessionStorage.getItem(e2eStateKey);
        if (encoded)
          return JSON.parse(encoded) as {
            files?: Array<[string, { text: string; hash: string; modified: string }]>;
            snapshots?: Array<
              [
                string,
                {
                  text: string;
                  hash: string;
                  modified: string;
                  metadata_path: string;
                  created_at: string;
                  label: string;
                  sourcePath: string | null;
                  documentVersion: string | null;
                  status: string | null;
                  author: string | null;
                  includeGraphHash: string | null;
                },
              ]
            >;
            stores?: Record<string, Record<string, unknown>>;
            releaseTags?: string[];
          };
      } catch {
        // Fall back to an in-memory mock if session storage is unavailable.
      }
      return { files: [], snapshots: [], stores: {} as Record<string, Record<string, unknown>>, releaseTags: [] };
    })();
    const storesByPath = new Map<string, Map<string, unknown>>(
      Object.entries(persistentState.stores || {}).map(([path, values]) => [path, new Map(Object.entries(values))]),
    );
    const storeResources = new Map<number, Map<string, unknown>>();
    const files = new Map<string, { text: string; hash: string; modified: string }>(persistentState.files || []);
    const snapshots = new Map<string, {
      text: string;
      hash: string;
      modified: string;
      metadata_path: string;
      created_at: string;
      label: string;
      sourcePath: string | null;
      documentVersion: string | null;
      status: string | null;
      author: string | null;
      includeGraphHash: string | null;
    }>(persistentState.snapshots || []);
    const releaseTags: string[] = persistentState.releaseTags || [];
    const dialogSelections: Array<string | null> = [];
    const confirmResponses: boolean[] = [];
    const revealedPaths: string[] = [];
    let clipboardText = "";
    let clipboardMime = "text/plain";
    let callbackId = 1;
    let storeId = 1;
    let compileDelayMs = 0;

    function delay(ms: number) {
      return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
      });
    }

    function persistE2eState() {
      try {
        const stores = Object.fromEntries(Array.from(storesByPath.entries()).map(([path, values]) => [path, Object.fromEntries(values.entries())]));
        window.sessionStorage.setItem(e2eStateKey, JSON.stringify({ files: Array.from(files.entries()), snapshots: Array.from(snapshots.entries()), stores, releaseTags }));
      } catch {
        // The browser tests can still exercise the current page without persistence.
      }
    }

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

    function dirname(path: string) {
      const normalized = normalizePath(path);
      const index = normalized.lastIndexOf("/");
      if (index <= 0) return "/";
      return normalized.slice(0, index);
    }

    function resolveRelativePath(basePath: string, target: string) {
      if (target.startsWith("/")) return normalizePath(target);
      const parts = `${dirname(basePath)}/${target}`.split("/");
      const stack: string[] = [];
      for (const part of parts) {
        if (!part || part === ".") continue;
        if (part === "..") {
          stack.pop();
        } else {
          stack.push(part);
        }
      }
      return `/${stack.join("/")}`;
    }

    function titleFromPath(path: string) {
      return normalizePath(path).split("/").pop() || path;
    }

    function includeTarget(line: string) {
      const trimmed = line.trim();
      const bang = trimmed.match(/^!include\s+(.+)$/);
      if (bang) return bang[1].trim().replace(/^["']|["']$/g, "");
      const braces = trimmed.match(/^\{\{\s*include\s+(.+?)\s*\}\}$/);
      if (braces) return braces[1].trim().replace(/^["']|["']$/g, "");
      const comment = trimmed.match(/^<!--\s*include:\s*(.+?)\s*-->$/);
      if (comment) return comment[1].trim().replace(/^["']|["']$/g, "");
      return "";
    }

    function stripFrontMatter(text: string) {
      return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    }

    function setFile(path: string, text: string) {
      files.set(normalizePath(path), {
        text,
        hash: hash(text),
        modified: new Date(0).toISOString(),
      });
      persistE2eState();
    }

    function readMockFile(path: string) {
      const normalized = normalizePath(path);
      const file = files.get(normalized);
      if (!file) throw new Error(`Mock file not found: ${normalized}`);
      return { path: normalized, ...file };
    }

    function snapshotWorkspaceId(filePath?: string | null) {
      return filePath ? hash(normalizePath(filePath)) : "unsaved";
    }

    function snapshotRoot(filePath?: string | null, storage?: string | null) {
      const workspaceId = snapshotWorkspaceId(filePath);
      if (storage === "project-local" && filePath) return `${dirname(normalizePath(filePath))}/.neditor/snapshots/${workspaceId}`;
      return `/app-data/neditor/snapshots/${workspaceId}`;
    }

    function snapshotListItem(path: string, item: {
      hash: string;
      metadata_path: string;
      created_at: string;
      label: string;
      sourcePath: string | null;
      documentVersion: string | null;
      status: string | null;
      author: string | null;
      includeGraphHash: string | null;
    }) {
      return {
        snapshot_path: path,
        metadata_path: item.metadata_path,
        hash: item.hash,
        created_at: item.created_at,
        label: item.label,
        document_version: item.documentVersion,
        status: item.status,
        author: item.author,
        include_graph_hash: item.includeGraphHash,
      };
    }

    if (!files.size) {
      setFile(
        "/workspace/market.md",
        [
          "---",
          "title: Market Entry Report",
          "status: draft",
          "---",
          "",
          "# Market Entry Report",
          "",
          "Original saved content.",
        ].join("\n"),
      );
      setFile(
        "/workspace/chapters/risk.md",
        [
          "---",
          "title: Risk Include",
          "---",
          "",
          "## Risk Notes",
          "",
          "Original included risk note.",
        ].join("\n"),
      );
    }

    function escapeHtml(text: string) {
      return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function titleFromMarkdown(text: string) {
      const frontMatterTitle = frontMatterValue(text, "title");
      if (frontMatterTitle) return frontMatterTitle;
      return text.match(/^#\s+(.+)$/m)?.[1].trim() || "Untitled";
    }

    function statusFromMarkdown(text: string) {
      return frontMatterValue(text, "status") || "draft";
    }

    function frontMatterValue(text: string, key: string) {
      const frontMatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!frontMatter) return "";
      const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = frontMatter[1].match(new RegExp(`^${escapedKey}:\\s*(.+?)\\s*$`, "m"));
      return match?.[1].replace(/^["']|["']$/g, "").trim() || "";
    }

    function frontMatterScalarMap(text: string) {
      const frontMatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!frontMatter) return {};
      return yamlScalarMap(frontMatter[1]);
    }

    function projectVariableScalars(filePath: string) {
      const folder = dirname(filePath);
      const candidate =
        files.get(`${folder}/.neditor/variables.yaml`)?.text ||
        files.get(`${folder}/.neditor/variables.yml`)?.text ||
        "";
      if (!candidate.trim()) return {};
      const inner = candidate.match(/^variables:\s*\r?\n([\s\S]*)$/m);
      return yamlScalarMap(inner?.[1] || candidate);
    }

    function yamlScalarMap(text: string) {
      const values: Record<string, string> = {};
      for (const raw of text.split(/\r?\n/)) {
        const match = raw.match(/^\s{0,2}([A-Za-z][\w-]*):\s*(.+?)\s*$/);
        if (!match) continue;
        const value = match[2].replace(/^["']|["']$/g, "").trim();
        if (!value || value === "[]" || value === "{}" || /^[>|]$/.test(value) || value.startsWith("[") || value.startsWith("{")) continue;
        values[match[1]] = value;
      }
      return values;
    }

    function htmlFromMarkdown(text: string) {
      const lines = text.split(/\r?\n/);
      const html: string[] = [];
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        if (line.startsWith("# ")) {
          html.push(`<h1 id="${escapeHtml(line.slice(2).toLowerCase().replace(/\s+/g, "-"))}">${escapeHtml(line.slice(2))}</h1>`);
          continue;
        }
        if (line.startsWith("## ")) {
          html.push(`<h2 id="${escapeHtml(line.slice(3).toLowerCase().replace(/\s+/g, "-"))}">${escapeHtml(line.slice(3))}</h2>`);
          continue;
        }
        const tableCaption = parseTableCaption(line);
        if (tableCaption && lines[index + 1]?.trim().startsWith("|")) {
          const tableLines: string[] = [];
          let cursor = index + 1;
          while (lines[cursor]?.trim().startsWith("|")) {
            tableLines.push(lines[cursor]);
            cursor += 1;
          }
          html.push(renderMockTable(tableCaption, tableLines));
          index = cursor - 1;
          continue;
        }
        if (line.trim() === "$$") {
          const body: string[] = [];
          let cursor = index + 1;
          while (cursor < lines.length && !lines[cursor].trim().startsWith("$$")) {
            body.push(lines[cursor]);
            cursor += 1;
          }
          const attrs = parseFigureAttributes((lines[cursor] || "").replace(/^\s*\$\$\s*/, ""));
          const id = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
          const caption = attrs.caption || (attrs.id ? `Equation ${attrs.id.replace(/^eq:/, "")}` : "Equation");
          html.push(`<figure${id} class="equation"><pre>${escapeHtml(body.join("\n"))}</pre><figcaption>${escapeHtml(caption)}</figcaption></figure>`);
          index = cursor;
          continue;
        }
        const figure = line.match(/^!\[([^\]]*)\]\(([^)]+)\)(?:\{([^}]*)\})?/);
        if (figure) {
          const attrs = parseFigureAttributes(figure[3] || "");
          const id = attrs.id ? ` id="${escapeHtml(attrs.id)}"` : "";
          const caption = attrs.caption || figure[1] || "Figure";
          html.push(`<figure${id} class="figure"><img src="${escapeHtml(figure[2])}" alt="${escapeHtml(figure[1])}"/><figcaption>${escapeHtml(caption)}</figcaption></figure>`);
          continue;
        }
        const tocItem = line.match(/^\s*-\s+\[(.+?)\]\(#(.+?)\)$/);
        if (tocItem) {
          html.push(`<li><a href="#${escapeHtml(tocItem[2])}">${escapeHtml(tocItem[1])}</a></li>`);
          continue;
        }
        if (line.trim().startsWith("|")) {
          html.push(`<pre>${escapeHtml(line)}</pre>`);
          continue;
        }
        html.push(!line.trim() || line.trim() === "---" ? "" : `<p>${escapeHtml(line)}</p>`);
      }
      return html.join("\n");
    }

    function headingsFromMarkdown(text: string) {
      return text.split(/\r?\n/).flatMap((line, index) => {
        const match = line.match(/^(#{1,6})\s+(.+)$/);
        if (!match) return [];
        const textValue = match[2].trim();
        return [
          {
            level: match[1].length,
            text: textValue,
            anchor: textValue.toLowerCase().replace(/\s+/g, "-"),
            line: index + 1,
          },
        ];
      });
    }

    function injectGeneratedToc(text: string) {
      if (!text.includes("[TOC]")) return text;
      const headings = headingsFromMarkdown(text.replace("[TOC]", ""));
      const toc = headings
        .filter((heading) => heading.level <= 3)
        .map((heading) => `${"  ".repeat(Math.max(0, heading.level - 1))}- [${heading.text}](#${heading.anchor})`)
        .join("\n");
      return text.replace("[TOC]", `## Table of Contents\n\n${toc}`);
    }

    function citationReferencesFromMarkdown(text: string) {
      return text.split(/\r?\n/).flatMap((line, lineIndex) => {
        const references: Array<{ key: string; locator: string | null; line: number; column: number; end_column: number }> = [];
        const citationPattern = /\[[^\]\n]*@([A-Za-z0-9_:-]+)([^\]\n]*)\]/g;
        for (const match of line.matchAll(citationPattern)) {
          if (match.index === undefined) continue;
          const locator = match[2]?.replace(/^,\s*/, "").trim() || null;
          references.push({
            key: match[1],
            locator,
            line: lineIndex + 1,
            column: match.index + 1,
            end_column: match.index + match[0].length + 1,
          });
        }
        return references;
      });
    }

    function bibliographyFromMarkdown(text: string, sourceFile: string) {
      const entries: Array<{
        key: string;
        title: string;
        author: string | null;
        issued: string | null;
        raw: string;
        source_file: string;
        line: number;
        column: number;
        end_column: number;
      }> = [];
      for (const fence of text.matchAll(/```(?:bibtex|bibliography)\s*\n([\s\S]*?)```/g)) {
        const bodyStart = (fence.index || 0) + fence[0].indexOf(fence[1]);
        for (const entry of fence[1].matchAll(/@\w+\s*\{\s*([^,\s]+)\s*,([\s\S]*?)(?=\n@\w+\s*\{|$)/g)) {
          const body = entry[2] || "";
          const key = entry[1].trim();
          const keyOffset = bodyStart + (entry.index || 0) + entry[0].indexOf(entry[1]);
          const location = sourcePositionAtOffset(text, keyOffset);
          entries.push({
            key,
            title: bibtexField(body, "title") || key,
            author: bibtexField(body, "author"),
            issued: bibtexField(body, "year"),
            raw: entry[0],
            source_file: sourceFile,
            line: location.line,
            column: location.column,
            end_column: location.column + key.length,
          });
        }
      }
      return entries;
    }

    function sourcePositionAtOffset(text: string, offset: number) {
      const before = text.slice(0, offset);
      const lines = before.split("\n");
      return { line: lines.length, column: lines[lines.length - 1].length + 1 };
    }

    function bibtexField(body: string, field: string) {
      const match = body.match(new RegExp(`${field}\\s*=\\s*[{\"]([^}\"]+)`, "i"));
      return match?.[1].trim() || null;
    }

    function duplicateBibliographyKeys(entries: Array<{ key: string }>) {
      const counts = new Map<string, number>();
      for (const entry of entries) counts.set(entry.key, (counts.get(entry.key) || 0) + 1);
      return Array.from(counts.entries()).filter(([, count]) => count > 1).map(([key]) => key);
    }

    function glossaryFromMarkdown(text: string) {
      const glossary: Record<string, string> = {};
      const glossaryBlockPattern = /```glossary\s*\n([\s\S]*?)```/g;
      for (const block of text.matchAll(glossaryBlockPattern)) {
        for (const line of block[1].split(/\r?\n/)) {
          const match = line.match(/^\s*([^:]+):\s*(.+?)\s*$/);
          if (match) glossary[match[1].trim()] = match[2].trim();
        }
      }
      return glossary;
    }

    function indexTermsFromMarkdown(text: string) {
      const terms = new Set<string>();
      for (const match of text.matchAll(/#index:([^}\n]+)/g)) {
        terms.add(match[1].trim());
      }
      return Array.from(terms);
    }

    function aiFields(text: string) {
      const fields: Record<string, string> = {};
      for (const part of text.split("|")) {
        const [rawKey, ...rawValue] = part.split("=");
        const key = rawKey?.trim();
        if (!key) continue;
        fields[key] = rawValue.join("=").trim();
      }
      return fields;
    }

    function aiSourcesFromMarkdown(text: string) {
      const sources: Array<{
        line: number;
        provider: string;
        model: string;
        date: string;
        prompt_summary: string;
        reviewed_by: string;
        reviewed_at: string;
        status: string;
      }> = [];
      for (const fence of text.matchAll(/```ai-source\s*\n([\s\S]*?)```/g)) {
        const body = fence[1] || "";
        const line = sourcePositionAtOffset(text, fence.index || 0).line;
        const field = (name: string) => body.match(new RegExp(`^${name}:\\s*(.*?)\\s*$`, "m"))?.[1]?.trim() || "";
        sources.push({
          line,
          provider: field("provider"),
          model: field("model"),
          date: field("date"),
          prompt_summary: field("promptSummary") || field("prompt_summary") || field("prompt"),
          reviewed_by: field("reviewedBy") || field("reviewed_by") || field("reviewer"),
          reviewed_at: field("reviewedAt") || field("reviewed_at") || field("reviewDate"),
          status: field("status") || "unreviewed",
        });
      }
      return sources;
    }

    function aiAssistedSectionsFromMarkdown(text: string) {
      const lines = text.split(/\r?\n/);
      return lines.flatMap((line, index) => {
        const marker = line.match(/<!--\s*ai-assisted:(.*?)-->/);
        if (!marker) return [];
        const fields = aiFields(marker[1]);
        const heading = lines.slice(index + 1).find((candidate) => /^#{1,6}\s+/.test(candidate))?.replace(/^#{1,6}\s+/, "").trim() || "";
        return [
          {
            line: index + 1,
            heading,
            status: fields.status || "unreviewed",
            reviewed_by: fields.reviewedBy || fields.reviewed_by || "",
            reviewed_at: fields.reviewedAt || fields.reviewed_at || "",
            source: fields.source || "",
            prompt_summary: fields.promptSummary || fields.prompt_summary || "",
          },
        ];
      });
    }

    function reviewFields(text: string) {
      const fields: Record<string, string> = {};
      const notes: string[] = [];
      for (const part of text.split("|").map((part) => part.trim()).filter(Boolean)) {
        const pair = part.match(/^([A-Za-z][\w-]*)\s*[:=]\s*(.*?)\s*$/);
        if (pair) fields[pair[1]] = pair[2];
        else if (part === "resolved" || part === "unresolved") fields.state = part;
        else notes.push(part);
      }
      fields.text = notes.join(" | ");
      return fields;
    }

    function commentsFromMarkdown(text: string) {
      return text.split(/\r?\n/).flatMap((line, index) => {
        const match = line.match(/^\s*<!--\s*comment:\s*([\s\S]*?)-->\s*$/);
        if (!match) return [];
        const fields = reviewFields(match[1]);
        return [
          {
            line: index + 1,
            author: fields.author || "local",
            created_at: fields.at || fields.createdAt || "",
            state: fields.state || (/\bresolved\b/.test(match[1]) ? "resolved" : "unresolved"),
            text: fields.text || "Review comment",
          },
        ];
      });
    }

    function changeNotesFromMarkdown(text: string) {
      return text.split(/\r?\n/).flatMap((line, index) => {
        const match = line.match(/^\s*<!--\s*change:\s*([\s\S]*?)-->\s*$/);
        if (!match) return [];
        const fields = reviewFields(match[1]);
        return [
          {
            line: index + 1,
            author: fields.author || "local",
            created_at: fields.at || fields.createdAt || "",
            text: fields.text || "Change note",
          },
        ];
      });
    }

    function transformArtifactsFromMarkdown(text: string, sourceFile: string) {
      const artifacts: Array<{
        id: string;
        name: string;
        output_kind: string;
        source_hash: string;
        source: string;
        source_file: string;
        source_line: number;
        end_source_line: number;
        options: Record<string, unknown>;
        output_hash: string;
        cache_key: string;
        execution_kind: string;
        engine_version: string | null;
        engine_path: string | null;
        input_mode: string;
        duration_ms: number;
        html: string;
        diagnostics: unknown[];
      }> = [];
      const lines = text.split(/\r?\n/);
      for (let index = 0; index < lines.length; index += 1) {
        const fence = lines[index].match(/^```(chart|d2|mermaid|timeline|roadmap|adr|qr|json|yaml|openapi|json-schema)(?:\s.*)?$/);
        if (!fence) continue;
        const body: string[] = [];
        let cursor = index + 1;
        while (cursor < lines.length && lines[cursor] !== "```") {
          body.push(lines[cursor]);
          cursor += 1;
        }
        const name = fence[1];
        const source = body.join("\n");
        const id = `mock-${name}-${artifacts.length + 1}`;
        artifacts.push({
          id,
          name,
          output_kind: name === "d2" || name === "mermaid" ? "svg" : "html",
          source_hash: hash(source),
          source,
          source_file: sourceFile,
          source_line: index + 1,
          end_source_line: Math.max(index + 1, cursor + 1),
          options: {},
          output_hash: hash(`${name}:${source}`),
          cache_key: `${name}:${hash(source)}`,
          execution_kind: name === "d2" ? "external" : "native",
          engine_version: name === "d2" ? "mock-d2" : null,
          engine_path: name === "d2" ? "/usr/local/bin/d2" : null,
          input_mode: name === "d2" ? "stdin" : "inline",
          duration_ms: 7,
          html: `<figure class="transform transform-${name}" data-artifact-id="${id}"><figcaption>${name} transform</figcaption><pre>${escapeHtml(source)}</pre></figure>`,
          diagnostics: [],
        });
        index = cursor;
      }
      return artifacts;
    }

    function figureBlocksFromMarkdown(text: string, sourceFile: string) {
      return text.split(/\r?\n/).flatMap((line, index) => {
        const match = line.match(/^!\[([^\]]*)\]\(([^)]+)\)(?:\{([^}]*)\})?/);
        if (!match) return [];
        const attrs = parseFigureAttributes(match[3] || "");
        return [
          {
            kind: "figure",
            line: index + 1,
            end_line: index + 1,
            id: attrs.id || null,
            src: match[2].trim(),
            alt: match[1].trim(),
            caption: attrs.caption || null,
            float: attrs.float || null,
            fit: attrs.fit || null,
            position: attrs.position || null,
            source: {
              source_file: sourceFile,
              source_line: index + 1,
              end_source_line: index + 1,
            },
          },
        ];
      });
    }

    function tableBlocksFromMarkdown(text: string, sourceFile: string) {
      const lines = text.split(/\r?\n/);
      const blocks: Array<{
        kind: "table";
        line: number;
        end_line: number;
        id: string | null;
        caption: string | null;
        headers: string[];
        alignments: string[];
        rows: string[][];
        source: { source_file: string; source_line: number; end_source_line: number };
      }> = [];
      for (let index = 0; index < lines.length; index += 1) {
        const caption = parseTableCaption(lines[index]);
        if (!caption || !lines[index + 1]?.trim().startsWith("|")) continue;
        const tableLines: string[] = [];
        let cursor = index + 1;
        while (lines[cursor]?.trim().startsWith("|")) {
          tableLines.push(lines[cursor]);
          cursor += 1;
        }
        const rows = tableLines.map(splitMarkdownTableRow);
        blocks.push({
          kind: "table",
          line: index + 1,
          end_line: cursor,
          id: caption.id,
          caption: caption.text,
          headers: rows[0] || [],
          alignments: rows[1] || [],
          rows: rows.slice(2),
          source: {
            source_file: sourceFile,
            source_line: index + 1,
            end_source_line: cursor,
          },
        });
        index = cursor - 1;
      }
      return blocks;
    }

    function equationBlocksFromMarkdown(text: string, sourceFile: string) {
      const lines = text.split(/\r?\n/);
      const blocks: Array<{
        kind: "equation";
        line: number;
        end_line: number;
        id: string | null;
        caption: string | null;
        text: string;
        source: { source_file: string; source_line: number; end_source_line: number };
      }> = [];
      for (let index = 0; index < lines.length; index += 1) {
        if (lines[index].trim() !== "$$") continue;
        const body: string[] = [];
        let cursor = index + 1;
        while (cursor < lines.length && !lines[cursor].trim().startsWith("$$")) {
          body.push(lines[cursor]);
          cursor += 1;
        }
        const attrs = parseFigureAttributes((lines[cursor] || "").replace(/^\s*\$\$\s*/, ""));
        blocks.push({
          kind: "equation",
          line: index + 1,
          end_line: Math.min(lines.length, cursor + 1),
          id: attrs.id || null,
          caption: attrs.caption || null,
          text: body.join("\n"),
          source: {
            source_file: sourceFile,
            source_line: index + 1,
            end_source_line: Math.min(lines.length, cursor + 1),
          },
        });
        index = cursor;
      }
      return blocks;
    }

    function parseTableCaption(line: string) {
      const match = line.match(/^Table:\s+(.+?)(?:\s+\{([^}]*)\})?\s*$/);
      if (!match) return null;
      const attrs = parseFigureAttributes(match[2] || "");
      return {
        text: match[1].trim(),
        id: attrs.id || null,
      };
    }

    function splitMarkdownTableRow(line: string) {
      return line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim());
    }

    function renderMockTable(caption: { text: string; id: string | null }, tableLines: string[]) {
      const rows = tableLines.map(splitMarkdownTableRow);
      const headers = rows[0] || [];
      const bodyRows = rows.slice(2);
      const id = caption.id ? ` id="${escapeHtml(caption.id)}"` : "";
      const headerHtml = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
      const bodyHtml = bodyRows
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
        .join("");
      return `<table${id}><caption>${escapeHtml(caption.text)}</caption><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`;
    }

    function parseFigureAttributes(raw: string) {
      const attrs: Record<string, string> = {};
      const id = raw.match(/#([A-Za-z0-9_.:-]+)/)?.[1];
      if (id) attrs.id = id;
      for (const match of raw.matchAll(/\b(caption|float|fit|position)=["']([^"']+)["']/g)) {
        attrs[match[1]] = match[2];
      }
      return attrs;
    }

    function mediaFilesFromFigures(figures: Array<{ src: string | null; source: { source_file: string } | null }>) {
      const seen = new Set<string>();
      return figures.flatMap((figure) => {
        const src = figure.src || "";
        if (!src || src.startsWith("data:") || src.includes("://") || src.startsWith("#")) return [];
        const path = resolveRelativePath(figure.source?.source_file || "/workspace/market.md", src);
        if (seen.has(path)) return [];
        seen.add(path);
        return [{ path, hash: hash(src) }];
      });
    }

    function mockTransformEngines() {
      return [
        {
          name: "d2",
          execution: "external",
          available: false,
          bundled: false,
          installationLabel: "Install D2 locally",
          setupHint: "Choose a trusted d2 executable path.",
          securitySummary: "Runs only with explicit trust, timeout, and output limits.",
          adapterProfile: "d2-cli",
          diagnosticProfile: {
            versionProbe: "d2 --version",
            failureHint: "Check that the configured D2 executable exists and is trusted.",
            stderrHint: "D2 writes syntax and executable errors to stderr.",
            successRelated: ["External D2 probe succeeded."],
            failureRelated: ["External D2 probe failed."],
            cacheKeyIncludes: ["path", "input_mode", "timeout"],
          },
          defaultCommand: "d2",
          requiresExecution: true,
          preferenceKey: "transform.d2.path",
          inputModes: ["stdin", "file"],
          limits: {
            timeoutMs: 5000,
            maxTimeoutMs: 30000,
            maxInputBytes: 65536,
            maxOutputBytes: 1048576,
          },
          cacheScope: "external",
          exportTargets: ["html", "pdf", "docx", "pptx"],
        },
      ];
    }

    function expandIncludes(text: string, filePath = "/workspace/market.md", depth = 0, seen = new Set<string>()) {
      const compiledLines: string[] = [];
      const includeGraph: Array<{ parent: string; child: string; depth: number }> = [];
      const includedFiles = new Map<string, { path: string; hash: string }>();
      const diagnostics: unknown[] = [];
      for (const line of text.split(/\r?\n/)) {
        const target = includeTarget(line);
        if (!target) {
          compiledLines.push(line);
          continue;
        }
        const childPath = resolveRelativePath(filePath, target);
        includeGraph.push({ parent: normalizePath(filePath), child: childPath, depth });
        const file = files.get(childPath);
        if (!file) {
          diagnostics.push({ severity: "error", message: `Missing include file: ${childPath}`, source: childPath });
          continue;
        }
        includedFiles.set(childPath, { path: childPath, hash: file.hash });
        if (seen.has(childPath)) {
          diagnostics.push({ severity: "error", message: `Circular include detected: ${childPath}`, source: childPath });
          continue;
        }
        const child = expandIncludes(stripFrontMatter(file.text), childPath, depth + 1, new Set([...seen, childPath]));
        compiledLines.push(child.compiled);
        child.includeGraph.forEach((edge) => includeGraph.push(edge));
        child.includedFiles.forEach((included) => includedFiles.set(included.path, included));
        child.diagnostics.forEach((diagnostic) => diagnostics.push(diagnostic));
      }
      return {
        compiled: compiledLines.join("\n"),
        includeGraph,
        includedFiles: Array.from(includedFiles.values()),
        diagnostics,
      };
    }

    function compileMarkdown(text: string, filePath = "/workspace/market.md") {
      const expanded = expandIncludes(text, filePath);
      const compiled = injectGeneratedToc(expanded.compiled);
      const title = titleFromMarkdown(text);
      const status = statusFromMarkdown(text);
      const documentSet = frontMatterValue(text, "documentSet") || frontMatterValue(text, "document_set") || frontMatterValue(text, "set");
      const version = frontMatterValue(text, "version") || "1.0.0";
      const approvedBy = frontMatterValue(text, "approvedBy");
      const approvedAt = frontMatterValue(text, "approvedAt");
      const owner = frontMatterValue(text, "owner");
      const releaseTarget = frontMatterValue(text, "releaseTarget");
      const headings = headingsFromMarkdown(compiled);
      const citationReferences = citationReferencesFromMarkdown(compiled);
      const bibliography = bibliographyFromMarkdown(compiled, filePath);
      const duplicateKeys = duplicateBibliographyKeys(bibliography);
      const glossary = glossaryFromMarkdown(compiled);
      const indexTerms = indexTermsFromMarkdown(compiled);
      const aiSources = aiSourcesFromMarkdown(compiled);
      const aiAssistedSections = aiAssistedSectionsFromMarkdown(compiled);
      const comments = commentsFromMarkdown(compiled);
      const changeNotes = changeNotesFromMarkdown(compiled);
      const transformArtifacts = transformArtifactsFromMarkdown(compiled, filePath);
      const figureBlocks = figureBlocksFromMarkdown(compiled, filePath);
      const tableBlocks = tableBlocksFromMarkdown(compiled, filePath);
      const equationBlocks = equationBlocksFromMarkdown(compiled, filePath);
      const sourceHash = hash(text);
      const frontMatterScalars = frontMatterScalarMap(text);
      const projectVariables = projectVariableScalars(filePath);
      const metadata = {
        ...projectVariables,
        ...frontMatterScalars,
        title,
        status,
        version,
        ...(approvedBy ? { approvedBy } : {}),
        ...(approvedAt ? { approvedAt } : {}),
        ...(documentSet ? { documentSet, document_set: documentSet } : {}),
      };
      const diagnostics = expanded.diagnostics;
      const diagnosticLineIndex = compiled.split("\n").findIndex((line) => line.includes("DIAGNOSTIC_TARGET"));
      if (diagnosticLineIndex >= 0) {
        const line = compiled.split("\n")[diagnosticLineIndex] || "";
        diagnostics.push({
          severity: "warning",
          message: "Mock diagnostic target needs review.",
          source_file: filePath,
          line: diagnosticLineIndex + 1,
          column: Math.max(1, line.indexOf("DIAGNOSTIC_TARGET") + 1),
          end_line: diagnosticLineIndex + 1,
          end_column: Math.max(1, line.indexOf("DIAGNOSTIC_TARGET") + "DIAGNOSTIC_TARGET".length + 1),
          suggestion: "Resolve the marked diagnostic target before publishing.",
          related: ["mock-diagnostic"],
        });
      }
      const manifest = {
        document_title: title,
        document_version: version,
        status,
        approved_by: approvedBy || null,
        approved_at: approvedAt || null,
        owner: owner || null,
        release_target: releaseTarget || null,
        exported_at: new Date(0).toISOString(),
        source_hash: sourceHash,
        output_path: null,
        output_hash: null,
        included_files: expanded.includedFiles,
        media_files: mediaFilesFromFigures(figureBlocks),
        layout_sections: [],
        export_target: "html",
        export_options: {},
        transform_artifacts: transformArtifacts,
        progress_steps: [
          {
            id: "compile",
            label: "Compile document model",
            state: "complete",
            detail: "Browser mock compile completed.",
            work_units: 1,
          },
        ],
        diagnostics,
        source_map: [],
        app_version: "e2e-mock",
      };
      return {
        compiled_markdown: compiled,
        html: `${htmlFromMarkdown(compiled)}${transformArtifacts.map((artifact) => artifact.html).join("\n")}`,
        semantic: {
          title,
          status,
          headings,
          outline: headings,
          tables: tableBlocks.length,
          table_summaries: tableBlocks.map((table) => ({
            line: table.line,
            id: table.id,
            caption: table.caption,
            rows: table.rows.length,
            columns: table.headers,
            formulas: [],
          })),
          figures: figureBlocks.length,
          equations: equationBlocks.length,
          citations: citationReferences,
          citation_references: citationReferences,
          duplicate_bibliography_keys: duplicateKeys,
          glossary,
          layout_directives: [],
          comments,
          change_notes: changeNotes,
          ai_sources: aiSources,
          ai_assisted_sections: aiAssistedSections,
          labels: [],
          cross_references: [],
        },
        document_ast: {
          metadata: { ...metadata, source_hash: sourceHash },
          blocks: [
            ...headings.map((heading) => ({
              kind: "heading",
              level: heading.level,
              text: heading.text,
              anchor: heading.anchor,
              line: heading.line,
              end_line: heading.line,
              source: null,
            })),
            ...tableBlocks,
            ...figureBlocks,
            ...equationBlocks,
          ],
        },
        paged_document: { sections: [] },
        diagnostics,
        include_graph: expanded.includeGraph,
        source_map: [],
        metadata,
        bibliography,
        index_terms: indexTerms,
        formula_graph: [],
        formula_dependency_edges: [],
        transform_artifacts: transformArtifacts,
        export_manifest: manifest,
      };
    }

    async function invoke(cmd: string, args: Record<string, unknown> = {}) {
      if (cmd === "plugin:store|load") {
        const path = String(args.path || "settings.json");
        if (!storesByPath.has(path)) storesByPath.set(path, new Map());
        const rid = storeId;
        storeId += 1;
        storeResources.set(rid, storesByPath.get(path) as Map<string, unknown>);
        return rid;
      }
      if (cmd === "plugin:store|get") {
        const store = storeResources.get(args.rid as number);
        const key = String(args.key || "");
        const exists = Boolean(store?.has(key));
        return [exists ? store?.get(key) : undefined, exists];
      }
      if (cmd === "plugin:store|set") {
        const store = storeResources.get(args.rid as number);
        if (store) store.set(String(args.key || ""), args.value);
        persistE2eState();
        return null;
      }
      if (cmd === "plugin:store|save") {
        persistE2eState();
        return null;
      }
      if (cmd === "plugin:store|has") return Boolean(storeResources.get(args.rid as number)?.has(String(args.key || "")));
      if (cmd === "plugin:store|clear") {
        storeResources.get(args.rid as number)?.clear();
        persistE2eState();
        return null;
      }
      if (cmd.startsWith("plugin:store|")) return null;
      if (cmd === "list_citation_sources") return { associated_dir: "/workspace/.neditor/sources", manifest_path: "/workspace/.neditor/sources/manifest.json", sources: [] };
      if (cmd === "list_preview_themes") return [{ id: "dark", name: "dark", source: "bundled", cssPath: "/themes/dark.css", description: null }];
      // Commands that return lists: the real backend never answers null.
      if (["list_trusted_engines", "list_installed_csl_styles", "collect_workspace_tasks", "find_backlinks", "find_unlinked_mentions", "list_suggestions", "search_workspace", "list_preview_themes", "drain_cli_open_queue", "read_audit_log", "warmup_transforms"].includes(cmd)) return [];
      if (cmd === "plugin:event|listen") {
        const eventName = args.event as string;
        const handler = args.handler as number;
        eventListeners.set(eventName, [...(eventListeners.get(eventName) || []), handler]);
        return handler;
      }
      if (cmd === "plugin:event|unlisten") {
        const eventName = args.event as string;
        const id = args.eventId as number;
        eventListeners.set(
          eventName,
          (eventListeners.get(eventName) || []).filter((listenerId) => listenerId !== id),
        );
        return null;
      }
      if (cmd === "plugin:window|set_title") return null;
      if (cmd === "plugin:dialog|open") {
        return dialogSelections.length ? dialogSelections.shift() : "/workspace/market.md";
      }
      if (cmd === "plugin:dialog|save") {
        return dialogSelections.length ? dialogSelections.shift() : "/workspace/market.md";
      }
      if (cmd === "plugin:dialog|message") return confirmResponses.length ? (confirmResponses.shift() ? "Ok" : "Cancel") : "Ok";
      if (cmd === "plugin:dialog|confirm") return confirmResponses.length ? confirmResponses.shift() : true;
      if (cmd === "pending_cli_open_paths") return [];
      if (cmd === "list_transform_handler_installers") {
        return [
          {
            id: "mock-transform-handlers",
            label: "Mock transform handlers",
            platform: "test",
            manager: "mock",
            summary: "Mock installer plan for browser workflow tests.",
            installable: false,
            requires_admin: false,
            estimatedDownloadSize: "0 MB",
            installLocation: "/workspace/.neditor/handlers",
            engine_names: ["calc", "sql", "xlsx"],
            commands: [],
            handlers: ["calc", "sql", "xlsx"],
            notes: [],
          },
        ];
      }
      if (cmd === "default_markdown_reader_plan") {
        return {
          supported: true,
          applied: false,
          platform: "test",
          appName: "NEditor",
          fileExtensions: ["md", "markdown", "mdown", "mkd"],
          message: "NEditor is available as a Markdown reader.",
          commands: [],
          manual_steps: [],
        };
      }
      if (cmd === "configure_default_markdown_reader") {
        const enabled = Boolean(args?.request && (args.request as { enabled?: boolean }).enabled);
        return {
          supported: true,
          applied: enabled,
          platform: "test",
          appName: "NEditor",
          fileExtensions: ["md", "markdown", "mdown", "mkd"],
          message: enabled ? "NEditor is configured as the default Markdown reader." : "Default Markdown reader integration is disabled.",
          commands: [],
          manual_steps: [],
        };
      }
      if (cmd === "create_support_bundle") {
        const output = typeof args?.request?.output === "string" ? args.request.output : undefined;
        return {
          schema: "neditor.ned-support-bundle.v1",
          workspace: args?.request?.workspace || ".",
          writtenTo: output,
          privacy: {
            documentContentIncluded: false,
            secretsIncluded: false,
            note: "This bundle includes setup status, command paths, report paths, and release evidence summaries only.",
          },
          doctor: { status: "ready", warnings: [] },
          releaseReadiness: {
            status: "current-host-ready-with-external-gaps",
            releaseReady: false,
            evidenceGaps: [{ id: "mock-gap", status: "pending" }],
            failures: [],
          },
          specCompletion: {
            status: "partial-with-release-risks",
            summary: { totalRows: 115, completeRows: 9, openRows: 106 },
            openRows: [{ specSection: "Mock", requirementArea: "Mock gap", status: "Partial" }],
          },
          releaseActionPlan: {
            status: "ready-to-send",
            readyToSendCount: 1,
            workItems: [
              { id: "release-signing", detail: "Return signing proof.", runbooks: [{ path: "runbooks/release-signing.md" }] },
              { id: "homebrew-cask", detail: "Return final cask.", runbooks: [{ path: "runbooks/homebrew-release.md" }] },
            ],
          },
          specActionPlan: {
            status: "ready-to-send",
            readyToSendCount: 2,
            workOrders: [
              { id: "001-manual-review", specSection: "Layout", requirementArea: "Manual QA", classification: "manual-review", runbooks: ["runbooks/manual-review.md"] },
              { id: "002-platform-proof", specSection: "Packaging", requirementArea: "Windows proof", classification: "cross-platform-evidence", runbooks: ["runbooks/platform-evidence.md"] },
              { id: "003-accessibility", specSection: "Accessibility", requirementArea: "Assistive tech", classification: "manual-review", runbooks: ["runbooks/manual-review.md"] },
            ],
          },
          releaseCandidate: {
            status: "stale",
            releaseable: false,
            candidateDir: ".tmp/release-candidate",
            summary: { artifacts: 3, evidenceGaps: 1, checkStatus: "passed" },
          },
          engineProbe: {
            status: "complete",
            summary: { installed: 10, missingLocal: 0, incompatible: 0, invalidExternalEvidence: 0 },
            engines: [{ key: "pikchr", name: "Pikchr", status: "installed" }],
          },
          evidenceReports: [
            { id: "platform-evidence", status: "accepted", bucket: "ready" },
            { id: "google-docs-import", status: "pending-google-drive-authorization", bucket: "attention" },
          ],
          evidenceReportSummary: { total: 2, ready: 1, attention: 1, missing: 0, failed: 0 },
          recommendations: [
            "Default Markdown reader automation is unavailable on this host; use manual setup.",
            "Regenerate the stale release candidate with pnpm run release:local after the latest commit and evidence updates.",
            "Assign 3 spec-completion work order(s) to owners and ingest returned evidence before claiming spec closure.",
            "Collect or refresh 1 release evidence report(s) before production publishing.",
          ],
        };
      }
      if (cmd === "write_desktop_ui_smoke_report") return null;
      if (cmd === "desktop_workflow_smoke_enabled") return false;
      if (cmd === "write_desktop_workflow_smoke_report") return null;
      if (cmd === "read_file") {
        return readMockFile(args.path as string);
      }
      if (cmd === "save_file") {
        const request = args.request as { path: string; text: string };
        const path = normalizePath(request.path);
        setFile(path, request.text);
        return readMockFile(path);
      }
      if (cmd === "file_metadata") {
        const path = normalizePath(args.path as string);
        const file = files.get(path);
        return {
          path,
          exists: Boolean(file),
          hash: file?.hash || null,
          modified: file?.modified || null,
        };
      }
      if (cmd === "rename_file") {
        const request = args.request as { from: string; to: string };
        const from = normalizePath(request.from);
        const to = normalizePath(request.to);
        const file = readMockFile(from);
        files.delete(from);
        setFile(to, file.text);
        return readMockFile(to);
      }
      if (cmd === "duplicate_file") {
        const request = args.request as { from: string; to: string };
        const source = readMockFile(request.from);
        const to = normalizePath(request.to);
        setFile(to, source.text);
        return readMockFile(to);
      }
      if (cmd === "reveal_path") {
        revealedPaths.push(normalizePath(args.path as string));
        return null;
      }
      if (cmd === "prepare_local_agent_handoff") {
        const request = args.request as { profile_id: string; prompt_markdown: string; workspace_path?: string | null };
        const command = request.profile_id === "claude-code-cli" ? "claude" : request.profile_id === "opencode-cli" ? "opencode" : "codex";
        const label = request.profile_id === "claude-code-cli" ? "Claude Code" : request.profile_id === "opencode-cli" ? "OpenCode" : "Codex";
        const workspacePath = normalizePath(request.workspace_path || "/workspace");
        const handoffPath = `${workspacePath}/.neditor/agent-handoffs/neditor-${request.profile_id}-e2e.md`;
        setFile(handoffPath, request.prompt_markdown);
        return {
          profile_id: request.profile_id,
          label,
          command,
          available: true,
          executable_path: `/usr/local/bin/${command}`,
          workspace_path: workspacePath,
          response_path: handoffPath.replace(/\.md$/, "-response.md"),
          handoff_path: handoffPath,
          launch_command: [command],
          instructions: [`Start ${label} from the workspace path below.`],
          warnings: [],
        };
      }
      if (cmd === "compile_document_with_options") {
        const request = args.request as { text: string; file_path?: string | null };
        if (compileDelayMs > 0) await delay(compileDelayMs);
        return compileMarkdown(request.text, request.file_path || "/workspace/market.md");
      }
      if (cmd === "list_transform_engines") return mockTransformEngines();
      if (cmd === "inspect_native_tts") {
        return {
          engines: [
            {
              id: "browser-speech",
              label: "Browser speech",
              available: true,
              detail: "Browser speech synthesis is available in the mocked runtime.",
            },
            {
              id: "macos-say",
              label: "macOS Say",
              available: false,
              detail: "macOS Say is not available in the browser workflow mock.",
            },
            {
              id: "supertonic-cli",
              label: "Supertonic CLI",
              available: true,
              detail: "Supertonic CLI mock is available after model consent.",
            },
          ],
        };
      }
      if (cmd === "download_tts_model") {
        const request = args.request as { model: string; approximate_size: string; storage_path: string; acknowledged?: boolean };
        if (!request.acknowledged) throw new Error("Model download requires explicit acknowledgement.");
        return {
          engine: "supertonic-cli",
          message: `Mock download queued for ${request.model} (${request.approximate_size}) at ${request.storage_path}`,
        };
      }
      if (cmd === "read_text_aloud") {
        const request = args.request as { engine: string; text: string; model_download_acknowledged?: boolean; model_storage_path?: string };
        if (request.engine === "supertonic-cli" && !request.model_download_acknowledged) {
          throw new Error("Supertonic speech requires model download acknowledgement.");
        }
        return {
          engine: request.engine,
          message: `Mock read ${request.text.length} characters${request.model_storage_path ? ` from ${request.model_storage_path}` : ""}`,
        };
      }
      // Trust lives in the backend store, not in the transform request.
      if (cmd === "trust_external_engine") return void trustedEnginePaths.add(String(args.engine_path));
      if (cmd === "revoke_external_engine") return void trustedEnginePaths.delete(String(args.engine_path));
      if (cmd === "run_external_transform") {
        const request = args.request as { name: string; engine_path?: string; trusted?: boolean; input_mode?: string; timeout_ms?: number };
        if (!request.engine_path) throw new Error(`${request.name} engine path is not configured.`);
        if (!trustedEnginePaths.has(request.engine_path)) throw new Error(`${request.name} external transform is not trusted.`);
        if (request.engine_path.includes("missing")) throw new Error(`${request.name} executable not found at ${request.engine_path}.`);
        return {
          diagnostics: [
            {
              message: `${request.name} probe ok via ${request.input_mode || "stdin"} with timeout ${request.timeout_ms || 0}`,
            },
          ],
          cache_key: `${request.name}:${request.engine_path}:${request.input_mode || "stdin"}:${request.timeout_ms || 0}`,
        };
      }
      if (cmd === "list_workspace_files") {
        const request = args.request as { root: string };
        const root = normalizePath(request.root).replace(/\/$/, "");
        const folders = new Set<string>();
        const entries = Array.from(files.keys()).flatMap((path) => {
          if (!path.startsWith(`${root}/`)) return [];
          const relativePath = path.slice(root.length + 1);
          const parts = relativePath.split("/");
          if (parts.length > 1) {
            folders.add(parts[0]);
          }
          return [
            {
              path,
              name: titleFromPath(path),
              relative_path: relativePath,
              kind: titleFromPath(path).split(".").pop() || "file",
              depth: parts.length - 1,
            },
          ];
        });
        if (!entries.length) throw new Error(`Mock workspace not found: ${root}`);
        return [
          ...Array.from(folders).map((folder) => ({
            path: `${root}/${folder}`,
            name: folder,
            relative_path: folder,
            kind: "directory",
            depth: 0,
          })),
          ...entries,
        ].sort((left, right) => left.relative_path.localeCompare(right.relative_path));
      }
      if (cmd === "list_snapshots") {
        const request = args.request as { file_path?: string | null; storage?: string | null };
        const filePath = request.file_path ? normalizePath(request.file_path) : null;
        const root = snapshotRoot(filePath, request.storage);
        return Array.from(snapshots.entries())
          .filter(([path, item]) => path.startsWith(`${root}/`) && (!filePath || item.sourcePath === filePath))
          .map(([path, item]) => snapshotListItem(path, item))
          .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)));
      }
      if (cmd === "get_git_status") {
        const path = args.path ? normalizePath(args.path as string) : "";
        if (path.includes("/no-git/") || path.endsWith("/no-git.md")) {
          return {
            inside_repo: false,
            branch: null,
            dirty: false,
            summary: ["outside Git repository"],
          };
        }
        return {
          inside_repo: true,
          branch: "main",
          dirty: false,
          summary: releaseTags.length ? [`tag ${releaseTags[releaseTags.length - 1]}`] : ["clean working tree"],
        };
      }
      if (cmd === "git_history") {
        return [
          { revision: "abc123def456", subject: "Update market report", author: "NEditor", date: "2026-05-20T00:00:00Z" },
          { revision: "001122334455", subject: "Initial market report", author: "NEditor", date: "2026-05-19T00:00:00Z" },
        ];
      }
      if (cmd === "git_diff") return "diff --git a/market.md b/market.md\n+Mock diff for browser workflow\n";
      if (cmd === "commit_document_changes") return null;
      if (cmd === "tag_release") {
        const request = args.request as { tag: string };
        releaseTags.push(request.tag);
        persistE2eState();
        return request.tag;
      }
      if (cmd === "restore_git_revision") {
        const request = args.request as { path: string; revision: string };
        const text = `---\ntitle: Market Entry Report\nstatus: draft\n---\n\n# Market Entry Report\n\nRestored from ${request.revision}.\n`;
        setFile(request.path, text);
        return readMockFile(request.path);
      }
      if (cmd === "start_file_watcher") {
        const request = args.request as { root: string; open_roots?: string[]; included?: string[] };
        const rootPath = normalizePath(request.root);
        const rootFile = files.get(rootPath);
        const openRootFiles = (request.open_roots || []).map((path) => {
          const normalizedPath = normalizePath(path);
          const file = files.get(normalizedPath);
          return {
            path: normalizedPath,
            exists: Boolean(file),
            hash: file?.hash || null,
            modified: file?.modified || null,
            role: "root",
          };
        });
        const includedFiles = (request.included || []).map((path) => {
          const normalizedPath = normalizePath(path);
          const file = files.get(normalizedPath);
          return {
            path: normalizedPath,
            exists: Boolean(file),
            hash: file?.hash || null,
            modified: file?.modified || null,
            role: "include",
          };
        });
        return {
          paths: [
            {
              path: rootPath,
              exists: Boolean(rootFile),
              hash: rootFile?.hash || null,
              modified: rootFile?.modified || null,
              role: "root",
            },
            ...openRootFiles,
            ...includedFiles,
          ],
          native_watcher: true,
          watcher_error: null,
        };
      }
      if (cmd === "stop_file_watcher") return null;
      if (cmd === "prepare_for_export") {
        const request = args.request as { text: string; target?: string; options?: { includeManifest?: boolean } };
        const response = compileMarkdown(request.text);
        const diagnostics: Array<{
          severity: "error" | "warning";
          message: string;
          source_file: string;
          line: number;
          column: number;
          end_line: number;
          end_column: number;
          suggestion: string;
          related: string[];
        }> = [];
        const approvedMetadata =
          /^status:\s*(approved|published)\s*$/m.test(request.text) &&
          /^approvedBy:\s*\S.+$/m.test(request.text) &&
          /^approvedAt:\s*\S.+$/m.test(request.text) &&
          /^owner:\s*\S.+$/m.test(request.text) &&
          /^releaseTarget:\s*\S.+$/m.test(request.text);
        if ((request.target || "html") === "pptx" && !approvedMetadata) {
          diagnostics.push({
            severity: "error",
            message: "PPTX export requires approved metadata before writing.",
            source_file: "/workspace/market.md",
            line: 3,
            column: 1,
            end_line: 3,
            end_column: 16,
            suggestion: "Set status to approved or published and add approvedBy, approvedAt, owner, and releaseTarget before exporting a presentation.",
            related: ["target:pptx", "missing:release-metadata"],
          });
        }
        const pendingAiLine =
          response.semantic.ai_sources.find((source) => source.status !== "human-reviewed")?.line ||
          response.semantic.ai_assisted_sections.find((section) => section.status !== "human-reviewed")?.line;
        if (request.options?.includeProvenance !== false && pendingAiLine) {
          diagnostics.push({
            severity: "warning",
            message: "Document has AI-assisted sections that are not human-reviewed.",
            source_file: "/workspace/market.md",
            line: pendingAiLine,
            column: 1,
            end_line: pendingAiLine,
            end_column: 2,
            suggestion: "Mark AI source blocks and AI-assisted section markers as human-reviewed after review.",
            related: ["ai-provenance"],
          });
        }
        const progressSteps = [
          ...response.export_manifest.progress_steps,
          {
            id: "render",
            label: `Render ${request.target || "html"} artifact`,
            state: "pending",
            detail: "Browser mock export readiness completed before writing.",
            work_units: 1,
          },
        ];
        return {
          ready: diagnostics.length === 0,
          error_count: diagnostics.filter((diagnostic) => diagnostic.severity === "error").length,
          warning_count: diagnostics.filter((diagnostic) => diagnostic.severity === "warning").length,
          info_count: request.target === "pptx" ? 1 : 0,
          source_map: [],
          paged_document: response.paged_document,
          diagnostics,
          manifest: {
            ...response.export_manifest,
            export_target: request.target || "html",
            export_options: request.options || {},
            progress_steps: progressSteps,
          },
          progress_steps: progressSteps,
        };
      }
      if (cmd === "cleanup_ai_paste") {
        const request = args.request as {
          text: string;
          add_provenance?: boolean;
          mark_as_draft?: boolean;
          insert_citation_todos?: boolean;
        };
        const issues = ["Normalized AI paste in browser workflow test."];
        let cleanedMarkdown = `Cleaned AI output\n\n${request.text.trim()}`;
        if (request.insert_citation_todos && /\d|revenue|growth|market|report/i.test(cleanedMarkdown)) {
          cleanedMarkdown = `${cleanedMarkdown} <!-- TODO: citation needed -->`;
          issues.push("Inserted 1 citation TODO marker.");
        }
        if (request.mark_as_draft) {
          cleanedMarkdown = `<!-- ai-assisted: status=needs-review | reviewedBy= | reviewedAt= | source=AI paste cleanup | promptSummary=AI paste cleanup review required -->\n\n${cleanedMarkdown}`;
          issues.push("Marked inserted content as draft.");
        }
        const provenanceBlock = request.add_provenance
          ? "```ai-source\nprovider: unknown\nmodel: unknown\ndate: 2026-05-20\npromptSummary: AI paste cleanup\nreviewedBy: \nstatus: needs-review\n```"
          : null;
        if (provenanceBlock) {
          cleanedMarkdown = `${cleanedMarkdown}\n\n${provenanceBlock}`;
        }
        return {
          cleaned_markdown: cleanedMarkdown,
          issues,
          provenance_block: provenanceBlock,
        };
      }
      if (cmd === "create_snapshot") {
        const request = args.request as { text: string; file_path?: string | null; label?: string | null; storage?: string | null };
        const filePath = request.file_path ? normalizePath(request.file_path) : null;
        const snapshotText = filePath && files.has(filePath) ? files.get(filePath)!.text : request.text;
        const root = snapshotRoot(filePath, request.storage);
        const label = (request.label || "snapshot").replace(/[^a-z0-9_-]/gi, "") || "snapshot";
        const ordinal = String(snapshots.size + 1).padStart(3, "0");
        const snapshotPath = `${root}/20260520T0000${ordinal}Z-${label}.md`;
        const createdAt = `2026-05-20T00:00:${String(snapshots.size + 1).padStart(2, "0")}Z`;
        const compiled = compileMarkdown(snapshotText, filePath || "/workspace/market.md");
        snapshots.set(snapshotPath, {
          text: snapshotText,
          hash: hash(snapshotText),
          modified: createdAt,
          metadata_path: snapshotPath.replace(/\.md$/, ".json"),
          created_at: createdAt,
          label,
          sourcePath: filePath,
          documentVersion: String(compiled.metadata.version || "unversioned"),
          status: String(compiled.semantic.status || "draft"),
          author: frontMatterValue(snapshotText, "author") || null,
          includeGraphHash: hash(JSON.stringify(compiled.include_graph)),
        });
        persistE2eState();
        return { snapshot_path: snapshotPath, metadata_path: snapshotPath.replace(/\.md$/, ".json"), hash: hash(snapshotText) };
      }
      if (cmd === "restore_snapshot") {
        const request = args.request as { snapshot_path: string; file_path?: string | null; storage?: string | null };
        const snapshotPath = normalizePath(request.snapshot_path);
        const item = snapshots.get(snapshotPath);
        const filePath = request.file_path ? normalizePath(request.file_path) : null;
        if (!snapshotPath.endsWith(".md")) throw new Error("Snapshot restore requires a Markdown snapshot file.");
        if (!snapshotPath.startsWith(`${snapshotRoot(filePath, request.storage)}/`)) throw new Error("Snapshot restore path must stay inside the configured snapshot store.");
        if (!item) throw new Error("Snapshot restore requires matching snapshot metadata.");
        if (item.sourcePath !== filePath) throw new Error("Snapshot metadata does not match the active document.");
        return { path: snapshotPath, text: item.text, hash: item.hash, modified: item.modified };
      }
      if (cmd === "export_document") {
        const request = args.request as { output_path: string; target?: string; options?: { includeManifest?: boolean } };
        if (request.output_path.includes("fail")) throw new Error(`Mock export writer failed for ${request.output_path}`);
        const manifestPath = request.options?.includeManifest === false ? null : `${request.output_path}.manifest.json`;
        const progressSteps = [
          {
            id: "compile",
            label: "Compile document model",
            state: "complete",
            detail: "Browser mock compile completed.",
            work_units: 1,
          },
          {
            id: "render",
            label: `Render ${request.target || "html"} artifact`,
            state: "complete",
            detail: `Target artifact path: ${request.output_path}`,
            work_units: 1,
          },
        ];
        return {
          output_path: request.output_path,
          manifest_path: manifestPath,
          progress_steps: progressSteps,
          diagnostics: [
            {
              severity: "info",
              message: `Mock ${request.target || "html"} export wrote ${request.output_path}`,
              source_file: "/workspace/market.md",
              line: null,
              column: null,
              end_line: null,
              end_column: null,
              suggestion: null,
              related: manifestPath ? [manifestPath] : [],
            },
          ],
        };
      }
      if (cmd === "export_markdown_tables") {
        const request = args.request as { markdown: string; output_path: string; format: string; table_index?: number | null };
        setFile(request.output_path, [`format=${request.format}`, `table_index=${request.table_index ?? 0}`, request.markdown].join("\n"));
        return {
          exported_tables: request.markdown.trim() ? 1 : 0,
          output_path: request.output_path,
          manifest_path: null,
        };
      }
      return null;
    }

    window.__NEDITOR_E2E__ = {
      queueDialogSelection(path: string | null) {
        dialogSelections.push(path);
      },
      queueConfirmResponse(value: boolean) {
        confirmResponses.push(value);
      },
      setCompileDelay(value: number) {
        compileDelayMs = Math.max(0, Number(value) || 0);
      },
      getFile(path: string) {
        return readMockFile(path).text;
      },
      setFile(path: string, text: string) {
        setFile(path, text);
      },
      deleteFile(path: string) {
        files.delete(normalizePath(path));
        persistE2eState();
      },
      emitFileWatch(path: string, kind = "modify") {
        const listeners = eventListeners.get("neditor-file-watch-event") || [];
        for (const listenerId of listeners) {
          const callback = callbacks.get(listenerId) as ((event: unknown) => void) | undefined;
          callback?.({
            event: "neditor-file-watch-event",
            payload: { paths: [normalizePath(path)], kind },
          });
        }
      },
      revealedPaths() {
        return [...revealedPaths];
      },
      setClipboardText(text: string, mime = "text/plain") {
        clipboardText = text;
        clipboardMime = mime;
      },
    };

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
    class MockSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onend: (() => void) | null = null;

      start() {
        window.setTimeout(() => {
          const result = {
            isFinal: true,
            length: 1,
            0: {
              transcript:
                "Create a client proposal for Acme. The audience is the executive team. Focus on a fast first draft.",
            },
          };
          this.onresult?.({
            resultIndex: 0,
            results: { length: 1, 0: result },
          } as unknown as Event);
          this.onend?.();
        }, 10);
      }

      stop() {
        this.onend?.();
      }

      abort() {
        this.onend?.();
      }
    }
    const speechWindow = window as typeof window & {
      SpeechRecognition?: typeof MockSpeechRecognition;
      webkitSpeechRecognition?: typeof MockSpeechRecognition;
    };
    speechWindow.SpeechRecognition = MockSpeechRecognition;
    speechWindow.webkitSpeechRecognition = MockSpeechRecognition;
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    Object.defineProperty(navigator, "permissions", {
      value: {
        query: async () => ({
          state: "granted",
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() {
            return true;
          },
        }),
      },
      configurable: true,
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        read: async () =>
          clipboardText
            ? [
                {
                  types: clipboardMime === "text/html" ? ["text/html", "text/plain"] : ["text/plain"],
                  getType: async (type: string) => new Blob([type === "text/html" ? clipboardText : clipboardText.replace(/<[^>]+>/g, "")], { type }),
                },
              ]
            : [],
        readText: async () => clipboardText.replace(/<[^>]+>/g, ""),
        writeText: async (text: string) => {
          clipboardText = text;
          clipboardMime = "text/plain";
        },
      },
      configurable: true,
    });
    window.isTauri = true;
  });
}
