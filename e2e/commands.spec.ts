import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { installTauriMock } from "./tauriMock";

const titlesPath = "tests/fixtures/commands/titles.json";

test.beforeEach(async ({ page }) => {
  await installTauriMock(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }));
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
});

async function paletteTitles(page: import("@playwright/test").Page) {
  await page.keyboard.press("Control+Shift+P");
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  await expect(dialog).toBeVisible();
  return dialog.locator(".command-row strong").allInnerTexts();
}

test("every recorded palette title is still in the palette", async ({ page }) => {
  const titles: string[] = JSON.parse(readFileSync(titlesPath, "utf8"));
  const shown = new Set(await paletteTitles(page));
  expect(titles.filter((title) => !shown.has(title))).toEqual([]);
});
