import { expect, type Page, test } from "@playwright/test";

/**
 * Two editors on one article, in two real pages.
 *
 * Editing is open to any signed-in user, so this is genuinely two people in
 * production. The suite has one set of test credentials, so both pages here
 * share the browser context — the same person on two devices. Nothing in the
 * sync path distinguishes the two cases: the room is keyed by article, and
 * each page holds its own document and runs its own loop.
 */

const editorContent = (page: Page) =>
  page
    .locator('textarea[name="content"]')
    .or(page.locator(".w-md-editor-text-input"))
    .first();

async function waitUntilLive(page: Page) {
  await expect(page.getByText("Live — edits are shared")).toBeVisible({
    timeout: 20000,
  });
}

test("propagates edits between two editors on the same article", async ({
  page,
  context,
}) => {
  const stamp = Date.now();

  // Create something to co-edit.
  await page.goto("/wiki/edit/new");
  await page.locator('input[name="title"]').fill(`Collab live ${stamp}`);
  await editorContent(page).fill("Shared opening line.");
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });
  const articleId = page.url().match(/wiki\/(\d+)/)?.[1];
  expect(articleId).toBeTruthy();

  // Two editors, same article.
  await page.goto(`/wiki/edit/${articleId}`);
  const second = await context.newPage();
  await second.goto(`/wiki/edit/${articleId}`);

  await waitUntilLive(page);
  await waitUntilLive(second);

  // Both should have opened on the saved article, not a placeholder.
  await expect(editorContent(page)).toHaveValue(/Shared opening line\./);
  await expect(editorContent(second)).toHaveValue(/Shared opening line\./);

  // An edit in the first page reaches the second.
  await editorContent(page).fill("Shared opening line.\nFrom the first tab.");
  await expect(editorContent(second)).toHaveValue(/From the first tab\./, {
    timeout: 20000,
  });

  // And back the other way, without losing what the first one wrote.
  await editorContent(second).fill(
    "Shared opening line.\nFrom the first tab.\nFrom the second tab.",
  );
  await expect(editorContent(page)).toHaveValue(/From the second tab\./, {
    timeout: 20000,
  });
  await expect(editorContent(page)).toHaveValue(/From the first tab\./);

  // Saving from either side persists the shared text.
  await second.locator('button[type="submit"]').click();
  await second.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });
  await expect(second.locator("body")).toContainText("From the second tab.");

  await second.close();
});

test("leaves the new-article editor entirely local", async ({ page }) => {
  await page.goto("/wiki/edit/new");
  await expect(page.locator('input[name="title"]')).toBeVisible();

  // Nothing to share until the article exists, so no status and no polling.
  await expect(page.getByText("Live — edits are shared")).toHaveCount(0);
  await expect(page.getByText("Connecting…")).toHaveCount(0);
});
