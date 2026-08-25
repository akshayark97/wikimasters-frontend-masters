import { COLLAB_HOST, COLLAB_SECRET, collabOrigin } from "./config";
import { roomName } from "./token";

/**
 * Server-side control over an article's live editing session.
 *
 * The document itself lives in the Durable Object, not here — this app only
 * needs to reach in when the article changes underneath it.
 */

/**
 * Drop the room's stored document, so the next editor re-seeds from the saved
 * article.
 *
 * Needed whenever the article row changes from outside the room — a revert is
 * the only such path today. Without this the room would keep serving the text
 * the revert just undid, and the next save would write it straight back.
 *
 * Anyone with the editor already open keeps their own copy and will sync it
 * back into the fresh room; the revert is still recorded in history either way.
 */
export async function clearRoom(articleId: number): Promise<void> {
  if (!COLLAB_SECRET || !COLLAB_HOST) return;

  const response = await fetch(
    `${collabOrigin()}/collab/${roomName(articleId)}`,
    {
      method: "DELETE",
      headers: { "x-collab-secret": COLLAB_SECRET },
    },
  );

  if (!response.ok) {
    throw new Error(`Worker refused to clear the room: ${response.status}`);
  }
}
