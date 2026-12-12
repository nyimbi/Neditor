import { registerCommand } from "../commands/registry.js";

/** Register the mail merge command. Returns its disposer. */
export function registerMergeCommands(open: () => void): () => void {
  return registerCommand({
    id: "export.mailMerge",
    title: "Mail merge",
    category: "Export",
    keywords: ["merge", "mail", "letters", "csv"],
    enabled: () => true,
    run: () => open(),
  });
}
