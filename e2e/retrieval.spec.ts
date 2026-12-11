import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";
import { installAiMock } from "./helpers/aiMock";

async function openApp(page: Page) {
  await installTauriMock(page);
  await installAiMock(
    page,
    [
      { type: "started", model: "llama3.1:8b" },
      { type: "text", delta: "Ok" },
      { type: "done", stop: "end" },
    ],
    10,
  );
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }),
  );
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
}

async function openWorkspaceDocument(page: Page) {
  // Open a folder so the workspace root is set, then a document.
  await page.evaluate(() => window.__NEDITOR_E2E__.queueDialogSelection("/workspace"));
  await page.getByRole("button", { name: "Open Folder", exact: true }).click();
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile("/workspace/doc.md", "# Doc\n\nSome text.");
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/doc.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("Some text.");

  // Provider setup for the inline run.
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("settings"));
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.selectConfigurationSection("ai"));
  await page.getByLabel("Provider profile").selectOption("ollama-local");
  await page.getByRole("button", { name: "Save defaults" }).click();
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setAiInline(true));

  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+j");
}

test("a run retrieves sources; pin, exclude and the lexical-only notice work", async ({ page }) => {
  await openApp(page);
  await openWorkspaceDocument(page);
  await page.getByPlaceholder("Tell the model what to change").fill("Improve.");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Ok", { exact: true })).toBeVisible();

  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("references"));
  const panel = page.getByRole("region", { name: "Sources" });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Keyword search only");
  await expect(panel).toContainText("Source A");

  await panel.getByRole("button", { name: "Pin" }).first().click();
  await expect(panel.locator(".sources-list").last()).toContainText("Source A");

  await panel.getByRole("button", { name: "Exclude" }).first().click();
});

test("strict with an empty index makes no provider request", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => window.__NEDITOR_E2E__.setSearchHits([]));
  await openWorkspaceDocument(page);
  await page.getByLabel("Grounding").selectOption("strict");
  await page.getByPlaceholder("Tell the model what to change").fill("Improve.");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(
    page.getByText("No approved sources found. Add sources or switch off strict grounded mode."),
  ).toBeVisible();
  // The provider was never called, so its text never appears.
  await expect(page.getByText("Ok", { exact: true })).toHaveCount(0);
});

test("typing [@po offers and inserts a citation", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile(
      "/workspace/cite.md",
      "```bibtex\n@book{porter1985, title={Competitive Advantage}, author={Porter}, year={1985}}\n```\n\n",
    );
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/cite.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  // Wait for the document and its compile before typing.
  await expect(editor).toContainText("porter1985");
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toContain("porter1985");
  await editor.click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+End" : "Control+End");
  await page.keyboard.type("[@po", { delay: 30 });
  const option = page.getByRole("option", { name: /porter1985/ });
  await expect(option).toBeVisible();
  await option.click();
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .toContain("[@porter1985]");
});

test("the bibliography status groups cited, uncited and missing keys", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile(
      "/workspace/bib.md",
      "```bibtex\n@book{porter1985, title={Competitive Advantage}, author={Porter}, year={1985}}\n```\n\nCite [@porter1985] and [@missing2020].\n",
    );
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/bib.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("missing2020");
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("references"));

  const status = page.getByRole("region", { name: "Bibliography status" });
  await expect(status).toBeVisible();
  await expect(status.getByRole("heading", { name: "Cited (1)" })).toBeVisible();
  await expect(status.getByRole("heading", { name: "Uncited (0)" })).toBeVisible();
  await expect(status.getByRole("heading", { name: "Missing (1)" })).toBeVisible();

  await status.getByRole("button", { name: "Search sources" }).click();
  await expect(page.getByPlaceholder(/market sizing/)).toHaveValue("missing2020");
});
