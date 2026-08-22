import { desc, eq } from "drizzle-orm";
import db from "@/db/index";
import { articleRevisions, articles, usersSync } from "@/db/schema";

export type Revision = {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  author: string | null;
};

/** Newest first. Each row is the article as it was *before* one edit. */
export async function getRevisions(articleId: number): Promise<Revision[]> {
  return db
    .select({
      id: articleRevisions.id,
      title: articleRevisions.title,
      content: articleRevisions.content,
      createdAt: articleRevisions.createdAt,
      author: usersSync.name,
    })
    .from(articleRevisions)
    .leftJoin(usersSync, eq(usersSync.id, articleRevisions.authorId))
    .where(eq(articleRevisions.articleId, articleId))
    .orderBy(desc(articleRevisions.createdAt));
}

/**
 * Snapshot the article as it stands now, before an edit overwrites it.
 * Returns silently if the article has gone — the caller is mid-update and a
 * missing snapshot must never fail the save.
 */
export async function recordRevision(
  articleId: number,
  authorId: string,
): Promise<void> {
  const [current] = await db
    .select({ title: articles.title, content: articles.content })
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);

  if (!current) return;

  await db.insert(articleRevisions).values({
    articleId,
    title: current.title,
    content: current.content,
    authorId,
  });
}
