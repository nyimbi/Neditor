import { StateEffect, StateField, type Transaction } from "@codemirror/state";

export interface TrackedRange {
  from: number;
  to: number;
  touched: boolean;
}

export const trackRange = StateEffect.define<{ id: string; from: number; to: number }>();
export const untrackRange = StateEffect.define<string>();

function touchedByChange(transaction: Transaction, range: TrackedRange): boolean {
  const { from, to } = range;
  const empty = from === to;
  let touched = false;
  transaction.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    if (touched) return;
    if (toA > fromA) {
      // A deletion (or the replaced part of a replacement) intersects the range.
      if (empty ? fromA < from && toA > to : fromA < to && toA > from) touched = true;
    } else if (toB > fromB && from < fromB && fromB < to) {
      // An insertion strictly inside the range.
      touched = true;
    }
  });
  return touched;
}

export const trackedRanges = StateField.define<ReadonlyMap<string, TrackedRange>>({
  create: () => new Map<string, TrackedRange>(),
  update(value, transaction) {
    let next: Map<string, TrackedRange> | null = null;
    const editable = () => next ?? (next = new Map(value));
    for (const effect of transaction.effects) {
      if (effect.is(trackRange)) {
        editable().set(effect.value.id, { from: effect.value.from, to: effect.value.to, touched: false });
      } else if (effect.is(untrackRange)) {
        editable().delete(effect.value);
      }
    }
    if (transaction.docChanged && (next ?? value).size) {
      const ranges = editable();
      for (const [id, range] of ranges) {
        const from = transaction.changes.mapPos(range.from, 1);
        const to = Math.max(from, transaction.changes.mapPos(range.to, -1));
        const touched = range.touched || touchedByChange(transaction, range);
        ranges.set(id, { from, to, touched });
      }
    }
    return next ?? value;
  },
});
