import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";
import { installGhostMock } from "./helpers/ghostMock";

const SUGGESTION = " continued words here";

async function openApp(
  page: Page,
  options: { ghost?: boolean; delayMs?: number } = {},
): Promise<void> {
  await installTauriMock(page);
  await installGhostMock(page, { text: SUGGESTION, delayMs: options.delayMs });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }),
  );
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  if (options.ghost) {
    await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiGhostText(true));
  }
}

async function typeParagraph(page: Page): Promise<void> {
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.type("This is a long enough sentence");
}

function calls(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __GHOST_CALLS__: number }).__GHOST_CALLS__,
  );
}

test("off by default sends nothing", async ({ page }) => {
  await openApp(page);
  await typeParagraph(page);
  await page.waitForTimeout(600);
  expect(await calls(page)).toBe(0);
  await expect(page.locator(".cm-ghost-text")).toBeHidden();
});

test("Tab accepts the whole suggestion", async ({ page }) => {
  await openApp(page, { ghost: true });
  await typeParagraph(page);
  await expect(page.locator(".cm-ghost-text")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator(".cm-ghost-text")).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toContain("This is a long enough sentence continued words here");
});

test("Mod-ArrowRight accepts one word", async ({ page }) => {
  await openApp(page, { ghost: true });
  await typeParagraph(page);
  await expect(page.locator(".cm-ghost-text")).toBeVisible();
  await page.keyboard.press("Control+ArrowRight");
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toContain("This is a long enough sentence continued");
  const text = await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText());
  expect(text).not.toContain("continued words here");
  await expect(page.locator(".cm-ghost-text")).toBeVisible();
});

test("typing something else dismisses the suggestion", async ({ page }) => {
  await openApp(page, { ghost: true });
  await typeParagraph(page);
  await expect(page.locator(".cm-ghost-text")).toBeVisible();
  await page.keyboard.type("x");
  await expect(page.locator(".cm-ghost-text")).toBeHidden();
});

test("Esc dismisses and suppresses until the next paragraph", async ({ page }) => {
  await openApp(page, { ghost: true });
  await typeParagraph(page);
  await expect(page.locator(".cm-ghost-text")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".cm-ghost-text")).toBeHidden();
  const before = await calls(page);
  await page.keyboard.type(" more");
  await page.waitForTimeout(600);
  expect(await calls(page)).toBe(before);
  // A new paragraph allows suggestions again.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Another long enough sentence");
  await expect(page.locator(".cm-ghost-text")).toBeVisible();
});

test("Tab indents a list when no suggestion is shown", async ({ page }) => {
  await openApp(page, { ghost: true });
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.type("- item");
  await page.keyboard.press("Tab");
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toMatch(/^\s+- item/m);
});

test("slow responses disable ghost text for the session with the copy", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page, { ghost: true, delayMs: 900 });
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.type("This is a long enough sentence");
  for (let i = 0; i < 20; i += 1) {
    await expect(page.locator(".cm-ghost-text")).toBeVisible({ timeout: 5000 });
    await page.keyboard.type("a");
  }
  await expect(
    page.getByText("Ghost text is off: this model takes more than 800 ms to answer."),
  ).toBeVisible({ timeout: 5000 });
});
