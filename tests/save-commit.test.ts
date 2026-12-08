import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { createDebouncedTextCommit, type DebouncedTextCommitScheduler } from "../src/lib/debounce.js";

function fakeScheduler() {
  let nextHandle = 1;
  const jobs = new Map<number, { callback: () => void; delayMs: number }>();
  const scheduler: DebouncedTextCommitScheduler = {
    setTimeout(callback, delayMs) {
      const handle = nextHandle;
      nextHandle += 1;
      jobs.set(handle, { callback, delayMs });
      return handle;
    },
    clearTimeout(handle) {
      jobs.delete(handle);
    },
  };
  return {
    scheduler,
    jobs,
    runNext() {
      const entry = [...jobs.entries()][0];
      if (!entry) return;
      jobs.delete(entry[0]);
      entry[1].callback();
    },
  };
}

test("typing in A and switching to B before the delay leaves B byte-identical and A updated", () => {
  const documents = new Map([
    ["A", "A original"],
    ["B", "B original"],
  ]);
  const fake = fakeScheduler();
  const debounce = createDebouncedTextCommit((docId, text) => documents.set(docId, text), fake.scheduler, 80);

  debounce.schedule("A", "A edited");
  // Switching to B flushes A before B becomes active.
  debounce.flush();

  strictEqual(documents.get("A"), "A edited");
  strictEqual(documents.get("B"), "B original");
  strictEqual(fake.jobs.size, 0);
});

test("a pending pair for another document is committed before the new one is scheduled", () => {
  const commits: Array<[string, string]> = [];
  const fake = fakeScheduler();
  const debounce = createDebouncedTextCommit((docId, text) => commits.push([docId, text]), fake.scheduler, 80);

  debounce.schedule("A", "A edited");
  debounce.schedule("B", "B edited");
  deepStrictEqual(commits, [["A", "A edited"]]);
  strictEqual(fake.jobs.size, 1);

  fake.runNext();
  deepStrictEqual(commits, [
    ["A", "A edited"],
    ["B", "B edited"],
  ]);
});

test("flush with nothing pending commits nothing", () => {
  const commits: Array<[string, string]> = [];
  const fake = fakeScheduler();
  const debounce = createDebouncedTextCommit((docId, text) => commits.push([docId, text]), fake.scheduler, 80);

  debounce.flush();
  deepStrictEqual(commits, []);

  debounce.schedule("A", "A edited");
  debounce.flush();
  deepStrictEqual(commits, [["A", "A edited"]]);

  debounce.flush();
  deepStrictEqual(commits, [["A", "A edited"]]);
});
