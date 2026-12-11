export interface Anchor {
  line: number;
  top: number;
}

/**
 * Build a monotonic line-to-top map for the preview.
 *
 * Anchors are sorted by line and any entry that is not strictly greater than
 * the previous kept one (in both line and top) is dropped - a floated figure
 * can report an anchor above an earlier one. The map always starts at
 * `{ line: 1, top: 0 }` and ends at `{ line: lineCount + 1, top: height }`.
 */
export function buildScrollMap(raw: Anchor[], lineCount: number, height: number): Anchor[] {
  if (lineCount <= 0) return [{ line: 1, top: 0 }];
  const sorted = [...raw].sort((a, b) => a.line - b.line || a.top - b.top);
  const kept: Anchor[] = [];
  for (const anchor of sorted) {
    if (anchor.line <= 1 || anchor.line >= lineCount + 1) continue;
    const previous = kept[kept.length - 1];
    if (previous && !(anchor.line > previous.line && anchor.top > previous.top)) continue;
    kept.push({ line: anchor.line, top: anchor.top });
  }
  return [{ line: 1, top: 0 }, ...kept, { line: lineCount + 1, top: height }];
}

/** The index of the last anchor whose value is at most `value`. */
function segment(values: number[], value: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (values[mid] <= value) low = mid;
    else high = mid - 1;
  }
  return low;
}

function interpolate(map: Anchor[], value: number, from: "line" | "top"): number {
  const to = from === "line" ? "top" : "line";
  const values = map.map((anchor) => anchor[from]);
  const clamped = Math.min(Math.max(value, values[0]), values[values.length - 1]);
  const index = segment(values, clamped);
  if (index >= map.length - 1) return map[map.length - 1][to];
  const a = map[index];
  const b = map[index + 1];
  const span = b[from] - a[from];
  if (span === 0) return a[to];
  const ratio = (clamped - a[from]) / span;
  return a[to] + ratio * (b[to] - a[to]);
}

/** Vertical offset for a (possibly fractional) source line. */
export function topForLine(map: Anchor[], line: number): number {
  return interpolate(map, line, "line");
}

/** Source line for a vertical offset. */
export function lineForTop(map: Anchor[], top: number): number {
  return interpolate(map, top, "top");
}
