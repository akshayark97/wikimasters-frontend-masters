"use client";

import ReconnectingWebSocket from "partysocket/ws";
import { useEffect, useState } from "react";
import { COLLAB_HOST, collabSocketOrigin } from "@/lib/collab/config";
import { roomName } from "@/lib/collab/token";
import type { Presence, PresenceMode } from "@/lib/presence";

/**
 * "Who else is here" for an article, over a socket to its presence object.
 *
 * Arriving and leaving are the socket opening and closing, so the list updates
 * as it happens rather than on a timer. Renders nothing when you're alone, so
 * the page is unchanged for the common case.
 */
export default function PresenceBar({
  articleId,
  mode,
}: {
  articleId: number;
  mode: PresenceMode;
}) {
  const [others, setOthers] = useState<Presence[]>([]);

  useEffect(() => {
    // Nothing to connect to; the bar stays hidden, as it does when alone.
    if (COLLAB_HOST === "") return;

    let active = true;
    let socket: ReconnectingWebSocket | null = null;

    /** Empty for a signed-out reader, who has no business in the room. */
    const ticket = async () => {
      try {
        const response = await fetch("/api/presence/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ articleId }),
        });
        if (!response.ok) return "";
        return ((await response.json()) as { token?: string }).token ?? "";
      } catch {
        return "";
      }
    };

    void (async () => {
      // Asked for before the socket exists, not inside it. A reconnecting
      // socket handed an empty ticket is refused, retries, is refused again —
      // a loop that costs every signed-out reader a request every few seconds
      // for as long as the article is open. If there is no ticket, there is
      // no socket.
      const first = await ticket();
      if (!active || !first) return;

      // The URL is a function so it is rebuilt on each reconnection attempt,
      // carrying a fresh ticket rather than the one this socket opened with.
      socket = new ReconnectingWebSocket(
        async () => {
          const url = new URL(
            `${collabSocketOrigin()}/presence/${roomName(articleId)}`,
          );
          url.searchParams.set("token", (await ticket()) || first);
          url.searchParams.set("mode", mode);
          return url.toString();
        },
        [],
        // Bounded: if the session has ended, retrying cannot fix it, and an
        // unbounded loop is the failure mode this whole shape exists to avoid.
        { maxRetries: 10 },
      );

      socket.addEventListener("message", (event: MessageEvent) => {
        if (!active) return;
        try {
          setOthers(JSON.parse(event.data as string) as Presence[]);
        } catch {
          // Decoration; a malformed frame just leaves the last list up.
        }
      });

      // While the socket is down the names on screen are stale — better to
      // show nobody than people who may have left.
      socket.addEventListener("close", () => {
        if (active) setOthers([]);
      });
    })();

    return () => {
      active = false;
      socket?.close();
    };
  }, [articleId, mode]);

  if (others.length === 0) return null;

  const editors = others.filter((p) => p.mode === "editing");

  return (
    <div
      aria-live="polite"
      className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
    >
      <span className="flex -space-x-1.5">
        {others.slice(0, 5).map((person) => (
          <span
            key={person.userId}
            title={`${person.name} is ${person.mode}`}
            className={`flex h-6 w-6 items-center justify-center rounded-full border-2 border-background text-[10px] font-medium ${
              person.mode === "editing"
                ? "bg-amber-500/20 text-amber-700 dark:text-amber-400"
                : "bg-muted"
            }`}
          >
            {person.name.slice(0, 2).toUpperCase()}
          </span>
        ))}
      </span>

      <span>
        {others.length} other{others.length === 1 ? "" : "s"} here
        {editors.length > 0 && ` · ${editors.length} editing`}
      </span>
    </div>
  );
}
