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

    /**
     * Seed a count carried over from somewhere else.
     *
     * Takes the higher of what is here and what is offered, rather than
     * overwriting: a backfill is the kind of thing that gets run twice, and
     * this way the second run is a no-op instead of throwing away the views
     * counted between them.
     */
    if (request.method === "PUT") {
      let body: { views?: unknown };
      try {
        body = (await request.json()) as { views?: unknown };
      } catch {
        return new Response("Bad body", { status: 400 });
      }

      const seed = Number(body.views);
      if (!Number.isInteger(seed) || seed < 0) {
        return new Response("Bad view count", { status: 400 });
      }

      const merged = Math.max(current, seed);
      await this.room.storage.put(KEY, merged);
      return Response.json({ views: merged });
    }

    /**
     * Reset the count to zero.
     *
     * Only reason this exists: a seeded count is merged upwards, so there is
     * otherwise no way to correct a room that holds a number it shouldn't.
     */
    if (request.method === "DELETE") {
      await this.room.storage.delete(KEY);
      return Response.json({ views: 0 });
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
