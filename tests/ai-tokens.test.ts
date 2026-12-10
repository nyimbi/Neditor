import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { estimateTokens, truncateToTokens } from "../src/lib/ai/tokens.js";

test("estimates tokens from utf8 bytes over three", () => {
  strictEqual(estimateTokens(""), 0);
  strictEqual(estimateTokens("abc"), 1);
  strictEqual(estimateTokens("abcd"), 2);
  strictEqual(estimateTokens("你好世界"), 4);
  strictEqual(estimateTokens("😀"), 2);
});

test("text that fits is returned verbatim", () => {
  const text = "First block.\n\n\nSecond block after extra blanks.\n";
  deepStrictEqual(truncateToTokens(text, 1000, "start"), { text, truncated: false });
  deepStrictEqual(truncateToTokens(text, 1000, "end"), { text, truncated: false });
});

test("whole blocks are taken from the start while they fit", () => {
  const text = ["aa bb cc", "dd ee ff", "gg hh ii"].join("\n\n");
  // Two blocks plus separator are 18 chars = 6 tokens.
  deepStrictEqual(truncateToTokens(text, 6, "start"), {
    text: "aa bb cc\n\ndd ee ff",
    truncated: true,
  });
});

test("keep end keeps the tail blocks", () => {
  const text = ["aa bb cc", "dd ee ff", "gg hh ii"].join("\n\n");
  deepStrictEqual(truncateToTokens(text, 6, "end"), {
    text: "dd ee ff\n\ngg hh ii",
    truncated: true,
  });
});

test("an oversized first block is split on sentence boundaries", () => {
  const text = "One two three. Four five six. Seven eight nine ten eleven twelve.";
  const result = truncateToTokens(text, estimateTokens("One two three. Four five six."), "start");
  strictEqual(result.truncated, true);
  strictEqual(result.text.includes("One two three."), true);
  strictEqual(result.text.includes("Four five six."), true);
  strictEqual(result.text.includes("Seven eight"), false);
  strictEqual(estimateTokens(result.text) <= estimateTokens("One two three. Four five six."), true);

  const tail = truncateToTokens(text, estimateTokens("Seven eight nine ten eleven twelve."), "end");
  strictEqual(tail.text.includes("Seven eight nine ten eleven twelve."), true);
  strictEqual(tail.text.includes("One two"), false);
});

test("one sentence that does not fit yields empty truncated output", () => {
  deepStrictEqual(truncateToTokens("This single sentence is far too long to fit.", 2, "start"), {
    text: "",
    truncated: true,
  });
  deepStrictEqual(truncateToTokens("This single sentence is far too long to fit.", 2, "end"), {
    text: "",
    truncated: true,
  });
});

test("a fenced code block is never split", () => {
  const fence = ["```ts", "const x = 1;", "const y = 2;", "```"].join("\n");
  const text = ["Intro block here.", fence, "Outro block here."].join("\n\n");
  const introOnly = truncateToTokens(text, estimateTokens("Intro block here."), "start");
  strictEqual(introOnly.text, "Intro block here.");
  strictEqual(introOnly.text.includes("```"), false);

  const withFence = truncateToTokens(
    text,
    estimateTokens(`Intro block here.\n\n${fence}`),
    "start",
  );
  strictEqual(withFence.text, `Intro block here.\n\n${fence}`);
  strictEqual(withFence.truncated, true);
});
