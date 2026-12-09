import { Annotation } from "@codemirror/state";

/** Marks a transaction forwarded from the peer pane, so it is not forwarded again. */
export const syncFromPeer = Annotation.define<boolean>();

export interface MinimalChange {
  from: number;
  to: number;
  insert: string;
}

function isHighSurrogate(code: number) {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number) {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * The smallest single change turning `a` into `b`, or null when they are equal.
 * Boundaries back off so a surrogate pair is never split.
 */
export function minimalChange(a: string, b: string): MinimalChange | null {
  if (a === b) return null;
  const max = Math.min(a.length, b.length);
  let prefix = 0;
  while (prefix < max && a.charCodeAt(prefix) === b.charCodeAt(prefix)) prefix += 1;
  let suffix = 0;
  while (
    suffix < max - prefix &&
    a.charCodeAt(a.length - 1 - suffix) === b.charCodeAt(b.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  let from = prefix;
  let to = a.length - suffix;
  if (from > 0 && isHighSurrogate(a.charCodeAt(from - 1))) from -= 1;
  if (to > from && isLowSurrogate(a.charCodeAt(to))) to += 1;
  return { from, to, insert: b.slice(from, b.length - (a.length - to)) };
}
