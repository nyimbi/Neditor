import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { collectReviewItems, type ReviewInputs } from "../src/lib/review/queue.js";
import { makeAnchor } from "../src/lib/review/anchors.js";
import type { Thread } from "../src/lib/review/threads.js";
import type { Section } from "../src/lib/editor/structure.js";

function section(id: string, from: number, to: number): Section {
  return { id, level: 1, title: id, from, to, bodyFrom: from, parentId: null, partial: false };
}

function thread(id: string, body: string, status: Thread["status"] = "open"): Thread {
  return {
    id,
    anchor: makeAnchor("Some text here.", 0, 4, ""),
    status,
    tags: [],
    createdAt: "2026",
    updatedAt: "2026",
    messages: [{ id: `${id}-m`, author: { kind: "human", name: "a" }, at: "2026", body, kind: "comment" }],
  };
}

function inputs(overrides: Partial<ReviewInputs> = {}): ReviewInputs {
  return {
    doc: "Some text here.\n\nAnother {{todo: source needed}} line.",
    sections: [section("H1", 0, 20), section("H2", 21, 100)],
    threads: [],
    resolutions: new Map(),
    hunks: [],
    suggestions: [],
    diagnostics: [],
    aiFindings: [],
    dismissed: [],
    ...overrides,
  };
}

test("an open thread becomes a comment item", () => {
  const items = collectReviewItems(inputs({ threads: [thread("t1", "Please tighten.")] }));
  const comment = items.find((item) => item.source === "comment");
  strictEqual(comment?.id, "comment:t1");
  strictEqual(comment?.severity, "warning");
  strictEqual(comment?.title, "Please tighten.");
  deepStrictEqual(comment?.actions, ["jump", "reply", "resolve"]);
  strictEqual(comment?.sectionId, "H1");
});

test("a resolved thread is left out", () => {
  const items = collectReviewItems(inputs({ threads: [thread("t1", "Done.", "resolved")] }));
  strictEqual(items.some((item) => item.source === "comment"), false);
});

test("a pending hunk becomes a proposal item", () => {
  const items = collectReviewItems(
    inputs({
      hunks: [
        {
          id: "p1",
          runId: "r",
          docId: "d",
          baseRevision: 0,
          target: { from: 5, to: 9 },
          original: "",
          replacement: "",
          warnings: [],
          hunks: [
            { id: "h1", from: 0, to: 2, before: "ab", after: "New line", status: "pending" },
            { id: "h2", from: 2, to: 4, before: "cd", after: "x", status: "accepted" },
          ],
        },
      ],
    }),
  );
  const proposal = items.find((item) => item.source === "proposal");
  strictEqual(proposal?.id, "proposal:h1");
  strictEqual(proposal?.from, 5);
  strictEqual(proposal?.to, 7);
  deepStrictEqual(proposal?.actions, ["jump", "accept", "reject"]);
});

test("suggestions add one readiness blocker", () => {
  const items = collectReviewItems(
    inputs({
      suggestions: [
        { id: "s1", kind: "insert", author: "a", at: null, from: 0, to: 1, textFrom: 1, textTo: 3 },
        { id: "s2", kind: "delete", author: "a", at: null, from: 5, to: 6, textFrom: 6, textTo: 8 },
      ],
    }),
  );
  strictEqual(items.filter((item) => item.source === "suggestion").length, 2);
  const readiness = items.filter((item) => item.source === "readiness");
  strictEqual(readiness.length, 1);
  strictEqual(readiness[0].severity, "blocker");
  strictEqual(readiness[0].title, "Pending suggestions");
});

test("diagnostics map severity and citation source", () => {
  const base = { related: [], suggestion: null };
  const items = collectReviewItems(
    inputs({
      diagnostics: [
        { ...base, severity: "error", message: "Broken link", line: 1 },
        { ...base, severity: "warning", message: "Missing bibliography key doe2024", line: 2 },
        { ...base, severity: "info", message: "Note", line: 3 },
      ],
    }),
  );
  const first = items.find((item) => item.id === "diagnostic:0");
  strictEqual(first?.severity, "blocker");
  strictEqual(items.find((item) => item.id === "diagnostic:1")?.source, "citation");
  strictEqual(items.find((item) => item.id === "diagnostic:2")?.severity, "info");
  strictEqual(first?.from, 0);
});

test("a todo directive becomes an item", () => {
  const items = collectReviewItems(inputs());
  const todo = items.find((item) => item.source === "todo");
  strictEqual(todo?.title, "{{todo: source needed}}");
  strictEqual(todo?.from, inputs().doc.indexOf("{{todo"));
});

test("duplicates are dropped and dismissed findings are marked", () => {
  const items = collectReviewItems(
    inputs({
      aiFindings: [
        { id: "f1", severity: "info", title: "Same", from: 3, to: 4 },
        { id: "f1", severity: "info", title: "Same", from: 3, to: 4 },
        { id: "f2", severity: "info", title: "Other", from: 6, to: 7 },
      ],
      dismissed: ["f2"],
    }),
  );
  const ai = items.filter((item) => item.source === "aiPass");
  strictEqual(ai.length, 2);
  strictEqual(ai.find((item) => item.id === "aiPass:f2")?.status, "dismissed");
});

test("blockers sort first, then position, then unpositioned last", () => {
  const items = collectReviewItems(
    inputs({
      suggestions: [{ id: "s1", kind: "insert", author: "a", at: null, from: 0, to: 1, textFrom: 1, textTo: 3 }],
      aiFindings: [
        { id: "noPos", severity: "info", title: "No position" },
        { id: "pos", severity: "info", title: "Positioned", from: 2, to: 3 },
      ],
    }),
  );
  strictEqual(items[0].severity, "blocker");
  const info = items.filter((item) => item.severity === "info");
  strictEqual(info[0].id, "aiPass:pos");
  strictEqual(info[1].id, "aiPass:noPos");
});
