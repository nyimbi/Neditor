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

async function openDocument(page: Page, text: string): Promise<void> {
  await page.evaluate((content) => {
    window.__NEDITOR_E2E__.setFile("/workspace/diagram.md", content);
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/diagram.md");
  }, text);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("mermaid");
}

test("a sequence diagram renders", async ({ page }) => {
  await openApp(page);
  await openDocument(page, "```mermaid\nsequenceDiagram\n  Alice->>Bob: Hello\n```\n");
  await expect(page.locator("section.transform-mermaid svg")).toBeVisible();
});

test("a javascript click directive produces no link", async ({ page }) => {
  await openApp(page);
  await openDocument(
    page,
    '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n  click A "javascript:alert(1)"\n```\n',
  );
  await expect(page.locator("section.transform-mermaid svg")).toBeVisible();
  const javascriptLinks = await page.evaluate(
    () =>
      [...document.querySelectorAll("section.transform-mermaid a")].filter((anchor) =>
        anchor.getAttribute("href")?.startsWith("javascript:"),
      ).length,
  );
  expect(javascriptLinks).toBe(0);
});

test("a syntax error shows the source", async ({ page }) => {
  await openApp(page);
  await openDocument(page, "```mermaid\nsequenceDiagram\n  broken(((\n```\n");
  await expect(page.locator(".mermaid-error")).toBeVisible();
  await expect(page.locator(".mermaid-source")).toContainText("sequenceDiagram");
});

test("the Mermaid chunk is not loaded without a Mermaid fence", async ({ page }) => {
  await openApp(page);
  await openDocument(page, "# Plain\n\n```mermaid\n```\n");
  const loaded = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .some((entry) => (entry as PerformanceResourceTiming).name.includes("mermaid")),
  );
  expect(loaded).toBe(false);
});
