import { getCurrentScope, onScopeDispose } from "vue";
import { registerCommand, type Command } from "../lib/commands/registry.js";
import type { AiIntent } from "../lib/ai/runTypes.js";
import type { EditorSession } from "../lib/editor/session.js";
import { useAiRun } from "./useAiRun.js";
import { useDocumentsStore } from "../stores/documents.js";
import { defaultScope } from "../lib/ai/scope.js";

export function useAiCommands(options: {
  session: EditorSession;
  openSettings: () => void;
  openHandoff: () => void;
}) {
  const store = useDocumentsStore();
  const aiRunStore = useAiRun(options.session);
  const aiRun = aiRunStore;

  function openBar() {
    options.session.apply({ changes: [], userEvent: "input.ai" });
    store.statusMessage = "Opened AI bar";
  }

  function startIntent(intent: AiIntent) {
    if (!store.ai.inline) return;
    const snapshot = options.session.snapshot();
    const selectionEmpty = snapshot.selection.from === snapshot.selection.to;
    const scope = defaultScope(intent, selectionEmpty);
    void aiRun.start({
      intent,
      scope,
      instruction: "",
      includeRedacted: false,
    });
  }

  const commands: Command[] = [
    {
      id: "ai.openBar",
      title: "Ask AI",
      category: "AI",
      keywords: [],
      keys: "Mod-j",
      enabled: () => store.documents.length > 0 && store.ai.inline,
      run: () => openBar(),
    },
    {
      id: "ai.continue",
      title: "Continue writing",
      category: "AI",
      keywords: [],
      enabled: () => store.documents.length > 0 && store.ai.inline,
      run: () => startIntent("continue"),
    },
    {
      id: "ai.rewrite",
      title: "Rewrite selection",
      category: "AI",
      keywords: [],
      enabled: () => store.documents.length > 0 && store.ai.inline,
      run: () => startIntent("rewrite"),
    },
    {
      id: "ai.tighten",
      title: "Tighten selection",
      category: "AI",
      keywords: [],
      enabled: () => store.documents.length > 0 && store.ai.inline,
      run: () => startIntent("tighten"),
    },
    {
      id: "ai.expand",
      title: "Expand selection",
      category: "AI",
      keywords: [],
      enabled: () => store.documents.length > 0 && store.ai.inline,
      run: () => startIntent("expand"),
    },
    {
      id: "ai.summarize",
      title: "Summarise selection",
      category: "AI",
      keywords: [],
      enabled: () => store.documents.length > 0 && store.ai.inline,
      run: () => startIntent("summarize"),
    },
  ];

  const disposers = commands.map((command) => registerCommand(command));
  // Each mounted app registers once; dispose with its scope so a remount
  // in tests does not collide.
  if (getCurrentScope()) {
    onScopeDispose(() => {
      for (const dispose of disposers) dispose();
    });
  }

  return { aiRun, commands };
}
