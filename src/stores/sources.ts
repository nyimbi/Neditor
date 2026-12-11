import { defineStore } from "pinia";
import type { Source } from "../lib/grounding/sources.js";
import type { IndexStatus } from "../lib/ipc/index.js";

const STORAGE_KEY = "neditor.sources";

interface Persisted {
  /** Pinned source hashes per document id. */
  pins: Record<string, string[]>;
  /** Excluded source hashes per document id. */
  excluded: Record<string, string[]>;
}

interface SearchResult {
  used: Source[];
  omitted: Source[];
  status: IndexStatus | null;
}

function load(): Persisted {
  const empty: Persisted = { pins: {}, excluded: {} };
  if (typeof localStorage === "undefined") return empty;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    return { pins: parsed.pins ?? {}, excluded: parsed.excluded ?? {} };
  } catch {
    return empty;
  }
}

function persist(state: Persisted): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ pins: state.pins, excluded: state.excluded }),
  );
}

/**
 * Source pins and exclusions, persisted per document in local storage.
 */
export const useSourcesStore = defineStore("sources", {
  state: (): Persisted & { lastSearch: SearchResult | null } => ({
    ...load(),
    lastSearch: null,
  }),
  actions: {
    persist() {
      persist({ pins: this.pins, excluded: this.excluded });
    },
    pin(docId: string, hash: string) {
      const list = this.pins[docId] ?? [];
      if (list.includes(hash)) return;
      this.pins = { ...this.pins, [docId]: [...list, hash] };
      this.persist();
    },
    unpin(docId: string, hash: string) {
      const list = this.pins[docId] ?? [];
      this.pins = { ...this.pins, [docId]: list.filter((h) => h !== hash) };
      this.persist();
    },
    exclude(docId: string, hash: string) {
      const list = this.excluded[docId] ?? [];
      if (list.includes(hash)) return;
      this.excluded = { ...this.excluded, [docId]: [...list, hash] };
      this.persist();
    },
    include(docId: string, hash: string) {
      const list = this.excluded[docId] ?? [];
      this.excluded = { ...this.excluded, [docId]: list.filter((h) => h !== hash) };
      this.persist();
    },
    setSearchResult(result: SearchResult) {
      this.lastSearch = result;
    },
    pinsFor(docId: string): string[] {
      return this.pins[docId] ?? [];
    },
    excludedFor(docId: string): Set<string> {
      return new Set(this.excluded[docId] ?? []);
    },
  },
});
