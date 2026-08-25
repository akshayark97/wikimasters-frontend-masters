import { asc, count, desc, eq, inArray } from "drizzle-orm";
import db from "@/db/index";
import { articles, articleTags, tags, usersSync } from "@/db/schema";
import type { ParsedTag } from "@/lib/tags";

export type Tag = {
  id: number;
  name: string;
  slug: string;
};

export type TagWithCount = Tag & { articleCount: number };

/** Every tag, most used first. Powers /tags. */
export async function getAllTags(): Promise<TagWithCount[]> {
  return db
    .select({
      id: tags.id,
      name: tags.name,
      slug: tags.slug,
      articleCount: count(articleTags.articleId),
    })
    .from(tags)
    .leftJoin(articleTags, eq(articleTags.tagId, tags.id))
    .groupBy(tags.id)
    .orderBy(desc(count(articleTags.articleId)), asc(tags.name));
}

export async function getTagBySlug(slug: string): Promise<Tag | null> {
  const [tag] = await db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(tags)
    .where(eq(tags.slug, slug))
    .limit(1);

  return tag ?? null;
}

export async function getTagsForArticle(articleId: number): Promise<Tag[]> {
  return db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(articleTags)
    .innerJoin(tags, eq(tags.id, articleTags.tagId))
    .where(eq(articleTags.articleId, articleId))
    .orderBy(asc(tags.name));
}

/**
 * Tags for a whole list of articles in one query, keyed by article id, so list
 * pages don't run a query per card.
 */
export async function getTagsForArticles(
  articleIds: number[],
): Promise<Map<number, Tag[]>> {
  const byArticle = new Map<number, Tag[]>();
  if (articleIds.length === 0) return byArticle;

  const rows = await db
    .select({
      articleId: articleTags.articleId,
      id: tags.id,
      name: tags.name,
      slug: tags.slug,
    })
    .from(articleTags)
    .innerJoin(tags, eq(tags.id, articleTags.tagId))
    .where(inArray(articleTags.articleId, articleIds))
    .orderBy(asc(tags.name));

  for (const { articleId, ...tag } of rows) {
    byArticle.set(articleId, [...(byArticle.get(articleId) ?? []), tag]);
  }

  return byArticle;
}

export type TaggedArticle = {
  id: number;
  title: string;
  summary: string | null;
  createdAt: string;
  author: string | null;
};

export async function getArticlesByTagSlug(
  slug: string,
): Promise<TaggedArticle[]> {
  return db
    .select({
      id: articles.id,
      title: articles.title,
      summary: articles.summary,
      createdAt: articles.createdAt,
      author: usersSync.name,
    })
    .from(articleTags)
    .innerJoin(tags, eq(tags.id, articleTags.tagId))
    .innerJoin(articles, eq(articles.id, articleTags.articleId))
    .leftJoin(usersSync, eq(articles.authorId, usersSync.id))
    .where(eq(tags.slug, slug))
    .orderBy(desc(articles.createdAt));
}

/**
 * Replace an article's tags, creating any tag row that doesn't exist yet. Tag
 * rows are shared between articles, so they are never deleted here — a tag
 * nobody uses just drops to zero articles.
 */
export async function setArticleTags(
  articleId: number,
  parsed: ParsedTag[],
): Promise<Tag[]> {
  await db.delete(articleTags).where(eq(articleTags.articleId, articleId));
  if (parsed.length === 0) return [];

  await db.insert(tags).values(parsed).onConflictDoNothing();

  const rows = await db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(tags)
    .where(
      inArray(
        tags.slug,
        parsed.map((tag) => tag.slug),
      ),
    );

  await db
    .insert(articleTags)
    .values(rows.map((tag) => ({ articleId, tagId: tag.id })));

  return rows;
}
