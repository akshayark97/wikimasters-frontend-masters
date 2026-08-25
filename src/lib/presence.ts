/**
 * Who is currently looking at, or editing, an article.
 *
 * Everyone on an article page holds a socket to that article's presence room,
 * so arriving and leaving are events rather than something to poll for — a
 * closed socket is the departure. There is no heartbeat and nothing to expire.
 *
 * Pure on purpose: this runs inside the party, a Cloudflare Worker, and is the
 * part worth testing directly.
 */

export type PresenceMode = "viewing" | "editing";

export type Presence = {
  userId: string;
  name: string;
  mode: PresenceMode;
};

/**
 * Collapse the room's connections into the list one person should see.
 *
 * Two rules the UI depends on:
 *
 * - One entry per person, however many tabs they have open. Someone reading in
 *   one tab and editing in another counts as editing, because that is the
 *   thing worth warning the other person about.
 * - You are never in your own list. The bar reads "2 others here", so counting
 *   yourself would make it wrong on every page.
 *
 * Editors first, then alphabetical — a stable order, so the row doesn't
 * reshuffle as people come and go.
 */
export function buildRoster(
  connections: Presence[],
  exceptUserId?: string,
): Presence[] {
  const byUser = new Map<string, Presence>();

  for (const entry of connections) {
    if (entry.userId === exceptUserId) continue;

    const existing = byUser.get(entry.userId);
    if (!existing) {
      byUser.set(entry.userId, entry);
      continue;
    }
    if (entry.mode === "editing") {
      byUser.set(entry.userId, entry);
    }
  }

  return [...byUser.values()].sort(
    (a, b) =>
      Number(b.mode === "editing") - Number(a.mode === "editing") ||
      a.name.localeCompare(b.name),
  );
}

/** Anything that isn't "editing" is someone reading. */
export function parseMode(value: unknown): PresenceMode {
  return value === "editing" ? "editing" : "viewing";
}
