import { desc, eq } from "drizzle-orm";
import db from "@/db/index";
import { comments, usersSync } from "@/db/schema";
import { buildThreads, type ThreadedComment } from "@/lib/comments";

export type { ThreadedComment };

/**
 * An article's discussion, as threads.
 *
 * One query for the whole article, threaded in memory: a discussion is small
 * and only one level deep, so a recursive query would cost more than it saves.
 * Threads come back newest first, replies oldest first — see buildThreads.
 */
export async function getCommentThreads(
  articleId: number,
): Promise<ThreadedComment[]> {
  const rows = await db
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      authorId: comments.authorId,
      author: usersSync.name,
      parentId: comments.parentId,
      deletedAt: comments.deletedAt,
    })
    .from(comments)
    .leftJoin(usersSync, eq(usersSync.id, comments.authorId))
    .where(eq(comments.articleId, articleId))
    .orderBy(desc(comments.createdAt));

  return buildThreads(rows);
}
