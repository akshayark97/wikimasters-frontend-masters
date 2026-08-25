import { EMBEDDING_MODEL, OLLAMA_URL } from "@/ai/ollama";
import { EMBEDDING_DIMENSIONS } from "@/db/schema";

export { EMBEDDING_MODEL };

/** Embedding a few thousand characters is plenty and keeps the call fast. */
const EMBEDDING_TIMEOUT_MS = 60_000;

export type EmbeddingInput = {
  title: string;
  content: string;
  summary?: string | null;
};

/** ~8k characters is plenty for a wiki article. */
export function buildEmbeddingInput({
  title,
  content,
  summary,
}: EmbeddingInput): string {
  return [title, summary, content].filter(Boolean).join("\n\n").slice(0, 8000);
}

/**
 * Embed one article with the local Ollama model (see src/ai/ollama.ts).
 *
 * Returns null instead of throwing — an embedding only powers "related
 * articles", so Ollama being unreachable must never stop someone saving their
 * work. Articles left unembedded are picked up by `npm run db:embed`.
 */
export async function generateArticleEmbedding(
  article: EmbeddingInput,
): Promise<number[] | null> {
  if (process.env.VITEST) return null;

  try {
    const response = await fetch(`${OLLAMA_URL}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: buildEmbeddingInput(article),
      }),
      signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
    });

    const data = await response.json().catch(() => null);

    // Ollama reports a missing model as {"error": "..."} with no `embeddings`.
    const embedding = data?.embeddings?.[0];
    if (!Array.isArray(embedding)) {
      console.warn(
        "⚠️ No embedding generated:",
        data?.error ?? `unexpected response (HTTP ${response.status})`,
      );
      return null;
    }

    if (embedding.length !== EMBEDDING_DIMENSIONS) {
      console.warn(
        `⚠️ Embedding is ${embedding.length} dimensions, expected ${EMBEDDING_DIMENSIONS} — check EMBEDDING_MODEL and the schema agree`,
      );
      return null;
    }

    return embedding;
  } catch (err) {
    console.warn("⚠️ Failed to generate article embedding", err);
    return null;
  }
}
