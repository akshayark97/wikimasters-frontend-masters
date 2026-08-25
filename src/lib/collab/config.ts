/**
 * Where the collaboration party lives, and the secret shared with it.
 *
 * Both sides of the app need these: the browser to open a socket, the server
 * to sign tickets and to clear a room after a revert. Collaboration is optional
 * — with no host configured the editor simply stays local, exactly as the
 * new-article page already does — so nothing here throws when it is unset.
 */

/**
 * Public because the browser has to dial it. `partykit dev` serves on 1999,
 * which is the default in development so a local checkout needs no env at all.
 *
 * That default deliberately does not apply to a production build: this value is
 * baked into the browser bundle, and a deployed page falling back to localhost
 * would send every visitor's browser at a party on *their own* machine. With no
 * host configured, collaboration is simply off — which is a state every caller
 * already handles, because the new-article page is always in it.
 */
export const PARTYKIT_HOST =
  process.env.NEXT_PUBLIC_PARTYKIT_HOST ??
  (process.env.NODE_ENV === "production" ? "" : "127.0.0.1:1999");

/** Server-only. Shared with the party, which verifies what this app signs. */
export const COLLAB_SECRET = process.env.COLLAB_SECRET ?? "";

/** The party's own origin, for server-to-party calls (clearing a room). */
export function partyOrigin(): string {
  const host = PARTYKIT_HOST;
  const protocol =
    host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https";
  return `${protocol}://${host}`;
}
