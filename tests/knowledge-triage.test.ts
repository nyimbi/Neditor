import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { applyTriage, buildTriage } from "../src/lib/knowledge/triage.js";

const ROOT = "/workspace";
const INBOX = "/workspace/inbox.md";
const INBOX_TEXT = "- [ ] A first note\n- [ ] A second note\n- [ ] A third note\n";

test("a target outside the workspace is rejected", () => {
  const result = buildTriage(INBOX, INBOX_TEXT, [{ line: 1, target: "../etc/passwd", heading: "X" }], ROOT);
  strictEqual("error" in result, true);
  const absolute = buildTriage(INBOX, INBOX_TEXT, [{ line: 1, target: "/etc/passwd", heading: "X" }], ROOT);
  strictEqual("error" in absolute, true);
});

test("moves group by target and heading and record line text", () => {
  const proposal = buildTriage(
    INBOX,
    INBOX_TEXT,
    [
      { line: 1, target: "chapters/one.md", heading: "Notes" },
      { line: 2, target: "chapters/one.md", heading: "Notes" },
      { line: 3, target: "chapters/two.md", heading: "Ideas" },
    ],
    ROOT,
  );
  if ("error" in proposal) throw new Error(proposal.error);
  strictEqual(proposal.targets.length, 2);
  deepStrictEqual(proposal.targets[0].lines, ["- [ ] A first note", "- [ ] A second note"]);
  strictEqual(proposal.inbox.remove.length, 3);
});

test("a new inbox line survives the apply", () => {
  const proposal = buildTriage(INBOX, INBOX_TEXT, [{ line: 2, target: "chapters/one.md", heading: "Notes" }], ROOT);
  if ("error" in proposal) throw new Error(proposal.error);
  // A line arrives after the proposal.
  const changed = "- [ ] A brand new note\n" + INBOX_TEXT;
  const result = applyTriage(changed, proposal, new Map(), (_path, _heading, lines) => lines.join("\n"));
  strictEqual(result.inbox.includes("A brand new note"), true);
  strictEqual(result.inbox.includes("A second note"), false);
  strictEqual(result.inbox.includes("A first note"), true);
});

test("targets receive their lines", () => {
  const proposal = buildTriage(INBOX, INBOX_TEXT, [{ line: 1, target: "a.md", heading: "H" }], ROOT);
  if ("error" in proposal) throw new Error(proposal.error);
  const result = applyTriage(INBOX_TEXT, proposal, new Map([["a.md", "Existing.\n"]]), (_path, _heading, lines) => `Existing.\n${lines.join("\n")}\n`);
  strictEqual(result.targets.get("a.md")?.includes("A first note"), true);
});
