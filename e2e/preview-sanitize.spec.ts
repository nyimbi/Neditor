import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";

async function sanitize(page: Page, html: string): Promise<string> {
  return page.evaluate(async (input) => {
    const mod = await import("/src/composables/sanitizePreview.ts");
    return mod.sanitizePreview(input);
  }, html);
}

test.beforeEach(async ({ page }) => {
  await installTauriMock(page);
  await page.goto("/");
});

test("removes scripts, handlers, javascript links and iframes", async ({ page }) => {
  const clean = await sanitize(
    page,
    '<p onclick="alert(1)">hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a><iframe src="https://e"></iframe>',
  );
  expect(clean).not.toContain("<script");
  expect(clean).not.toContain("onclick");
  expect(clean).not.toContain("javascript:");
  expect(clean).not.toContain("<iframe");
  expect(clean).toContain("hi");
});

test("keeps asset images, SVG diagrams, math and source mapping", async ({ page }) => {
  const clean = await sanitize(
    page,
    '<img src="asset://localhost/a.png"><svg viewBox="0 0 1 1"><circle r="1"/></svg><span class="math">$x$</span><p data-source-line="3">text</p>',
  );
  expect(clean).toContain("asset://localhost/a.png");
  expect(clean).toContain("<svg");
  expect(clean).toContain("<circle");
  expect(clean).toContain("math");
  expect(clean).toContain('data-source-line="3"');
});
