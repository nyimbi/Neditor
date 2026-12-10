import { test } from "node:test";
import { readFileSync } from "node:fs";
import { deepStrictEqual, strictEqual } from "node:assert";
import type { AiFixture, StreamEvent } from "../src/lib/ipc/ai.js";

const fixture: AiFixture = JSON.parse(readFileSync("tests/fixtures/ipc/ai.json", "utf8"));

const EVENT_DISCRIMINANTS: StreamEvent["type"][] = [
  "started",
  "text",
  "citation",
  "toolCall",
  "usage",
  "notice",
  "done",
];

test("the fixture satisfies the TypeScript request types", () => {
  strictEqual(fixture.request.runId, "run-1");
  strictEqual(fixture.request.provider, "openaiCompatible");
  deepStrictEqual(
    fixture.request.user.map((block) => block.type),
    ["text", "source", "image"],
  );
  deepStrictEqual(
    fixture.request.history.map((turn) => turn.type),
    ["assistant", "toolResult"],
  );
});

test("the fixture carries one of each stream event discriminant", () => {
  deepStrictEqual(
    fixture.events.map((event) => event.type),
    EVENT_DISCRIMINANTS,
  );
  const done = fixture.events[fixture.events.length - 1];
  strictEqual(done.type === "done" ? done.stop : null, "end");
});
