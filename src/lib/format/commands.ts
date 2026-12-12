import { registerCommand } from "../commands/registry.js";

/** Register the style inspector command. Returns its disposer. */
export function registerFormatCommands(open: () => void): () => void {
  return registerCommand({
    id: "format.inspect",
    title: "Inspect styles",
    category: "Format",
    keywords: ["style", "format", "profile", "inspector"],
    enabled: () => true,
    run: () => open(),
  });
}
