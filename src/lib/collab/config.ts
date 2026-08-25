/**
 * Where the collaboration worker lives, and the secret shared with it.
 *
 * Both sides of the app need these: the browser to open a socket, the server
 * to sign tickets, clear a room after a revert, and count views. Collaboration
 * is optional — with no host configured the editor simply stays local, exactly
 * as the new-article page already does — so nothing here throws when unset.
 */

/**
 * Public because the browser has to dial it. `wrangler dev` serves on 8787,
 * which is the default in development so a local checkout needs no env at all.
 *
 * That default deliberately does not apply to a production build: this value is
 * baked into the browser bundle, and a deployed page falling back to localhost
 * would send every visitor's browser at a worker on *their own* machine. With no
 * host configured, collaboration is simply off — which is a state every caller
 * already handles, because the new-article page is always in it.
 */
export const COLLAB_HOST =
  process.env.NEXT_PUBLIC_COLLAB_HOST ??
  (process.env.NODE_ENV === "production" ? "" : "127.0.0.1:8787");

/** Server-only. Shared with the worker, which verifies what this app signs. */
export const COLLAB_SECRET = process.env.COLLAB_SECRET ?? "";

const isLocal = () =>
  COLLAB_HOST.startsWith("localhost") || COLLAB_HOST.startsWith("127.0.0.1");

/** The worker's origin, for server-to-worker calls (counters, clearing a room). */
export function collabOrigin(): string {
  return `${isLocal() ? "http" : "https"}://${COLLAB_HOST}`;
}

/** The same worker, for the browser's sockets. */
export function collabSocketOrigin(): string {
  return `${isLocal() ? "ws" : "wss"}://${COLLAB_HOST}`;
}
