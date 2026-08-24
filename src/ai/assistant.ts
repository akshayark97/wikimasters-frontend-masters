import { ASSISTANT_MODEL, OLLAMA_URL } from "@/ai/ollama";
import { extractHeadings } from "@/lib/toc";

/**
 * Writing assistant, running on the same local Ollama as summaries and
 * embeddings (see src/ai/ollama.ts). No API key, no per-token cost, and
 * nothing leaves the machine.
 *
 * Two jobs, deliberately shaped differently:
 *
 * - `grammar` rewrites the article and hands back the whole corrected text.
 *   The editor shows a diff before anything is applied, because a small local
 *   model asked to "fix grammar" will occasionally rewrite more than it was
 *   asked to, and the author should see that before accepting it.
 * - `improve` returns advice only. Nothing is applied automatically, so the
 *   model is never in a position to quietly change someone's words.
 *
 * Failures return null rather than throwing, matching summarizeArticle: the
 * assistant is an extra, and Ollama being absent must never break the editor.
 */

export type AssistantMode = "grammar" | "improve";

export type Suggestion = { title: string; detail: string };

export type AssistantResult =
  | { mode: "grammar"; corrected: string }
  | { mode: "improve"; suggestions: Suggestion[] };

/** Rewriting is slower than summarising; a local model needs the room. */
const ASSISTANT_TIMEOUT_MS = 120_000;

/** Keeps the prompt inside a small model's context and the wait tolerable. */
export const MAX_ASSISTANT_INPUT = 8000;

/** More than this reads as a wall of advice rather than a review. */
const MAX_SUGGESTIONS = 6;

function isTestEnv() {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.VITEST ||
    process.env.PLAYWRIGHT
  );
}

/**
 * Strip a fence the model wrapped the whole answer in. Asked for raw markdown,
 * models routinely return it inside ```markdown … ``` anyway; applying that
 * verbatim would bury the article in a code block.
 */
export function unwrapFencedBlock(text: string): string {
  const match = text
    .trim()
    .match(/^(?:`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n?(?:`{3,}|~{3,})$/);
  return match ? match[1] : text.trim();
}

/** How much of the original wording a genuine correction still contains. */
function retainedWordRatio(original: string, corrected: string): number {
  const words = original.toLowerCase().match(/[a-z0-9']+/g) ?? [];
  if (words.length === 0) return 1;

  const present = new Set(corrected.toLowerCase().match(/[a-z0-9']+/g) ?? []);
  const kept = words.filter((word) => present.has(word)).length;
  return kept / words.length;
}

/**
 * Turn a grammar response into text safe to offer, or null.
 *
 * A model told to correct an article will sometimes answer *about* it instead
 * ("Sure! I fixed two typos for you."), or drop the markdown, or truncate a
 * long one. Applying any of those would destroy the article, so three cheap
 * properties of a real correction are checked first:
 *
 * - it is roughly the same length;
 * - it still contains most of the original's words, which is what separates a
 *   correction from a reply about a correction;
 * - it still has the headings the original had, which catches an answer that
 *   kept the prose but threw the structure away.
 *
 * Any of them failing means the author is shown nothing rather than a diff
 * that would eat their work.
 */
export function parseGrammarResponse(
  raw: string,
  original: string,
): string | null {
  const corrected = unwrapFencedBlock(raw);
  if (!corrected) return null;

  const ratio = corrected.length / Math.max(original.length, 1);
  if (ratio < 0.5 || ratio > 2) {
    console.warn(
      `⚠️ Ignoring a grammar rewrite that changed length by ${ratio.toFixed(2)}x — the model probably answered rather than edited`,
    );
    return null;
  }

  const retained = retainedWordRatio(original, corrected);
  if (retained < 0.6) {
    console.warn(
      `⚠️ Ignoring a grammar rewrite that kept only ${Math.round(retained * 100)}% of the original wording — that isn't a correction`,
    );
    return null;
  }

  const before = extractHeadings(original).length;
  if (before > 0 && extractHeadings(corrected).length !== before) {
    console.warn(
      "⚠️ Ignoring a grammar rewrite that changed the article's headings",
    );
    return null;
  }

  return corrected;
}

/** Read suggestions out of whatever JSON shape the model settled on. */
export function parseSuggestions(raw: string): Suggestion[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unwrapFencedBlock(raw));
  } catch {
    console.warn("⚠️ Assistant returned something that wasn't JSON");
    return [];
  }

  // Asked for {"suggestions": [...]}, models also return a bare array.
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { suggestions?: unknown })?.suggestions)
      ? (parsed as { suggestions: unknown[] }).suggestions
      : [];

  const suggestions: Suggestion[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const { title, detail } = entry as Record<string, unknown>;
    if (typeof title !== "string" || !title.trim()) continue;
    suggestions.push({
      title: title.trim(),
      detail: typeof detail === "string" ? detail.trim() : "",
    });
    if (suggestions.length === MAX_SUGGESTIONS) break;
  }

  return suggestions;
}

const GRAMMAR_PROMPT = `You are copy-editing a wiki article. Correct spelling, grammar, and punctuation.

Rules:
- Preserve the author's voice, meaning, and level of detail. Do not rewrite for style.
- Preserve the markdown exactly: headings, lists, tables, links, and code blocks stay as they are.
- Never change text inside code blocks.
- Output only the corrected article. No preamble, no explanation, no code fence around it.`;

const IMPROVE_PROMPT = `You are reviewing a wiki article and suggesting improvements.

Give up to ${MAX_SUGGESTIONS} specific, actionable suggestions about structure, clarity, completeness, or missing context. Skip pure spelling and grammar — a separate tool handles those. Do not rewrite the article.

Respond with JSON only, in exactly this shape:
{"suggestions": [{"title": "Short imperative summary", "detail": "One or two sentences on what to change and why."}]}`;

async function askOllama(
  prompt: string,
  json: boolean,
): Promise<string | null> {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: ASSISTANT_MODEL,
        messages: [{ role: "user", content: prompt }],
        stream: false,
        ...(json ? { format: "json" } : {}),
      }),
      signal: AbortSignal.timeout(ASSISTANT_TIMEOUT_MS),
    });

    const data = await response.json().catch(() => null);

    // Ollama reports a missing model as {"error": "..."} with no `message`.
    const content = data?.message?.content;
    if (typeof content !== "string") {
      console.warn(
        "⚠️ Assistant unavailable:",
        data?.error ?? `unexpected response (HTTP ${response.status})`,
      );
      return null;
    }

    return content;
  } catch (err) {
    console.warn("⚠️ Could not reach the local assistant model", err);
    return null;
  }
}

/** Run one assistant pass over an article. Null means it couldn't be done. */
export async function runAssistant(
  mode: AssistantMode,
  title: string,
  content: string,
): Promise<AssistantResult | null> {
  const article = content.slice(0, MAX_ASSISTANT_INPUT);
  if (!article.trim()) return null;

  if (isTestEnv()) {
    // Deterministic stand-ins so the end-to-end tests exercise the wiring
    // without depending on a model being pulled on the machine running them.
    return mode === "grammar"
      ? { mode, corrected: article.replace(/\bteh\b/g, "the") }
      : {
          mode,
          suggestions: [
            {
              title: "Add an introduction",
              detail: "Open with a sentence saying what the article covers.",
            },
          ],
        };
  }

  const instructions = mode === "grammar" ? GRAMMAR_PROMPT : IMPROVE_PROMPT;
  const prompt = `${instructions}\n\n<title>\n${title}\n</title>\n\n<article>\n${article}\n</article>`;

  const raw = await askOllama(prompt, mode === "improve");
  if (raw === null) return null;

  if (mode === "grammar") {
    const corrected = parseGrammarResponse(raw, article);
    return corrected === null ? null : { mode, corrected };
  }

  const suggestions = parseSuggestions(raw);
  return suggestions.length === 0 ? null : { mode, suggestions };
}
