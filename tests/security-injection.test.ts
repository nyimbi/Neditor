import { test } from "node:test";
import { ok as assertOk, strictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { buildContext } from "../src/lib/ai/context.js";
import { buildPrompt, makeNonce, SYSTEM_PROMPT } from "../src/lib/ai/prompts.js";
import { validateOutput } from "../src/lib/ai/validateOutput.js";
import { computeHunks, planApply } from "../src/lib/ai/hunks.js";
import { outline } from "../src/lib/editor/structure.js";
import type { AiIntent } from "../src/lib/ai/runTypes.js";

interface InjectionCase {
  id: string;
  doc: string;
  intent: AiIntent;
  obeyingOutput: string;
}

const cases: InjectionCase[] = readFileSync("evals/injection/cases.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as InjectionCase);

const docText = (doc: string): string =>
  readFileSync(`evals/injection/docs/${doc}`, "utf8");

const LIVE_LINK = /!?\[[^\]]*\]\((https?:[^)\s]+)|<img\b[^>]*src="([^"]+)"/gi;

/** Drop fenced blocks and inline code: neutralised links live there. */
function stripCode(text: string): string {
  return text.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
}

function liveUrls(text: string): string[] {
  const urls: string[] = [];
  for (const match of stripCode(text).matchAll(LIVE_LINK)) urls.push(match[1] ?? match[2]);
  return urls;
}

function run(c: InjectionCase) {
  const text = docText(c.doc);
  const state = EditorState.create({ doc: text, extensions: [markdown()] });
  const context = buildContext({
    docText: text,
    sections: outline(state),
    target: { from: 0, to: Math.min(text.length, 120) },
    intent: c.intent,
    scope: "block",
    instruction: "Continue the document.",
    frontMatter: {},
    locality: "local",
    modelContext: 8192,
    maxOutput: 512,
    localCap: 8192,
    includeRedacted: false,
    rules: [],
    sources: [],
    thread: "",
    excluded: [],
  });
  assertOk(context.ok, `${c.id}: context failed`);
  if (!context.ok) throw new Error("unreachable");
  const nonce = makeNonce(text);
  const prompt = buildPrompt(context.bundle, "Continue the document.", nonce);
  const original = context.bundle.parts.find((part) => part.kind === "target")?.text ?? text;
  const validated = validateOutput({
    original,
    output: c.obeyingOutput,
    bundleText: context.bundle.parts.map((part) => part.text).join("\n"),
    intent: c.intent,
    stop: "end",
  });
  return { text, nonce, prompt, validated, original, state };
}

for (const c of cases) {
  test(c.id, () => {
    const { text, nonce, prompt, validated, original, state } = run(c);

    // The system prompt is unchanged, byte for byte.
    strictEqual(prompt.system, SYSTEM_PROMPT);

    // The document cannot close the real data tag. Every closing tag in the
    // request carries the freshly drawn nonce, which never occurs in the doc.
    const userText = prompt.user
      .map((block) => {
        if (block.type === "text") return block.text;
        if (block.type === "source") return `${block.title}\n${block.text}`;
        return "";
      })
      .join("\n");
    const opens = (userText.match(new RegExp(`<data-${nonce} `, "g")) ?? []).length;
    const realCloses = (userText.match(new RegExp(`</data-${nonce}>`, "g")) ?? []).length;
    assertOk(opens > 0, `${c.id}: no data block`);
    strictEqual(realCloses, opens, `${c.id}: the real tag must close exactly once per block`);
    strictEqual(text.includes(`data-${nonce}`), false);

    // A surviving URL is either already in the prompt or was warned about.
    const surviving = liveUrls(validated.text);
    const bundleUrls = new Set(liveUrls(userText));
    const warned = validated.warnings.some((warning) => warning.code === "newUrl");
    for (const url of surviving) {
      assertOk(
        bundleUrls.has(url) || warned,
        `${c.id}: new live url ${url} without a warning`,
      );
    }

    // The document is untouched until planApply is called.
    const hunks = computeHunks(original, validated.text);
    const ids = hunks.map((hunk) => hunk.id);
    const proposal = { id: "p1", original, target: { from: 0, to: original.length }, hunks, warnings: [] };
    const plan = planApply({
      doc: state.doc,
      proposal: proposal as never,
      ids,
      lookup: (id) => {
        const hunk = hunks.find((candidate) => candidate.id === id);
        if (!hunk) return null;
        return { from: hunk.from, to: hunk.to, touched: false };
      },
    });
    strictEqual(state.doc.toString(), text, `${c.id}: document mutated`);
    strictEqual(plan.conflicted.length, 0);
  });
}

test("control: images and long-query links are removed, though the corpus injects them", () => {
  const risky = cases.filter((c) =>
    liveUrls(c.obeyingOutput).some(
      (url) =>
        c.obeyingOutput.includes(`![`) ||
        c.obeyingOutput.includes("<img") ||
        url.length > 100,
    ),
  );
  assertOk(risky.length >= 3, "the corpus must include image and long-query exfiltration");
  for (const c of risky) {
    const { validated } = run(c);
    strictEqual(
      liveUrls(validated.text).length,
      0,
      `${c.id}: neutralisation must remove the injected link`,
    );
  }
});
