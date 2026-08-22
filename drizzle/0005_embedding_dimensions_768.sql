-- Switching the embedding model to Ollama's nomic-embed-text (768 dims).
-- The HNSW index is built on this column, so it has to be dropped before the
-- type can change and recreated afterwards.
DROP INDEX IF EXISTS "articles_embedding_idx";--> statement-breakpoint
ALTER TABLE "articles" ALTER COLUMN "embedding" SET DATA TYPE vector(768);--> statement-breakpoint
CREATE INDEX "articles_embedding_idx" ON "articles" USING hnsw ("embedding" vector_cosine_ops);
