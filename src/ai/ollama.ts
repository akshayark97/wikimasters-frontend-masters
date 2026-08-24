/**
 * Local Ollama configuration, shared by the summary and embedding helpers.
 *
 * Everything AI in this app runs against a local Ollama so it costs nothing
 * and needs no API key. Pull the models once:
 *
 *   ollama pull gemma3
 *   ollama pull nomic-embed-text
 *
 * Anywhere Ollama isn't reachable (a Vercel deployment, CI) both helpers
 * degrade to null rather than failing the request.
 */

/** Override to point at an Ollama running somewhere other than this machine. */
export const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";

/** Chat model used for article summaries. */
export const SUMMARY_MODEL = "gemma3";

/**
 * Chat model behind the writing assistant. The same model as summaries by
 * default — pull nothing extra — but split out so it can be pointed at
 * something larger, which rewriting benefits from more than summarising does.
 */
export const ASSISTANT_MODEL = process.env.OLLAMA_ASSISTANT_MODEL ?? "gemma3";

/**
 * Embedding model used for related-article search. Its output width must match
 * EMBEDDING_DIMENSIONS in src/db/schema.ts — changing the model means a
 * migration and a re-embed of every article.
 */
export const EMBEDDING_MODEL = "nomic-embed-text";
