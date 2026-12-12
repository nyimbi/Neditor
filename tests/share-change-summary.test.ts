import { test } from "node:test";
import { strictEqual } from "node:assert";
import {
  buildSummaryPrompt,
  factsToMarkdown,
  filterSummary,
  type ChangeFacts,
} from "../src/lib/share/changeSummary.js";

function facts(overrides: Partial<ChangeFacts> = {}): ChangeFacts {
  return {
    release: "v1.2",
    changes: [
      { section: "Risks", kind: "changed", before: "Low risk.", after: "High risk." },
      { section: "Budget", kind: "added", before: "", after: "1,200 dollars." },
    ],
    resolved: [{ section: "Risks", summary: "The owner confirmed." }],
    open: [{ section: "Budget", summary: "Awaiting finance." }],
    aiRuns: 3,
    ...overrides,
  };
}

test("the markdown is deterministic", () => {
  strictEqual(factsToMarkdown(facts()), factsToMarkdown(facts()));
});

test("the markdown has the three headings and bold sections", () => {
  const markdown = factsToMarkdown(facts());
  strictEqual(markdown.includes("## Changes"), true);
  strictEqual(markdown.includes("## Resolved comments"), true);
  strictEqual(markdown.includes("## Open comments"), true);
  strictEqual(markdown.includes("- **Risks** (changed): Low risk. → High risk."), true);
  strictEqual(markdown.includes("- **Budget** (added): 1,200 dollars."), true);
});

test("empty groups say none", () => {
  const markdown = factsToMarkdown(facts({ changes: [], resolved: [], open: [] }));
  strictEqual(markdown.includes("_No changes._"), true);
  strictEqual(markdown.split("_None._").length, 3);
});

test("redacted text is removed from before and after", () => {
  const markdown = factsToMarkdown(
    facts({
      changes: [
        {
          section: "Risks",
          kind: "changed",
          before: "<!-- redact:start -->SECRET-BEFORE<!-- redact:end --> kept",
          after: "<!-- redact:start -->SECRET-AFTER<!-- redact:end --> kept too",
        },
      ],
    }),
  );
  strictEqual(markdown.includes("SECRET-BEFORE"), false);
  strictEqual(markdown.includes("SECRET-AFTER"), false);
  strictEqual(markdown.includes("kept"), true);
  strictEqual(markdown.includes("kept too"), true);
});

test("an invented bullet is dropped", () => {
  const filtered = filterSummary(
    "- **Risks**: the owner confirmed.\n- **Invented section**: made up.\n- Plain text.\n",
    ["Risks", "Budget"],
  );
  strictEqual(filtered.includes("Risks"), true);
  strictEqual(filtered.includes("Invented"), false);
  strictEqual(filtered.includes("Plain text."), false);
});

test("the prompt carries only the facts, in nonce tags, redacted", () => {
  const prompt = buildSummaryPrompt(
    facts({
      changes: [
        { section: "Risks", kind: "changed", before: "<!-- redact:start -->SECRET<!-- redact:end --> a", after: "b" },
      ],
    }),
  );
  const nonce = /<data-([a-z0-9]+) kind="facts">/.exec(prompt.user)?.[1];
  strictEqual(Boolean(nonce), true);
  strictEqual(prompt.user.includes("SECRET"), false);
  strictEqual(prompt.user.includes('"release":"v1.2"'), true);
  strictEqual(prompt.system.includes(`data-${nonce}`), true);
});
