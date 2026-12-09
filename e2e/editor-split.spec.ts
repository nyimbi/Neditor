import { expect, test } from "@playwright/test";
import { installTauriMock } from "./tauriMock";

test.beforeEach(async ({ page }) => {
  await installTauriMock(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }));
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
});

test("undo in the secondary pane reverts the last edit once", async ({ page }) => {
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/split.md", "line one\nline two\n"));
  await page.evaluate(() => window.__NEDITOR_E2E__.queueDialogSelection("/workspace/split.md"));
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("line two");

  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("settings"));
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.selectConfigurationSection("appearance"));
  await page.getByLabel("Split source editor panes").check();

  const primary = page.getByRole("textbox", { name: "Primary Markdown editor" });
  const secondary = page.getByRole("textbox", { name: "Secondary Markdown editor" });
  await expect(secondary).toBeVisible();

  await secondary.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("tail");
  await expect(secondary).toContainText("tail");
  await expect(primary).toContainText("tail");

  await page.keyboard.press("Control+z");
  await expect(secondary).not.toContainText("tail");
  await expect(primary).not.toContainText("tail");
  await expect(secondary).toContainText("line two");
});
