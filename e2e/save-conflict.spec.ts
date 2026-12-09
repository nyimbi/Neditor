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

async function openDocument(page: Page, path: string, text: string, fileHash?: string) {
  await page.evaluate(
    ({ selectedPath, content, hash }) => window.__NEDITOR_E2E__.setFile(selectedPath, content, hash),
    { selectedPath: path, content: text, hash: fileHash },
  );
  await page.evaluate((selectedPath) => window.__NEDITOR_E2E__.queueDialogSelection(selectedPath), path);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText(text.split("\n").pop() || text);
}

async function appendToEditor(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Markdown editor" }).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

function fileText(page: Page, path: string) {
  return page.evaluate((selectedPath) => window.__NEDITOR_E2E__.getFile(selectedPath), path);
}

function snapshotTexts(page: Page) {
  return page.evaluate(() => window.__NEDITOR_E2E__.snapshotTexts());
}

test("a document without diskHash whose file changed is not overwritten", async ({ page }) => {
  await openDocument(page, "/workspace/hashless.md", "Hashless note", "");

  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/hashless.md", "External writer content"));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect
    .poll(() => fileText(page, "/workspace/hashless.md"))
    .toBe("External writer content");
});

test("a dirty buffer plus an external change shows the dialog", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");

  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("dialog", { name: "External file conflict" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "External file conflict" })).toContainText("External edit.");
});

test("Keep mine writes the buffer and snapshots the external text", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "External file conflict" });
  await dialog.getByRole("button", { name: "Keep mine" }).click();

  await expect.poll(() => fileText(page, "/workspace/market.md")).toContain("Local start. Local edit.");
  await expect.poll(() => snapshotTexts(page)).toContain("pre-keep-mine:External edit.");
});

test("Take theirs loads the external text", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "External file conflict" });
  await dialog.getByRole("button", { name: "Take theirs" }).click();

  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("External edit.");
  await expect.poll(() => fileText(page, "/workspace/market.md")).toBe("External edit.");
});

test("Save copy leaves the original file alone", async ({ page }) => {
  await openDocument(page, "/workspace/market.md", "Local start.");
  await page.evaluate(() => window.__NEDITOR_E2E__.setFile("/workspace/market.md", "External edit."));
  await appendToEditor(page, " Local edit.");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.evaluate(() => window.__NEDITOR_E2E__.queueDialogSelection("/workspace/market copy.md"));
  const dialog = page.getByRole("dialog", { name: "External file conflict" });
  await dialog.getByRole("button", { name: "Save copy" }).click();

  await expect.poll(() => fileText(page, "/workspace/market.md")).toBe("External edit.");
  await expect.poll(() => fileText(page, "/workspace/market copy.md")).toContain("Local start. Local edit.");
});
