import { test } from "node:test";
import { strictEqual } from "node:assert";
import {
  closeOpenTags,
  createLoopDetector,
  cropViewBox,
  dedupeAttributes,
  extractSvg,
  LIMITS,
} from "../src/lib/visual/svg.js";

test("extractSvg keeps the drawing and drops the prose", () => {
  const text = "Here you go:\n<svg a=\"1\"><rect/></svg>\nHope it helps.";
  strictEqual(extractSvg(text), '<svg a="1"><rect/></svg>');
  strictEqual(extractSvg("no drawing"), null);
  strictEqual(extractSvg("<svg>open only"), null);
});

test("dedupeAttributes keeps the first of a repeated attribute", () => {
  const svg = '<svg><path d="M0 0" stroke-linecap="round" stroke-linecap="butt"/></svg>';
  strictEqual(
    dedupeAttributes(svg),
    '<svg><path d="M0 0" stroke-linecap="round"/></svg>',
  );
});

test("dedupeAttributes respects a > inside a quoted value", () => {
  const svg = '<svg><text a="x > y" a="z">t</text></svg>';
  strictEqual(dedupeAttributes(svg), '<svg><text a="x > y">t</text></svg>');
});

test("closeOpenTags drops the trailing incomplete tag and closes the stack", () => {
  const truncated = '<svg><g><rect x="1" y="2"><ci';
  const closed = closeOpenTags(truncated);
  strictEqual(closed, '<svg><g><rect x="1" y="2"></rect></g></svg>');
});

test("the loop detector fires at the 8th repeat and not the 7th", () => {
  const seven = createLoopDetector();
  let fired = false;
  for (let i = 0; i < 7; i += 1) fired = seven.push("<rect/>\n");
  strictEqual(fired, false);

  const eight = createLoopDetector();
  for (let i = 0; i < 7; i += 1) eight.push("<rect/>\n");
  strictEqual(eight.push("<rect/>\n"), true);
});

test("the loop detector buffers across deltas", () => {
  const detector = createLoopDetector(3);
  let fired = false;
  for (let i = 0; i < 9; i += 1) fired = detector.push("<re");
  strictEqual(fired, false);
  strictEqual(detector.push("ct/>\n"), false);
});

test("cropViewBox crops a tall drawing", () => {
  strictEqual(cropViewBox(512, 1024), "256 0 512 1024");
});

test("cropViewBox crops a wide drawing", () => {
  strictEqual(cropViewBox(1024, 512), "0 256 1024 512");
});

test("limits are pinned", () => {
  strictEqual(LIMITS.bytes, 2_000_000);
  strictEqual(LIMITS.elements, 20_000);
});
