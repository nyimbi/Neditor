import { test } from "node:test";
import { deepStrictEqual, strictEqual } from "node:assert";
import {
  chartRejected,
  parseVisualSpec,
  unsupportedLabels,
  unsupportedNumbers,
  visualPrompt,
  type VisualSpec,
} from "../src/lib/visual/spec.js";

const CHART_CODE = `type: bar
title: Revenue
x: Region
y: USD
data:
  - label: East
    value: 1200
  - label: West
    value: 980
`;

function chart(code = CHART_CODE): VisualSpec {
  const parsed = parseVisualSpec(
    JSON.stringify({
      kind: "chart",
      reason: "The source compares regions.",
      code,
      alt: "Bar chart of revenue by region",
      caption: "Revenue by region",
    }),
  );
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.spec;
}

test("a valid spec parses", () => {
  const parsed = parseVisualSpec(
    JSON.stringify({ kind: "none", reason: "Prose.", code: "", alt: "", caption: "" }),
  );
  strictEqual(parsed.ok, true);
});

test("an extra key is rejected", () => {
  const parsed = parseVisualSpec(
    JSON.stringify({ kind: "none", reason: "Prose.", code: "", alt: "", caption: "", extra: 1 }),
  );
  strictEqual(parsed.ok, false);
  if (!parsed.ok) strictEqual(parsed.error.includes("extra"), true);
});

test("a missing field is rejected", () => {
  const parsed = parseVisualSpec(JSON.stringify({ kind: "none", reason: "Prose." }));
  strictEqual(parsed.ok, false);
});

test("1,200 in the source matches 1200 in the chart", () => {
  deepStrictEqual(unsupportedNumbers(chart(), "Revenue was 1,200 in the east and 980 in the west."), []);
  strictEqual(chartRejected(chart(), "Revenue was 1,200 in the east and 980 in the west."), false);
});

test("an invented number rejects a chart", () => {
  const spec = chart();
  const source = "Revenue was 1,200 in the east.";
  deepStrictEqual(unsupportedNumbers(spec, source), ["980"]);
  strictEqual(chartRejected(spec, source), true);
});

test("an invented label is listed", () => {
  const spec = parseVisualSpec(
    JSON.stringify({
      kind: "flowchart",
      reason: "A process.",
      code: "flowchart LR\n  A[Intake] --> B[Fraud review]\n  B --> C[Publish]",
      alt: "Process",
      caption: "Process",
    }),
  );
  if (!spec.ok) throw new Error(spec.error);
  deepStrictEqual(unsupportedLabels(spec.spec, "Intake goes to publish."), ["Fraud review"]);
});

test("a sequence participant label is checked", () => {
  const spec = parseVisualSpec(
    JSON.stringify({
      kind: "sequence",
      reason: "Messages.",
      code: "sequenceDiagram\n  participant C as Client\n  participant S as Server",
      alt: "",
      caption: "",
    }),
  );
  if (!spec.ok) throw new Error(spec.error);
  deepStrictEqual(unsupportedLabels(spec.spec, "The client talks to the server."), []);
});

test("the prompt states the schema and the forced kind", () => {
  const prompt = visualPrompt("A implies B.", "# Section", "flowchart");
  strictEqual(prompt.system.includes('"kind"'), true);
  strictEqual(prompt.system.includes("none"), true);
  strictEqual(prompt.system.includes("only names and numbers"), true);
  strictEqual(prompt.system.includes("flowchart"), true);
  strictEqual(prompt.user.type, "text");
  strictEqual(prompt.user.text.includes("A implies B."), true);
});
