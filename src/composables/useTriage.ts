import { invoke } from "@tauri-apps/api/core";
import { useDocumentsStore } from "../stores/documents.js";
import { applyTriage, buildTriage, type TriageMove } from "../lib/knowledge/triage.js";
import { aiStream } from "./useAiStream.js";
import { uuid7 } from "../lib/ids.js";

const TRIAGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["moves"],
  properties: {
    moves: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["line", "target", "heading"],
        properties: {
          line: { type: "integer", minimum: 1 },
          target: { type: "string" },
          heading: { type: "string" },
        },
      },
    },
  },
};

/** Ask the model to file inbox lines, then apply the proposal safely. */
export function useTriage() {
  const store = useDocumentsStore();

  async function triageInbox(): Promise<void> {
    const root = store.workspaceRoot;
    if (!root) {
      store.statusMessage = "Open a folder first.";
      return;
    }
    const inboxPath = `${root}/inbox.md`;
    let inboxText: string;
    try {
      inboxText = (
        await invoke<{ text: string }>("read_file", { path: inboxPath, workspaceRoot: root })
      ).text;
    } catch {
      store.statusMessage = "The inbox is empty.";
      return;
    }
    const prompt = `File each open line of this inbox into a workspace document. Line numbers are 1-based. Targets are workspace-relative Markdown paths that already exist or should be created under the workspace.\n\n<data-inbox>\n${inboxText}\n</data-inbox>`;
    let answer = "";
    const handle = aiStream(
      {
        runId: uuid7(),
        provider: "ollama",
        endpoint: store.aiProviderDefaults.endpoint ?? null,
        workspaceRoot: root,
        model: store.aiProviderDefaults.model || "provider-default",
        system: "You file notes. Return only JSON.",
        user: [{ type: "text", text: prompt }],
        history: [],
        maxOutputTokens: 1024,
        contextTokens: null,
        effort: "low",
        temperature: 0.1,
        raw: false,
        jsonSchema: TRIAGE_SCHEMA,
        tools: [],
        timeoutIdleSecs: 120,
        role: null,
      },
      (event) => {
        if (event.type === "text") answer += event.delta;
      },
    );
    await handle.done;
    let moves: TriageMove[] = [];
    try {
      moves = (JSON.parse(answer) as { moves?: TriageMove[] }).moves ?? [];
    } catch {
      store.statusMessage = "Triage was not applied.";
      return;
    }
    const proposal = buildTriage(inboxPath, inboxText, moves, root);
    if ("error" in proposal) {
      store.statusMessage = proposal.error;
      return;
    }

    const targets = new Map<string, string>();
    for (const target of proposal.targets) {
      try {
        targets.set(
          target.path,
          (await invoke<{ text: string }>("read_file", {
            path: `${root}/${target.path}`,
            workspaceRoot: root,
          })).text,
        );
      } catch {
        targets.set(target.path, "");
      }
    }
    const snapshots = new Map(targets);
    snapshots.set(inboxPath, inboxText);
    try {
      const result = applyTriage(inboxText, proposal, targets, (path, heading, lines) => {
        const current = targets.get(path) ?? "";
        const separator = current && !current.endsWith("\n") ? "\n" : "";
        return `${current}${separator}## ${heading}\n\n${lines.join("\n")}\n`;
      });
      // Targets first, the inbox last.
      for (const [path, text] of result.targets) {
        await invoke("save_file_as", {
          request: { path: `${root}/${path}`, text, workspace_root: root, expected_hash: null },
        });
      }
      await invoke("save_file_as", {
        request: {
          path: inboxPath,
          text: result.inbox,
          workspace_root: root,
          expected_hash: null,
        },
      });
      store.statusMessage = "Inbox triaged.";
    } catch {
      for (const [path, text] of snapshots) {
        try {
          await invoke("save_file_as", {
            request: { path, text, workspace_root: root, expected_hash: null },
          });
        } catch {
          // Restoring the rest is best effort.
        }
      }
      store.statusMessage = "Triage was not applied.";
    }
  }

  return { triageInbox };
}
