import { test } from "node:test";
import { strictEqual } from "node:assert";
import { buildScrollMap, lineForTop, topForLine } from "../src/lib/preview/scrollMap.js";

const anchors = [
  { line: 2, top: 20 },
  { line: 10, top: 200 },
  { line: 20, top: 420 },
  { line: 40, top: 800 },
];

test("round trip stays within half a line", () => {
  const map = buildScrollMap(anchors, 60, 1200);
  for (let line = 1; line <= 60; line += 1) {
    const back = lineForTop(map, topForLine(map, line));
    strictEqual(Math.abs(back - line) <= 0.5, true, `line ${line} -> ${back}`);
  }
});

test("out-of-order anchors from a floated figure are dropped", () => {
  const map = buildScrollMap(
    [
      { line: 5, top: 100 },
      { line: 3, top: 200 },
      { line: 10, top: 150 },
      { line: 15, top: 300 },
    ],
    20,
    1000,
  );
  const lines = map.map((anchor) => anchor.line);
  strictEqual(lines.includes(3), true);
  strictEqual(lines.includes(5), false);
  strictEqual(lines.includes(10), false);
  strictEqual(lines.includes(15), true);
});

test("an empty preview maps to 0", () => {
  const map = buildScrollMap([], 0, 800);
  strictEqual(topForLine(map, 5), 0);
  strictEqual(lineForTop(map, 400), 1);
});

test("the map is clamped at both ends", () => {
  const map = buildScrollMap(anchors, 50, 1000);
  strictEqual(topForLine(map, -10), 0);
  strictEqual(topForLine(map, 500), 1000);
  strictEqual(lineForTop(map, -5), 1);
  strictEqual(lineForTop(map, 5000), 51);
});

test("fractional lines interpolate", () => {
  const map = buildScrollMap([{ line: 1, top: 0 }, { line: 11, top: 100 }], 11, 100);
  strictEqual(topForLine(map, 6), 50);
});
