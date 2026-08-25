"use server";

import { eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { generateArticleEmbedding } from "@/ai/embeddings";
import { summarizeArticle } from "@/ai/summarize";
import {
  authorizeUserToDeleteArticle,
  authorizeUserToEditArticle,
} from "@/db/authz";
import db from "@/db/index";
import { articles } from "@/db/schema";
import { ensureUserExists } from "@/db/sync-user";
import { ARTICLES_TAG } from "@/lib/data/articles";
import { recordRevision } from "@/lib/data/revisions";
import { setArticleTags } from "@/lib/data/tags";
import { parseTagInput } from "@/lib/tags";
import { stackServerApp } from "@/stack/server";

export type CreateArticleInput = {
  title: string;
  content: string;
  authorId: string;
  imageUrl?: string;
  /** Comma-separated tag field from the editor, e.g. "react, caching". */
  tags?: string;
};

export type UpdateArticleInput = {
  title?: string;
  content?: string;
  imageUrl?: string;
  tags?: string;
};

/**
 * Save the article's tags and its embedding for related-article search. Both
 * are extras on top of the article, so a failure here is logged rather than
 * failing the author's save.
 */
async function syncTagsAndEmbedding(
  articleId: number,
  article: { title: string; content: string; summary?: string | null },
  tags?: string,
) {
  try {
    await setArticleTags(articleId, parseTagInput(tags));

    const embedding = await generateArticleEmbedding(article);
    if (embedding) {
      await db
        .update(articles)
        .set({ embedding })
        .where(eq(articles.id, articleId));
    }
  } catch (err) {
    console.warn(`⚠️ Failed to save tags/embedding for ${articleId}`, err);
  }
}

export async function createArticle(data: CreateArticleInput) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  await ensureUserExists(user);

  // TODO: Replace with actual database call
  console.log("✨ createArticle called:", data);

  /** uncomment where you got openai api key from vercel */
  const summary = await summarizeArticle(data.title || "", data.content || "");
  const response = await db
    .insert(articles)
    .values({
      title: data.title,
      content: data.content,
      slug: `${Date.now()}`,
      published: true,
      authorId: user.id,
      imageUrl: data.imageUrl ?? undefined,
      summary,
    })
    .returning({ id: articles.id });

  const articleId = response[0]?.id;

  if (articleId) {
    await syncTagsAndEmbedding(
      articleId,
      { title: data.title, content: data.content, summary },
      data.tags,
    );
  }

  // Drop the cached article list so the new article shows up immediately
  // rather than at the end of the cache window.
  revalidateTag(ARTICLES_TAG, "max");
  return { success: true, message: "Article create logged", id: articleId };
}

export async function updateArticle(id: string, data: UpdateArticleInput) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  if (!(await authorizeUserToEditArticle(user.id, +id))) {
    throw new Error(
      "❌ Forbidden: You do not have permission to edit this article.",
    );
  }

  console.log("📝 updateArticle called:", { id, ...data });

  // Snapshot the current version before overwriting it, so /wiki/[id]/history
  // can diff what this edit changed. History is a nice-to-have, so a failure
  // here is logged rather than blocking the edit.
  try {
    await recordRevision(+id, user.id);
  } catch (err) {
    console.warn(`⚠️ Failed to record a revision for ${id}`, err);
  }

  /** uncomment where you got openai api key from vercel */
  const summary = await summarizeArticle(data.title || "", data.content || "");
  const _response = await db
    .update(articles)
    .set({
      title: data.title,
      content: data.content,
      imageUrl: data.imageUrl ?? undefined,
      summary: summary ?? undefined,
    })
    .where(eq(articles.id, +id));

  await syncTagsAndEmbedding(
    +id,
    { title: data.title ?? "", content: data.content ?? "", summary },
    data.tags,
  );

  // Keep the cached list in step with the edit.
  revalidateTag(ARTICLES_TAG, "max");

  return { success: true, message: `Article ${id} update logged` };
}

export async function deleteArticle(id: string) {
  const user = await stackServerApp.getUser();
  if (!user) {
    throw new Error("❌ Unauthorized");
  }

  // Narrower than editing on purpose — deleting an article is not undoable.
  if (!(await authorizeUserToDeleteArticle(user.id, +id))) {
    throw new Error(
      "❌ Forbidden: You do not have permission to delete this article.",
    );
  }

  console.log("🗑️ deleteArticle called:", id);

  const _response = await db.delete(articles).where(eq(articles.id, +id));

  // Was missing: without this a deleted article stayed on the home page until
  // the cache window ran out.
  revalidateTag(ARTICLES_TAG, "max");

  return { success: true, message: `Article ${id} delete logged (stub)` };
}

export async function deleteArticleForm(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (!id) {
    throw new Error("Missing article id");
  }

  await deleteArticle(String(id));
  // After deleting, redirect the user back to the homepage.
  redirect("/");
}
