#!/usr/bin/env node
// Seeded generator for the retrieval eval (G04.4).
//
//   node scripts/gen-retrieval-workspace.mjs --out <dir> [--files 200] [--queries 100]
//
// Writes notes/note-NNN.md and, when --queries-out is given, a queries.jsonl
// whose relevant sections are real (path, headingPath) pairs.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1] ?? fallback;
}

const out = argument("--out", ".tmp/retrieval-workspace");
const fileCount = Number(argument("--files", "200"));
const queryCount = Number(argument("--queries", "100"));
const queriesOut = argument("--queries-out", null);
const random = mulberry32(2026);

const topics = [
  "pricing", "retention", "supply", "hiring", "margin", "quality", "delivery",
  "risk", "governance", "capacity", "channel", "forecast",
];
const sectionNames = ["Context", "Evidence", "Decision", "Risks", "Next steps"];

mkdirSync(join(out, "notes"), { recursive: true });
const sections = [];
for (let file = 1; file <= fileCount; file += 1) {
  const id = String(file).padStart(3, "0");
  const topic = topics[Math.floor(random() * topics.length)];
  const lines = [
    "---",
    `title: Note ${id} on ${topic}`,
    "status: draft",
    "---",
    "",
    `# Note ${id}`,
    "",
  ];
  for (const [sectionIndex, name] of sectionNames.entries()) {
    const token = `q${id}${sectionIndex}`;
    const words = Array.from(
      { length: 8 },
      () => topics[Math.floor(random() * topics.length)],
    ).join(" ");
    lines.push(`## ${name}`, "", `The ${topic} ${name.toLowerCase()} record ${token} covers ${words}.`, "");
    sections.push({
      path: `notes/note-${id}.md`,
      headingPath: name,
      token,
      topic,
    });
  }
  writeFileSync(join(out, "notes", `note-${id}.md`), lines.join("\n"));
}

if (queriesOut) {
  const picked = [];
  const used = new Set();
  while (picked.length < queryCount && used.size < sections.length) {
    const index = Math.floor(random() * sections.length);
    if (used.has(index)) continue;
    used.add(index);
    const section = sections[index];
    picked.push({
      id: `q-${String(picked.length + 1).padStart(3, "0")}`,
      query: `${section.token} ${section.headingPath}`,
      relevant: [{ path: section.path, headingPath: section.headingPath }],
    });
  }
  mkdirSync(join(queriesOut, ".."), { recursive: true });
  writeFileSync(queriesOut, picked.map((query) => JSON.stringify(query)).join("\n") + "\n");
  console.log(`wrote ${picked.length} queries to ${queriesOut}`);
}
console.log(`wrote ${fileCount} files to ${out}`);
