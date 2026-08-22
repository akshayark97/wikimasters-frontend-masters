import { generateText } from "ai";

function isTestEnv() {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.VITEST ||
    process.env.PLAYWRIGHT
  );
}

/**
 * Routed through the Vercel AI Gateway (AI_GATEWAY_API_KEY), like the
 * embedding model in src/ai/embeddings.ts.
 */
export const SUMMARY_MODEL = "openai/gpt-5-nano";

/** Give up rather than leaving the author staring at a spinner. */
const SUMMARY_TIMEOUT_MS = 60_000;

/**
 * Returns null instead of throwing when the summary can't be produced — no
 * gateway key, a rejected call, a timeout, or an empty completion. A summary
 * is a nice-to-have, so a failure here must never fail the save and cost the
 * author their draft. Callers treat null as "no summary yet"; the
 * /api/summary job backfills those rows later.
 */
export async function summarizeArticle(
  title: string,
  article: string,
): Promise<string | null> {
  if (isTestEnv()) {
    return "This is a test summary.";
  }
  if (!article || !article.trim()) {
    return null;
  }
  if (!process.env.AI_GATEWAY_API_KEY) {
    console.warn("⚠️ AI_GATEWAY_API_KEY is not set, saving without a summary");
    return null;
  }

  const prompt = `Summarize the following wiki article in 1-2 concise sentences. Focus on the main idea and the most important details a reader should remember. Do not add opinions or unrelated information. Your goal is inform users of what the gist of a wiki article is so they can decide if they want to read more or not.\n\n<title>\n${title}</title>\n\n<wiki_content>\n${article}</wiki_content>`;

  try {
    const { text } = await generateText({
      model: SUMMARY_MODEL,
      system: "You are an assistant that writes concise factual summaries.",
      prompt,
      abortSignal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
    });

    const summary = (text ?? "").trim();
    return summary.length > 0 ? summary : null;
  } catch (err) {
    console.warn("⚠️ Failed to generate article summary", err);
    return null;
  }
}

export default summarizeArticle;
