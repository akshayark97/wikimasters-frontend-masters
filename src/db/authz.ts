import { eq } from "drizzle-orm";
import db from "@/db/index";
import { articles } from "@/db/schema";

/**
 * Who may edit an article: anyone signed in. It's a wiki — the whole point is
 * that other people improve your page, and live co-editing only means anything
 * once two different people can be in the same document.
 *
 * The check that remains is that the article exists, so an edit can't be aimed
 * at a row that isn't there. `loggedInUserId` stays in the signature because
 * the caller has already established there *is* a user, and because any future
 * rule (blocked accounts, locked articles) belongs here rather than at the
 * call sites.
 */
export const authorizeUserToEditArticle = async function authorizeArticle(
  _loggedInUserId: string,
  articleId: number,
): Promise<boolean> {
  const response = await db
    .select({ id: articles.id })
    .from(articles)
    .where(eq(articles.id, articleId));

  return response.length > 0;
};

/**
 * Who may delete one: only its author.
 *
 * Deliberately narrower than editing, because the two are not equally
 * reversible. Every save snapshots the previous version into
 * `article_revisions`, so a bad edit can be read back and undone; a delete
 * cascades the article's comments and revisions along with it and nothing
 * brings them back.
 */
export const authorizeUserToDeleteArticle = async function authorizeDelete(
  loggedInUserId: string,
  articleId: number,
): Promise<boolean> {
  const response = await db
    .select({ authorId: articles.authorId })
    .from(articles)
    .where(eq(articles.id, articleId));

  if (!response.length) {
    return false;
  }
  return response[0].authorId === loggedInUserId;
};
