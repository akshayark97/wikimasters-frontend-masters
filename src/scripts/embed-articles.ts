/**
 * Backfill embeddings for articles saved before embeddings existed:
 *
 *   npm run db:embed
 *
 * Safe to re-run — it only touches articles whose embedding is still null.
 */
import { eq, isNull } from "drizzle-orm";
import { generateArticleEmbedding } from "@/ai/embeddings";
import db from "@/db/index";
import { articles } from "@/db/schema";
import "dotenv/config";

async function main() {
  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      content: articles.content,
      summary: articles.summary,
    })
    .from(articles)
    .where(isNull(articles.embedding));

  console.log(`🧠 Embedding ${rows.length} article(s)`);
  let embedded = 0;

  for (const article of rows) {
    const embedding = await generateArticleEmbedding(article);
    if (!embedding) continue;

    await db
      .update(articles)
      .set({ embedding })
      .where(eq(articles.id, article.id));
    embedded += 1;
  }

  console.log(`✅ Embedded ${embedded} of ${rows.length} article(s)`);
}

main().catch((err) => {
  console.error("💥 Embedding backfill failed:", err);
  process.exit(1);
});
