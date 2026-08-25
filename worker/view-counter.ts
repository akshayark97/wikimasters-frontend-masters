import type { Env } from "./env";

/**
 * The view counter for one article.
 *
 * The reason a durable object suits this: it is single-threaded, so
 * read-modify-write of the count cannot race however many people open the
 * article at once, and there is no compare-and-set dance to get that.
 */

const KEY = "views";

export class ViewCounter implements DurableObject {
  constructor(
    private state: DurableObjectState,
    _env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const current = (await this.state.storage.get<number>(KEY)) ?? 0;

    if (request.method === "GET") {
      return Response.json({ views: current });
    }

    /**
     * Seed a count carried over from somewhere else, taking the higher of what
     * is here and what is offered rather than overwriting: a backfill is the
     * kind of thing that gets run twice, and merging upwards makes the second
     * run a no-op instead of discarding views counted in between.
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
      await this.state.storage.put(KEY, merged);
      return Response.json({ views: merged });
    }

    /** Only reason this exists: seeding merges upwards, so there is otherwise
     * no way to correct a counter holding a number it shouldn't. */
    if (request.method === "DELETE") {
      await this.state.storage.delete(KEY);
      return Response.json({ views: 0 });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    const next = current + 1;
    await this.state.storage.put(KEY, next);
    return Response.json({ views: next });
  }
}
