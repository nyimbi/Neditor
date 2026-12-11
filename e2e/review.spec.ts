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

async function openReviewDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile("/workspace/review.md", "Some text for review.");
    window.__NEDITOR_E2E__.setReviewFile("/workspace/review.md", {
      version: 1,
      docPath: "/workspace/review.md",
      memory: [],
      dismissed: [],
      threads: [
        {
          id: "t1",
          anchor: {
            exact: "Some text",
            prefix: "",
            suffix: " for review.",
            start: 0,
            end: 9,
            headingPath: "",
          },
          status: "open",
          tags: [],
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
          messages: [
            {
              id: "m1",
              author: { kind: "human", name: "ada" },
              at: "2026-01-01T00:00:00Z",
              body: "Please revise.",
              kind: "comment",
            },
          ],
        },
      ],
    });
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/review.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText(
    "Some text for review.",
  );
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("review"));
}

test("reply, resolve with a reason, reopen and defer", async ({ page }) => {
  await openReviewDocument(page);
  const list = page.getByRole("region", { name: "Comments" });
  await expect(list).toBeVisible();
  await list.getByRole("button", { name: /Please revise\./ }).click();

  const thread = page.locator("[data-thread-id='t1']");
  await expect(thread).toBeVisible();
  await expect(thread).toContainText("ada");

  await thread.getByRole("button", { name: "Reply" }).click();
  await thread.getByLabel("Reply").fill("Fixed the number.");
  await thread.getByRole("button", { name: "Send" }).click();
  await expect(thread).toContainText("Fixed the number.");

  await thread.getByRole("button", { name: "Resolve" }).click();
  await thread.getByLabel("Resolve reason").fill("Addressed in the new draft.");
  await thread.getByRole("button", { name: "Confirm" }).click();
  await expect(thread).toContainText("resolved");
  await expect(thread).toContainText("Resolved: Addressed in the new draft.");

  await thread.getByRole("button", { name: "Reopen" }).click();
  await expect(thread).toContainText("open");

  await thread.getByRole("button", { name: "Defer" }).click();
  await expect(thread).toContainText("deferred");
});

test("require a reason blocks an empty resolve", async ({ page }) => {
  await openReviewDocument(page);
  await page.getByLabel("Require a reason to resolve").check();
  await page.getByRole("region", { name: "Comments" }).getByRole("button", { name: /Please revise\./ }).click();
  const thread = page.locator("[data-thread-id='t1']");
  await thread.getByRole("button", { name: "Resolve" }).click();
  await expect(thread.getByRole("button", { name: "Confirm" })).toBeDisabled();
  await thread.getByLabel("Resolve reason").fill("Because.");
  await expect(thread.getByRole("button", { name: "Confirm" })).toBeEnabled();
});

test("the filter changes which threads are listed", async ({ page }) => {
  await openReviewDocument(page);
  const list = page.getByRole("region", { name: "Comments" });
  await expect(list.getByRole("button", { name: /Please revise\./ })).toBeVisible();
  await list.getByRole("radio", { name: "Resolved", exact: true }).check();
  await expect(list.getByRole("button", { name: /Please revise\./ })).toBeHidden();
  await list.getByRole("radio", { name: "Unresolved", exact: true }).check();
  await expect(list.getByRole("button", { name: /Please revise\./ })).toBeVisible();
});

async function openSuggestionDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile(
      "/workspace/suggest.md",
      "Keep <!--suggest-delete:abc123 author:Ada at:2026-->old<!--/suggest-delete--> and <!--suggest-insert:def456 author:Ada at:2026-->new<!--/suggest-insert--> end.",
    );
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/suggest.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("suggest-delete");
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("review"));
}

test("a suggestion is accepted or rejected from the bar", async ({ page }) => {
  await openSuggestionDocument(page);
  const bar = page.getByRole("region", { name: "Suggestions" });
  await expect(bar.getByRole("button", { name: /Delete · Ada/ })).toBeVisible();
  await expect(bar.getByRole("button", { name: /Insert · Ada/ })).toBeVisible();

  await bar.locator("li").first().getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText())).toContain("Keep  and");

  await bar.locator("li").first().getByRole("button", { name: "Reject" }).click();
  await expect.poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText())).not.toContain("new");
});

test("accept all resolves every suggestion", async ({ page }) => {
  await openSuggestionDocument(page);
  const bar = page.getByRole("region", { name: "Suggestions" });
  await bar.getByRole("button", { name: "Accept all" }).click();
  await expect.poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText())).not.toContain("suggest-");
});

test("accept and next moves to the next suggestion", async ({ page }) => {
  await page.evaluate(() => {
    window.__NEDITOR_E2E__.setFile(
      "/workspace/three.md",
      "One <!--suggest-insert:a1 author:Ada at:2026-->alpha<!--/suggest-insert--> two <!--suggest-insert:b2 author:Ada at:2026-->beta<!--/suggest-insert--> three <!--suggest-insert:c3 author:Ada at:2026-->gamma<!--/suggest-insert-->",
    );
    window.__NEDITOR_E2E__.queueDialogSelection("/workspace/three.md");
  });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Markdown editor" })).toContainText("suggest-insert");
  await page.evaluate(() => window.__NEDITOR_APP_E2E__.setSidebar("review"));

  const queue = page.getByRole("region", { name: "Review queue" });
  await expect(queue).toBeVisible();
  const rows = queue.locator(".review-queue-row");
  await expect(rows.filter({ hasText: "alpha" })).toBeVisible();
  await rows.filter({ hasText: "alpha" }).getByRole("button", { name: "Accept and next" }).click();

  await expect
    .poll(() => page.evaluate(() => window.__NEDITOR_APP_E2E__.documentText()))
    .not.toContain("suggest-insert:a1");
  await expect(queue.locator(".review-queue-row.is-active")).toContainText("beta");
});
