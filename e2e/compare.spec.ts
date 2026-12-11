import { expect, test, type Page } from "@playwright/test";
import { installTauriMock } from "./tauriMock";

test.beforeEach(async ({ page }) => {
  await installTauriMock(page);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" }),
  );
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__NEDITOR_APP_E2E__))).toBe(true);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.useWorkbenchLayout());
});

async function openDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile("/workspace/versions.md", "# Doc\n\nAlpha paragraph.\n");
    window.__NEDITOR_E2E__.setFile("/snapshots/one.md", "# Doc\n\nAlpha paragraph.\n");
    window.__NEDITOR_E2E__.setFile("/snapshots/two.md", "# Doc\n\nBeta paragraph.\n");
    window.__NEDITOR_E2E__.queueSnapshotList([
      {
        snapshot_path: "/snapshots/one.md",
        metadata_path: "/snapshots/one.json",
        created_at: "2026-01-01T00:00:00Z",
        release: { name: "v1", kind: "final" },
      },
      {
        snapshot_path: "/snapshots/two.md",
        metadata_path: "/snapshots/two.json",
        created_at: "2026-02-01T00:00:00Z",
        release: { name: "v2", kind: "final" },
      },
    ]);
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/versions.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText(
    "Alpha paragraph.",
  );
}

test("two releases compare and export", async ({ page }) => {
  await openDocument(page);
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.openCompare());
  const dialog = page.getByRole("dialog", { name: "Compare versions" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("left version").selectOption({ label: "v1" });
  await dialog.getByLabel("right version").selectOption({ label: "v2" });

  await expect(dialog.getByRole("list", { name: "Differences" })).toContainText("Beta paragraph.");
  await expect(dialog.getByRole("list", { name: "Differences" })).toContainText("Alpha paragraph.");

  await dialog.getByRole("button", { name: "Export Markdown" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_E2E__.getFile("/workspace/compare.md")))
    .toContain("Beta paragraph.");
});
