import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import db from "@/db/index";
import { articles, usersSync } from "@/db/schema";

export type RelatedArticle = {
  id: number;
  title: string;
  summary: string | null;
  author: string | null;
};

const DEFAULT_LIMIT = 4;

/**
 * Articles closest in meaning to this one, by cosine distance (`<=>`) between
 * embeddings — pgvector uses the HNSW index for the ordering.
 *
 * Articles are embedded when they are saved; `npm run db:embed` backfills the
 * older ones. Without an embedding there is nothing to compare, so we return
 * an empty list and the article page simply hides the section.
 */
export async function getRelatedArticles(
  articleId: number,
  limit = DEFAULT_LIMIT,
): Promise<RelatedArticle[]> {
  const [source] = await db
    .select({ embedding: articles.embedding })
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);

  if (!source?.embedding) return [];

  // pgvector reads vectors as a bracketed literal, bound as a normal parameter.
  const vector = `[${source.embedding.join(",")}]`;

  return db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      author: usersSync.name,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(and(ne(articles.id, articleId), isNotNull(articles.embedding)))
    .orderBy(sql`${articles.embedding} <=> ${vector}::vector`)
    .limit(limit);
}
