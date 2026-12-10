export interface CommandContext {
  docId: string;
  hasSelection: boolean;
  workspaceOpen: boolean;
}

export interface Command {
  id: `${string}.${string}`;
  title: string;
  category: "File" | "Edit" | "AI" | "Insert" | "Review" | "Export" | "Format" | "View";
  keywords: string[];
  /** Optional palette subtitle. */
  description?: string;
  /** Present when the command also appears in the slash insert picker. */
  slash?: {
    name: string;
    description: string;
    icon: string;
    markdown?: string | null;
  };
  /** CodeMirror key notation, for example `Mod-Shift-a`. */
  keys?: string;
  enabled(ctx: CommandContext): boolean;
  run(ctx: CommandContext): void | Promise<void>;
}

const commands = new Map<string, Command>();
const commandsByKey = new Map<string, string>();

/** Modifiers sorted, key lowercased, so `Shift-Mod-A` and `Mod-Shift-a` match. */
export function normalizeKey(keys: string): string {
  const parts = keys.split("-").filter(Boolean);
  if (!parts.length) return "";
  const key = parts[parts.length - 1].toLowerCase();
  const modifiers = parts.slice(0, -1).sort();
  return [...modifiers, key].join("-");
}

/** Register a command; throws on a duplicate id or key binding. */
export function registerCommand(command: Command): () => void {
  if (commands.has(command.id)) {
    throw new Error(`Command ${command.id} is already registered`);
  }
  const normalized = command.keys ? normalizeKey(command.keys) : null;
  if (normalized) {
    const owner = commandsByKey.get(normalized);
    if (owner) throw new Error(`Key ${normalized} is already bound to ${owner}`);
  }
  commands.set(command.id, command);
  if (normalized) commandsByKey.set(normalized, command.id);
  return () => {
    commands.delete(command.id);
    if (normalized && commandsByKey.get(normalized) === command.id) commandsByKey.delete(normalized);
  };
}

export function listCommands(): Command[] {
  return [...commands.values()].sort(
    (left, right) => left.category.localeCompare(right.category) || left.title.localeCompare(right.title),
  );
}

export async function runCommand(id: string, ctx: CommandContext): Promise<boolean> {
  const command = commands.get(id);
  if (!command || !command.enabled(ctx)) return false;
  await command.run(ctx);
  return true;
}
