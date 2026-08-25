import { type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  customType,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  vector,
} from "drizzle-orm/pg-core";

/**
 * Postgres `tsvector`. Drizzle has no first-class type for it, so we declare a
 * custom one. The column itself is GENERATED ALWAYS, meaning Postgres keeps it
 * in sync with title/summary/content on every write — we never write to it.
 */
const tsvector = customType<{ data: string; driverData: string }>({
  dataType() {
    return "tsvector";
  },
});

/**
 * Dimensions of the embedding model used for related-article search.
 * Must match EMBEDDING_MODEL in src/ai/ollama.ts — nomic-embed-text emits 768.
 * Changing one without the other requires a migration and a re-embed of every
 * article.
 */
export const EMBEDDING_DIMENSIONS = 768;

export const articles = pgTable(
  "articles",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    content: text("content").notNull(),
    imageUrl: text("image_url"),
    summary: text("summary"),
    published: boolean("published").default(false).notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => usersSync.id),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    // Weighted full-text index: a title match outranks a summary match, which
    // outranks a body match. See ts_rank usage in src/lib/data/search.ts.
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      (): SQL =>
        sql`setweight(to_tsvector('english', coalesce(${articles.title}, '')), 'A') || setweight(to_tsvector('english', coalesce(${articles.summary}, '')), 'B') || setweight(to_tsvector('english', coalesce(${articles.content}, '')), 'C')`,
    ),
    // Null until the article has been embedded (on save, or via `npm run
    // db:embed`). Articles without one are skipped by related-article search.
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
  },
  (table) => [
    index("articles_search_vector_idx").using("gin", table.searchVector),
    index("articles_embedding_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export const tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { mode: "string" }).defaultNow().notNull(),
});

export const articleTags = pgTable(
  "article_tags",
  {
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.articleId, table.tagId] }),
    index("article_tags_tag_id_idx").on(table.tagId),
  ],
);

/**
 * Discussion under an article, one level deep: a comment either starts a thread
 * or replies to one that does. `addComment` re-points a reply-to-a-reply at the
 * thread it belongs to, so `parent_id` never chains.
 */
export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => usersSync.id),
    body: text("body").notNull(),
    /** Null starts a thread; otherwise the comment being replied to. */
    parentId: integer("parent_id").references((): AnyPgColumn => comments.id, {
      onDelete: "cascade",
    }),
    /**
     * Set when a comment with replies is deleted. The row stays so the replies
     * under it keep their place; the body is blanked and the UI shows a
     * tombstone. A comment nobody replied to is deleted outright and is null
     * here.
     */
    deletedAt: timestamp("deleted_at", { mode: "string" }),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("comments_article_id_idx").on(table.articleId),
    index("comments_parent_id_idx").on(table.parentId),
  ],
);

/**
 * A snapshot of an article as it was *before* an edit. Written by
 * updateArticle, so the newest revision is the previous version and the
 * article row itself is the current one.
 */
export const articleRevisions = pgTable(
  "article_revisions",
  {
    id: serial("id").primaryKey(),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content").notNull(),
    // Null when the editing user is no longer in usersSync.
    authorId: text("author_id").references(() => usersSync.id),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("article_revisions_article_id_idx").on(table.articleId)],
);

// add this
export const usersSync = pgTable("usersSync", {
  id: text("id").primaryKey(), // Stack Auth user ID
  name: text("name"),
  email: text("email"),
});

const schema = {
  articles,
  tags,
  articleTags,
  comments,
  articleRevisions,
  usersSync,
};
export default schema;

export type Article = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type ArticleTag = typeof articleTags.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type ArticleRevision = typeof articleRevisions.$inferSelect;
export type User = typeof usersSync.$inferSelect;
