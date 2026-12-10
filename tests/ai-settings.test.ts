import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { defaultAiSettings, normalizeAiSettings } from "../src/lib/ai/settings.js";

test("the defaults match the plan", () => {
  deepStrictEqual(defaultAiSettings, {
    inline: false,
    remoteAllowed: false,
    grounding: "free",
    ghostText: false,
    agentRuns: false,
    keepRunHistory: true,
  });
});

test("invalid values fall back to the defaults", () => {
  strictEqual(normalizeAiSettings(undefined).grounding, "free");
  strictEqual(normalizeAiSettings({ grounding: "loud" }).grounding, "free");
  strictEqual(normalizeAiSettings({ inline: "yes" }).inline, false);
  strictEqual(normalizeAiSettings({ keepRunHistory: 0 }).keepRunHistory, true);
  strictEqual(normalizeAiSettings({ remoteAllowed: null }).remoteAllowed, false);
});

test("valid values are kept and unknown keys dropped", () => {
  const normalized = normalizeAiSettings({
    inline: true,
    remoteAllowed: true,
    grounding: "strict",
    ghostText: true,
    agentRuns: true,
    keepRunHistory: false,
    surprise: "dropped",
  });
  deepStrictEqual(normalized, {
    inline: true,
    remoteAllowed: true,
    grounding: "strict",
    ghostText: true,
    agentRuns: true,
    keepRunHistory: false,
  });
  deepStrictEqual(Object.keys(normalized).sort(), [
    "agentRuns",
    "ghostText",
    "grounding",
    "inline",
    "keepRunHistory",
    "remoteAllowed",
  ]);
});
