import { test } from "node:test";
import { strictEqual } from "node:assert";
import { makeAnchor, resolveAnchor } from "../src/lib/review/anchors.js";
import type { Section } from "../src/lib/editor/structure.js";

function section(id: string, from: number, to: number): Section {
  return { id, level: 1, title: id, from, to, bodyFrom: from, parentId: null, partial: false };
}

test("an exact quote resolves exactly", () => {
  const doc = "Hello world";
  const anchor = makeAnchor(doc, 6, 11, "");
  const resolution = resolveAnchor(anchor, doc, []);
  strictEqual(resolution.status, "exact");
  if (resolution.status === "exact") {
    strictEqual(resolution.from, 6);
    strictEqual(resolution.to, 11);
  }
});

test("an insertion above recovers the shifted position", () => {
  const doc = "Hello world";
  const anchor = makeAnchor(doc, 6, 11, "");
  const changed = "A new intro paragraph.\n\n" + doc;
  const resolution = resolveAnchor(anchor, changed, []);
  strictEqual(resolution.status === "recovered" || resolution.status === "exact", true);
  if (resolution.status !== "ambiguous" && resolution.status !== "orphaned") {
    strictEqual(changed.slice(resolution.from, resolution.to), "world");
  }
});

test("a duplicate quote is decided by context", () => {
  const doc = "First alpha here.\n\nSecond alpha here.";
  const second = doc.lastIndexOf("alpha");
  const anchor = makeAnchor(doc, second, second + 5, "");
  const resolution = resolveAnchor(anchor, doc, []);
  if (resolution.status !== "ambiguous" && resolution.status !== "orphaned") {
    strictEqual(resolution.from, second);
  } else {
    throw new Error(`expected a resolved duplicate, got ${resolution.status}`);
  }
});

test("an exact score tie is decided by the heading path", () => {
  const base = "same text here.";
  const doc = `${base}\n\n${base}`;
  const second = doc.lastIndexOf(base);
  const mid = second / 2;
  // Empty context makes both candidates score identically, so only the
  // heading path can break the tie.
  const anchor = { exact: base, prefix: "", suffix: "", start: mid, end: base.length, headingPath: "H2" };
  const resolution = resolveAnchor(anchor, doc, [section("H2", second, doc.length)]);
  if (resolution.status !== "ambiguous" && resolution.status !== "orphaned") {
    strictEqual(resolution.from, second);
  } else {
    throw new Error(`expected the heading tie-break, got ${resolution.status}`);
  }
});

test("a one-word edit recovers", () => {
  const doc = "The quick brown fox jumps.";
  const anchor = makeAnchor(doc, 0, doc.length, "");
  const changed = "The quick red fox jumps.";
  const resolution = resolveAnchor(anchor, changed, []);
  strictEqual(resolution.status, "recovered");
});

test("a deleted quote is orphaned", () => {
  const doc = "The quick brown fox jumps.";
  const anchor = makeAnchor(doc, 0, doc.length, "");
  const resolution = resolveAnchor(anchor, "Completely different content about something else entirely.", []);
  strictEqual(resolution.status, "orphaned");
});

test("a quote over 1000 characters resolves by its ends", () => {
  const middle = "m".repeat(1200);
  const doc = `Intro ${middle} Outro`;
  const from = doc.indexOf("Intro");
  const to = doc.indexOf("Outro") + 5;
  const anchor = makeAnchor(doc, from, to, "");
  strictEqual(anchor.exact.length, 1000);
  const resolution = resolveAnchor(anchor, `Preamble ${doc}`, []);
  strictEqual(resolution.status === "recovered" || resolution.status === "exact", true);
});

test("a short quote stores 64 characters of context", () => {
  const doc = "x".repeat(100) + "abc" + "y".repeat(100);
  const anchor = makeAnchor(doc, 100, 103, "");
  strictEqual(anchor.prefix.length, 64);
  strictEqual(anchor.suffix.length, 64);
});
