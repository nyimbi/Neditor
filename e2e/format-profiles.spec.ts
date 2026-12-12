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
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile(
      "/workspace/style.md",
      "---\ntitle: T\nformat:\n  page:\n    size: Letter\n---\n# Doc\n\nBody text.\n",
    );
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/style.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("Body text.");
}

test("the inspector lists leaves with their source and applies a profile", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.openStyleInspector());
  const inspector = page.getByRole("dialog", { name: "Style inspector" });
  await expect(inspector).toBeVisible();

  // Every leaf names where its value comes from.
  const sources = inspector.locator("td[data-source]");
  await expect(sources.first()).toBeVisible();
  const labels = await sources.evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-source")));
  for (const label of labels) {
    expect(["front matter", "profile or default"]).toContain(label);
  }

  const before = await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText());
  await inspector.getByLabel("Apply profile slug").fill("client");
  await inspector.getByRole("button", { name: "Apply profile" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toContain("formatProfile: client");
  const after = await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText());
  expect(after.endsWith("# Doc\n\nBody text.\n")).toBe(true);
  expect(before).toContain("Body text.");
});
