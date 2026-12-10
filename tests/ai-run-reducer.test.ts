import { test } from "node:test";
import { deepStrictEqual, strictEqual, throws } from "node:assert";
import { reduceRun } from "../src/lib/ai/runReducer.js";
import type { Proposal, RunEvent, RunState } from "../src/lib/ai/runTypes.js";

function proposal(overrides: Partial<Proposal> = {}): Proposal {
  return {
    id: "proposal-1",
    runId: "run-1",
    docId: "doc-1",
    baseRevision: 3,
    target: { from: 10, to: 20 },
    original: "old text",
    replacement: "new text",
    hunks: [
      { id: "h1", from: 0, to: 3, before: "old", after: "new", status: "pending" },
      { id: "h2", from: 4, to: 8, before: "text", after: "words", status: "pending" },
    ],
    warnings: [],
    ...overrides,
  };
}

const STATES: Record<RunState["s"], RunState> = {
  preparing: { s: "preparing" },
  streaming: { s: "streaming", text: "hel" },
  review: { s: "review", proposal: proposal() },
  done: { s: "done", outcome: "applied" },
  cancelled: { s: "cancelled" },
  error: { s: "error", code: "ai.network", message: "down", retriable: true },
};

const EVENTS: Record<RunEvent["e"], RunEvent> = {
  started: { e: "started" },
  delta: { e: "delta", text: "lo" },
  proposed: { e: "proposed", proposal: proposal() },
  hunk: { e: "hunk", id: "h1", status: "accepted" },
  finish: { e: "finish" },
  cancel: { e: "cancel" },
  fail: { e: "fail", code: "ai.timeout", message: "slow", retriable: true },
};

const LEGAL = new Set([
  "preparing+started",
  "streaming+delta",
  "streaming+proposed",
  "review+hunk",
  "review+finish",
  "preparing+cancel",
  "streaming+cancel",
  "preparing+fail",
  "streaming+fail",
]);

test("each legal transition lands in the expected state", () => {
  deepStrictEqual(reduceRun({ s: "preparing" }, { e: "started" }), {
    s: "streaming",
    text: "",
  });
  deepStrictEqual(
    reduceRun({ s: "streaming", text: "hel" }, { e: "delta", text: "lo" }),
    { s: "streaming", text: "hello" },
  );
  const proposed = proposal();
  deepStrictEqual(reduceRun({ s: "streaming", text: "x" }, { e: "proposed", proposal: proposed }), {
    s: "review",
    proposal: proposed,
  });
  const review = reduceRun(
    { s: "review", proposal: proposal() },
    { e: "hunk", id: "h2", status: "rejected" },
  );
  strictEqual(review.s, "review");
  if (review.s === "review") {
    strictEqual(review.proposal.hunks[0].status, "pending");
    strictEqual(review.proposal.hunks[1].status, "rejected");
  }
  deepStrictEqual(reduceRun({ s: "preparing" }, { e: "cancel" }), { s: "cancelled" });
  deepStrictEqual(reduceRun({ s: "streaming", text: "x" }, { e: "cancel" }), { s: "cancelled" });
  deepStrictEqual(
    reduceRun({ s: "preparing" }, { e: "fail", code: "ai.network", message: "down", retriable: true }),
    { s: "error", code: "ai.network", message: "down", retriable: true },
  );
  deepStrictEqual(
    reduceRun({ s: "streaming", text: "x" }, { e: "fail", code: "ai.timeout", message: "slow", retriable: false }),
    { s: "error", code: "ai.timeout", message: "slow", retriable: false },
  );
});

test("the reducer does not mutate the previous proposal", () => {
  const before = proposal();
  const after = reduceRun({ s: "review", proposal: before }, { e: "hunk", id: "h1", status: "accepted" });
  strictEqual(before.hunks[0].status, "pending");
  strictEqual(after.s, "review");
  if (after.s === "review") strictEqual(after.proposal.hunks[0].status, "accepted");
});

test("finish yields applied, partial, and rejected outcomes", () => {
  const withStatuses = (statuses: Proposal["hunks"][number]["status"][]) => ({
    s: "review" as const,
    proposal: proposal({
      hunks: statuses.map((status, index) => ({
        id: `h${index + 1}`,
        from: 0,
        to: 1,
        before: "a",
        after: "b",
        status,
      })),
    }),
  });
  deepStrictEqual(reduceRun(withStatuses(["accepted", "accepted"]), { e: "finish" }), {
    s: "done",
    outcome: "applied",
  });
  deepStrictEqual(reduceRun(withStatuses(["accepted", "pending"]), { e: "finish" }), {
    s: "done",
    outcome: "partial",
  });
  deepStrictEqual(reduceRun(withStatuses(["accepted", "rejected"]), { e: "finish" }), {
    s: "done",
    outcome: "partial",
  });
  deepStrictEqual(reduceRun(withStatuses(["pending", "rejected"]), { e: "finish" }), {
    s: "done",
    outcome: "rejected",
  });
  deepStrictEqual(reduceRun(withStatuses(["conflicted"]), { e: "finish" }), {
    s: "done",
    outcome: "rejected",
  });
});

test("every illegal state and event pair throws with the transition named", () => {
  let checked = 0;
  for (const [stateName, state] of Object.entries(STATES)) {
    for (const [eventName, event] of Object.entries(EVENTS)) {
      if (LEGAL.has(`${stateName}+${eventName}`)) continue;
      checked += 1;
      throws(
        () => reduceRun(state, event),
        (error: unknown) =>
          error instanceof Error &&
          error.message === `illegal run transition: ${stateName} + ${eventName}`,
        `${stateName} + ${eventName}`,
      );
    }
  }
  strictEqual(checked, 33);
});
