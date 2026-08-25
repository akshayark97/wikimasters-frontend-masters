import { eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import db from "@/db/index";
import { articles, usersSync } from "@/db/schema";

// The list view selects only a subset of Article fields and adds the author's
// resolved name. Use a dedicated type for the list response.
export type ArticleList = {
  id: number;
  title: string;
  createdAt: string;
  summary: string | null;
  content: string;
  author: string | null;
  imageUrl?: string | null;
};

/**
 * Tag every cached entry derived from the article list carries, so a write can
 * drop them all with one revalidateTag.
 */
export const ARTICLES_TAG = "articles";

async function selectArticles(): Promise<ArticleList[]> {
  console.log("🏹 Get Articles Cache Miss!");
  return db
    .select({
      title: articles.title,
      id: articles.id,
      createdAt: articles.createdAt,
      summary: articles.summary,
      content: articles.content,
      author: usersSync.name,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id));
}

/**
 * Every article, for the home page.
 *
 * Cached by Next itself rather than in an external store: the result is shared
 * across requests and across renders, and a hit costs nothing at all — no
 * round-trip to anywhere. The 60s window matches the TTL this used to keep in
 * Redis, and writes drop it immediately with `revalidateTag(ARTICLES_TAG)`
 * rather than waiting the window out.
 */
export const getArticles = unstable_cache(selectArticles, ["articles:all"], {
  revalidate: 60,
  tags: [ARTICLES_TAG],
});

export type ArticleWithAuthor = {
  id: number;
  title: string;
  content: string;
  createdAt: string;
  imageUrl?: string | null;
  author: string | null;
};

export async function getArticleById(id: number) {
  const response = await db
    .select({
      title: articles.title,
      id: articles.id,
      createdAt: articles.createdAt,
      content: articles.content,
      author: usersSync.name,
      imageUrl: articles.imageUrl,
    })
    .from(articles)
    .where(eq(articles.id, id))
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id));
  // Cast the DB response to the shape we selected above.
  return response[0] ? (response[0] as unknown as ArticleWithAuthor) : null;
}
