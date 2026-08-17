import { and, desc, eq, isNotNull, ne, sql } from "drizzle-orm";
import db from "@/db/index";
import { articles, articleTags, usersSync } from "@/db/schema";
import { withDiscoverySchema } from "@/lib/data/resilience";
import { MIN_SIMILARITY, toVectorLiteral } from "@/lib/data/vector";

const DEFAULT_LIMIT = 4;

/** Which signal produced the list — shown in the UI so it isn't a black box. */
export type RelatedStrategy = "embedding" | "keyword";

export type RelatedArticle = {
  id: number;
  title: string;
  summary: string | null;
  author: string | null;
  createdAt: string;
  /** Cosine similarity for "embedding", a ts_rank/shared-tag blend otherwise. */
  score: number;
};

export type RelatedArticles = {
  strategy: RelatedStrategy;
  articles: RelatedArticle[];
};

/** Nearest neighbours by cosine distance over the pgvector HNSW index. */
async function byEmbedding(
  articleId: number,
  embedding: number[],
  limit: number,
): Promise<RelatedArticle[]> {
  const vector = toVectorLiteral(embedding);
  const similarity = sql<number>`1 - (${articles.embedding} <=> ${vector}::vector)`;

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      author: usersSync.name,
      createdAt: articles.createdAt,
      score: similarity,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(and(ne(articles.id, articleId), isNotNull(articles.embedding)))
    .orderBy(sql`${articles.embedding} <=> ${vector}::vector`)
    .limit(limit);

  return rows
    .map((row) => ({ ...row, score: Number(row.score) }))
    .filter((row) => row.score >= MIN_SIMILARITY);
}

/**
 * Fallback when the source article has no embedding: rank by shared tags first,
 * then by how well the source's title matches other articles' search vectors.
 */
async function byKeywords(
  articleId: number,
  title: string,
  limit: number,
): Promise<RelatedArticle[]> {
  const tsquery = sql`plainto_tsquery('english', ${title})`;
  const sharedTags = sql<number>`(
    select count(*)::int
    from ${articleTags} source_tags
    join ${articleTags} candidate_tags on candidate_tags.tag_id = source_tags.tag_id
    where source_tags.article_id = ${articleId}
      and candidate_tags.article_id = ${articles.id}
  )`;
  const textRank = sql<number>`ts_rank(${articles.searchVector}, ${tsquery})`;

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      author: usersSync.name,
      createdAt: articles.createdAt,
      sharedTags,
      textRank,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(
      and(
        ne(articles.id, articleId),
        sql`(${sharedTags} > 0 or ${articles.searchVector} @@ ${tsquery})`,
      ),
    )
    .orderBy(desc(sharedTags), desc(textRank), desc(articles.createdAt))
    .limit(limit);

  return rows.map(({ sharedTags: shared, textRank: rank, ...row }) => ({
    ...row,
    // Shared tags dominate; text rank only breaks ties.
    score: Number(shared) + Math.min(Number(rank), 0.99),
  }));
}

/**
 * Articles a reader is likely to want next. Uses the stored embedding when the
 * article has one, and falls back to tags + full-text so the section still
 * works before any backfill has run (npm run db:embed).
 */
export async function getRelatedArticles(
  articleId: number,
  limit = DEFAULT_LIMIT,
): Promise<RelatedArticles> {
  return withDiscoverySchema<RelatedArticles>(
    "getRelatedArticles",
    { strategy: "keyword", articles: [] },
    () => findRelatedArticles(articleId, limit),
  );
}

async function findRelatedArticles(
  articleId: number,
  limit: number,
): Promise<RelatedArticles> {
  const source = await db
    .select({ title: articles.title, embedding: articles.embedding })
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);

  if (!source[0]) return { strategy: "keyword", articles: [] };

  const { title, embedding } = source[0];

  if (embedding) {
    const related = await byEmbedding(articleId, embedding, limit);
    if (related.length > 0) return { strategy: "embedding", articles: related };
  }

  return {
    strategy: "keyword",
    articles: await byKeywords(articleId, title, limit),
  };
}
