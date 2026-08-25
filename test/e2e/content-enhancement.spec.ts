import { expect, type Page, test } from "@playwright/test";

/**
 * Table of contents and the writing assistant, end to end.
 *
 * The assistant answers from a fixed stand-in under PLAYWRIGHT (see
 * runAssistant), so these cover the wiring — request, diff, apply — without
 * needing a model pulled on whatever machine runs them.
 */

const editorContent = (page: Page) =>
  page
    .locator('textarea[name="content"]')
    .or(page.locator(".w-md-editor-text-input"))
    .first();

async function createArticle(page: Page, title: string, body: string) {
  await page.goto("/wiki/edit/new");
  await page.locator('input[name="title"]').fill(title);
  await editorContent(page).fill(body);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/wiki\/\d+/, { timeout: 30000 });
  return page.url().match(/wiki\/(\d+)/)?.[1] ?? "";
}

test.describe
  .serial("Content enhancement (Authenticated)", () => {
    test("builds a table of contents and links it to the headings", async ({
      page,
    }) => {
      const stamp = Date.now();
      await createArticle(
        page,
        `TOC article ${stamp}`,
        [
          "## Getting started",
          "",
          "Some opening prose.",
          "",
          "### A detail",
          "",
          "More prose.",
          "",
          "```bash",
          "# not a heading, just a comment",
          "```",
          "",
          "## Getting started",
          "",
          "A repeated heading, which needs its own anchor.",
        ].join("\n"),
      );

      const toc = page.getByRole("navigation", { name: "Table of contents" });
      await expect(toc).toBeVisible();

      // The comment inside the fenced block must not be listed.
      await expect(toc).not.toContainText("not a heading");

      // Three listed headings; the repeat gets its own anchor rather than
      // pointing back at the first.
      const links = toc.getByRole("link");
      await expect(links).toHaveCount(3);
      await expect(links.nth(0)).toHaveAttribute("href", "#getting-started");
      await expect(links.nth(1)).toHaveAttribute("href", "#a-detail");
      await expect(links.nth(2)).toHaveAttribute("href", "#getting-started-1");

      // And the anchors exist on the page, so the links actually land.
      await expect(page.locator("#getting-started")).toBeVisible();
      await expect(page.locator("#getting-started-1")).toBeVisible();
      await expect(page.locator("#a-detail")).toBeVisible();
    });

    test("omits the contents for an article with nothing to list", async ({
      page,
    }) => {
      const stamp = Date.now();
      await createArticle(
        page,
        `Short article ${stamp}`,
        "Just a paragraph, with no headings at all.",
      );

      await expect(
        page.getByRole("navigation", { name: "Table of contents" }),
      ).toHaveCount(0);
    });

    test("offers a grammar pass and applies it to the editor", async ({
      page,
    }) => {
      const stamp = Date.now();
      const id = await createArticle(
        page,
        `Assistant article ${stamp}`,
        "# Notes\n\nteh cache is warm.",
      );

      await page.goto(`/wiki/edit/${id}`);
      await expect(editorContent(page)).toHaveValue(/teh cache/, {
        timeout: 20000,
      });

      await page
        .getByRole("button", { name: "Fix grammar & spelling" })
        .click();

      // The correction is shown as a diff first — nothing is applied unasked.
      await expect(page.getByText("Proposed corrections")).toBeVisible({
        timeout: 30000,
      });
      await expect(editorContent(page)).toHaveValue(/teh cache/);

      await page.getByRole("button", { name: "Apply corrections" }).click();
      await expect(editorContent(page)).toHaveValue(/the cache is warm\./);
      await expect(editorContent(page)).not.toHaveValue(/teh cache/);
    });

    test("lists improvement suggestions without touching the article", async ({
      page,
    }) => {
      const stamp = Date.now();
      const id = await createArticle(
        page,
        `Suggestions article ${stamp}`,
        "# Notes\n\nSomething worth improving.",
      );

      await page.goto(`/wiki/edit/${id}`);
      await expect(editorContent(page)).toHaveValue(/worth improving/, {
        timeout: 20000,
      });

      await page.getByRole("button", { name: "Suggest improvements" }).click();
      await expect(page.getByText("Suggestions")).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByText("Add an introduction")).toBeVisible();

      // Advice only — the article is untouched.
      await expect(editorContent(page)).toHaveValue(
        /Something worth improving\./,
      );
    });
  });
