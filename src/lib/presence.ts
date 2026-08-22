import redis from "@/cache";

/**
 * Who is currently looking at, or editing, an article.
 *
 * One Redis hash per article, field = user id, so a user has exactly one entry
 * however many tabs they open and switching view→edit just overwrites it.
 * Entries carry a timestamp and are filtered on read; the key itself expires,
 * so an article nobody visits leaves nothing behind.
 */

export type PresenceMode = "viewing" | "editing";

export type Presence = {
  userId: string;
  name: string;
  mode: PresenceMode;
};

type Entry = { name: string; mode: PresenceMode; ts: number };

/** Drop anyone who hasn't checked in within this window. */
const STALE_AFTER_MS = 20_000;

/** Safety net so an abandoned key can't linger. */
const KEY_TTL_SECONDS = 120;

const key = (articleId: number) => `presence:${articleId}`;

/**
 * Record that this user is still here, and return everyone else who is.
 * Presence is decoration — if Redis is unreachable, callers get an empty list
 * rather than an error.
 */
export async function heartbeat(
  articleId: number,
  user: { id: string; name: string },
  mode: PresenceMode,
): Promise<Presence[]> {
  try {
    const entry: Entry = { name: user.name, mode, ts: Date.now() };
    await redis.hset(key(articleId), { [user.id]: JSON.stringify(entry) });
    await redis.expire(key(articleId), KEY_TTL_SECONDS);
    return await readPresence(articleId, user.id);
  } catch (err) {
    console.warn("⚠️ Presence unavailable", err);
    return [];
  }
}

/** Everyone currently present, excluding `exceptUserId` (usually yourself). */
export async function readPresence(
  articleId: number,
  exceptUserId?: string,
): Promise<Presence[]> {
  try {
    const raw = await redis.hgetall<Record<string, unknown>>(key(articleId));
    if (!raw) return [];

    const cutoff = Date.now() - STALE_AFTER_MS;
    const present: Presence[] = [];
    const stale: string[] = [];

    for (const [userId, value] of Object.entries(raw)) {
      // Upstash parses JSON values automatically; tolerate either form.
      const entry: Entry | null =
        typeof value === "string" ? safeParse(value) : (value as Entry);
      if (!entry?.ts) continue;

      if (entry.ts < cutoff) {
        stale.push(userId);
        continue;
      }
      if (userId === exceptUserId) continue;

      present.push({ userId, name: entry.name, mode: entry.mode });
    }

    if (stale.length > 0) {
      await redis.hdel(key(articleId), ...stale);
    }

    // Editors first, then alphabetically, so the list is stable between polls.
    return present.sort(
      (a, b) =>
        Number(b.mode === "editing") - Number(a.mode === "editing") ||
        a.name.localeCompare(b.name),
    );
  } catch (err) {
    console.warn("⚠️ Presence unavailable", err);
    return [];
  }
}

function safeParse(value: string): Entry | null {
  try {
    return JSON.parse(value) as Entry;
  } catch {
    return null;
  }
}
