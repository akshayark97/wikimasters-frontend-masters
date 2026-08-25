/**
 * Short-lived tokens that let a browser join an article's PartyKit room.
 *
 * The party is a separate origin, so the Next.js session cookie never reaches
 * it and it cannot ask Postgres who anyone is. Instead the app — which can do
 * both — signs a claim, and the party verifies the signature. The room carries
 * unsaved article text, so an unauthenticated socket would be a way to read
 * and rewrite work in progress.
 *
 * Only Web Crypto and base64 are used here: this module runs both in Node,
 * inside the route that issues tokens, and in the Cloudflare Worker that is
 * the party. Nothing from `node:*` would survive the second.
 */

export type CollabClaims = {
  articleId: number;
  userId: string;
  /**
   * Display name, for presence. Signed rather than sent by the client: the
   * name is shown to everyone else on the article, and a client that chose its
   * own would be a way to appear as somebody else.
   */
  name?: string;
  /** Unix seconds. Kept short — a token is only needed to open a socket. */
  exp: number;
};

/** Long enough to survive a slow page load, short enough to be uninteresting. */
export const TOKEN_TTL_SECONDS = 120;

const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload),
  );
  return base64UrlEncode(new Uint8Array(signature));
}

/** Length-independent compare, so a wrong signature leaks nothing by timing. */
function equals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signCollabToken(
  claims: Omit<CollabClaims, "exp">,
  secret: string,
  ttlSeconds = TOKEN_TTL_SECONDS,
): Promise<string> {
  const payload: CollabClaims = {
    ...claims,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  return `${encoded}.${await sign(encoded, secret)}`;
}

/**
 * Claims from a token, or null if it is malformed, unsigned by us, or expired.
 * Never throws: every caller is a request handler deciding whether to let a
 * socket in, and an exception there would read as a server fault rather than a
 * refusal.
 */
export async function verifyCollabToken(
  token: string | null | undefined,
  secret: string,
): Promise<CollabClaims | null> {
  if (!token) return null;

  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;

  try {
    if (!equals(signature, await sign(encoded, secret))) return null;

    const claims = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(encoded)),
    ) as CollabClaims;

    if (typeof claims.articleId !== "number" || !claims.userId) return null;
    if (typeof claims.exp !== "number") return null;
    if (claims.exp < Math.floor(Date.now() / 1000)) return null;

    return claims;
  } catch {
    return null;
  }
}

/** The room name an article's document lives in. */
export function roomName(articleId: number): string {
  return `article-${articleId}`;
}

/** Inverse of roomName; null when the id isn't one we would have issued. */
export function articleIdFromRoom(room: string): number | null {
  const match = /^article-(\d+)$/.exec(room);
  if (!match) return null;
  return Number(match[1]);
}
