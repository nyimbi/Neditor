import { registerCommand } from "../commands/registry.js";

/** Register note.capture, file.openToday and ai.triageInbox. */
export function registerKnowledgeCommands(deps: {
  openCapture: () => void;
  openToday: () => void;
  triageInbox: () => void;
}): () => void {
  const disposers = [
    registerCommand({
      id: "note.capture",
      title: "Capture a note",
      category: "Insert",
      keywords: ["note", "capture", "inbox"],
      keys: "Mod-Alt-n",
      enabled: () => true,
      run: () => deps.openCapture(),
    }),
    registerCommand({
      id: "file.openToday",
      title: "Open today's note",
      category: "File",
      keywords: ["daily", "today", "note"],
      keys: "Mod-Shift-d",
      enabled: () => true,
      run: () => deps.openToday(),
    }),
    registerCommand({
      id: "ai.triageInbox",
      title: "Triage inbox",
      category: "AI",
      keywords: ["triage", "inbox", "notes"],
      enabled: () => true,
      run: () => deps.triageInbox(),
    }),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}
