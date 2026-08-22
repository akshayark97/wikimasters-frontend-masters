"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import db from "@/db/index";
import { comments } from "@/db/schema";
import { ensureUserExists } from "@/db/sync-user";
import { stackServerApp } from "@/stack/server";

const MAX_COMMENT_LENGTH = 2000;

export async function addComment(articleId: number, body: string) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  const trimmed = body.trim();
  if (!trimmed) {
    return { success: false, message: "Comment cannot be empty" };
  }

  await ensureUserExists(user);

  await db.insert(comments).values({
    articleId,
    authorId: user.id,
    body: trimmed.slice(0, MAX_COMMENT_LENGTH),
  });

  revalidatePath(`/wiki/${articleId}`);
  return { success: true, message: "Comment added" };
}

/** Authors can delete their own comments; the `authorId` match enforces it. */
export async function deleteComment(commentId: number, articleId: number) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  await db
    .delete(comments)
    .where(and(eq(comments.id, commentId), eq(comments.authorId, user.id)));

  revalidatePath(`/wiki/${articleId}`);
  return { success: true, message: "Comment deleted" };
}
