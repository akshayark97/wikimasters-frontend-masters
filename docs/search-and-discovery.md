# Search & Discovery

Three related features, all backed by Postgres — no external search service.

| Feature | Storage | Entry point |
| --- | --- | --- |
| Full-text search | `articles.search_vector` (generated `tsvector` + GIN index) | `/search`, `src/lib/data/search.ts` |
| Tags / categories | `tags` + `article_tags` | `/tags`, `/tags/[slug]`, `src/lib/data/tags.ts` |
| Related articles | `articles.embedding` (pgvector + HNSW index) | article page, `src/lib/data/related.ts` |

## Enabling it

The code ships dormant: every query is wrapped in `withDiscoverySchema`
(`src/lib/data/resilience.ts`), so until the migrations run the new UI simply
shows nothing and logs a one-time hint. Nothing else in the app changes.

```bash
npm run db:migrate   # 0002 vector extension, 0003 tables/columns, 0004 HNSW index
npm run db:embed     # optional: backfill embeddings for existing articles
```

All three migrations are additive — new tables, new columns, new indexes. No
existing table, column, or row is modified or dropped.

## 1. Full-text search

`articles.search_vector` is a `GENERATED ALWAYS ... STORED` column, so Postgres
maintains it on every insert/update — there is nothing to keep in sync. Fields
are weighted so a title hit outranks a body hit:

```
setweight(to_tsvector('english', title),   'A') ||
setweight(to_tsvector('english', summary), 'B') ||
setweight(to_tsvector('english', content), 'C')
```

`searchArticles()` degrades through three strategies and reports which one it
used (shown as a badge on `/search`):

1. **fulltext** — `websearch_to_tsquery` against the GIN index, ranked with
   `ts_rank_cd`, snippets from `ts_headline`. Accepts Google-style syntax:
   `"exact phrase"`, `-excluded`, `or`.
2. **title** — `ILIKE` substring match, because full-text only matches whole
   lexemes (`compo` finds nothing until you look for it literally).
3. **semantic** — embeds the query and ranks by cosine distance, for searches
   that share meaning but no words with the article.

Snippets come back with plain-text `[[hl]]…[[/hl]]` delimiters instead of HTML,
so `<SearchSnippet>` renders `<mark>` as React nodes — no
`dangerouslySetInnerHTML`, no XSS surface.

## 2. Tags

Authors type comma-separated tags in the editor. `parseTagInput`
(`src/lib/tags.ts`, pure and unit-tested) normalises them: slugified identity,
deduped, capped at 8 per article, entries that slugify to nothing are dropped.

`setArticleTags` upserts tag rows (`ON CONFLICT (slug) DO NOTHING`) and rewrites
only the links that changed. Tag rows are shared across articles and never
deleted — an unused tag just drops to zero articles. `article_tags` cascades on
article delete.

Tags appear as chips on cards and article pages, with `/tags` (directory) and
`/tags/[slug]` (filtered list), and act as a filter on `/search`.

## 3. Related articles

`articles.embedding` is a 1536-dimension vector from
`openai/text-embedding-3-small` via the Vercel AI Gateway, indexed with HNSW for
cosine distance. It is written on create/update and by `npm run db:embed`.

`getRelatedArticles()` prefers nearest neighbours by cosine distance
(`<=>`), filtered by a minimum similarity so pgvector can't return
"the least bad match". When the article has no embedding — no gateway key, an
API failure, or no backfill yet — it falls back to shared tags first, then
`ts_rank` on the title. The UI labels which signal it used.

Embedding failures never block a save: `generateArticleEmbedding` returns `null`
on any error and the article is stored without it.

### Changing the embedding model

`EMBEDDING_MODEL` (`src/ai/embeddings.ts`) and `EMBEDDING_DIMENSIONS`
(`src/db/schema.ts`) must agree. A model with different dimensions needs a
migration for the column plus `npm run db:embed -- --all` to re-embed.
