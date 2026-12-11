import { test } from "node:test";
import { strictEqual } from "node:assert";
import { buildRenderedAssets, mathHash } from "../src/lib/export/renderedAssets.js";

test("hash keys are preserved and stable", () => {
  const inline = { tex: "x^2", display: false };
  const display = { tex: "x^2", display: true };
  // Pinned in the Rust twin as well.
  strictEqual(mathHash(inline), "186f6fae");
  strictEqual(mathHash(display), "25e905c5");
});

test("every rendered source becomes one asset", () => {
  const sources = [
    { tex: "x", display: false },
    { tex: "y = 1", display: true },
  ];
  const assets = buildRenderedAssets(sources, {});
  strictEqual(Object.keys(assets).length, 2);
  for (const source of sources) {
    strictEqual(assets[mathHash(source)].startsWith("<math"), true);
    strictEqual(assets[mathHash(source)].endsWith("</math>"), true);
  }
});

test("failing TeX is omitted", () => {
  const bad = { tex: "\\foo", display: false };
  const good = { tex: "x", display: false };
  const assets = buildRenderedAssets([bad, good], {});
  strictEqual(mathHash(bad) in assets, false);
  strictEqual(mathHash(good) in assets, true);
});

test("macros apply to rendered assets", () => {
  const source = { tex: "\\R", display: false };
  strictEqual(mathHash(source) in buildRenderedAssets([source], {}), true);
});
