import { embed, embedMany } from "ai";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";

/**
 * Routed through the Vercel AI Gateway (AI_GATEWAY_API_KEY), same as the rest
 * of the app's model calls. The dimension count must stay in sync with
 * EMBEDDING_DIMENSIONS in the DB schema.
 */
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";

/** ~8k chars is comfortably inside the model's context and keeps cost down. */
const MAX_EMBEDDING_INPUT_CHARS = 8000;

function isTestEnv() {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.VITEST ||
    process.env.PLAYWRIGHT
  );
}

export function embeddingsEnabled(): boolean {
  return !isTestEnv() && Boolean(process.env.AI_GATEWAY_API_KEY);
}

export type EmbeddingInput = {
  title: string;
  content: string;
  summary?: string | null;
  tags?: string[];
};

/**
 * Flatten an article into the single string we embed. Title and tags lead so
 * they carry weight even when the body gets truncated.
 */
export function buildEmbeddingInput({
  title,
  content,
  summary,
  tags,
}: EmbeddingInput): string {
  const parts = [title];
  if (tags?.length) parts.push(`Tags: ${tags.join(", ")}`);
  if (summary) parts.push(summary);
  parts.push(content);

  return parts.join("\n\n").slice(0, MAX_EMBEDDING_INPUT_CHARS).trim();
}

function isUsable(embedding: number[] | undefined): embedding is number[] {
  return Array.isArray(embedding) && embedding.length === EMBEDDING_DIMENSIONS;
}

/**
 * Embed one article. Returns null instead of throwing: an embedding is an
 * enhancement, so a gateway outage must never block saving an article. Related
 * articles fall back to tags + full-text when the embedding is missing.
 */
export async function generateArticleEmbedding(
  input: EmbeddingInput,
): Promise<number[] | null> {
  if (!embeddingsEnabled()) return null;

  const value = buildEmbeddingInput(input);
  if (!value) return null;

  try {
    const { embedding } = await embed({ model: EMBEDDING_MODEL, value });
    const dimensions = embedding?.length ?? 0;
    if (isUsable(embedding)) return embedding;

    console.warn(
      `⚠️ Embedding had ${dimensions} dimensions, expected ${EMBEDDING_DIMENSIONS}`,
    );
    return null;
  } catch (err) {
    console.warn("⚠️ Failed to generate article embedding", err);
    return null;
  }
}

/** Batch variant used by the backfill script (npm run db:embed). */
export async function generateArticleEmbeddings(
  inputs: EmbeddingInput[],
): Promise<(number[] | null)[]> {
  if (!embeddingsEnabled() || inputs.length === 0) {
    return inputs.map(() => null);
  }

  try {
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: inputs.map(buildEmbeddingInput),
    });
    return inputs.map((_, i) =>
      isUsable(embeddings[i]) ? embeddings[i] : null,
    );
  } catch (err) {
    console.warn("⚠️ Failed to generate article embeddings", err);
    return inputs.map(() => null);
  }
}

/**
 * Embed a free-text search query. Kept separate from article embedding so the
 * two can diverge (e.g. a query prefix) without touching stored vectors.
 */
export async function generateQueryEmbedding(
  query: string,
): Promise<number[] | null> {
  if (!embeddingsEnabled() || !query.trim()) return null;

  try {
    const { embedding } = await embed({
      model: EMBEDDING_MODEL,
      value: query.trim().slice(0, MAX_EMBEDDING_INPUT_CHARS),
    });
    return isUsable(embedding) ? embedding : null;
  } catch (err) {
    console.warn("⚠️ Failed to generate query embedding", err);
    return null;
  }
}
