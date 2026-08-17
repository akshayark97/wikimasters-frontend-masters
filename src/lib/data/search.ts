import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { generateQueryEmbedding } from "@/ai/embeddings";
import db from "@/db/index";
import { articles, articleTags, tags, usersSync } from "@/db/schema";
import { withDiscoverySchema } from "@/lib/data/resilience";
import { MIN_SIMILARITY, toVectorLiteral } from "@/lib/data/vector";
import {
  SEARCH_HIGHLIGHT_END,
  SEARCH_HIGHLIGHT_START,
} from "@/lib/search-markers";

/** Options are a single comma-separated string; see Postgres ts_headline docs. */
const HEADLINE_OPTIONS = [
  `StartSel=${SEARCH_HIGHLIGHT_START}`,
  `StopSel=${SEARCH_HIGHLIGHT_END}`,
  "MaxFragments=2",
  "FragmentDelimiter= ... ",
  "MinWords=8",
  "MaxWords=22",
].join(",");

const DEFAULT_LIMIT = 20;
const SNIPPET_FALLBACK_CHARS = 200;

/** How a row was found — surfaced in the UI so results never look arbitrary. */
export type SearchStrategy = "fulltext" | "title" | "semantic";

export type SearchMatch = {
  id: number;
  title: string;
  summary: string | null;
  /** May contain [[hl]]…[[/hl]] markers; render with <SearchSnippet>. */
  snippet: string;
  author: string | null;
  createdAt: string;
  score: number;
};

export type SearchResponse = {
  query: string;
  tag: string | null;
  strategy: SearchStrategy | null;
  results: SearchMatch[];
};

export type SearchOptions = {
  /** Restrict to articles carrying this tag slug. */
  tag?: string | null;
  limit?: number;
};

function plainSnippet(summary: string | null, content: string): string {
  const source = summary?.trim() || content.replace(/\s+/g, " ").trim();
  return source.length > SNIPPET_FALLBACK_CHARS
    ? `${source.slice(0, SNIPPET_FALLBACK_CHARS).trimEnd()}…`
    : source;
}

/** Subquery of article ids carrying `tagSlug`, used to filter every strategy. */
function articleIdsWithTag(tagSlug: string) {
  return db
    .select({ id: articleTags.articleId })
    .from(articleTags)
    .innerJoin(tags, eq(tags.id, articleTags.tagId))
    .where(eq(tags.slug, tagSlug));
}

/**
 * Postgres full-text search over the weighted `search_vector` column.
 * `websearch_to_tsquery` accepts Google-style input ("react -native", quoted
 * phrases) and never throws on malformed queries, unlike `to_tsquery`.
 */
async function fullTextSearch(
  query: string,
  tag: string | null,
  limit: number,
): Promise<SearchMatch[]> {
  const tsquery = sql`websearch_to_tsquery('english', ${query})`;
  const rank = sql<number>`ts_rank_cd(${articles.searchVector}, ${tsquery})`;

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      author: usersSync.name,
      createdAt: articles.createdAt,
      score: rank,
      snippet: sql<string>`ts_headline('english', ${articles.content}, ${tsquery}, ${HEADLINE_OPTIONS})`,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(
      and(
        sql`${articles.searchVector} @@ ${tsquery}`,
        tag ? inArray(articles.id, articleIdsWithTag(tag)) : undefined,
      ),
    )
    .orderBy(desc(rank), desc(articles.createdAt))
    .limit(limit);

  return rows.map((row) => ({ ...row, score: Number(row.score) }));
}

/**
 * Substring fallback. Full-text search only matches whole lexemes, so a partial
 * word ("compo") finds nothing until we look for it literally.
 */
async function substringSearch(
  query: string,
  tag: string | null,
  limit: number,
): Promise<SearchMatch[]> {
  const pattern = `%${query.replace(/[%_\\]/g, "\\$&")}%`;

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      content: articles.content,
      author: usersSync.name,
      createdAt: articles.createdAt,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(
      and(
        or(ilike(articles.title, pattern), ilike(articles.summary, pattern)),
        tag ? inArray(articles.id, articleIdsWithTag(tag)) : undefined,
      ),
    )
    .orderBy(desc(articles.createdAt))
    .limit(limit);

  return rows.map(({ content, ...row }) => ({
    ...row,
    snippet: plainSnippet(row.summary, content),
    score: 0,
  }));
}

/**
 * Last resort: embed the query and rank by cosine distance. Catches searches
 * that share meaning but no words with the article ("ssr" -> "server
 * rendering"). Returns [] when embeddings are unavailable.
 */
async function semanticSearch(
  query: string,
  tag: string | null,
  limit: number,
): Promise<SearchMatch[]> {
  const embedding = await generateQueryEmbedding(query);
  if (!embedding) return [];

  const vector = toVectorLiteral(embedding);
  const similarity = sql<number>`1 - (${articles.embedding} <=> ${vector}::vector)`;

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      content: articles.content,
      author: usersSync.name,
      createdAt: articles.createdAt,
      score: similarity,
    })
    .from(articles)
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(
      and(
        sql`${articles.embedding} is not null`,
        tag ? inArray(articles.id, articleIdsWithTag(tag)) : undefined,
      ),
    )
    .orderBy(sql`${articles.embedding} <=> ${vector}::vector`)
    .limit(limit);

  return rows
    .map(({ content, ...row }) => ({
      ...row,
      snippet: plainSnippet(row.summary, content),
      score: Number(row.score),
    }))
    .filter((row) => row.score >= MIN_SIMILARITY);
}

/**
 * Search articles, degrading gracefully: exact full-text first, then substring,
 * then semantic. The strategy that produced the results is returned so the UI
 * can explain itself.
 */
export async function searchArticles(
  rawQuery: string,
  { tag = null, limit = DEFAULT_LIMIT }: SearchOptions = {},
): Promise<SearchResponse> {
  const query = rawQuery.trim();
  const empty: SearchResponse = { query, tag, strategy: null, results: [] };

  if (!query) return empty;

  return withDiscoverySchema("searchArticles", empty, () =>
    runSearch(query, tag, limit, empty),
  );
}

async function runSearch(
  query: string,
  tag: string | null,
  limit: number,
  empty: SearchResponse,
): Promise<SearchResponse> {
  const fulltext = await fullTextSearch(query, tag, limit);
  if (fulltext.length > 0) {
    return { query, tag, strategy: "fulltext", results: fulltext };
  }

  const substring = await substringSearch(query, tag, limit);
  if (substring.length > 0) {
    return { query, tag, strategy: "title", results: substring };
  }

  const semantic = await semanticSearch(query, tag, limit);
  if (semantic.length > 0) {
    return { query, tag, strategy: "semantic", results: semantic };
  }

  return empty;
}
