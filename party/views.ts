import type * as Party from "partykit/server";

/**
 * The view counter for one article.
 *
 * A room per article, holding a single number in its own storage. This is the
 * one thing a durable object is unambiguously better at than a cache: the
 * object is single-threaded, so read-modify-write of the count cannot race
 * however many people open the article at once, and there is no compare-and-set
 * dance to get that.
 *
 * Reached over HTTP by the app, never by a browser — the count is incremented
 * by a server action, and the shared secret is what says so.
 */

const KEY = "views";

export default class ViewsServer implements Party.Server {
  constructor(readonly room: Party.Room) {}

  async onRequest(request: Party.Request) {
    const secret = this.room.env.COLLAB_SECRET as string | undefined;
    if (!secret || request.headers.get("x-collab-secret") !== secret) {
      return new Response("Unauthorized", { status: 401 });
    }

    const current = (await this.room.storage.get<number>(KEY)) ?? 0;

    if (request.method === "GET") {
      return Response.json({ views: current });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    const next = current + 1;
    await this.room.storage.put(KEY, next);
    return Response.json({ views: next });
  }
}

ViewsServer satisfies Party.Worker;
