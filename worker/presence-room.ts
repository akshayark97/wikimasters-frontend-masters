import { buildRoster, type Presence, parseMode } from "../src/lib/presence";
import type { Env } from "./env";

/**
 * Who is on an article right now.
 *
 * A separate object from the editing document, because presence covers people
 * *reading* an article too, and a reader has no business joining — or being
 * able to write to — the shared Yjs document.
 *
 * The connection is the presence: someone arrives when their socket opens and
 * leaves when it closes, so nothing here expires and nothing polls.
 */
export class PresenceRoom implements DurableObject {
  /** Who each open socket belongs to. */
  private people = new Map<WebSocket, Presence>();

  // Neither the storage nor the environment is needed: presence is exactly the
  // set of open sockets, and it is gone the moment the object is.
  constructor(_state: DurableObjectState, _env: Env) {}

  /**
   * Tell everyone who else is here.
   *
   * Sent per socket rather than broadcast, because the lists differ: each
   * person's excludes themselves.
   */
  private publish() {
    const everyone = [...this.people.values()];

    for (const [socket, person] of this.people) {
      // A socket that is closing can still be in the map, and writing to it
      // fails asynchronously — out of reach of the catch below. It is leaving
      // anyway, so skipping it loses nothing.
      if (socket.readyState !== WebSocket.OPEN) continue;
      try {
        socket.send(JSON.stringify(buildRoster(everyone, person.userId)));
      } catch {
        this.people.delete(socket);
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected websocket", { status: 426 });
    }

    const url = new URL(request.url);

    // The name shown to everyone else comes from the signed ticket, which the
    // worker has already verified and passed on here — never from the client,
    // or anyone could appear as anyone. The mode does come from the client,
    // because claiming to be editing while reading is not worth a signature.
    const person: Presence = {
      userId: url.searchParams.get("userId") ?? "",
      name: url.searchParams.get("name") || "Someone",
      mode: parseMode(url.searchParams.get("mode")),
    };

    if (!person.userId) {
      return new Response("Unauthorized", { status: 401 });
    }

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();

    this.people.set(server, person);
    this.publish();

    const leave = () => {
      this.people.delete(server);
      this.publish();
    };
    server.addEventListener("close", leave);
    server.addEventListener("error", leave);

    return new Response(null, { status: 101, webSocket: client });
  }
}
