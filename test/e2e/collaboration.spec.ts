import { expect, type Page, test } from "@playwright/test";

/**
 * Covers the collaboration features end to end: starting from a template,
 * commenting, and the revision diff produced by an edit.
 *
 * Presence is not covered here — it deliberately hides you from your own list,
 * and the suite only has one signed-in identity, so a second participant can't
 * be simulated through the UI. It is unit-tested at the library level instead.
 */

let articleId: string;
let title: string;
let stamp: number;

async function fillEditor(page: Page, values: { title: string; body: string }) {
  const titleInput = page.locator('input[name="title"]');
  const contentInput = page
    .locator('textarea[name="content"]')
    .or(page.locator(".w-md-editor-text-input"));

  await titleInput.waitFor({ state: "visible" });
  await contentInput.first().waitFor({ state: "visible" });
  await titleInput.fill(values.title);
  await contentInput.first().fill(values.body);
}

test.describe
  .serial("Collaboration (Authenticated)", () => {
    test.beforeAll(async ({ browser }) => {
      stamp = Date.now();
      title = `Collab Article ${stamp}`;

      const page = await browser.newPage();
      await page.goto("/wiki/edit/new");
      await fillEditor(page, {
        title,
        body: "Original first line.\nShared second line.",
      });
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });
      articleId = page.url().match(/wiki\/(\d+)/)?.[1] ?? "";
      await page.close();

      expect(articleId).toBeTruthy();
    });

    test("offers templates and pre-fills the editor from one", async ({
      page,
    }) => {
      await page.goto("/wiki/edit/new");
      await expect(page.getByText("Start from a template")).toBeVisible();

      await page.goto("/wiki/edit/new?template=how-to");
      await expect(page.locator('input[name="title"]')).toHaveValue("How to ");
      await expect(
        page
          .locator('textarea[name="content"]')
          .or(page.locator(".w-md-editor-text-input"))
          .first(),
      ).toHaveValue(/## Steps/);
    });

    test("falls back to a blank editor for an unknown template", async ({
      page,
    }) => {
      await page.goto("/wiki/edit/new?template=not-a-template");
      await expect(page.locator('input[name="title"]')).toHaveValue("");
    });

    test("posts a comment and shows it under the article", async ({ page }) => {
      await page.goto(`/wiki/${articleId}`);

      const comment = `Nice write-up ${stamp}`;
      await page.locator('textarea[name="comment"]').fill(comment);
      await page.getByRole("button", { name: "Post comment" }).click();

      await expect(page.locator(`text=${comment}`).first()).toBeVisible({
        timeout: 15000,
      });
    });

    test("lets the author delete their own comment", async ({ page }) => {
      await page.goto(`/wiki/${articleId}`);

      const comment = `Temporary ${stamp}`;
      await page.locator('textarea[name="comment"]').fill(comment);
      await page.getByRole("button", { name: "Post comment" }).click();
      await expect(page.locator(`text=${comment}`).first()).toBeVisible({
        timeout: 15000,
      });

      // "Delete comment", not the article's own "Delete" button on this page.
      await page
        .getByRole("button", { name: "Delete comment" })
        .first()
        .click();
      await expect(page.locator(`text=${comment}`)).toHaveCount(0, {
        timeout: 15000,
      });
    });

    test("replies to a comment without starting a new thread", async ({
      page,
    }) => {
      await page.goto(`/wiki/${articleId}`);

      // One "Reply" control per thread, so counting them counts threads.
      const threads = page.getByRole("button", { name: /^Reply to / });
      const before = await threads.count();

      const parent = `Worth discussing ${stamp}`;
      await page.locator('textarea[name="comment"]').fill(parent);
      await page.getByRole("button", { name: "Post comment" }).click();
      await expect(page.getByText(parent).first()).toBeVisible({
        timeout: 15000,
      });
      await expect(threads).toHaveCount(before + 1);

      // Newest thread first, so the one just posted is the first Reply button.
      await threads.first().click();
      const reply = `Answering that ${stamp}`;
      await page.locator('textarea[name="reply"]').fill(reply);
      await page.getByRole("button", { name: "Post reply" }).click();

      await expect(page.getByText(reply).first()).toBeVisible({
        timeout: 15000,
      });
      // The reply joined the thread rather than opening one of its own.
      await expect(threads).toHaveCount(before + 1);
    });

    test("keeps replies when the comment above them is deleted", async ({
      page,
    }) => {
      await page.goto(`/wiki/${articleId}`);

      const parent = `Doomed comment ${stamp}`;
      await page.locator('textarea[name="comment"]').fill(parent);
      await page.getByRole("button", { name: "Post comment" }).click();
      await expect(page.getByText(parent).first()).toBeVisible({
        timeout: 15000,
      });

      await page
        .getByRole("button", { name: /^Reply to / })
        .first()
        .click();
      const reply = `Survives deletion ${stamp}`;
      await page.locator('textarea[name="reply"]').fill(reply);
      await page.getByRole("button", { name: "Post reply" }).click();
      await expect(page.getByText(reply).first()).toBeVisible({
        timeout: 15000,
      });

      // The newest thread is the one just built, so its delete comes first.
      await page
        .getByRole("button", { name: "Delete comment" })
        .first()
        .click();

      await expect(page.getByText(parent)).toHaveCount(0, { timeout: 15000 });
      await expect(
        page.getByText("This comment was deleted.").first(),
      ).toBeVisible();
      await expect(page.getByText(reply).first()).toBeVisible();
    });

    test("records a revision and diffs it against the new version", async ({
      page,
    }) => {
      await page.goto(`/wiki/edit/${articleId}`);
      await fillEditor(page, {
        title,
        body: "Rewritten first line.\nShared second line.\nAn added third line.",
      });
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });

      await page.goto(`/wiki/${articleId}/history`);

      const body = page.locator("body");
      await expect(body).toContainText("Latest edit");
      await expect(body).toContainText("Original first line.");
      await expect(body).toContainText("An added third line.");
    });

    test("restores an earlier version from history", async ({ page }) => {
      // Runs after the edit above, so history holds the original text.
      await page.goto(`/wiki/${articleId}/history`);

      await page
        .getByRole("button", { name: /^Restore the version before/ })
        .first()
        .click();
      await page.getByRole("button", { name: "Confirm restore" }).click();

      // The restore is itself an edit, so history gains an entry for it: the
      // edit that was undone becomes "Edit 1" behind the restore.
      await expect(page.locator("body")).toContainText("Edit 1", {
        timeout: 15000,
      });
      await expect(
        page.getByRole("button", { name: /^Restore the version before/ }),
      ).toHaveCount(2);

      await page.goto(`/wiki/${articleId}`);
      const body = page.locator("body");
      await expect(body).toContainText("Original first line.", {
        timeout: 15000,
      });
      await expect(body).not.toContainText("An added third line.");
    });

    test("shows an empty history for an article that was never edited", async ({
      page,
    }) => {
      await page.goto("/wiki/edit/new");
      await fillEditor(page, {
        title: `Untouched ${stamp}`,
        body: "Never edited after creation.",
      });
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });
      const id = page.url().match(/wiki\/(\d+)/)?.[1];

      await page.goto(`/wiki/${id}/history`);
      await expect(page.locator("body")).toContainText("No edits yet");
    });
  });
