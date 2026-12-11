import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  LENGTH_WORDS,
  OUTLINE_SCHEMA,
  needsQuestions,
  outlineToMarkdown,
  parseOutline,
  targetWordsFor,
} from "../src/lib/create/outline.js";

const valid = {
  sections: [
    { title: "Context", intent: "Set the scene.", targetWords: 200 },
    { title: "Options", intent: "Compare paths.", targetWords: 400 },
  ],
};

test("a fenced JSON outline parses", () => {
  const parsed = parseOutline("```json\n" + JSON.stringify(valid) + "\n```");
  deepStrictEqual(parsed, valid);
});

test("plain JSON parses", () => {
  deepStrictEqual(parseOutline(JSON.stringify(valid)), valid);
});

test("a duplicate title is rejected", () => {
  const outline = {
    sections: [
      { title: "Same", intent: "a", targetWords: 1 },
      { title: "same", intent: "b", targetWords: 2 },
    ],
  };
  const parsed = parseOutline(JSON.stringify(outline));
  strictEqual("error" in parsed, true);
});

test("an empty title is rejected", () => {
  const parsed = parseOutline(JSON.stringify({ sections: [{ title: " ", intent: "a", targetWords: 1 }] }));
  strictEqual("error" in parsed, true);
});

test("an empty section list is rejected", () => {
  strictEqual("error" in parseOutline(JSON.stringify({ sections: [] })), true);
});

test("a short prompt without type or goal needs questions", () => {
  strictEqual(needsQuestions({ prompt: "Write something about markets", sources: [] }), true);
});

test("a detailed brief needs no questions", () => {
  strictEqual(
    needsQuestions({
      prompt: "Write a market entry memo covering pricing, competition, and a phased launch plan with risks",
      documentType: "memo",
      goal: "decide",
      sources: [],
    }),
    false,
  );
});

test("a short prompt with type and goal needs no questions", () => {
  strictEqual(
    needsQuestions({ prompt: "Draft the launch memo", documentType: "memo", goal: "announce", sources: [] }),
    false,
  );
});

test("length maps to word targets", () => {
  strictEqual(targetWordsFor({ prompt: "", sources: [], length: "short" }), 600);
  strictEqual(targetWordsFor({ prompt: "", sources: [] }), LENGTH_WORDS.medium);
  strictEqual(targetWordsFor({ prompt: "", sources: [], length: "long" }), 4000);
});

test("markdown has one heading per section", () => {
  const markdown = outlineToMarkdown(valid);
  strictEqual(markdown.match(/^## /gm)?.length, 2);
  strictEqual(markdown.includes("<!-- intent: Set the scene. -->"), true);
});

test("the schema pins required fields and bounds", () => {
  const sections = OUTLINE_SCHEMA.properties.sections;
  strictEqual(sections.minItems, 1);
  strictEqual(sections.maxItems, 30);
  deepStrictEqual([...sections.items.required], ["title", "intent", "targetWords"]);
  strictEqual(sections.items.additionalProperties, false);
});
