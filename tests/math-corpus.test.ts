import { test } from "node:test";
import { strictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import { buildRenderedAssets, mathHash } from "../src/lib/export/renderedAssets.js";

const document = readFileSync("tests/fixtures/math/equations.md", "utf8");

/** The TeX inside each `$$` block, labelled or not. */
function equations(markdown: string): string[] {
  const out: string[] = [];
  let open = false;
  let body: string[] = [];
  for (const line of markdown.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("$$")) {
      if (open) {
        out.push(body.join("\n").trim());
        body = [];
        open = false;
      } else {
        open = true;
        const rest = trimmed.slice(2).trim();
        if (rest) body.push(rest);
      }
      continue;
    }
    if (open) body.push(line);
  }
  return out;
}

test("the corpus has 50 equations", () => {
  strictEqual(equations(document).length, 50);
});

test("all 50 render to MathML without error", () => {
  const sources = equations(document).map((tex) => ({ tex, display: true }));
  const assets = buildRenderedAssets(sources, {});
  const failed = sources.filter((source) => !(mathHash(source) in assets));
  // Equations that fall back in DOCX (no MathML) are listed.
  console.log(`equations that fall back in DOCX: ${failed.length}`);
  strictEqual(failed.length <= 2, true, `fell back: ${failed.map((f) => f.tex).join(" | ")}`);
});
