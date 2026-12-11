export interface CitationEntry {
  key: string;
  title: string;
  author?: string | null;
  issued?: string | null;
}

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function startsWithWord(text: string, query: string): boolean {
  return words(text).some((word) => word.startsWith(query));
}

/**
 * Rank bibliography entries for a query: key prefix first, then author words,
 * then title words, then year; ties by key.
 */
export function rankEntries(query: string, entries: CitationEntry[]): CitationEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries].sort((a, b) => a.key.localeCompare(b.key));
  const scored = entries.map((entry) => {
    let score = 0;
    if (entry.key.toLowerCase().startsWith(q)) score += 8;
    if (entry.author && startsWithWord(entry.author, q)) score += 3;
    if (startsWithWord(entry.title, q)) score += 2;
    if (entry.issued && entry.issued.startsWith(q)) score += 1;
    return { entry, score };
  });
  return scored
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.entry.key.localeCompare(b.entry.key))
    .map(({ entry }) => entry);
}
