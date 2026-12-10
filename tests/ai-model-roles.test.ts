import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  eligible,
  normalizeModelRoles,
  resolveRole,
  type ModelRoles,
} from "../src/lib/ai/modelRoles.js";
import type { LocalModel } from "../src/lib/ipc/localModels.js";
import { migratePersistedWorkspace } from "../src/lib/workspacePersistence.js";

function model(overrides: Partial<LocalModel>): LocalModel {
  return {
    runtimeId: "http://127.0.0.1:11434",
    name: "llama3.1:8b",
    digest: "sha256:aaa",
    sizeBytes: 4661224676,
    capabilities: ["completion", "tools"],
    contextLength: 131072,
    embeddingLength: 4096,
    remoteHost: null,
    loaded: true,
    vramBytes: 5200000000,
    health: "ok",
    ...overrides,
  };
}

test("fast falls back to the writing choice", () => {
  const roles: ModelRoles = {
    writing: { provider: "ollama", endpoint: null, model: "llama3.1:8b" },
  };
  const resolved = resolveRole(roles, "fast", [model({})]);
  strictEqual(resolved?.model, "llama3.1:8b");
  strictEqual(resolved?.endpoint, "http://127.0.0.1:11434");
});

test("a cloud model is refused for embedding", () => {
  const cloud = model({
    name: "embedding-cloud",
    capabilities: ["embedding"],
    remoteHost: "ollama.com",
  });
  const verdict = eligible(cloud, "embedding");
  strictEqual(verdict.ok, false);
  if (!verdict.ok) {
    strictEqual(verdict.reason.includes("must be local"), true);
    strictEqual(verdict.reason.includes("ollama.com"), true);
  }
  const roles: ModelRoles = {
    embedding: { provider: "ollama", endpoint: null, model: "embedding-cloud" },
  };
  strictEqual(resolveRole(roles, "embedding", [cloud]), null);
});

test("an unhealthy model is refused with the probe reason", () => {
  const failed = model({ health: { error: "wrong number of tensors; expected 316, got 314" } });
  const verdict = eligible(failed, "writing");
  strictEqual(verdict.ok, false);
  if (!verdict.ok) {
    strictEqual(verdict.reason.includes("wrong number of tensors"), true);
  }

  const untested = model({ health: "untested" });
  const untestedVerdict = eligible(untested, "writing");
  strictEqual(untestedVerdict.ok, false);
  if (!untestedVerdict.ok) {
    strictEqual(untestedVerdict.reason.includes("untested"), true);
  }
});

test("tracer keeps its profile through normalization and resolution", () => {
  const roles = normalizeModelRoles({
    tracer: {
      provider: "ollama",
      endpoint: "http://127.0.0.1:11434",
      model: "llava:7b",
      profile: "llamacppPatched",
    },
  });
  strictEqual(roles.tracer?.profile, "llamacppPatched");

  const visionModel = model({ name: "llava:7b", capabilities: ["completion", "vision"] });
  const resolved = resolveRole(roles, "tracer", [visionModel]);
  strictEqual(resolved?.profile, "llamacppPatched");
  strictEqual(resolved?.model, "llava:7b");

  const invalid = normalizeModelRoles({
    tracer: { provider: "ollama", endpoint: null, model: "llava:7b", profile: "nope" },
  });
  strictEqual(invalid.tracer, undefined);
});

test("named embedding defaults apply only when healthy and local", () => {
  const healthy = model({
    name: "embeddinggemma-2:270m",
    capabilities: ["embedding"],
  });
  deepStrictEqual(resolveRole({}, "embedding", [healthy]), {
    provider: "ollama",
    endpoint: "http://127.0.0.1:11434",
    model: "embeddinggemma-2:270m",
  });
  strictEqual(resolveRole({}, "embedding", [model({ name: "other", capabilities: ["embedding"], health: "untested" })]), null);
});

test("agent requires the tools capability", () => {
  const verdict = eligible(model({ capabilities: ["completion"] }), "agent");
  strictEqual(verdict.ok, false);
  if (!verdict.ok) {
    strictEqual(verdict.reason.includes("tools"), true);
  }
});

test("normalizeModelRoles drops invalid entries and unknown roles", () => {
  const roles = normalizeModelRoles({
    writing: { provider: "ollama", endpoint: "", model: "  llama3.1:8b  " },
    fast: { provider: "carrier-pigeon", endpoint: null, model: "x" },
    ghost: { provider: "ollama", endpoint: null, model: "" },
    bogus: { provider: "ollama", endpoint: null, model: "x" },
  });
  deepStrictEqual(roles, {
    writing: { provider: "ollama", endpoint: null, model: "llama3.1:8b" },
  });
  deepStrictEqual(normalizeModelRoles("nope"), {});
  deepStrictEqual(normalizeModelRoles(null), {});
});

test("modelRoles persist through workspace migration", () => {
  const migrated = migratePersistedWorkspace({
    modelRoles: {
      writing: { provider: "ollama", endpoint: null, model: "llama3.1:8b" },
      tracer: { provider: "ollama", endpoint: null, model: "llava:7b", profile: "ollama" },
    },
  });
  strictEqual(migrated.modelRoles?.writing?.model, "llama3.1:8b");
  strictEqual(migrated.modelRoles?.tracer?.profile, "ollama");
});
