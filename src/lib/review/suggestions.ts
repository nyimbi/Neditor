export type SuggestionKind = "delete" | "insert";

export interface Suggestion {
  id: string;
  kind: SuggestionKind;
  author: string;
  at: string | null;
  /** Start of the whole marker. */
  from: number;
  /** End of the whole marker. */
  to: number;
  /** Start of the suggested text. */
  textFrom: number;
  /** End of the suggested text. */
  textTo: number;
}

export interface SuggestionChange {
  from: number;
  to: number;
  insert: string;
}

const OPEN: Record<SuggestionKind, string> = {
  delete: "<!--suggest-delete:",
  insert: "<!--suggest-insert:",
};
const END: Record<SuggestionKind, string> = {
  delete: "<!--/suggest-delete-->",
  insert: "<!--/suggest-insert-->",
};
const CLOSE = "-->";

function parseMeta(meta: string): { id: string; author: string; at: string | null } {
  const space = meta.indexOf(" ");
  const id = (space < 0 ? meta : meta.slice(0, space)).trim();
  let rest = space < 0 ? "" : meta.slice(space + 1);
  if (rest.startsWith("author:")) rest = rest.slice("author:".length);
  else return { id, author: "unknown", at: null };
  const atIndex = rest.indexOf(" at:");
  if (atIndex < 0) return { id, author: rest, at: null };
  const at = rest.slice(atIndex + 4).trim();
  return { id, author: rest.slice(0, atIndex), at: at || null };
}

/**
 * Parse suggestion markers. Ids are any run without a space (uuid7 or the
 * old 12-hex ids); a marker without a closing end marker is ignored.
 */
export function parseSuggestions(doc: string): Suggestion[] {
  const out: Suggestion[] = [];
  for (const kind of ["delete", "insert"] as const) {
    let search = 0;
    for (;;) {
      const start = doc.indexOf(OPEN[kind], search);
      if (start < 0) break;
      const close = doc.indexOf(CLOSE, start);
      if (close < 0) break;
      const meta = doc.slice(start + OPEN[kind].length, close);
      if (!meta.includes(" ")) {
        search = start + 1;
        continue;
      }
      const textFrom = close + CLOSE.length;
      const textTo = doc.indexOf(END[kind], textFrom);
      if (textTo < 0) break;
      const { id, author, at } = parseMeta(meta);
      out.push({
        id,
        kind,
        author,
        at,
        from: start,
        to: textTo + END[kind].length,
        textFrom,
        textTo,
      });
      search = textTo + END[kind].length;
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/**
 * Changes for accepting or rejecting the given ids ("all" for every
 * suggestion). Returned from the end of the document so they apply in order.
 * Accept keeps inserted text and removes deleted text; reject does the reverse.
 */
export function resolveChanges(
  doc: string,
  ids: string[] | "all",
  accept: boolean,
): SuggestionChange[] {
  const suggestions = parseSuggestions(doc);
  const chosen =
    ids === "all" ? suggestions : suggestions.filter((suggestion) => ids.includes(suggestion.id));
  return chosen
    .map((suggestion) => {
      const keep = (suggestion.kind === "insert") === accept;
      return {
        from: suggestion.from,
        to: suggestion.to,
        insert: keep ? doc.slice(suggestion.textFrom, suggestion.textTo) : "",
      };
    })
    .sort((a, b) => b.from - a.from);
}

/**
 * Write a suggestion marker. Text containing either end marker cannot be
 * wrapped and throws `suggestion.nested`.
 */
export function suggestionMarkers(
  kind: SuggestionKind,
  text: string,
  id: string,
  author: string,
  at: string,
): string {
  if (text.includes(END.delete) || text.includes(END.insert)) {
    throw new Error("suggestion.nested");
  }
  return `${OPEN[kind]}${id} author:${author} at:${at}${CLOSE}${text}${END[kind]}`;
}
