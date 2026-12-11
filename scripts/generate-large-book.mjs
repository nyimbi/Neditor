#!/usr/bin/env node
// Seeded generator for the large-book benchmark (P09.1).
// Writes book.md with include lines plus chapters containing headings,
// tables, citations, footnotes, equations and cross references.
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
  if (index < 0) return fallback;
  return process.argv[index + 1] ?? fallback;
}

const out = argument("--out", ".tmp/large-book");
const chapterCount = Number(argument("--chapters", "20"));
const seed = Number(argument("--seed", "42"));
const random = mulberry32(seed);

const words = [
  "market", "evidence", "risk", "margin", "customer", "supply", "pricing",
  "strategy", "review", "forecast", "quality", "delivery", "partner", "volume",
  "retention", "channel", "capacity", "governance", "policy", "investment",
];

function sentence() {
  const length = 8 + Math.floor(random() * 8);
  const parts = Array.from({ length }, () => words[Math.floor(random() * words.length)]);
  const text = parts.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
}

function paragraph(wordCount) {
  const out = [];
  let count = 0;
  while (count < wordCount) {
    const line = sentence();
    out.push(line);
    count += line.split(" ").length;
  }
  return out.join(" ");
}

mkdirSync(join(out, "chapters"), { recursive: true });

const chapters = [];
for (let chapter = 1; chapter <= chapterCount; chapter += 1) {
  const id = String(chapter).padStart(2, "0");
  const lines = [
    `# Chapter ${chapter}: ${paragraph(4).replace(/\\.$/, "")}`,
    "",
    paragraph(120),
    "",
    `## Section ${chapter}.1`,
    "",
    paragraph(150),
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Revenue | ${1000 + chapter * 37} |`,
    `| Cost | ${500 + chapter * 11} |`,
    "",
    paragraph(120),
    "",
    `As shown in {#sec:facts-${id}}, the evidence is cited [@ref${id}].`,
    "",
    `A footnote follows.[^${id}]`,
    "",
    `[^${id}]: ${paragraph(12)}`,
    "",
    "```calc",
    `revenue_${chapter} = ${1000 + chapter * 37}`,
    `cost_${chapter} = ${500 + chapter * 11}`,
    `margin_${chapter} = revenue_${chapter} - cost_${chapter}`,
    "```",
    "",
    `Margin: {{=margin_${chapter} | currency}}`,
    "",
    "$$",
    `ratio_${chapter} = \\\\frac{revenue_${chapter}}{cost_${chapter}}`,
    "$$",
    "",
    `## Section ${chapter}.2 {#sec:facts-${id}}`,
    "",
    paragraph(200),
    "",
  ];
  writeFileSync(join(out, "chapters", `chapter-${id}.md`), lines.join("\n"));
  chapters.push(`!include chapters/chapter-${id}.md`);
}

const book = [
  "---",
  "title: Large Book Benchmark",
  "status: draft",
  "citationStyle: author-year",
  "---",
  "",
  "# Large Book Benchmark",
  "",
  "!include chapters/chapter-01.md",
  ...chapters.slice(1),
  "",
  "```bibtex",
  ...Array.from(
    { length: chapterCount },
    (_, i) =>
      `@article{ref${String(i + 1).padStart(2, "0")}, title={Reference ${i + 1}}, author={Doe, Jane}, year={20${String(i).padStart(2, "0")}}}`,
  ),
  "```",
  "",
  "[BIBLIOGRAPHY]",
  "",
].join("\n");
writeFileSync(join(out, "book.md"), book);
console.log(`wrote ${out}/book.md with ${chapterCount} chapters`);
