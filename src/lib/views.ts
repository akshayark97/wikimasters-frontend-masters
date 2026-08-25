import "server-only";
import { COLLAB_HOST, COLLAB_SECRET, collabOrigin } from "@/lib/collab/config";
import { roomName } from "@/lib/collab/token";

/**
 * View counts, held one per article in a ViewCounter Durable Object.
 *
 * Server-only: the shared secret authorizes the call, so this must never reach
 * a browser bundle. The article page reads the count through a server action.
 *
 * A view count is decoration on an article, not part of it, so every failure
 * here returns null and the page renders without a number rather than failing.
 */

function viewsUrl(articleId: number): string {
  return `${collabOrigin()}/views/${roomName(articleId)}`;
}

/** Count this view, and return the new total. Null if the worker is unreachable. */
export async function incrementViews(
  articleId: number,
): Promise<number | null> {
  // Say which piece is missing rather than returning a bare null. A silent
  // null here is indistinguishable from "the worker said zero", which makes a
  // misconfigured deployment look like a working one with nothing to count.
  if (!COLLAB_SECRET || !COLLAB_HOST) {
    console.warn(
      `⚠️ View counts disabled: ${!COLLAB_SECRET ? "COLLAB_SECRET" : "NEXT_PUBLIC_COLLAB_HOST"} is not set`,
    );
    return null;
  }

  try {
    const response = await fetch(viewsUrl(articleId), {
      method: "POST",
      headers: { "x-collab-secret": COLLAB_SECRET },
      cache: "no-store",
    });
    if (!response.ok) {
      // The body matters: a refusal from the worker is JSON and says why, while
      // a refusal from Cloudflare's edge in front of it is an HTML error page
      // carrying a code. Those are different problems with different fixes.
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.warn(
        `⚠️ Worker refused the view count for ${articleId}: ${response.status} ${detail}`,
      );
      return null;
    }

    const { views } = (await response.json()) as { views?: number };
    return typeof views === "number" ? views : null;
  } catch (err) {
    console.warn(`⚠️ View count unavailable for ${articleId}`, err);
    return null;
  }
}
