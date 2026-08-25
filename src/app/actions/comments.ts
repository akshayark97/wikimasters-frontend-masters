"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import db from "@/db/index";
import { comments } from "@/db/schema";
import { ensureUserExists } from "@/db/sync-user";
import { stackServerApp } from "@/stack/server";

const MAX_COMMENT_LENGTH = 2000;

/**
 * Where a reply should actually hang.
 *
 * Discussions are one level deep, so replying to a reply joins the thread that
 * reply is already in rather than nesting under it. Returns undefined when the
 * target is gone or belongs to another article — an id from the page is not
 * authority to attach to a row.
 */
async function resolveParent(
  articleId: number,
  parentId: number,
): Promise<number | undefined> {
  const [parent] = await db
    .select({
      id: comments.id,
      articleId: comments.articleId,
      parentId: comments.parentId,
    })
    .from(comments)
    .where(eq(comments.id, parentId))
    .limit(1);

  if (!parent || parent.articleId !== articleId) return undefined;
  return parent.parentId ?? parent.id;
}

export async function addComment(
  articleId: number,
  body: string,
  parentId?: number,
) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  const trimmed = body.trim();
  if (!trimmed) {
    return { success: false, message: "Comment cannot be empty" };
  }

  let parent: number | undefined;
  if (parentId !== undefined) {
    parent = await resolveParent(articleId, parentId);
    if (parent === undefined) {
      return { success: false, message: "That comment is no longer there" };
    }
  }

  await ensureUserExists(user);

  await db.insert(comments).values({
    articleId,
    authorId: user.id,
    body: trimmed.slice(0, MAX_COMMENT_LENGTH),
    parentId: parent,
  });

  revalidatePath(`/wiki/${articleId}`);
  return { success: true, message: parent ? "Reply added" : "Comment added" };
}

/**
 * Authors can delete their own comments; the `authorId` match enforces it.
 *
 * A comment with replies under it is blanked rather than removed. Deleting the
 * row would cascade to the replies, and taking other people's words down with
 * your own isn't yours to do — so the row stays as a tombstone and the thread
 * survives. A comment nobody replied to is deleted outright.
 */
export async function deleteComment(commentId: number, articleId: number) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  const [own] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(
      and(
        eq(comments.id, commentId),
        eq(comments.authorId, user.id),
        isNull(comments.deletedAt),
      ),
    )
    .limit(1);

  if (!own) {
    return { success: false, message: "That comment is no longer there" };
  }

  const [reply] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(eq(comments.parentId, commentId))
    .limit(1);

  if (reply) {
    await db
      .update(comments)
      .set({ body: "", deletedAt: new Date().toISOString() })
      .where(eq(comments.id, commentId));
  } else {
    await db.delete(comments).where(eq(comments.id, commentId));
  }

  revalidatePath(`/wiki/${articleId}`);
  return { success: true, message: "Comment deleted" };
}
