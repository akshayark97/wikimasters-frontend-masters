"use server";

import { revalidatePath } from "next/cache";
import { updateArticle } from "@/app/actions/articles";
import { authorizeUserToEditArticle } from "@/db/authz";
import { clearRoom } from "@/lib/collab/room";
import { getRevision } from "@/lib/data/revisions";
import { getTagsForArticle } from "@/lib/data/tags";
import { formatTagInput } from "@/lib/tags";
import { stackServerApp } from "@/stack/server";

/**
 * Restore an article to one of its stored revisions.
 *
 * Deliberately routed through `updateArticle` rather than writing the article
 * row directly: a revert is an edit like any other, so it snapshots the current
 * version on the way past. That makes the revert itself undoable — the version
 * you reverted away from becomes the newest entry in history — and keeps the
 * summary, embedding, and cached list in step.
 */
export async function revertToRevision(articleId: number, revisionId: number) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  if (!(await authorizeUserToEditArticle(user.id, articleId))) {
    throw new Error(
      "❌ Forbidden: You do not have permission to edit this article.",
    );
  }

  const revision = await getRevision(revisionId);
  // The id alone is not authority to write: a revision of some *other* article
  // would otherwise overwrite this one with unrelated text.
  if (!revision || revision.articleId !== articleId) {
    return { success: false, message: "That revision no longer exists" };
  }

  // Revisions store only title and content, so tags would be read as "none" and
  // wiped. Carry the article's current tags through untouched.
  const tags = formatTagInput(await getTagsForArticle(articleId));

  await updateArticle(String(articleId), {
    title: revision.title,
    content: revision.content,
    tags,
  });

  // The live editing session still holds the pre-revert text; drop it so the
  // next editor starts from what was just restored.
  try {
    await clearRoom(articleId);
  } catch (err) {
    console.warn(`⚠️ Failed to clear the collab room for ${articleId}`, err);
  }

  revalidatePath(`/wiki/${articleId}`);
  revalidatePath(`/wiki/${articleId}/history`);

  return { success: true, message: "Article restored" };
}
