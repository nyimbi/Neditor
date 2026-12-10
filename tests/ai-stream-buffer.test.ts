import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { StreamBuffer } from "../src/lib/ai/streamBuffer.js";

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeoutFn: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeoutFn: (handle: unknown) => {
      timers.delete(handle as number);
    },
    advance(ms: number) {
      now += ms;
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= now)
        .sort((a, b) => a[1].at - b[1].at);
      for (const [id, timer] of due) {
        if (timers.delete(id)) timer.fn();
      }
    },
    pending: () => timers.size,
  };
}

test("deltas batch and flush at most once per interval", () => {
  const clock = fakeClock();
  const flushed: string[] = [];
  const buffer = new StreamBuffer((text) => flushed.push(text), {
    intervalMs: 50,
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  buffer.push("he");
  buffer.push("llo");
  deepStrictEqual(flushed, []);
  clock.advance(49);
  deepStrictEqual(flushed, []);
  clock.advance(1);
  deepStrictEqual(flushed, ["hello"]);
  buffer.push(" again");
  clock.advance(50);
  deepStrictEqual(flushed, ["hello", " again"]);
});

test("a delta after the interval flushes immediately", () => {
  const clock = fakeClock();
  const flushed: string[] = [];
  const buffer = new StreamBuffer((text) => flushed.push(text), {
    intervalMs: 50,
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  clock.advance(120);
  buffer.push("late");
  deepStrictEqual(flushed, ["late"]);
});

test("flush forces the buffered text out for Done", () => {
  const clock = fakeClock();
  const flushed: string[] = [];
  const buffer = new StreamBuffer((text) => flushed.push(text), {
    intervalMs: 50,
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  buffer.push("partial");
  buffer.flush();
  deepStrictEqual(flushed, ["partial"]);
  clock.advance(100);
  deepStrictEqual(flushed, ["partial"]);
});

test("dispose cancels the pending flush and ignores later pushes", () => {
  const clock = fakeClock();
  const flushed: string[] = [];
  const buffer = new StreamBuffer((text) => flushed.push(text), {
    intervalMs: 50,
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  buffer.push("queued");
  strictEqual(clock.pending(), 1);
  buffer.dispose();
  strictEqual(clock.pending(), 0);
  buffer.push("late");
  buffer.flush();
  clock.advance(100);
  deepStrictEqual(flushed, []);
});
