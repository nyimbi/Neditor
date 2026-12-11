import { test } from "node:test";
import { readFileSync } from "node:fs";
import { ok, strictEqual } from "node:assert";

const config = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const csp: string = config.app.security.csp;

function directive(name: string): string[] {
  const found = csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
  return (found ?? "").split(/\s+/).slice(1);
}

test("script-src is 'self'", () => {
  strictEqual(directive("script-src").join(" "), "'self'");
});

test("img-src pins the image policy", () => {
  const sources = directive("img-src");
  ok(sources.includes("'self'"), "img-src keeps 'self'");
  ok(sources.includes("asset:"), "img-src allows asset:");
  ok(sources.includes("http://asset.localhost"), "img-src allows the asset host");
  for (const source of sources) {
    if (source === "http://asset.localhost") continue;
    strictEqual(source.startsWith("http:"), false, `img-src allows ${source}`);
    strictEqual(source.startsWith("https:"), false, `img-src allows ${source}`);
    strictEqual(source.includes("*"), false, `img-src allows ${source}`);
  }
});
