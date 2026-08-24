import * as Y from "yjs";
import redis from "@/cache";
import { getArticleById } from "@/lib/data/articles";
import { fromBase64, toBase64 } from "./encoding";
import { CONTENT_FIELD, TITLE_FIELD } from "./fields";

/**
 * The shared editing session for one article.
 *
 * The whole merged document lives under a single Redis key. Each client's poll
 * is one round of the Yjs sync protocol: it tells the server what it already
 * has (a state vector), the server merges in whatever the client brought and
 * replies with only the parts the client is missing.
 *
 * Two properties make this safe over plain HTTP polling:
 *
 * - Yjs merges are commutative and idempotent, so it does not matter what
 *   order updates arrive in or how often the same one is replayed.
 * - Every client re-derives what to send from the state vector the server last
 *   advertised, so a write lost to a read-modify-write race comes back rather
 *   than vanishing. Recovery takes two ticks, not one: immediately after the
 *   clobber the client still holds an acknowledgement claiming the edit was
 *   received, and only the *reply* to its next request reveals that the room
 *   has gone backwards. Meanwhile the edit is safe in the author's own
 *   document, which is the copy that matters.
 */

/**
 * An idle room is dropped after an hour. The article row in Postgres is the
 * durable copy; the room is only the live session on top of it.
 */
const ROOM_TTL_SECONDS = 3600;

const key = (articleId: number) => `collab:${articleId}`;

/** Stored as an object so Upstash's JSON round-trip can't reinterpret it. */
type StoredRoom = { doc: string };

export type SyncResult = {
  /** Base64 Yjs update carrying everything the client did not have. */
  update: string;
  /** Base64 state vector describing the room after the merge. */
  sv: string;
  /**
   * True when this request created the room from the saved article. The client
   * uses it to decide whether keystrokes typed before the first sync can be
   * replayed on top: safe against a room seeded from the same text, never safe
   * against a room someone else has already edited.
   */
  seeded: boolean;
};

/**
 * Merge a client's update into the room and return what it is missing.
 * `clientUpdate` and `clientSv` are base64; both are optional on a first call,
 * when the client has nothing yet and wants the whole document.
 */
export async function syncRoom(
  articleId: number,
  clientUpdate?: string,
  clientSv?: string,
): Promise<SyncResult> {
  const doc = new Y.Doc();
  const stored = await redis.get<StoredRoom>(key(articleId));

  let seeded = false;
  if (stored?.doc) {
    Y.applyUpdate(doc, fromBase64(stored.doc));
  } else {
    Y.applyUpdate(doc, fromBase64(await seedRoom(articleId)));
    seeded = true;
  }

  if (clientUpdate) {
    Y.applyUpdate(doc, fromBase64(clientUpdate));
  }

  await redis.set(
    key(articleId),
    { doc: toBase64(Y.encodeStateAsUpdate(doc)) } satisfies StoredRoom,
    { ex: ROOM_TTL_SECONDS },
  );

  return {
    update: toBase64(
      Y.encodeStateAsUpdate(doc, clientSv ? fromBase64(clientSv) : undefined),
    ),
    sv: toBase64(Y.encodeStateVector(doc)),
    seeded,
  };
}

/**
 * Drop the live session, so the next editor re-seeds from the saved article.
 *
 * Needed whenever the article row changes from outside the room — a revert is
 * the only such path today. Without this the room would keep serving the text
 * the revert just undid, and the next save would write it straight back.
 *
 * Anyone with the editor already open keeps their own copy and will re-seed a
 * room from it; the revert is still recorded in history either way.
 */
export async function clearRoom(articleId: number): Promise<void> {
  await redis.del(key(articleId));
}

/**
 * Build the room's opening state from the saved article.
 *
 * The seed has to be written once and shared, never built independently per
 * client: two clients each inserting the same article text into their own
 * document would merge into that text *twice*. `SET NX` picks a single winner
 * and everyone else adopts what the winner wrote.
 */
async function seedRoom(articleId: number): Promise<string> {
  const article = await getArticleById(articleId);

  const doc = new Y.Doc();
  doc.getText(TITLE_FIELD).insert(0, article?.title ?? "");
  doc.getText(CONTENT_FIELD).insert(0, article?.content ?? "");
  const encoded = toBase64(Y.encodeStateAsUpdate(doc));

  const won = await redis.set(
    key(articleId),
    { doc: encoded } satisfies StoredRoom,
    { nx: true, ex: ROOM_TTL_SECONDS },
  );
  if (won) return encoded;

  const existing = await redis.get<StoredRoom>(key(articleId));
  return existing?.doc ?? encoded;
}
