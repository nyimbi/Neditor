import { test } from "node:test";
import { readFileSync } from "node:fs";
import { strictEqual } from "node:assert";
import type { ReviewFixture } from "../src/lib/ipc/review.js";

const fixture: ReviewFixture = JSON.parse(
  readFileSync("tests/fixtures/ipc/review.json", "utf8"),
);

test("the review fixture satisfies the TypeScript types", () => {
  strictEqual(fixture.loadRequest.workspaceRoot, "/workspace");
  strictEqual(fixture.loadResponse.file?.version, 1);
  strictEqual(typeof fixture.loadResponse.hash, "string");
  strictEqual(fixture.saveRequest.expectedHash, fixture.loadResponse.hash);
  strictEqual(typeof fixture.saveResponse.hash, "string");
  strictEqual(fixture.moveRequest.copy, true);
});
