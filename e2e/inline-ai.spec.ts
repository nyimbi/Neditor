import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";
import { installAiMock } from "./helpers/aiMock";
import type { StreamEvent } from "../src/lib/ipc/ai.js";

async function openApp(page: Page, events: StreamEvent[], delayMs = 10) {
  await installTauriMock(page);
  await installAiMock(page, events, delayMs);
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }));
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
}

async function selectOllamaProvider(page: Page) {
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("settings"));
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.selectConfigurationSection("ai"));
  await page.getByLabel("Provider profile").selectOption("ollama-local");
  await page.getByRole("button", { name: "Save defaults" }).click();
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("files"));
}

async function openBar(page: Page, expectInput = true) {
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiInline(true));
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+j");
  if (expectInput) {
    await expect(page.getByPlaceholder("Tell the model what to change")).toBeVisible();
  }
}

test("Mod-j opens the bar and a run streams text", async ({ page }) => {
  await openApp(
    page,
    [
      { type: "started", model: "llama3.1:8b" },
      { type: "text", delta: "Hel" },
      { type: "text", delta: "lo" },
      { type: "done", stop: "end" },
    ],
    400,
  );
  await selectOllamaProvider(page);
  await openBar(page);
  await page.getByPlaceholder("Tell the model what to change").fill("Say hello.");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Hel", { exact: true })).toBeVisible();
  await expect(page.getByText(/Suggestion ready/)).toBeVisible();
});

test("Esc cancels the run, a second Esc closes the bar", async ({ page }) => {
  await openApp(
    page,
    [
      { type: "started", model: "llama3.1:8b" },
      { type: "text", delta: "partial" },
      { type: "text", delta: " more" },
      { type: "done", stop: "end" },
    ],
    400,
  );
  await selectOllamaProvider(page);
  await openBar(page);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("partial", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeHidden();
});

test("unconfigured shows the configure copy and both buttons", async ({ page }) => {
  await openApp(page, [{ type: "done", stop: "end" }]);
  await openBar(page, false);
  await expect(page.getByText("Configure an AI provider to run this action.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create handoff package" })).toBeVisible();
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByLabel("Provider profile")).toBeVisible();
});

test("with the inline setting off, Augment keeps the old behaviour", async ({ page }) => {
  await openApp(page, [{ type: "done", stop: "end" }]);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiInline(false));
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+j");
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeHidden();
  await page.getByRole("button", { name: /Continue \/ Augment/ }).first().click();
  await expect(page.getByRole("heading", { name: "AI Agent Workspace" })).toBeVisible();
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeHidden();
});
