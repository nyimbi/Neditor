import { test } from "node:test";
import { strictEqual } from "node:assert";
import { promptTextFor } from "../src/lib/editor/selectionBar.js";

test("the prompt carries the title, heading path and selection", () => {
  const prompt = promptTextFor("Board pack", "Summary > Risks", "The risk is high.");
  strictEqual(prompt.includes("Board pack"), true);
  strictEqual(prompt.includes("Summary > Risks"), true);
  strictEqual(prompt.includes("The risk is high."), true);
});

test("a marked span is redacted", () => {
  const prompt = promptTextFor(
    "Board pack",
    "",
    "Budget <!-- redact:start -->SECRET-VALUE<!-- redact:end --> is approved.",
  );
  strictEqual(prompt.includes("SECRET-VALUE"), false);
  strictEqual(prompt.includes("is approved."), true);
});
