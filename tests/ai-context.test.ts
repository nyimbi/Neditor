import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { outline } from "../src/lib/editor/structure.js";
import { buildContext, type ContextInput } from "../src/lib/ai/context.js";

function sectionsOf(docText: string) {
  return outline(EditorState.create({ doc: docText, extensions: [markdown()] }));
}

function makeInput(docText: string, target: { from: number; to: number }, overrides: Partial<ContextInput> = {}): ContextInput {
  return {
    docText,
    sections: sectionsOf(docText),
    target,
    intent: "rewrite",
    scope: "block",
    instruction: "Tighten this.",
    frontMatter: { title: "Doc", audience: "board" },
    locality: "remote",
    modelContext: 128000,
    maxOutput: 512,
    localCap: 16384,
    includeRedacted: false,
    rules: [],
    sources: [],
    thread: "",
    excluded: [],
    ...overrides,
  };
}

function partText(bundle: { parts: { kind: string; text: string }[] }, kind: string): string {
  return bundle.parts.find((part) => part.kind === kind)?.text ?? "";
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("seeded property: budget holds, target intact, output deterministic, parts disjoint", () => {
  const random = mulberry32(20261210);
  for (let docIndex = 0; docIndex < 200; docIndex += 1) {
    const paragraphCount = 2 + Math.floor(random() * 6);
    const paragraphs: string[] = [];
    for (let p = 0; p < paragraphCount; p += 1) {
      const wordCount = 3 + Math.floor(random() * 12);
      const words = Array.from({ length: wordCount }, (_, w) => `d${docIndex}p${p}w${w}`);
      paragraphs.push(words.join(" "));
    }
    const docText = `# Heading ${docIndex}\n\n${paragraphs.join("\n\n")}\n`;
    const targetIndex = Math.floor(random() * paragraphCount);
    const targetStart = docText.indexOf(paragraphs[targetIndex]);
    const input = makeInput(docText, {
      from: targetStart,
      to: targetStart + paragraphs[targetIndex].length,
    });
    const first = buildContext(input);
    strictEqual(first.ok, true, `doc ${docIndex}`);
    if (!first.ok) continue;
    strictEqual(first.bundle.totalTokens <= first.bundle.budget, true, `budget doc ${docIndex}`);
    strictEqual(
      partText(first.bundle, "target"),
      paragraphs[targetIndex],
      `target intact doc ${docIndex}`,
    );
    const second = buildContext(input);
    deepStrictEqual(second, first, `deterministic doc ${docIndex}`);
    const seen = new Set<string>();
    for (const kind of ["before", "after", "section"]) {
      for (const word of partText(first.bundle, kind).split(/\s+/).filter(Boolean)) {
        strictEqual(seen.has(word), false, `overlap on ${word} doc ${docIndex}`);
        seen.add(word);
      }
    }
  }
});

test("redacted text stays out of remote context and blocks a redacted target", () => {
  const docText = [
    "# Doc",
    "",
    "<!-- redact:start -->",
    "ZZ-CANARY-REDACT secret paragraph",
    "<!-- redact:end -->",
    "",
    "Visible paragraph here.",
    "",
  ].join("\n");
  const visibleFrom = docText.indexOf("Visible paragraph");
  const input = makeInput(docText, { from: visibleFrom, to: visibleFrom + "Visible paragraph here.".length });
  const remote = buildContext(input);
  strictEqual(remote.ok, true);
  if (remote.ok) {
    const allText = remote.bundle.parts.map((part) => part.text).join("\n");
    strictEqual(allText.includes("ZZ-CANARY-REDACT"), false);
  }

  const canaryFrom = docText.indexOf("ZZ-CANARY-REDACT");
  const targetInput = makeInput(docText, { from: canaryFrom, to: canaryFrom + 16 });
  deepStrictEqual(buildContext(targetInput), { ok: false, code: "ai.redacted" });

  const local = buildContext({ ...targetInput, locality: "local", includeRedacted: true });
  strictEqual(local.ok, true);
  if (local.ok) {
    strictEqual(partText(local.bundle, "target").includes("ZZ-CANARY-REDACT"), true);
  }
});

test("an over-budget instruction plus target is ai.targetTooLarge", () => {
  const docText = "# T\n\nSome target text here.\n";
  const from = docText.indexOf("Some target");
  const result = buildContext(
    makeInput(docText, { from, to: from + 11 }, { modelContext: 1100, maxOutput: 1000 }),
  );
  deepStrictEqual(result, { ok: false, code: "ai.targetTooLarge" });
});

test("excluded parts are omitted but instruction and target cannot be excluded", () => {
  const docText = "# T\n\nBefore words here.\n\nTarget words here.\n\nAfter words here.\n";
  const from = docText.indexOf("Target words");
  const result = buildContext(
    makeInput(docText, { from, to: from + 12 }, { excluded: ["before", "target", "instruction"] }),
  );
  strictEqual(result.ok, true);
  if (!result.ok) return;
  const before = result.bundle.parts.find((part) => part.kind === "before");
  strictEqual(before?.omitted, true);
  strictEqual(before?.tokens, 0);
  strictEqual(partText(result.bundle, "target"), "Target words");
  strictEqual(partText(result.bundle, "instruction").includes("rewrite"), true);
});

test("document scope that fits makes the whole document the target", () => {
  const docText = "# T\n\nWhole document text.\n";
  const result = buildContext(
    makeInput(docText, { from: 0, to: 5 }, { scope: "document" }),
  );
  strictEqual(result.ok, true);
  if (!result.ok) return;
  strictEqual(partText(result.bundle, "target"), docText);
  deepStrictEqual(result.bundle.target, { from: 0, to: docText.length });
  strictEqual(
    result.bundle.parts.filter((part) => part.kind !== "instruction" && part.kind !== "target").every((part) => part.omitted),
    true,
  );
});
