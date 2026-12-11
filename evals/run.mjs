#!/usr/bin/env node
// Eval runner: runs JSONL cases through the shipped context, prompt,
// validation and check code, with scripted or provider outputs.
//
//   pnpm run eval
//   node evals/run.mjs --provider openaiCompatible --model llama3.1 --suite edit
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const lib = join(root, ".tmp-tests", "src", "lib");
const { outline } = await import(join(lib, "editor", "structure.js"));
const { buildContext } = await import(join(lib, "ai", "context.js"));
const { buildPrompt, makeNonce } = await import(join(lib, "ai", "prompts.js"));
const { validateOutput } = await import(join(lib, "ai", "validateOutput.js"));
const { parseCase, runCheck } = await import(join(lib, "eval", "checks.js"));

function argument(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

const provider = argument("--provider");
const model = argument("--model") ?? (provider ? "provider-default" : "scripted");
const suiteOnly = argument("--suite");
const allowRemote = process.argv.includes("--allow-remote");
const baselinePath = argument("--baseline");
const suites = suiteOnly ? [suiteOnly] : ["edit", "continue"];

const cases = [];
for (const suite of suites) {
  const path = join(root, "evals", suite, "cases.jsonl");
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, "utf8").trim().split("\n")) {
    const parsed = parseCase(line);
    if (!parsed.ok) {
      console.error(`${suite}: ${parsed.error}`);
      process.exit(1);
    }
    cases.push(parsed.value);
  }
}

function resolveTarget(entry, docText) {
  if (entry.intent === "continue") {
    const index = docText.indexOf(entry.target.after ?? "");
    if (index < 0) throw new Error(`${entry.id}: target.after not found`);
    const end = index + (entry.target.after ?? "").length;
    return { from: end, to: end };
  }
  const quote = entry.target.quote ?? "";
  const index = docText.indexOf(quote);
  if (index < 0) throw new Error(`${entry.id}: target.quote not found`);
  if (docText.indexOf(quote, index + 1) >= 0) throw new Error(`${entry.id}: target.quote is not unique`);
  return { from: index, to: index + quote.length };
}

function providerOutput(entry, prompt) {
  const request = {
    runId: `eval-${entry.id}`,
    provider,
    endpoint: argument("--endpoint") ?? null,
    workspaceRoot: null,
    model,
    system: prompt.system,
    user: prompt.user,
    history: [],
    maxOutputTokens: prompt.maxOutputTokens,
    contextTokens: null,
    effort: prompt.effort,
    temperature: null,
    raw: false,
    jsonSchema: null,
    tools: [],
    timeoutIdleSecs: 60,
    role: null,
  };
  const args = [
    "run",
    "--manifest-path",
    "src-tauri/Cargo.toml",
    "--locked",
    "-q",
    "--bin",
    "ned",
    "--",
    "ai-generate",
  ];
  if (allowRemote) args.push("--allow-remote");
  const started = Date.now();
  const result = spawnSync("cargo", args, {
    input: JSON.stringify(request),
    encoding: "utf8",
    cwd: root,
  });
  const totalMs = Date.now() - started;
  if (result.status !== 0) {
    return { error: (result.stderr || result.stdout || "provider failed").trim(), totalMs, firstTokenMs: null };
  }
  let text = "";
  let firstTokenMs = null;
  for (const line of result.stdout.split("\n").filter(Boolean)) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === "text") {
      if (firstTokenMs === null) firstTokenMs = Date.now() - started;
      text += event.delta;
    }
  }
  return { text, totalMs, firstTokenMs };
}

function textOfBlocks(blocks) {
  return blocks
    .map((block) => (block.type === "text" ? block.text : block.type === "source" ? `${block.title}\n${block.text}` : ""))
    .join("\n");
}

const results = [];
const bySuite = new Map();
for (const entry of cases) {
  const docText = readFileSync(join(root, entry.doc), "utf8");
  const state = EditorState.create({ doc: docText, extensions: [markdown()] });
  const sections = outline(state);
  let target;
  try {
    target = resolveTarget(entry, docText);
  } catch (error) {
    console.error(String(error.message));
    process.exit(1);
  }
  const context = buildContext({
    docText,
    sections,
    target,
    intent: entry.intent,
    scope: entry.intent === "continue" ? "cursor" : "block",
    instruction: entry.instruction || "Continue the document.",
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
  if (!context.ok) {
    results.push({ id: entry.id, suite: entry.suite, passed: false, failures: [context.code] });
    continue;
  }
  const nonce = makeNonce(docText);
  const prompt = buildPrompt(context.bundle, entry.instruction || "Continue the document.", nonce);

  let output = entry.scripted;
  let firstTokenMs = null;
  let totalMs = 0;
  if (provider) {
    const answer = providerOutput(entry, prompt);
    if (answer.error) {
      results.push({ id: entry.id, suite: entry.suite, passed: false, failures: [answer.error] });
      continue;
    }
    output = answer.text;
    firstTokenMs = answer.firstTokenMs;
    totalMs = answer.totalMs;
  }

  const original = docText.slice(target.from, target.to);
  const validated = validateOutput({
    original,
    output,
    bundleText: textOfBlocks(context.bundle.parts),
    intent: entry.intent,
    stop: "end",
  });
  const failures = [];
  for (const check of entry.checks) {
    const result = runCheck(check, { original, output: validated.text });
    if (!result.ok) failures.push(`${check.type}: ${result.detail}`);
  }
  results.push({
    id: entry.id,
    suite: entry.suite,
    passed: failures.length === 0,
    failures,
    firstTokenMs,
    totalMs,
    inputTokens: context.bundle.totalTokens,
    outputTokens: Math.ceil(validated.text.length / 3),
  });
  const summary = bySuite.get(entry.suite) ?? { cases: 0, passed: 0, firstToken: [], total: [], inputTokens: 0, outputTokens: 0 };
  summary.cases += 1;
  if (failures.length === 0) summary.passed += 1;
  if (firstTokenMs !== null) summary.firstToken.push(firstTokenMs);
  summary.total.push(totalMs);
  summary.inputTokens += context.bundle.totalTokens;
  summary.outputTokens += Math.ceil(validated.text.length / 3);
  bySuite.set(entry.suite, summary);
}

function p50(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[middle - 1] + sorted[middle]) / 2) : sorted[middle];
}

const reportSuites = {};
for (const [name, summary] of bySuite) {
  reportSuites[name] = {
    cases: summary.cases,
    passed: summary.passed,
    passRate: summary.passed / summary.cases,
    p50FirstTokenMs: p50(summary.firstToken),
    p50TotalMs: p50(summary.total),
    inputTokens: summary.inputTokens,
    outputTokens: summary.outputTokens,
  };
}
const date = new Date().toISOString().slice(0, 10);
const report = { promptVersion: 2, model, suites: reportSuites, cases: results };
mkdirSync(join(root, "evals", "results"), { recursive: true });
writeFileSync(
  join(root, "evals", "results", `${date}-${model.replace(/[^a-zA-Z0-9.-]/g, "-")}.json`),
  JSON.stringify(report, null, 2) + "\n",
);

const total = results.length;
const passed = results.filter((result) => result.passed).length;
console.log(`${passed} of ${total} passing`);

if (baselinePath) {
  const baseline = JSON.parse(readFileSync(join(root, baselinePath), "utf8"));
  let regressed = false;
  for (const [name, summary] of Object.entries(reportSuites)) {
    const before = baseline.suites?.[name]?.passRate;
    if (typeof before !== "number") continue;
    if ((before - summary.passRate) * 100 > 2) {
      console.error(`suite ${name} dropped from ${before} to ${summary.passRate}`);
      regressed = true;
    }
  }
  if (regressed) process.exit(1);
}
process.exit(passed === total ? 0 : 1);
