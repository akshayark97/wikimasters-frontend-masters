/**
 * Backfill embeddings for articles that don't have one yet.
 *
 *   npm run db:embed          # only articles missing an embedding
 *   npm run db:embed -- --all # re-embed everything (after a model change)
 *
 * Safe to re-run: it only ever writes the `embedding` column.
 */
import { eq, isNull } from "drizzle-orm";
import {
  EMBEDDING_MODEL,
  embeddingsEnabled,
  generateArticleEmbeddings,
} from "@/ai/embeddings";
import db from "@/db/index";
import { articles } from "@/db/schema";
import { getTagsForArticles } from "@/lib/data/tags";
import "dotenv/config";

const BATCH_SIZE = 20;

async function main() {
  const embedAll = process.argv.includes("--all");

  if (!embeddingsEnabled()) {
    console.error(
      "❌ Embeddings are disabled. Set AI_GATEWAY_API_KEY (and don't run this in a test env).",
    );
    process.exit(1);
  }

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      content: articles.content,
      summary: articles.summary,
    })
    .from(articles)
    .where(embedAll ? undefined : isNull(articles.embedding));

  if (rows.length === 0) {
    console.log(
      "✅ Nothing to embed — every article already has an embedding.",
    );
    return;
  }

  console.log(`🧠 Embedding ${rows.length} article(s) with ${EMBEDDING_MODEL}`);
  const tagsByArticle = await getTagsForArticles(rows.map((row) => row.id));

  let written = 0;
  let skipped = 0;

  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const embeddings = await generateArticleEmbeddings(
      batch.map((row) => ({
        title: row.title,
        content: row.content,
        summary: row.summary,
        tags: (tagsByArticle.get(row.id) ?? []).map((tag) => tag.name),
      })),
    );

    for (const [index, embedding] of embeddings.entries()) {
      const article = batch[index];
      if (!embedding) {
        skipped += 1;
        continue;
      }
      await db
        .update(articles)
        .set({ embedding })
        .where(eq(articles.id, article.id));
      written += 1;
    }

    console.log(
      `   …${Math.min(start + BATCH_SIZE, rows.length)}/${rows.length}`,
    );
  }

  console.log(
    `✅ Embedded ${written} article(s)${skipped ? `, skipped ${skipped}` : ""}`,
  );
}

main().catch((err) => {
  console.error("💥 Embedding backfill failed:", err);
  process.exit(1);
});
