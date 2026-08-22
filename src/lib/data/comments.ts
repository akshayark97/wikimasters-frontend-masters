import { desc, eq } from "drizzle-orm";
import db from "@/db/index";
import { comments, usersSync } from "@/db/schema";

export type ArticleComment = {
  id: number;
  body: string;
  createdAt: string;
  authorId: string;
  author: string | null;
};

/** Newest first — the discussion reads top-down under the article. */
export async function getComments(
  articleId: number,
): Promise<ArticleComment[]> {
  return db
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      authorId: comments.authorId,
      author: usersSync.name,
    })
    .from(comments)
    .leftJoin(usersSync, eq(usersSync.id, comments.authorId))
    .where(eq(comments.articleId, articleId))
    .orderBy(desc(comments.createdAt));
}

export async function getCommentCount(articleId: number): Promise<number> {
  const rows = await db
    .select({ id: comments.id })
    .from(comments)
    .where(eq(comments.articleId, articleId));
  return rows.length;
}
