import { test } from "node:test";
import { readFileSync } from "node:fs";
import { deepStrictEqual, strictEqual } from "node:assert";
import type { LocalModel, LocalModelCapability } from "../src/lib/ipc/localModels.js";

const fixture: LocalModel[] = JSON.parse(
  readFileSync("tests/fixtures/ipc/local-models.json", "utf8"),
);

const CAPABILITIES: LocalModelCapability[] = [
  "completion",
  "vision",
  "embedding",
  "tools",
  "thinking",
  "insert",
];

test("the local model fixture satisfies the TypeScript types", () => {
  strictEqual(fixture.length, 3);
  for (const model of fixture) {
    strictEqual(typeof model.runtimeId, "string");
    strictEqual(typeof model.name, "string");
    strictEqual(typeof model.sizeBytes, "number");
    for (const capability of model.capabilities) {
      strictEqual(CAPABILITIES.includes(capability), true);
    }
    strictEqual(
      model.health === "untested" ||
        model.health === "ok" ||
        (typeof model.health === "object" && typeof model.health.error === "string"),
      true,
    );
  }
});

test("the fixture joins local, embedding, and cloud models distinctly", () => {
  const byName = new Map(fixture.map((model) => [model.name, model]));
  const llama = byName.get("llama3.1:8b");
  strictEqual(llama?.loaded, true);
  strictEqual(llama?.vramBytes, 5200000000);
  deepStrictEqual(llama?.capabilities, ["completion", "tools", "thinking"]);
  strictEqual(llama?.remoteHost, null);

  const embedding = byName.get("embeddinggemma:270m");
  deepStrictEqual(embedding?.capabilities, ["embedding"]);
  strictEqual(embedding?.embeddingLength, 768);

  const cloud = byName.get("gpt-oss:120b-cloud");
  strictEqual(cloud?.remoteHost, "ollama.com");
  deepStrictEqual(cloud?.health, { error: "HTTP 404: model not found" });
});
