import { test } from "node:test";
import { strictEqual } from "node:assert";
import { mergeReviewFiles, rebuildAnchor } from "../src/stores/review.js";
import { makeAnchor } from "../src/lib/review/anchors.js";
import type { ReviewFile, Thread } from "../src/lib/review/threads.js";

function thread(id: string, updatedAt: string, bodies: string[]): Thread {
  return {
    id,
    anchor: makeAnchor("text", 0, 1, ""),
    status: "open",
    tags: [],
    createdAt: "2026-01-01",
    updatedAt,
    messages: bodies.map((body, index) => ({
      id: `${id}-m${index + 1}`,
      author: { kind: "human", name: "a" },
      at: "2026-01-01",
      body,
      kind: "comment",
    })),
  };
}

function file(threads: Thread[]): ReviewFile {
  return { version: 1, docPath: "a.md", threads, memory: [], dismissed: [] };
}

test("the newer thread wins and messages merge by id", () => {
  const local = file([thread("t1", "2026-02-01", ["local newer"])]);
  const disk = file([thread("t1", "2026-01-01", ["disk old", "shared"])]);
  const merged = mergeReviewFiles(local, disk);
  strictEqual(merged.threads.length, 1);
  const messages = merged.threads[0].messages.map((message) => message.body);
  strictEqual(messages.includes("local newer"), true);
  strictEqual(messages.includes("shared"), true);
  strictEqual(messages.includes("disk old"), false, "the same message id takes the newer body");
});

test("a disk-only thread survives", () => {
  const merged = mergeReviewFiles(file([thread("t1", "2026-01-01", ["a"])]), file([thread("t2", "2026-01-01", ["b"])]));
  strictEqual(merged.threads.length, 2);
});

test("dismissed hashes union", () => {
  const local = { ...file([]), dismissed: ["x"] };
  const disk = { ...file([]), dismissed: ["y"] };
  strictEqual(mergeReviewFiles(local, disk).dismissed.sort().join(","), "x,y");
});

test("an anchor rebuilds from a tracked range unless it was emptied", () => {
  const anchor = makeAnchor("hello world", 0, 5, "H1");
  const rebuilt = rebuildAnchor(anchor, { from: 6, to: 11, touched: false }, "intro hello world");
  strictEqual(rebuilt.exact, "hello");
  strictEqual(rebuilt.headingPath, "H1");
  const touched = rebuildAnchor(anchor, { from: 0, to: 5, touched: true }, "changed");
  strictEqual(touched, anchor);
});
