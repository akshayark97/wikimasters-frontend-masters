import type * as Party from "partykit/server";
import { articleIdFromRoom, verifyCollabToken } from "../src/lib/collab/token";
import { buildRoster, type Presence, parseMode } from "../src/lib/presence";

/**
 * Who is on an article right now.
 *
 * A party of its own rather than awareness on the editing document, because
 * presence covers people *reading* an article too, and a reader has no
 * business joining — or being able to write to — the shared Yjs document.
 *
 * The connection itself is the presence: someone arrives when their socket
 * opens and leaves when it closes, so nothing here expires and nothing polls.
 */

/** What each connection is, once it has been let in. */
type ConnectionState = Presence;

function roster(room: Party.Room): Presence[] {
  const entries: Presence[] = [];
  for (const connection of room.getConnections<ConnectionState>()) {
    const state = connection.state;
    if (state) entries.push(state);
  }
  return entries;
}

/**
 * Tell everyone who else is here.
 *
 * Sent per connection rather than broadcast, because the lists differ: each
 * person's excludes themselves.
 */
function publish(room: Party.Room) {
  const entries = roster(room);
  for (const connection of room.getConnections<ConnectionState>()) {
    // A connection that is closing can still be listed here, and writing to it
    // fails asynchronously — out of reach of any try/catch around this send.
    // It is leaving anyway, so skipping it loses nothing.
    if (connection.readyState !== WebSocket.OPEN) continue;

    const others = buildRoster(entries, connection.state?.userId);
    try {
      connection.send(JSON.stringify(others));
    } catch {
      // Closed between the check above and the write.
    }
  }
}

export default class PresenceServer implements Party.Server {
  constructor(readonly room: Party.Room) {}

  /**
   * The name shown to everyone else comes from the signed ticket, never from
   * the client — otherwise anyone could appear as anyone. The mode does come
   * from the client, because claiming to be editing when you are reading is
   * not worth a signature.
   */
  static async onBeforeConnect(request: Party.Request, lobby: Party.Lobby) {
    const secret = lobby.env.COLLAB_SECRET as string | undefined;
    if (!secret) {
      return new Response("Presence is not configured", { status: 503 });
    }

    const claims = await verifyCollabToken(
      new URL(request.url).searchParams.get("token"),
      secret,
    );
    if (!claims) {
      return new Response("Unauthorized", { status: 401 });
    }

    if (claims.articleId !== articleIdFromRoom(lobby.id)) {
      return new Response("Forbidden", { status: 403 });
    }

    return request;
  }

  async onConnect(
    connection: Party.Connection,
    context: Party.ConnectionContext,
  ) {
    const secret = this.room.env.COLLAB_SECRET as string | undefined;
    const url = new URL(context.request.url);
    const claims = await verifyCollabToken(
      url.searchParams.get("token"),
      secret ?? "",
    );

    // onBeforeConnect already refused anything unsigned; this is belt and
    // braces, and gives us the claims without smuggling them through a header.
    if (!claims) {
      connection.close(1008, "Unauthorized");
      return;
    }

    const state: ConnectionState = {
      userId: claims.userId,
      name: claims.name || "Someone",
      mode: parseMode(url.searchParams.get("mode")),
    };
    connection.setState(state);

    publish(this.room);
  }

  onClose() {
    publish(this.room);
  }

  onError() {
    publish(this.room);
  }
}

PresenceServer satisfies Party.Worker;
