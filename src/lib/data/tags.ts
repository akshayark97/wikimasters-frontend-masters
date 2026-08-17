import { and, asc, count, desc, eq, inArray, notInArray } from "drizzle-orm";
import db from "@/db/index";
import { articles, articleTags, tags, usersSync } from "@/db/schema";
import { withDiscoverySchema } from "@/lib/data/resilience";
import type { ParsedTag } from "@/lib/tags";

export type TagSummary = {
  id: number;
  name: string;
  slug: string;
};

export type TagWithCount = TagSummary & {
  articleCount: number;
};

/** All tags that exist, most-used first. Used by /tags and the tag filter UI. */
export async function getAllTags(): Promise<TagWithCount[]> {
  return withDiscoverySchema("getAllTags", [], async () => {
    const rows = await db
      .select({
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
        articleCount: count(articleTags.articleId),
      })
      .from(tags)
      .leftJoin(articleTags, eq(articleTags.tagId, tags.id))
      .groupBy(tags.id, tags.name, tags.slug)
      .orderBy(desc(count(articleTags.articleId)), asc(tags.name));

    return rows;
  });
}

export async function getTagBySlug(slug: string): Promise<TagSummary | null> {
  return withDiscoverySchema("getTagBySlug", null, async () => {
    const rows = await db
      .select({ id: tags.id, name: tags.name, slug: tags.slug })
      .from(tags)
      .where(eq(tags.slug, slug))
      .limit(1);

    return rows[0] ?? null;
  });
}

export async function getTagsForArticle(
  articleId: number,
): Promise<TagSummary[]> {
  return withDiscoverySchema("getTagsForArticle", [], () =>
    db
      .select({ id: tags.id, name: tags.name, slug: tags.slug })
      .from(articleTags)
      .innerJoin(tags, eq(tags.id, articleTags.tagId))
      .where(eq(articleTags.articleId, articleId))
      .orderBy(asc(tags.name)),
  );
}

/**
 * Tags for many articles in one query, keyed by article id. Avoids the N+1 the
 * list pages would otherwise do when rendering tag chips on every card.
 */
export async function getTagsForArticles(
  articleIds: number[],
): Promise<Map<number, TagSummary[]>> {
  const byArticle = new Map<number, TagSummary[]>();
  if (articleIds.length === 0) return byArticle;

  const rows = await withDiscoverySchema<
    { articleId: number; id: number; name: string; slug: string }[]
  >("getTagsForArticles", [], () =>
    db
      .select({
        articleId: articleTags.articleId,
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
      })
      .from(articleTags)
      .innerJoin(tags, eq(tags.id, articleTags.tagId))
      .where(inArray(articleTags.articleId, articleIds))
      .orderBy(asc(tags.name)),
  );

  for (const { articleId, ...tag } of rows) {
    const existing = byArticle.get(articleId);
    if (existing) {
      existing.push(tag);
    } else {
      byArticle.set(articleId, [tag]);
    }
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
  return withDiscoverySchema("getArticlesByTagSlug", [], () =>
    db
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
      .orderBy(desc(articles.createdAt)),
  );
}

/**
 * Replace an article's tags with `parsed`, creating any tag that doesn't exist
 * yet. Tag rows are shared across articles and are never deleted here — an
 * unused tag simply drops to zero articles.
 */
export async function setArticleTags(
  articleId: number,
  parsed: ParsedTag[],
): Promise<TagSummary[]> {
  return withDiscoverySchema("setArticleTags", [], () =>
    replaceArticleTags(articleId, parsed),
  );
}

async function replaceArticleTags(
  articleId: number,
  parsed: ParsedTag[],
): Promise<TagSummary[]> {
  if (parsed.length === 0) {
    await db.delete(articleTags).where(eq(articleTags.articleId, articleId));
    return [];
  }

  await db
    .insert(tags)
    .values(parsed.map(({ name, slug }) => ({ name, slug })))
    .onConflictDoNothing({ target: tags.slug });

  const slugs = parsed.map((tag) => tag.slug);
  const resolved = await db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(tags)
    .where(inArray(tags.slug, slugs));

  if (resolved.length === 0) {
    await db.delete(articleTags).where(eq(articleTags.articleId, articleId));
    return [];
  }

  // Drop links to tags the author removed, then add the new ones. Existing
  // links are left in place so we don't churn rows on every save.
  const keepIds = resolved.map((tag) => tag.id);
  await db
    .delete(articleTags)
    .where(
      and(
        eq(articleTags.articleId, articleId),
        notInArray(articleTags.tagId, keepIds),
      ),
    );

  await db
    .insert(articleTags)
    .values(resolved.map((tag) => ({ articleId, tagId: tag.id })))
    .onConflictDoNothing();

  return resolved.sort((a, b) => a.name.localeCompare(b.name));
}
