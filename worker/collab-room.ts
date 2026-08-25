import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { CONTENT_FIELD, TITLE_FIELD } from "../src/lib/collab/fields";
import { articleIdFromRoom } from "../src/lib/collab/token";
import type { Env } from "./env";

/**
 * The shared editing session for one article, as a Durable Object.
 *
 * One object per article, one Yjs document per object, one WebSocket per
 * editor. The object is single-threaded, which is what makes this safe: the
 * document is ordinary in-memory state, and there is no lock to take.
 *
 * This speaks the y-websocket protocol, which y-partykit used to implement on
 * our behalf. It is two message types over a binary socket:
 *
 *   sync      — the Yjs sync protocol proper (state vectors and updates)
 *   awareness — cursors and similar, which this app does not use but clients
 *               send anyway, so it is relayed rather than dropped
 */

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

/** Where the merged document is kept between sessions. */
const DOC_KEY = "doc";

/**
 * A Durable Object storage value tops out at 128 KiB. The article row in
 * Postgres is the durable copy, so a document too big to snapshot keeps
 * working and simply re-seeds from the database next time.
 */
const MAX_SNAPSHOT_BYTES = 120_000;

/**
 * The bytes of one WebSocket frame.
 *
 * Worth being explicit rather than assuming: `new Uint8Array(x)` silently
 * yields an empty array for anything it doesn't recognise as a buffer, which
 * turns a protocol message into a decode error several layers away. Text
 * frames are not part of this protocol and are ignored.
 */
function toBytes(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (typeof data !== "string") {
    console.warn(
      `⚠️ Unexpected frame type: ${(data as object)?.constructor?.name}`,
    );
  }
  return null;
}

export class CollabRoom implements DurableObject {
  private doc = new Y.Doc();
  private sockets = new Set<WebSocket>();
  private loaded = false;
  private room = "";

  constructor(
    private state: DurableObjectState,
    private env: Env,
  ) {
    // Every edit is broadcast to the other editors and snapshotted. Encoding
    // the whole document each time is fine at article scale and keeps the
    // stored value a single self-contained update.
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.broadcast(
        encoding.toUint8Array(encoder),
        origin as WebSocket | null,
      );
      void this.persist();
    });
  }

  /**
   * Fill the document the first time anyone asks for it.
   *
   * Seeding happens here, on the server, for the same reason it did before:
   * two tabs arriving together must not each insert the article text into
   * their own copy, because Yjs would faithfully merge both and the article
   * would appear twice. One object, one load, no race to lose.
   */
  private async load(room: string) {
    if (this.loaded) return;
    this.loaded = true;
    this.room = room;

    const stored = await this.state.storage.get<ArrayBuffer | Uint8Array>(
      DOC_KEY,
    );
    if (stored) {
      Y.applyUpdate(this.doc, new Uint8Array(stored as ArrayBuffer));
      return;
    }

    const article = await this.fetchArticle(room);
    this.doc.getText(TITLE_FIELD).insert(0, article?.title ?? "");
    this.doc.getText(CONTENT_FIELD).insert(0, article?.content ?? "");
  }

  private async fetchArticle(
    room: string,
  ): Promise<{ title: string; content: string } | null> {
    const articleId = articleIdFromRoom(room);
    if (articleId === null) return null;
    if (!this.env.APP_URL || !this.env.COLLAB_SECRET) {
      console.warn("⚠️ APP_URL or COLLAB_SECRET missing; starting room empty");
      return null;
    }

    try {
      const response = await fetch(
        `${this.env.APP_URL}/api/collab/seed/${articleId}`,
        { headers: { "x-collab-secret": this.env.COLLAB_SECRET } },
      );
      if (!response.ok) return null;
      return (await response.json()) as { title: string; content: string };
    } catch (err) {
      console.warn(`⚠️ Could not seed room ${room}`, err);
      return null;
    }
  }

  private async persist() {
    const snapshot = Y.encodeStateAsUpdate(this.doc);
    if (snapshot.byteLength > MAX_SNAPSHOT_BYTES) {
      console.warn(
        `⚠️ ${this.room} too large to snapshot; leaving it to the DB`,
      );
      return;
    }
    await this.state.storage.put(DOC_KEY, snapshot);
  }

  private broadcast(message: Uint8Array, except: WebSocket | null) {
    for (const socket of this.sockets) {
      if (socket === except) continue;
      // A closing socket is still in the set, and writing to it fails
      // asynchronously — out of reach of the catch below. It is going away
      // anyway, so skipping it loses nothing and keeps the log clean.
      if (socket.readyState !== WebSocket.OPEN) continue;
      try {
        socket.send(message);
      } catch {
        this.sockets.delete(socket);
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const room = url.searchParams.get("room") ?? "";

    /**
     * Drop the stored document, so the next editor re-seeds from the saved
     * article. Used after a revert, which changes the row from outside the
     * room — without it the room would keep serving the text the revert undid.
     */
    if (request.method === "DELETE") {
      await this.state.storage.deleteAll();
      this.doc.destroy();
      this.doc = new Y.Doc();
      this.loaded = false;
      return new Response(null, { status: 204 });
    }

    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected websocket", { status: 426 });
    }

    await this.load(room);

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    // Without this the runtime delivers binary frames as Blobs, and the Yjs
    // sync messages arrive as something the decoder reads as empty.
    server.binaryType = "arraybuffer";
    this.sockets.add(server);

    // Open the conversation the way y-websocket expects: tell the client what
    // we have, and let it reply with whatever we are missing.
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    server.send(encoding.toUint8Array(encoder));

    server.addEventListener("message", (event: MessageEvent) => {
      const bytes = toBytes(event.data);
      if (bytes) this.onMessage(server, bytes);
    });

    const drop = () => {
      this.sockets.delete(server);
    };
    server.addEventListener("close", drop);
    server.addEventListener("error", drop);

    return new Response(null, { status: 101, webSocket: client });
  }

  private onMessage(socket: WebSocket, data: Uint8Array) {
    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);

      if (type === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        // Passing the socket as the transaction origin is what stops the
        // update handler echoing this client's own edit back to it.
        syncProtocol.readSyncMessage(decoder, encoder, this.doc, socket);
        if (encoding.length(encoder) > 1) {
          socket.send(encoding.toUint8Array(encoder));
        }
        return;
      }

      if (type === MESSAGE_AWARENESS) {
        // Not used by this app, but relayed so clients that send it are not
        // left talking to a wall.
        this.broadcast(data, socket);
      }
    } catch (err) {
      console.warn(`⚠️ Malformed collab message (${data.byteLength}B)`, err);
    }
  }
}
