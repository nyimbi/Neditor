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
  const lines = Array.from({ length: 120 }, (_, index) => `Line ${index + 1} scroll-map-fixture`);
  const text = `# Long document\n\n${lines.join("\n\n")}\n`;
  await page.evaluate((content) => {
    window.__NEDITOR_E2E__.setFile("/workspace/long.md", content);
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/long.md");
  }, text);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("Line 1");
  await expect(page.locator("#live-preview [data-source-line]").first()).toBeVisible();
}

function scrollEditor(page: Page, ratio: number): Promise<void> {
  return page.evaluate((value) => {
    const editor = document.querySelector(".cm-scroller") as HTMLElement;
    editor.scrollTop = (editor.scrollHeight - editor.clientHeight) * value;
    editor.dispatchEvent(new Event("scroll"));
  }, ratio);
}

test("editor scrolling moves the preview at 10 positions", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  for (const ratio of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95]) {
    await scrollEditor(page, ratio);
    await page.waitForTimeout(80);
    const previewRatio = await page.evaluate(() => {
      const preview = document.querySelector("#live-preview") as HTMLElement;
      const range = preview.scrollHeight - preview.clientHeight;
      return range <= 0 ? 0 : preview.scrollTop / range;
    });
    expect(Math.abs(previewRatio - ratio) < 0.34, `at ${ratio}: preview ${previewRatio}`).toBe(true);
  }
});

test("preview-driven scrolling moves the editor", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  const before = await page.evaluate(() => (document.querySelector(".cm-scroller") as HTMLElement).scrollTop);
  await page.evaluate(() => {
    const preview = document.querySelector("#live-preview") as HTMLElement;
    preview.dispatchEvent(new WheelEvent("wheel", { deltaY: 10, bubbles: true }));
    preview.scrollTop = (preview.scrollHeight - preview.clientHeight) * 0.6;
    preview.dispatchEvent(new Event("scroll"));
  });
  await page.waitForTimeout(80);
  const after = await page.evaluate(() => (document.querySelector(".cm-scroller") as HTMLElement).scrollTop);
  expect(after).not.toBe(before);
});

test("the toggle off leaves the panes independent", async ({ page }) => {
  await openApp(page);
  await openDocument(page);
  const toggle = page.getByRole("button", { name: "Sync scrolling" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const before = await page.evaluate(() => (document.querySelector("#live-preview") as HTMLElement).scrollTop);
  await scrollEditor(page, 0.8);
  await page.waitForTimeout(80);
  const after = await page.evaluate(() => (document.querySelector("#live-preview") as HTMLElement).scrollTop);
  expect(after).toBe(before);
});
