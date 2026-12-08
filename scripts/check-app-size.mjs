// App.vue should shrink. Raise the limit only for a task's wiring lines (see the plan).
import { readFileSync } from "node:fs";

const limit = Number(readFileSync("scripts/app-size.limit", "utf8").trim());
const lines = readFileSync("src/App.vue", "utf8").split("\n").length - 1;
if (lines > limit) {
  console.error(`src/App.vue has ${lines} lines, over the limit of ${limit}. Put new code in components, lib or composables.`);
  process.exit(1);
}
if (lines < limit) {
  console.error(`src/App.vue has ${lines} lines: lower the limit in scripts/app-size.limit.`);
  process.exit(1);
}
console.log(`src/App.vue: ${lines} lines`);
