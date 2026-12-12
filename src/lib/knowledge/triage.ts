export interface TriageMove {
  /** 1-based line in the inbox. */
  line: number;
  /** Workspace-relative target file. */
  target: string;
  heading: string;
}

export interface TriageTarget {
  path: string;
  heading: string;
  lines: string[];
}

export interface TriageProposal {
  inbox: { path: string; remove: { line: number; text: string }[] };
  targets: TriageTarget[];
}

function isInside(target: string, workspaceRoot: string): boolean {
  if (!target.trim() || target.startsWith("/") || /^[a-zA-Z]:/.test(target)) return false;
  const root = workspaceRoot.replace(/\\/g, "/").replace(/\/+$/, "");
  const normalized = `${root}/${target}`.replace(/\\/g, "/").split("/");
  const parts: string[] = [];
  for (const part of normalized) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/").startsWith(root.split("/").filter(Boolean).join("/"));
}

/**
 * Turn model moves into one proposal. A target outside the workspace is an
 * error, and each removed inbox line keeps its text so a later edit cannot
 * make triage delete the wrong line.
 */
export function buildTriage(
  inboxPath: string,
  inboxText: string,
  moves: TriageMove[],
  workspaceRoot: string,
): TriageProposal | { error: string } {
  const lines = inboxText.split("\n");
  const targets = new Map<string, TriageTarget>();
  const remove: { line: number; text: string }[] = [];
  for (const move of moves) {
    if (!isInside(move.target, workspaceRoot)) {
      return { error: `Target is outside the workspace: ${move.target}` };
    }
    const text = lines[move.line - 1];
    if (text === undefined) continue;
    remove.push({ line: move.line, text });
    const key = `${move.target}#${move.heading}`;
    const entry = targets.get(key) ?? { path: move.target, heading: move.heading, lines: [] };
    entry.lines.push(text);
    targets.set(key, entry);
  }
  return { inbox: { path: inboxPath, remove }, targets: [...targets.values()] };
}

/**
 * Apply a proposal to current texts. Each removed line is matched by text
 * from its recorded line onward, so lines added since the proposal survive.
 */
export function applyTriage(
  inboxText: string,
  proposal: TriageProposal,
  targets: Map<string, string>,
  appendToTarget: (path: string, heading: string, lines: string[]) => string,
): { inbox: string; targets: Map<string, string> } {
  const lines = inboxText.split("\n");
  const removed = new Set<number>();
  for (const entry of proposal.inbox.remove) {
    for (let index = entry.line - 1; index < lines.length; index += 1) {
      if (removed.has(index)) continue;
      if (lines[index] === entry.text) {
        removed.add(index);
        break;
      }
    }
  }
  const nextInbox = lines.filter((_, index) => !removed.has(index)).join("\n");
  const nextTargets = new Map(targets);
  for (const target of proposal.targets) {
    const current = nextTargets.get(target.path) ?? "";
    nextTargets.set(target.path, appendToTarget(target.path, target.heading, target.lines) || current);
  }
  return { inbox: nextInbox, targets: nextTargets };
}
