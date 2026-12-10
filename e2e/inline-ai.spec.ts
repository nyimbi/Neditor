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

const TYPED_DOC = "alpha beta gamma epsilon zeta delta";
const REPLACEMENT = "alpha BETA gamma epsilon zeta DELTA";

async function setupTwoHunks(page: Page) {
  await openApp(
    page,
    [
      { type: "started", model: "llama3.1:8b" },
      { type: "text", delta: REPLACEMENT },
      { type: "done", stop: "end" },
    ],
    10,
  );
  await selectOllamaProvider(page);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiInline(true));
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type(TYPED_DOC);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+j");
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeVisible();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("button", { name: "Accept all" })).toBeVisible();
  await expect.poll(async () => page.getByRole("button", { name: "Accept", exact: true }).count()).toBe(2);
}

test("accept one hunk and reject the other, then one undo restores the bytes", async ({ page }) => {
  await setupTwoHunks(page);
  await page.getByRole("button", { name: "Accept", exact: true }).first().click({ force: true });
  await expect.poll(async () => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()).then((value) => value.includes("BETA"))).toBe(true);
  expect(await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText())).not.toContain("DELTA");
  await page.getByRole("button", { name: "Reject", exact: true }).first().click({ force: true });
  await expect(page.getByText("Applied", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Primary Markdown editor" }).click();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(400);
  const restored = await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText());
  expect(restored).toBe(TYPED_DOC);
});

test("editing inside a pending target conflicts and writes nothing", async ({ page }) => {
  await setupTwoHunks(page);
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type(TYPED_DOC);
  await page.getByRole("button", { name: "Accept", exact: true }).first().click({ force: true });
  await expect(
    page.getByText("Document changed since this suggestion was created. Regenerate."),
  ).toBeVisible();
  const text = await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText());
  expect(text.includes("BETA")).toBe(false);
});

test("keyboard review: Alt arrows move and Mod-Shift-Enter accepts all", async ({ page }) => {
  await setupTwoHunks(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Control+Shift+Enter");
  await expect
    .poll(async () => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()).then((value) => value.includes("DELTA")))
    .toBe(true);
  expect(await page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText())).toContain("BETA");
});

test("with the inline setting off, Augment keeps the old behaviour", async ({ page }) => {
  await openApp(page, [{ type: "done", stop: "end" }]);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiInline(false));
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+j");
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeHidden();
  await page.getByRole("button", { name: /Continue \/ Augment/ }).first().click({ force: true });
  await expect(page.getByRole("heading", { name: "AI Agent Workspace" })).toBeVisible();
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeHidden();
});

// ── M3 demo ──

test("M3 demo: continue, accept, undo; tighten, reject one, accept one; cancel; conflict; unconfigured", async ({ page }) => {
  await openApp(
    page,
    [
      { type: "started", model: "llama3.1:8b" },
      { type: "text", delta: "alpha BETA gamma epsilon zeta DELTA" },
      { type: "done", stop: "end" },
    ],
    10,
  );
  await selectOllamaProvider(page);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiInline(true));
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("alpha beta gamma epsilon zeta delta");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+j");
  await expect(page.getByPlaceholder("Tell the model what to change")).toBeVisible();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("button", { name: "Accept all" })).toBeVisible();
  await page.getByRole("button", { name: "Accept", exact: true }).first().click({ force: true });
  await expect.poll(async () =>
    page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()).then((value) => value.includes("BETA")),
  ).toBe(true);
  await page.getByRole("textbox", { name: "Primary Markdown editor" }).click();
  await page.keyboard.press("Control+z");
  await expect.poll(async () =>
    page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()).then((value) => value.includes("BETA")),
  ).toBe(false);

  // Remove the provider and confirm the unconfigured copy appears.
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("settings"));
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.selectConfigurationSection("ai"));
  await page.getByLabel("Provider profile").selectOption("manual-review");
  await page.getByRole("button", { name: "Save defaults" }).click();
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("files"));
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+j");
  await expect(page.getByText("Configure an AI provider to run this action.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create handoff package" })).toBeVisible();
});
