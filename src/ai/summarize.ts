import { OLLAMA_URL, SUMMARY_MODEL } from "@/ai/ollama";

function isTestEnv() {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.VITEST ||
    process.env.PLAYWRIGHT
  );
}

/** Give up rather than leaving the author staring at a spinner. */
const SUMMARY_TIMEOUT_MS = 60_000;

/**
 * Summarize an article with the local Ollama model (see src/ai/ollama.ts).
 *
 * Returns null instead of throwing when the summary can't be produced — Ollama
 * not running, the model not pulled, a timeout, an unexpected body. A summary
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

  const prompt = `Summarize the following wiki article in 1-2 concise sentences. Focus on the main idea and the most important details a reader should remember. Do not add opinions or unrelated information. Your goal is inform users of what the gist of a wiki article is so they can decide if they want to read more or not.\n\n<title>\n${title}</title>\n\n<wiki_content>\n${article}</wiki_content>`;

  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: SUMMARY_MODEL,
        messages: [{ role: "user", content: prompt }],
        stream: false, // important, otherwise response is streaming NDJSON
      }),
      signal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
    });

    const data = await response.json().catch(() => null);

    // Ollama reports a missing model as {"error": "..."} with no `message`,
    // which is what once made this throw and lose the draft.
    const content = data?.message?.content;
    if (typeof content !== "string") {
      console.warn(
        "⚠️ No summary generated, saving without one:",
        data?.error ?? `unexpected response (HTTP ${response.status})`,
      );
      return null;
    }

    return content.trim();
  } catch (err) {
    console.warn(
      "⚠️ Could not reach the summary model, saving without one",
      err,
    );
    return null;
  }
}

export default summarizeArticle;
