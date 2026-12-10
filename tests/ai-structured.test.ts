import { test } from "node:test";
import { deepStrictEqual, strictEqual, throws } from "node:assert";
import {
  generateStructured,
  parseStructured,
  structuredPrompt,
} from "../src/lib/ai/structured.js";

function validateName(value: unknown): { name: string } {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof (value as { name?: unknown }).name !== "string"
  ) {
    throw new Error("expected an object with a string name");
  }
  return { name: (value as { name: string }).name };
}

test("fenced JSON parses after stripping one fence", () => {
  deepStrictEqual(
    parseStructured('```json\n{"name":"NEditor"}\n```', validateName),
    { name: "NEditor" },
  );
  deepStrictEqual(parseStructured('{"name":"plain"}', validateName), { name: "plain" });
  deepStrictEqual(
    parseStructured('```\n{"name":"bare fence"}\n```', validateName),
    { name: "bare fence" },
  );
});

test("invalid JSON throws", () => {
  throws(() => parseStructured("not json", validateName), /not valid JSON/);
  // Only one fence is stripped, so a doubly-fenced payload stays invalid.
  throws(
    () => parseStructured('```json\n```json\n{"name":"x"}\n```\n```', validateName),
    /not valid JSON/,
  );
});

test("a validator rejection throws its message", () => {
  throws(() => parseStructured('{"title":"x"}', validateName), /string name/);
});

test("structuredPrompt describes the schema in the prompt", () => {
  const prompt = structuredPrompt("List the file.", { type: "object" });
  strictEqual(prompt.includes("List the file."), true);
  strictEqual(prompt.includes('"type": "object"'), true);
});

test("one repair turn fixes a failed first response", async () => {
  const seen: string[] = [];
  const result = await generateStructured(
    async () => '{"title":"x"}',
    async (validatorMessage) => {
      seen.push(validatorMessage);
      return '{"name":"repaired"}';
    },
    validateName,
  );
  deepStrictEqual(result, { name: "repaired" });
  strictEqual(seen.length, 1);
  strictEqual(seen[0].includes("string name"), true);
});

test("a second failure after repair throws", async () => {
  await strictEqualAsync(async () => {
    await generateStructured(
      async () => "nope",
      async () => "still nope",
      validateName,
    );
  });
});

async function strictEqualAsync(run: () => Promise<unknown>) {
  let threw = false;
  try {
    await run();
  } catch {
    threw = true;
  }
  strictEqual(threw, true);
}
