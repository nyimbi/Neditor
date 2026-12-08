// Checks docs/plans/ai-native task format, dependencies, ordering and file claims.
// `--write` regenerates the order block in the master plan.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.PLAN_DIR || "docs/plans/ai-native";
const master = process.env.PLAN_MASTER || "docs/plans/ai-native-world-class-implementation-plan.md";
const BEGIN = "<!-- plan-order:begin -->";
const END = "<!-- plan-order:end -->";
const FIELDS = ["Milestone", "Depends", "Files", "Steps", "Tests", "Accept"];
const errors = [];
const tasks = new Map();
const refs = [];

for (const name of readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "01-task-format.md").sort()) {
  const text = readFileSync(join(dir, name), "utf8");
  for (const m of text.matchAll(/\b[FRLICGQSPVX]\d{2}(?:\.\d+)?\b/g)) refs.push([m[0], name]);
  for (const block of text.split(/^(?=##)/m)) {
    const head = /^### ([A-Z]\d{2}\.\d+) (.+)/.exec(block);
    if (!head) continue;
    const [, id, title] = head;
    if (tasks.has(id)) errors.push(`${name}: duplicate task ${id}`);
    const at = FIELDS.map((f) => block.indexOf(`- **${f}:**`));
    FIELDS.forEach((f, i) => at[i] < 0 && errors.push(`${name}: ${id} lacks ${f}`));
    if (at.every((v) => v >= 0) && at.some((v, i) => i && v < at[i - 1])) errors.push(`${name}: ${id} fields out of order`);
    const line = (f) => new RegExp(`- \\*\\*${f}:\\*\\*(.*)`).exec(block)?.[1].trim() ?? "";
    const milestone = Number(/^M(\d)$/.exec(line("Milestone"))?.[1] ?? NaN);
    if (Number.isNaN(milestone)) errors.push(`${name}: ${id} bad milestone "${line("Milestone")}"`);
    const dep = line("Depends");
    const deps = /^`?none`?/.test(dep) ? [] : (dep.match(/\b[A-Z]\d{2}(?:\.\d+)?\b/g) ?? []);
    if (!deps.length && !/^`?none`?/.test(dep)) errors.push(`${name}: ${id} Depends is neither ids nor none`);
    const filesBlock = block.slice(at[2], at[3]);
    const files = [...filesBlock.matchAll(/^\s+- (new|modify|delete) `([^`]+)`/gm)].map((m) => [m[1], m[2]]);
    if (!files.length) errors.push(`${name}: ${id} lists no files`);
    if (/\bTBD\b|as appropriate|or similar\b/i.test(block)) errors.push(`${name}: ${id} leaves a choice open`);
    const done = /^- \*\*Done:\*\* /m.test(block);
    tasks.set(id, { id, title: title.trim(), name, milestone, deps, files, done });
  }
}

const groups = new Map();
for (const id of tasks.keys()) {
  const g = id.split(".")[0];
  groups.set(g, [...(groups.get(g) ?? []), id]);
}
const expand = (ref) => (tasks.has(ref) ? [ref] : (groups.get(ref) ?? null));
for (const [ref, name] of refs) if (!expand(ref)) errors.push(`${name}: reference to unknown task ${ref}`);

for (const t of tasks.values()) {
  t.edges = t.deps.flatMap((d) => (expand(d) ?? []).filter((x) => x !== t.id));
  for (const d of t.edges)
    if (tasks.get(d).milestone > t.milestone) errors.push(`${t.id} (M${t.milestone}) depends on later ${d} (M${tasks.get(d).milestone})`);
}

// Topological order, stable by milestone then id.
const key = (t) => `${t.milestone}:${t.id.replace(/\d+/g, (n) => n.padStart(3, "0"))}`;
const done = new Set();
const order = [];
const pending = [...tasks.values()].sort((a, b) => key(a).localeCompare(key(b)));
while (pending.length) {
  const i = pending.findIndex((t) => t.edges.every((d) => done.has(d)));
  if (i < 0) {
    errors.push(`dependency cycle among: ${pending.slice(0, 8).map((t) => t.id).join(", ")}`);
    break;
  }
  const [t] = pending.splice(i, 1);
  done.add(t.id);
  order.push(t);
}

const created = new Set();
for (const t of order) {
  for (const [kind, path] of t.files) {
    // A finished task's files are in the tree already; they are no longer predictions.
    if (t.done) {
      if (kind === "new") created.add(path);
      continue;
    }
    const exists = existsSync(path) || created.has(path);
    if (kind === "new") {
      if (exists) errors.push(`${t.id}: "new" file already exists: ${path}`);
      created.add(path);
    } else if (!exists) errors.push(`${t.id}: "${kind}" file does not exist yet: ${path}`);
  }
}

const rows = [...new Set(order.map((t) => t.milestone))].sort().flatMap((m) => [
  `### M${m}`,
  "",
  "| Task | Title | After |",
  "| --- | --- | --- |",
  ...order.filter((t) => t.milestone === m).map((t) => `| ${t.id} | ${t.title.replace(/\|/g, "/")}${t.done ? " (done)" : ""} | ${t.deps.join(", ") || "none"} |`),
  "",
]);
const doc = readFileSync(master, "utf8");
const [a, b] = [doc.indexOf(BEGIN), doc.indexOf(END)];
if (a < 0 || b < 0) errors.push(`${master}: missing order markers`);
else {
  const next = `${doc.slice(0, a + BEGIN.length)}\n\n${rows.join("\n")}\n${doc.slice(b)}`;
  if (process.argv.includes("--write")) writeFileSync(master, next);
  else if (next !== doc) errors.push(`${master}: order is stale, run with --write`);
}

if (errors.length) {
  console.error([...new Set(errors)].join("\n"));
  console.error(`${tasks.size} tasks, ${new Set(errors).size} problems`);
  process.exit(1);
}
console.log(`${tasks.size} tasks checked`);
