import { articleIdFromRoom, verifyCollabToken } from "../src/lib/collab/token";
import { CollabRoom } from "./collab-room";
import type { Env } from "./env";
import { PresenceRoom } from "./presence-room";
import { ViewCounter } from "./view-counter";

/**
 * Front door for collaboration: live co-editing, presence, and view counts.
 *
 * Routes:
 *   GET (upgrade) /collab/<room>?token=…          co-editing socket
 *   DELETE        /collab/<room>                  drop the room (after a revert)
 *   GET (upgrade) /presence/<room>?token=&mode=   presence socket
 *   GET|POST|PUT|DELETE /views/<room>             the article's view counter
 *
 * All authorization happens here rather than inside the objects, so each
 * object can assume its caller has already been vouched for — the same split
 * the party had between `onBeforeConnect` and the room itself.
 */

export { CollabRoom, PresenceRoom, ViewCounter };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-collab-secret",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

/**
 * A browser presenting a signed ticket.
 *
 * Checking the ticket names the room it is being used on matters as much as
 * the signature: a valid ticket for one article is not permission to open
 * another article's document.
 */
async function ticketFor(request: Request, env: Env, room: string) {
  if (!env.COLLAB_SECRET) return null;

  const token = new URL(request.url).searchParams.get("token");
  const claims = await verifyCollabToken(token, env.COLLAB_SECRET);
  if (!claims) return null;
  if (claims.articleId !== articleIdFromRoom(room)) return null;

  return claims;
}

/** A server-to-server call from the app, carrying the shared secret. */
function isTrustedCaller(request: Request, env: Env): boolean {
  return (
    !!env.COLLAB_SECRET &&
    request.headers.get("x-collab-secret") === env.COLLAB_SECRET
  );
}

/** Everything about an article lives under the same object name. */
function objectFor(namespace: DurableObjectNamespace, room: string) {
  return namespace.get(namespace.idFromName(room));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    const [, section, room] = url.pathname.split("/");

    if (!section || !room || articleIdFromRoom(room) === null) {
      return json({ error: "Not found" }, 404);
    }

    if (section === "views") {
      // Counters are incremented by a server action, never by a browser.
      if (!isTrustedCaller(request, env)) {
        return json({ error: "Unauthorized" }, 401);
      }
      return objectFor(env.VIEW_COUNTER, room).fetch(request);
    }

    if (section === "collab") {
      if (request.method === "DELETE") {
        if (!isTrustedCaller(request, env)) {
          return json({ error: "Unauthorized" }, 401);
        }
        return objectFor(env.COLLAB_ROOM, room).fetch(
          new Request(`${url.origin}/?room=${room}`, { method: "DELETE" }),
        );
      }

      if (!(await ticketFor(request, env, room))) {
        return json({ error: "Unauthorized" }, 401);
      }

      return objectFor(env.COLLAB_ROOM, room).fetch(
        new Request(`${url.origin}/?room=${room}`, request),
      );
    }

    if (section === "presence") {
      const claims = await ticketFor(request, env, room);
      if (!claims) {
        return json({ error: "Unauthorized" }, 401);
      }

      // The identity is passed on from the verified ticket, so the object
      // never has to trust anything the client said about who it is.
      const forward = new URL(`${url.origin}/`);
      forward.searchParams.set("userId", claims.userId);
      forward.searchParams.set("name", claims.name ?? "Someone");
      forward.searchParams.set("mode", url.searchParams.get("mode") ?? "");

      return objectFor(env.PRESENCE_ROOM, room).fetch(
        new Request(forward.toString(), request),
      );
    }

    return json({ error: "Not found" }, 404);
  },
};
