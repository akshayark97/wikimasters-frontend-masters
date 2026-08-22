import { expect, type Page, test } from "@playwright/test";

/**
 * Covers the tag click-path end to end: the editor field is saved, chips render
 * on the article, the tag directory picks it up, and the tag page lists the
 * article. Search is checked here too, since both are driven by the same save.
 *
 * Authentication comes from auth.setup.ts via playwright.config.ts.
 *
 * `serial` + `beforeAll` matters here: these tests share one article, and
 * module-level state is not reliably shared across tests in a file, so the
 * fixture is built once inside the suite rather than at import time.
 */

let tagName: string;
let tagSlug: string;
let otherTag: string;
let title: string;
let articleId: string;

async function fillEditor(
  page: Page,
  values: { title: string; content: string; tags: string },
) {
  const titleInput = page.locator('input[name="title"]');
  const contentInput = page
    .locator('textarea[name="content"]')
    .or(page.locator(".w-md-editor-text-input"));

  await titleInput.waitFor({ state: "visible" });
  await contentInput.first().waitFor({ state: "visible" });

  await titleInput.fill(values.title);
  await contentInput.first().fill(values.content);
  await page.locator('input[name="tags"]').fill(values.tags);
}

test.describe
  .serial("Tags (Authenticated)", () => {
    test.beforeAll(async ({ browser }) => {
      const stamp = Date.now();
      tagName = `E2E Tag ${stamp}`;
      tagSlug = `e2e-tag-${stamp}`;
      otherTag = `E2E Other ${stamp}`;
      title = `Tagged Article ${stamp}`;

      const page = await browser.newPage();
      await page.goto("/wiki/edit/new");
      await fillEditor(page, {
        title,
        content: `This article is about ${tagSlug} and exists only for the e2e tag test.`,
        tags: `${tagName}, ${otherTag}`,
      });

      await page.locator('button[type="submit"]').click();
      // Article creation also calls the summary model, so allow generous time.
      await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });
      articleId = page.url().match(/wiki\/(\d+)/)?.[1] ?? "";
      await page.close();

      expect(articleId).toBeTruthy();
    });

    test("renders both tags as chips on the article page", async ({ page }) => {
      await page.goto(`/wiki/${articleId}`);

      await expect(page.getByRole("link", { name: tagName })).toBeVisible({
        timeout: 10000,
      });
      await expect(page.getByRole("link", { name: otherTag })).toBeVisible();
    });

    test("lists the tag in the tag directory", async ({ page }) => {
      await page.goto("/tags");

      const chip = page.getByRole("link", { name: tagName });
      await expect(chip).toBeVisible();
      await expect(chip).toHaveAttribute("href", `/tags/${tagSlug}`);
    });

    test("tag page lists the article that carries the tag", async ({
      page,
    }) => {
      await page.goto(`/tags/${tagSlug}`);

      await expect(page.locator("h1")).toHaveText(tagName);
      await expect(page.locator(`text=${title}`).first()).toBeVisible();
    });

    test("renders the not-found page for a tag that does not exist", async ({
      page,
    }) => {
      // Note: like /wiki/[id] on main, these streamed pages render the not-found
      // body but still respond 200, so assert on content rather than status.
      await page.goto("/tags/definitely-not-a-real-tag");

      await expect(page.locator("body")).toContainText(/not found/i);
    });

    test("finds the article through full-text search", async ({ page }) => {
      await page.goto(`/search?q=${encodeURIComponent(tagSlug)}`);

      await expect(page.locator(`text=${title}`).first()).toBeVisible({
        timeout: 10000,
      });
    });

    test("search box in the nav submits a query", async ({ page }) => {
      await page.goto("/");

      const box = page.locator('input[name="q"]').first();
      await box.fill(tagSlug);
      await box.press("Enter");

      await page.waitForURL(/\/search\?q=/, { timeout: 10000 });
      await expect(page.locator(`text=${title}`).first()).toBeVisible({
        timeout: 10000,
      });
    });

    test("edit form pre-fills existing tags and replaces them on save", async ({
      page,
    }) => {
      await page.goto(`/wiki/edit/${articleId}`);

      // The field is pre-filled from the tags already stored on the article.
      const tagsInput = page.locator('input[name="tags"]');
      await expect(tagsInput).toHaveValue(new RegExp(`${tagName}|${otherTag}`));

      // Replace the tag set with just the second tag.
      await fillEditor(page, {
        title,
        content: `Rewritten body for ${tagSlug}.`,
        tags: otherTag,
      });
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });

      // The kept tag remains, the removed one is gone from this article.
      await expect(page.getByRole("link", { name: otherTag })).toBeVisible({
        timeout: 10000,
      });
      await expect(page.getByRole("link", { name: tagName })).toHaveCount(0);
    });
  });
