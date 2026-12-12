export interface FindQuery {
  text: string;
  replace: string;
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  skipCodeAndUrls: boolean;
}

export interface FindMatch {
  from: number;
  to: number;
  insert: string;
}

export interface FindRange {
  from: number;
  to: number;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Move past one code point (a zero-length match must not loop). */
function advanceCodePoint(text: string, index: number): number {
  if (index >= text.length) return index + 1;
  const code = text.codePointAt(index) ?? 0;
  return index + (code > 0xffff ? 2 : 1);
}

function expandReplacement(match: RegExpExecArray, replacement: string): string {
  const prepared = replacement.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
  return prepared.replace(/\$(\$|&|\d{1,2}|<[^>]+>)/g, (_whole, token: string) => {
    if (token === "$") return "$";
    if (token === "&") return match[0];
    if (token.startsWith("<")) {
      return match.groups?.[token.slice(1, -1)] ?? "";
    }
    return match[Number(token)] ?? "";
  });
}

function overlaps(match: FindMatch, ranges: FindRange[]): boolean {
  return ranges.some((range) => match.from < range.to && range.from < match.to);
}

/**
 * Matches of `query` inside `range`, skipping `excluded` ranges. Plain text
 * is matched literally; in regex mode the replacement expands capture
 * groups. Returns `{ error }` for an invalid pattern.
 */
export function findMatches(
  doc: string,
  query: FindQuery,
  range: FindRange,
  excluded: FindRange[] = [],
  limit = 5000,
): FindMatch[] | { error: string } {
  if (!query.text) return [];
  let pattern = query.regex ? query.text : escapeRegExp(query.text);
  if (query.wholeWord) {
    pattern = `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`;
  }
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, `gum${query.caseSensitive ? "" : "i"}`);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  const from = Math.max(0, Math.min(range.from, doc.length));
  const to = Math.max(from, Math.min(range.to, doc.length));
  const haystack = doc.slice(from, to);
  const matches: FindMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(haystack)) !== null) {
    const matchFrom = from + match.index;
    const matchTo = matchFrom + match[0].length;
    const candidate: FindMatch = {
      from: matchFrom,
      to: matchTo,
      insert: query.regex ? expandReplacement(match, query.replace) : query.replace,
    };
    if (!overlaps(candidate, excluded)) {
      matches.push(candidate);
      if (matches.length >= limit) break;
    }
    if (match[0].length === 0) {
      regex.lastIndex = advanceCodePoint(haystack, regex.lastIndex);
    }
  }
  return matches;
}
