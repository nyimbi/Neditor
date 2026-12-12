import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";

async function openApp(page: Page): Promise<void> {
  await installTauriMock(page);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }),
  );
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
}

async function openDocument(page: Page): Promise<void> {
  const text =
    "# Selection\n\nAlpha beta gamma.\n\n<!-- redact:start -->SECRET-VALUE<!-- redact:end -->\n\nDelta epsilon.\n";
  await page.evaluate((content) => {
    window.__NEDITOR_E2E__.setFile("/workspace/selection.md", content);
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/selection.md");
  }, text);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("Delta epsilon.");
}

async function selectAll(page: Page): Promise<void> {
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+A");
}

test("the bar appears after the selection settles", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  await selectAll(page);
  const bar = page.getByRole("toolbar", { name: "Selection actions" });
  await expect(bar).toBeVisible({ timeout: 3000 });
  await expect(bar.getByRole("button", { name: "Rewrite" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Copy as prompt" })).toBeVisible();
});

test("the bar is absent while a pointer is down", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  await selectAll(page);
  const bar = page.getByRole("toolbar", { name: "Selection actions" });
  await expect(bar).toBeVisible({ timeout: 3000 });
  await page.locator(".cm-content").dispatchEvent("pointerdown");
  await expect(bar).toBeHidden();
});

test("Escape hides the bar", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  await selectAll(page);
  const bar = page.getByRole("toolbar", { name: "Selection actions" });
  await expect(bar).toBeVisible({ timeout: 3000 });
  await page.keyboard.press("Escape");
  await expect(bar).toBeHidden();
});
