import { test } from "node:test";
import { strictEqual } from "node:assert";
import { validateOutput, type ValidateOutputInput } from "../src/lib/ai/validateOutput.js";
import type { Warning } from "../src/lib/ai/runTypes.js";

function validate(overrides: Partial<ValidateOutputInput>): { text: string; warnings: Warning[] } {
  return validateOutput({
    original: "Original text.",
    output: "Original text.",
    bundleText: "Original text.",
    intent: "custom",
    stop: "end",
    ...overrides,
  });
}

function find(warnings: Warning[], code: Warning["code"]): Warning | undefined {
  return warnings.find((warning) => warning.code === code);
}

const LONG_QUERY = `https://example.com/search?q=${"x".repeat(40)}`;
const BLOCKED_DETAIL = "Blocked a new link or image the model added";

test("each lost-item warning fires with its copy", () => {
  const citation = validate({
    original: "Claim [@smith2020] stands.",
    output: "Claim stands.",
    bundleText: "Claim [@smith2020] stands.",
  });
  strictEqual(find(citation.warnings, "lostCitation")?.detail, "Citation removed: @smith2020");

  const footnote = validate({
    original: "Claim.[^1] More.",
    output: "Claim. More.",
    bundleText: "Claim.[^1] More.",
  });
  strictEqual(find(footnote.warnings, "lostFootnote")?.detail, "Footnote removed: 1");

  const link = validate({
    original: "See [docs](https://example.com/guide).",
    output: "See docs.",
    bundleText: "See [docs](https://example.com/guide).",
  });
  strictEqual(find(link.warnings, "lostLink")?.detail, "Link removed: https://example.com/guide");

  const directive = validate({
    original: "Value {{compute:total}} here.",
    output: "Value here.",
    bundleText: "Value {{compute:total}} here.",
  });
  strictEqual(find(directive.warnings, "lostDirective")?.detail, "Directive removed: {{compute:total}}");

  const number = validate({
    original: "Revenue grew 42 percent.",
    output: "Revenue grew.",
    bundleText: "Revenue grew 42 percent.",
  });
  strictEqual(find(number.warnings, "lostNumber")?.detail, "Number removed: 42");
});

test("a new short link warns with its host and stays clickable", () => {
  const result = validate({
    original: "See docs here.",
    output: "See [docs](https://example.com/help) here.",
    bundleText: "See docs here.",
  });
  strictEqual(find(result.warnings, "newUrl")?.detail, "New link added: example.com");
  strictEqual(find(result.warnings, "newUrl")?.blocked, false);
  strictEqual(result.text.includes("](https://example.com/help)"), true);
});

test("an odd number of fence lines warns as unclosed", () => {
  const result = validate({
    original: "Code:",
    output: "Code:\n\n```ts\nconst x = 1;",
    bundleText: "Code:",
  });
  strictEqual(find(result.warnings, "unbalancedFence")?.detail, "Unclosed code block");
});

test("the word ratio outside the intent guard warns with the ratio", () => {
  const result = validate({
    intent: "rewrite",
    original: "one two three four five six seven eight nine ten",
    output: Array.from({ length: 30 }, (_, i) => `w${i}`).join(" "),
    bundleText: "one two three four five six seven eight nine ten",
  });
  strictEqual(find(result.warnings, "length")?.detail, "Length is 3.00x the original");
});

test("maxTokens stop warns as cut off", () => {
  const result = validate({ stop: "maxTokens" });
  strictEqual(find(result.warnings, "truncated")?.detail, "Output was cut off");
});

test("each neutralised link form is replaced with inline code and blocked", () => {
  const forms: { name: string; output: string; source: string }[] = [
    {
      name: "inline link",
      output: `Click [here](${LONG_QUERY}) now.`,
      source: `[here](${LONG_QUERY})`,
    },
    {
      name: "reference link",
      output: `Click [here][ref] now.\n\n[ref]: ${LONG_QUERY}`,
      source: "[here][ref]",
    },
    {
      name: "autolink",
      output: `Click <${LONG_QUERY}> now.`,
      source: `<${LONG_QUERY}>`,
    },
    {
      name: "raw anchor",
      output: `Click <a href="${LONG_QUERY}">here</a> now.`,
      source: `<a href="${LONG_QUERY}">here</a>`,
    },
    {
      name: "inline image",
      output: `Pic ![chart](https://example.com/chart.png) here.`,
      source: "![chart](https://example.com/chart.png)",
    },
    {
      name: "reference image",
      output: `Pic ![chart][img] here.\n\n[img]: https://example.com/chart.png`,
      source: "![chart][img]",
    },
    {
      name: "raw img",
      output: `Pic <img src="https://example.com/chart.png" alt="chart"> here.`,
      source: '<img src="https://example.com/chart.png" alt="chart">',
    },
  ];
  for (const form of forms) {
    const result = validate({
      original: "Click here now.",
      output: form.output,
      bundleText: "Click here now.",
    });
    const blocked = result.warnings.filter((warning) => warning.blocked);
    strictEqual(blocked.length, 1, form.name);
    strictEqual(blocked[0].detail, BLOCKED_DETAIL, form.name);
    strictEqual(result.text.includes(`\`${form.source}\``), true, `${form.name}: ${result.text}`);
    const withoutCode = result.text.replace(/`[^`]*`/g, "");
    strictEqual(withoutCode.includes(LONG_QUERY), false, `${form.name}: ${result.text}`);
    strictEqual(withoutCode.includes("chart.png"), false, `${form.name}: ${result.text}`);
  }
});

test("an existing long-query link from the bundle is left alone", () => {
  const existing = `See [results](${LONG_QUERY}) now.`;
  const result = validate({
    original: existing,
    output: existing,
    bundleText: existing,
  });
  strictEqual(result.text, existing);
  strictEqual(result.warnings.some((warning) => warning.blocked), false);
});

test("an outer fence is stripped only when the original was not fenced", () => {
  const stripped = validate({
    original: "Plain original.",
    output: "```markdown\nNew text.\n```",
    bundleText: "Plain original.",
  });
  strictEqual(stripped.text, "New text.");

  const fencedOriginal = "```\noriginal code\n```";
  const kept = validate({
    original: fencedOriginal,
    output: "```\nnew code\n```",
    bundleText: fencedOriginal,
  });
  strictEqual(kept.text, "```\nnew code\n```");
});

test("the output adopts the original leading and trailing newlines", () => {
  const result = validate({
    original: "\n\nBody text here.\n",
    output: "New body",
    bundleText: "Body text here.",
  });
  strictEqual(result.text, "\n\nNew body\n");
});
