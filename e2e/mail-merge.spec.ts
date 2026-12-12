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

test("create is disabled before preview", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile("/workspace/letter.md", "# Letter\n\nHello {{name}}.");
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/letter.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("Letter");

  await page.evaluate(() => window.__NEDITOR_APP_E2E__.openMailMerge());
  const dialog = page.getByRole("dialog", { name: "Mail merge" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Create/ })).toHaveCount(0);

  await dialog.getByLabel("Data file").fill("/workspace/people.csv");
  await dialog.getByLabel("Output folder").fill("/workspace/out");
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByRole("button", { name: "Create 2 files" })).toBeEnabled();
  await expect(dialog.getByText("Hello Ada.")).toBeVisible();
});
