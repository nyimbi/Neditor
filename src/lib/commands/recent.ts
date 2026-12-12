const STORAGE_KEY = "neditor.recentCommands";

/** Move `id` to the front of the list and keep at most `cap` entries. */
export function pushRecent(list: string[], id: string, cap = 5): string[] {
  return [id, ...list.filter((entry) => entry !== id)].slice(0, cap);
}

/** The persisted recent command ids; empty when storage is unavailable. */
export function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveRecent(list: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable: recents stay in memory only.
  }
}
