import type * as Party from "partykit/server";
import { onConnect } from "y-partykit";
import * as Y from "yjs";
import { CONTENT_FIELD, TITLE_FIELD } from "../src/lib/collab/fields";
import { articleIdFromRoom, verifyCollabToken } from "../src/lib/collab/token";

/**
 * The shared editing session for one article, as a PartyKit room.
 *
 * One room per article, one Yjs document per room, and a real WebSocket per
 * editor. y-partykit runs the Yjs sync protocol over that socket, so the
 * server here is mostly about the two things it can't know on its own: who is
 * allowed in, and what the document should say before anyone has typed.
 */

/** Read once per room, not per client — see `load`. */
async function loadArticle(
  room: Party.Room,
): Promise<{ title: string; content: string } | null> {
  const articleId = articleIdFromRoom(room.id);
  if (articleId === null) return null;

  const appUrl = room.env.APP_URL as string | undefined;
  const secret = room.env.COLLAB_SECRET as string | undefined;
  if (!appUrl || !secret) {
    console.warn("⚠️ APP_URL or COLLAB_SECRET missing; starting room empty");
    return null;
  }

  const response = await fetch(`${appUrl}/api/collab/seed/${articleId}`, {
    headers: { "x-collab-secret": secret },
  });
  if (!response.ok) return null;

  return (await response.json()) as { title: string; content: string };
}

export default class CollabServer implements Party.Server {
  constructor(readonly room: Party.Room) {}

  /**
   * Runs at the edge, before the socket is accepted.
   *
   * The token is signed by the app, which is the only side that can see the
   * session cookie and ask Postgres whether this user may edit this article.
   * Checking the claim's article against the room it is being used on matters
   * as much as the signature: a valid token for one article is not permission
   * to open another article's document.
   */
  static async onBeforeConnect(request: Party.Request, lobby: Party.Lobby) {
    const secret = lobby.env.COLLAB_SECRET as string | undefined;
    if (!secret) {
      return new Response("Collaboration is not configured", { status: 503 });
    }

    const token = new URL(request.url).searchParams.get("token");
    const claims = await verifyCollabToken(token, secret);
    if (!claims) {
      return new Response("Unauthorized", { status: 401 });
    }

    if (claims.articleId !== articleIdFromRoom(lobby.id)) {
      return new Response("Forbidden", { status: 403 });
    }

    return request;
  }

  async onConnect(connection: Party.Connection) {
    await onConnect(connection, this.room, {
      // Snapshot the merged document into the room's own storage, so a room
      // that goes idle and is evicted comes back as it was rather than
      // re-reading a saved article that may be several edits behind.
      persist: { mode: "snapshot" },

      /**
       * Called once, when the room has no document yet.
       *
       * Seeding server-side is what keeps the article text in the document
       * exactly once. Letting the first client seed would mean two tabs
       * arriving together each inserting the same text into their own copy,
       * and Yjs would faithfully merge both — the article, twice.
       */
      load: async () => {
        const article = await loadArticle(this.room);
        const doc = new Y.Doc();
        doc.getText(TITLE_FIELD).insert(0, article?.title ?? "");
        doc.getText(CONTENT_FIELD).insert(0, article?.content ?? "");
        return doc;
      },
    });
  }

  /**
   * Drop the room's stored document.
   *
   * Used when the article row changes from outside the room — a revert is the
   * only such path today. Without it the room would keep serving the text the
   * revert undid, and the next save would write it straight back.
   */
  async onRequest(request: Party.Request) {
    if (request.method !== "DELETE") {
      return new Response("Method not allowed", { status: 405 });
    }

    const secret = this.room.env.COLLAB_SECRET as string | undefined;
    if (!secret || request.headers.get("x-collab-secret") !== secret) {
      return new Response("Unauthorized", { status: 401 });
    }

    await this.room.storage.deleteAll();
    return new Response(null, { status: 204 });
  }
}

CollabServer satisfies Party.Worker;
