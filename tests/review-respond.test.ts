import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  parseResponse,
  respondContextInput,
  threadContextText,
} from "../src/lib/review/respond.js";
import { makeAnchor } from "../src/lib/review/anchors.js";
import type { Thread } from "../src/lib/review/threads.js";

const section = "The budget is 100.\nThe team is small.";

function thread(): Thread {
  return {
    id: "t1",
    anchor: makeAnchor(section, 0, 19, ""),
    status: "open",
    tags: [],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [
      { id: "m1", author: { kind: "human", name: "ada" }, at: "2026", body: "Is the budget right?", kind: "comment" },
    ],
  };
}

test("a null edit parses", () => {
  const parsed = parseResponse(
    JSON.stringify({ reply: "Yes.", edit: null, unaddressed: [] }),
    section,
  );
  strictEqual("error" in parsed, false);
  if (!("error" in parsed)) {
    strictEqual(parsed.edit, null);
    deepStrictEqual(parsed.unaddressed, []);
  }
});

test("a unique find keeps the edit", () => {
  const parsed = parseResponse(
    JSON.stringify({ reply: "Updated.", edit: { find: "The team is small.", replace: "The team is 10." }, unaddressed: [] }),
    section,
  );
  if ("error" in parsed) throw new Error(parsed.error);
  deepStrictEqual(parsed.edit, { find: "The team is small.", replace: "The team is 10." });
});

test("find twice drops the edit with a notice", () => {
  const parsed = parseResponse(
    JSON.stringify({ reply: "Updated.", edit: { find: "The", replace: "A" }, unaddressed: [] }),
    section,
  );
  if ("error" in parsed) throw new Error(parsed.error);
  strictEqual(parsed.edit, null);
  strictEqual(parsed.notice?.includes("2 times"), true);
});

test("find outside the section drops the edit", () => {
  const parsed = parseResponse(
    JSON.stringify({ reply: "Updated.", edit: { find: "Not here", replace: "x" }, unaddressed: [] }),
    section,
  );
  if ("error" in parsed) throw new Error(parsed.error);
  strictEqual(parsed.edit, null);
  strictEqual(parsed.notice?.includes("not in the section"), true);
});

test("malformed JSON is an error", () => {
  const parsed = parseResponse("{not json", section);
  strictEqual("error" in parsed, true);
});

test("the context carries the thread and the quoted text", () => {
  const text = threadContextText(thread());
  strictEqual(text.includes("ada (comment): Is the budget right?"), true);
  strictEqual(text.includes("Quoted when the comment was made: The budget is 100."), true);
  const input = respondContextInput({
    docText: section,
    sections: [],
    target: { from: 0, to: 19 },
    thread: thread(),
  });
  strictEqual(input.thread, text);
  strictEqual(input.scope, "section");
});
