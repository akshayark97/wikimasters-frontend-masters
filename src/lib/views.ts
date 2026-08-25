import "server-only";
import { COLLAB_SECRET, PARTYKIT_HOST, partyOrigin } from "@/lib/collab/config";
import { roomName } from "@/lib/collab/token";

/**
 * View counts, held one per article in the `views` party.
 *
 * Server-only: the shared secret authorizes the call, so this must never reach
 * a browser bundle. The article page reads the count through a server action.
 *
 * A view count is decoration on an article, not part of it, so every failure
 * here returns null and the page renders without a number rather than failing.
 */

function viewsUrl(articleId: number): string {
  return `${partyOrigin()}/parties/views/${roomName(articleId)}`;
}

/** Count this view, and return the new total. Null if the party is unreachable. */
export async function incrementViews(
  articleId: number,
): Promise<number | null> {
  if (!COLLAB_SECRET || !PARTYKIT_HOST) return null;

  try {
    const response = await fetch(viewsUrl(articleId), {
      method: "POST",
      headers: { "x-collab-secret": COLLAB_SECRET },
      cache: "no-store",
    });
    if (!response.ok) return null;

    const { views } = (await response.json()) as { views?: number };
    return typeof views === "number" ? views : null;
  } catch (err) {
    console.warn(`⚠️ View count unavailable for ${articleId}`, err);
    return null;
  }
}
