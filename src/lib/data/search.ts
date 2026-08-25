import { desc, eq, sql } from "drizzle-orm";
import db from "@/db/index";
import { articles, usersSync } from "@/db/schema";

export type SearchResult = {
  id: number;
  title: string;
  summary: string | null;
  author: string | null;
  createdAt: string;
};

const RESULT_LIMIT = 20;

/**
 * Full-text search over the weighted `search_vector` column (see db/schema.ts).
 * `websearch_to_tsquery` understands Google-style input ("react -native",
 * "quoted phrase") and never throws on odd punctuation, unlike `to_tsquery`.
 */
export async function searchArticles(query: string): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const tsquery = sql`websearch_to_tsquery('english', ${trimmed})`;
  const rank = sql<number>`ts_rank(${articles.searchVector}, ${tsquery})`;

  return db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      author: usersSync.name,
      createdAt: articles.createdAt,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(sql`${articles.searchVector} @@ ${tsquery}`)
    .orderBy(desc(rank))
    .limit(RESULT_LIMIT);
}
