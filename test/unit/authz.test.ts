import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorizeUserToDeleteArticle,
  authorizeUserToEditArticle,
} from "@/db/authz";
import db from "@/db/index";

vi.mock("@/db/index");

/**
 * The access rule itself, which is deliberately not one rule: editing an
 * article is open to anyone signed in, deleting it is not. These two answers
 * diverging is the whole point, so they are pinned rather than inferred.
 */

const AUTHOR = "user-author";
const SOMEONE_ELSE = "user-stranger";
const ARTICLE_ID = 7;

function articleRows(rows: Array<Record<string, unknown>>) {
  vi.mocked(db.select).mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(rows),
    }),
  } as unknown as ReturnType<typeof db.select>);
}

describe("authorizeUserToEditArticle", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lets the author edit", async () => {
    articleRows([{ id: ARTICLE_ID }]);
    await expect(authorizeUserToEditArticle(AUTHOR, ARTICLE_ID)).resolves.toBe(
      true,
    );
  });

  it("lets any other signed-in user edit — it's a wiki", async () => {
    articleRows([{ id: ARTICLE_ID }]);
    await expect(
      authorizeUserToEditArticle(SOMEONE_ELSE, ARTICLE_ID),
    ).resolves.toBe(true);
  });

  it("refuses an article that does not exist", async () => {
    articleRows([]);
    await expect(authorizeUserToEditArticle(AUTHOR, 999)).resolves.toBe(false);
  });
});

describe("authorizeUserToDeleteArticle", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lets the author delete", async () => {
    articleRows([{ authorId: AUTHOR }]);
    await expect(
      authorizeUserToDeleteArticle(AUTHOR, ARTICLE_ID),
    ).resolves.toBe(true);
  });

  it("refuses everyone else, including users who may edit it", async () => {
    articleRows([{ authorId: AUTHOR }]);
    await expect(
      authorizeUserToDeleteArticle(SOMEONE_ELSE, ARTICLE_ID),
    ).resolves.toBe(false);
  });

  it("refuses an article that does not exist", async () => {
    articleRows([]);
    await expect(authorizeUserToDeleteArticle(AUTHOR, 999)).resolves.toBe(
      false,
    );
  });
});
