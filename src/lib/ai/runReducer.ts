import type { RunEvent, RunState } from "./runTypes.js";

/**
 * Pure run-state reducer. Legal transitions:
 * `preparing + started` to `streaming`; `streaming + delta` appends;
 * `streaming + proposed` to `review`; `review + hunk` updates one hunk;
 * `review + finish` to `done` (`applied` when every hunk is accepted,
 * `rejected` when none is, else `partial`); `preparing`/`streaming` +
 * `cancel` to `cancelled`; `preparing`/`streaming` + `fail` to `error`.
 * Every other pair throws.
 */
export function reduceRun(state: RunState, event: RunEvent): RunState {
  switch (state.s) {
    case "preparing":
      if (event.e === "started") return { s: "streaming", text: "" };
      if (event.e === "cancel") return { s: "cancelled" };
      if (event.e === "fail") {
        return { s: "error", code: event.code, message: event.message, retriable: event.retriable };
      }
      break;
    case "streaming":
      if (event.e === "delta") return { s: "streaming", text: state.text + event.text };
      if (event.e === "proposed") return { s: "review", proposal: event.proposal };
      if (event.e === "cancel") return { s: "cancelled" };
      if (event.e === "fail") {
        return { s: "error", code: event.code, message: event.message, retriable: event.retriable };
      }
      break;
    case "review":
      if (event.e === "hunk") {
        const hunks = state.proposal.hunks.map((hunk) =>
          hunk.id === event.id ? { ...hunk, status: event.status } : hunk,
        );
        return { s: "review", proposal: { ...state.proposal, hunks } };
      }
      if (event.e === "finish") {
        const hunks = state.proposal.hunks;
        const outcome = hunks.every((hunk) => hunk.status === "accepted")
          ? "applied"
          : hunks.every((hunk) => hunk.status !== "accepted")
            ? "rejected"
            : "partial";
        return { s: "done", outcome };
      }
      break;
    default:
      break;
  }
  throw new Error(`illegal run transition: ${state.s} + ${event.e}`);
}
