import { expect, test } from "@playwright/test";
import { installTauriMock } from "./tauriMock";

test("typing into a large chapter records long tasks", async ({ page }) => {
  test.setTimeout(120_000);
  await installTauriMock(page);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }),
  );
  await page.goto("/");
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  await expect(editor).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);

  await editor.click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
  // A 20,000-word chapter, pasted in one input event.
  const chapter = Array.from(
    { length: 2000 },
    (_, index) => `Paragraph ${index} ${"word ".repeat(9)}`,
  ).join("\n\n");
  await page.keyboard.insertText(chapter);

  await page.evaluate(() => {
    (window as unknown as { __LONG_TASKS__: number[] }).__LONG_TASKS__ = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        (window as unknown as { __LONG_TASKS__: number[] }).__LONG_TASKS__.push(entry.duration);
      }
    }).observe({ entryTypes: ["longtask"] });
  });
  const typed = "y".repeat(100);
  await page.keyboard.type(typed);
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toContain(typed);

  const longTasks = await page.evaluate(
    () => (window as unknown as { __LONG_TASKS__: number[] }).__LONG_TASKS__,
  );
  console.log(
    `long tasks: ${longTasks.length} totaling ${Math.round(longTasks.reduce((a, b) => a + b, 0))} ms`,
  );
});
