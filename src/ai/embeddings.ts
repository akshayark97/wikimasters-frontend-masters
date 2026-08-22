import { embed } from "ai";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";

/**
 * Routed through the Vercel AI Gateway (AI_GATEWAY_API_KEY), like the summary
 * model. The dimensions must match EMBEDDING_DIMENSIONS in db/schema.ts.
 */
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";

export type EmbeddingInput = {
  title: string;
  content: string;
  summary?: string | null;
};

/** ~8k characters is plenty for a wiki article and keeps the cost down. */
export function buildEmbeddingInput({
  title,
  content,
  summary,
}: EmbeddingInput): string {
  return [title, summary, content].filter(Boolean).join("\n\n").slice(0, 8000);
}

/**
 * Embed one article. Returns null instead of throwing — an embedding only
 * powers "related articles", so a missing key or a failed call must never stop
 * someone saving their work.
 */
export async function generateArticleEmbedding(
  article: EmbeddingInput,
): Promise<number[] | null> {
  if (!process.env.AI_GATEWAY_API_KEY || process.env.VITEST) return null;

  try {
    const { embedding } = await embed({
      model: EMBEDDING_MODEL,
      value: buildEmbeddingInput(article),
    });
    return embedding.length === EMBEDDING_DIMENSIONS ? embedding : null;
  } catch (err) {
    console.warn("⚠️ Failed to generate article embedding", err);
    return null;
  }
}
