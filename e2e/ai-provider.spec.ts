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

async function openDeepResearch(page: Page) {
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("references"));
  await page.getByPlaceholder("Topic for a sourced report").fill("Local-first AI receipts");
  await page.getByLabel("Exact deep research target pages").fill("1");
  await page.getByLabel("Research loops").fill("1");
  await page.getByLabel("Results per loop").fill("3");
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

test("the deep research sequence runs on mocked gateway responses", async ({ page }) => {
  await page.evaluate(() => {
    const draft =
      "# Mocked research draft\n\n" +
      "Evidence-backed analysis connects local workflow constraints to measurable outcomes. ".repeat(45);
    const reviewed =
      "# Reviewed mocked research draft\n\n" +
      "Reviewed evidence supports the final recommendation with explicit source caveats. ".repeat(45);
    window.__NEDITOR_E2E__.queueAiResponses([
      [
        { type: "text", delta: "mocked local AI research query" },
        { type: "done", stop: "end" },
      ],
      [
        { type: "text", delta: "## Summary\nMocked synthesis of the available sources.\n\n## Knowledge Gaps\n- Verify primary sources" },
        { type: "done", stop: "end" },
      ],
      [{ type: "text", delta: draft }, { type: "done", stop: "end" }],
      [{ type: "text", delta: reviewed }, { type: "done", stop: "end" }],
    ]);
  });
  await selectOllamaProvider(page);
  await openDeepResearch(page);
  await page.getByRole("button", { name: "Create deep research draft" }).click();

  await expect(page.getByLabel("Deep research draft preview")).toHaveValue(/Reviewed mocked research draft/);
  expect(await page.evaluate(() => window.__NEDITOR_E2E__.aiGenerateCallCount())).toBe(4);
});

for (const stallCall of [1, 3]) {
  test(`cancel on deep research provider call ${stallCall} stops later calls`, async ({ page }) => {
    await page.evaluate((callToStall) => {
      window.__NEDITOR_E2E__.queueAiResponses([
        [
          { type: "text", delta: "mocked local AI research query" },
          { type: "done", stop: "end" },
        ],
        [
          { type: "text", delta: "## Summary\nMocked synthesis.\n\n## Knowledge Gaps\n- Verify primary sources" },
          { type: "done", stop: "end" },
        ],
        [{ type: "text", delta: "# Mocked research draft" }, { type: "done", stop: "end" }],
        [{ type: "text", delta: "# Reviewed mocked research draft" }, { type: "done", stop: "end" }],
      ]);
      window.__NEDITOR_E2E__.stallAiGenerateCall(callToStall);
    }, stallCall);
    await selectOllamaProvider(page);
    await openDeepResearch(page);
    await page.getByRole("button", { name: "Create deep research draft" }).click();

    await expect
      .poll(async () => page.evaluate(() => window.__NEDITOR_E2E__.aiGenerateCallCount()))
      .toBe(stallCall);
    await page.locator(".ai-run-cancel").click();

    await expect(page.getByRole("button", { name: "Create deep research draft" })).toBeEnabled();
    await expect(page.getByText("Deep research failed")).toBeVisible();
    expect(await page.evaluate(() => window.__NEDITOR_E2E__.aiGenerateCallCount())).toBe(stallCall);
  });
}
