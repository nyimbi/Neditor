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

async function openLocalModels(page: Page) {
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("settings"));
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.selectConfigurationSection("ai"));
  await expect(page.getByLabel("Local models")).toBeVisible();
}

function localModel(overrides: Record<string, unknown>) {
  return {
    runtimeId: "http://127.0.0.1:11434",
    name: "llama3.1:8b",
    digest: "sha256:aaa",
    sizeBytes: 4661224676,
    capabilities: ["completion", "tools"],
    contextLength: 131072,
    embeddingLength: 4096,
    remoteHost: null,
    loaded: true,
    vramBytes: 5200000000,
    health: "untested",
    ...overrides,
  };
}

test("a cloud model shows its remote host", async ({ page }) => {
  await page.evaluate((model) => {
    window.__NEDITOR_E2E__.queueLocalModels([model]);
  }, localModel({ name: "gpt-oss:120b-cloud", remoteHost: "ollama.com", loaded: false, vramBytes: 0, sizeBytes: 0 }));
  await openLocalModels(page);
  await expect(page.getByText("gpt-oss:120b-cloud")).toBeVisible();
  await expect(page.getByText(/Cloud, sends text to ollama\.com/)).toBeVisible();
});

test("a failed probe shows the error and Pull again", async ({ page }) => {
  await page.evaluate((model) => {
    window.__NEDITOR_E2E__.queueLocalModels([model]);
    window.__NEDITOR_E2E__.queueLocalProbeHealth({
      ok: false,
      error: "wrong number of tensors; expected 316, got 314",
      output: null,
    });
  }, localModel({}));
  await openLocalModels(page);
  await page.getByRole("button", { name: "Probe" }).first().click();
  await expect(page.getByText("wrong number of tensors; expected 316, got 314")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pull again" })).toBeVisible();
});

test("no server shows the optional empty state", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setLocalModelsAvailable(false);
  });
  await openLocalModels(page);
  await expect(page.getByText(/Local models are optional/)).toBeVisible();
  await expect(page.getByRole("link", { name: /local AI setup guide/i })).toHaveAttribute("href", "docs/local-ai.md");
});
