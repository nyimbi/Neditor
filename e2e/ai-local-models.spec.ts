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
  await expect(page.getByRole("cell", { name: "gpt-oss:120b-cloud" })).toBeVisible();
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

test("an ineligible embedding option is disabled with its reason", async ({ page }) => {
  await page.evaluate((models) => {
    window.__NEDITOR_E2E__.queueLocalModels(models);
  }, [
    localModel({ name: "embedding-cloud", capabilities: ["embedding"], remoteHost: "ollama.com", loaded: false, vramBytes: 0, health: "ok" }),
    localModel({ name: "embeddinggemma-2:270m", capabilities: ["embedding"], health: "ok" }),
  ]);
  await openLocalModels(page);
  const option = page.locator('select[aria-label="Embedding model"] option[value="embedding-cloud"]');
  await expect(option).toHaveAttribute("disabled", "");
  await expect(option).toContainText(/must be local/);
});

test("a model larger than 70 percent of system memory shows a warning", async ({ page }) => {
  await page.evaluate((model) => {
    window.__NEDITOR_E2E__.queueLocalModels([model]);
    window.__NEDITOR_E2E__.queueSystemMemory(1_000_000_000);
  }, localModel({}));
  await openLocalModels(page);
  await expect(page.getByText(/Larger than 70% of system memory/)).toBeVisible();
});

test("a tracer choice without SVG output is refused", async ({ page }) => {
  await page.evaluate((model) => {
    window.__NEDITOR_E2E__.queueLocalModels([model]);
    window.__NEDITOR_E2E__.queueLocalProbeHealth({ ok: true, error: null, output: "I see a red circle" });
  }, localModel({ name: "llava:7b", capabilities: ["completion", "vision"] }));
  await openLocalModels(page);
  await page.getByLabel("Tracer profile").selectOption("ollama");
  await page.getByLabel("Tracer model").selectOption("llava:7b");
  await expect(page.getByText(/did not contain an SVG/)).toBeVisible();
  expect(await page.getByLabel("Tracer model").inputValue()).toBe("");
});

test("a detected runtime shows its Enable switch", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.queueDetectedRuntimes([
      {
        id: "http://127.0.0.1:11434",
        kind: "ollama",
        base: "http://127.0.0.1:11434",
        version: "0.9.0",
        enabled: true,
      },
    ]);
  });
  await openLocalModels(page);
  await expect(page.getByText(/Ollama http:\/\/127\.0\.0\.1:11434/)).toBeVisible();
  const toggle = page.getByLabel("Enable http://127.0.0.1:11434");
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
});

test("an unticked LM Studio runtime shows remote until trusted local", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.queueDetectedRuntimes([
      {
        id: "http://127.0.0.1:1234",
        kind: "lmStudio",
        base: "http://127.0.0.1:1234",
        version: null,
        enabled: true,
      },
    ]);
    window.__NEDITOR_E2E__.queueTrustedLocalUrls([]);
  });
  await openLocalModels(page);
  await expect(page.getByText("community tested")).toBeVisible();
  await expect(page.getByText("Remote", { exact: true })).toBeVisible();
  const tick = page.getByLabel(/keeps data on this device/);
  await expect(tick).not.toBeChecked();
  await tick.check();
  await expect(page.getByText("Local", { exact: true })).toBeVisible();
  await expect(tick).toBeChecked();
});

test("the trust tick is absent for Ollama runtimes", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.queueDetectedRuntimes([
      {
        id: "http://127.0.0.1:11434",
        kind: "ollama",
        base: "http://127.0.0.1:11434",
        version: "0.9.0",
        enabled: true,
      },
    ]);
  });
  await openLocalModels(page);
  await expect(page.getByLabel("Enable http://127.0.0.1:11434")).toBeVisible();
  expect(await page.getByLabel(/keeps data on this device/).count()).toBe(0);
});

test("Pull again streams progress and completes", async ({ page }) => {
  await page.evaluate((model) => {
    window.__NEDITOR_E2E__.queueLocalModels([model]);
    window.__NEDITOR_E2E__.queueLocalProbeHealth({
      ok: false,
      error: "wrong number of tensors; expected 316, got 314",
      output: null,
    });
    window.__NEDITOR_E2E__.queuePullEvents([
      { status: "downloading", total: 1000, completed: 500 },
      { status: "success", total: 1000, completed: 1000 },
    ]);
  }, localModel({}));
  await openLocalModels(page);
  await page.getByRole("button", { name: "Probe" }).first().click();
  await expect(page.getByText("wrong number of tensors; expected 316, got 314")).toBeVisible();
  await page.getByRole("button", { name: "Pull again" }).click();
  await expect(page.getByText(/success 1000\/1000/)).toBeVisible();
});

test("Delete confirms with the model size before deleting", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });
  await page.evaluate((model) => {
    window.__NEDITOR_E2E__.queueLocalModels([model]);
  }, localModel({}));
  await openLocalModels(page);
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect.poll(() => page.evaluate(() => window.__NEDITOR_E2E__.aiDeleteCallCount())).toBe(1);
  expect(dialogs.length).toBe(1);
  expect(dialogs[0]).toContain("llama3.1:8b");
  expect(dialogs[0]).toContain("4.7 GB");
});

test("a recommended model lists its licence and pulls only on click", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.queueRecommendedModels([
      {
        name: "embeddinggemma-2:270m",
        role: "embedding",
        sizeBytes: 304000000,
        licence: "Apache-2.0",
        checkedOn: "2026-12-10",
      },
    ]);
    window.__NEDITOR_E2E__.queuePullEvents([
      { status: "success", total: 304000000, completed: 304000000 },
    ]);
  });
  await openLocalModels(page);
  await expect(page.getByText(/embeddinggemma-2:270m/)).toBeVisible();
  await expect(page.getByText(/Apache-2\.0/)).toBeVisible();
  await page.getByRole("button", { name: "Pull embeddinggemma-2:270m" }).click();
  await expect(page.getByText(/success 304000000\/304000000/)).toBeVisible();
});

test("no server shows the optional empty state", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setLocalModelsAvailable(false);
  });
  await openLocalModels(page);
  await expect(page.getByText(/Local models are optional/)).toBeVisible();
  await expect(page.getByRole("link", { name: /local AI setup guide/i })).toHaveAttribute("href", "docs/local-ai.md");
});
