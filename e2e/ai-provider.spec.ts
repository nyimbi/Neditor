import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";

test.beforeEach(async ({ page }) => {
  await installTauriMock(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }));
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
});

async function selectOllamaProvider(page: Page) {
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("settings"));
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.selectConfigurationSection("ai"));
  await page.getByLabel("Provider profile").selectOption("ollama-local");
  await page.getByRole("button", { name: "Save defaults" }).click();
}

async function runAgentProvider(page: Page) {
  await page.keyboard.press("Control+Shift+P");
  await page
    .getByPlaceholder("Search commands, headings, citations, glossary, index terms")
    .fill("Open AI agent workspace");
  await page.getByRole("button", { name: /Open AI agent workspace/ }).first().click();
  await page.getByLabel("What should NEditor do?").fill("Draft a short status update.");
  await page.getByRole("button", { name: "Plan agent workflow" }).click();
  await page.getByRole("button", { name: "Generate agent packet" }).click();
  await page.getByRole("button", { name: "Build provider request" }).click();
  await page.getByRole("button", { name: /Run provider request/ }).click();
}

test("a mocked stream renders in Agent Workspace", async ({ page }) => {
  await page.evaluate(() =>
    window.__NEDITOR_E2E__.queueAiEvents([
      { type: "text", delta: "Mocked stream text." },
      { type: "done", stop: "end" },
    ]),
  );
  await selectOllamaProvider(page);
  await runAgentProvider(page);
  await expect(page.getByLabel("AI provider response Markdown")).toHaveValue(/Mocked stream text\./);
});

test("a blocked remote shows consent once", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setAiRemoteBlocked(true);
    window.__NEDITOR_E2E__.queueAiEvents([
      { type: "text", delta: "After consent." },
      { type: "done", stop: "end" },
    ]);
  });
  await selectOllamaProvider(page);
  await runAgentProvider(page);
  await expect(page.getByLabel("AI provider response Markdown")).toHaveValue(/After consent\./);
  expect(await page.evaluate(() => window.__NEDITOR_E2E__.aiConsentRequestCount())).toBe(1);
});
