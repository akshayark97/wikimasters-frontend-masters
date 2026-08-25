"use client";

import PartySocket from "partysocket";
import { useEffect, useState } from "react";
import { PARTYKIT_HOST } from "@/lib/collab/config";
import { roomName } from "@/lib/collab/token";
import type { Presence, PresenceMode } from "@/lib/presence";

/**
 * "Who else is here" for an article, over a socket to its presence room.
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
    if (PARTYKIT_HOST === "") return;

    let active = true;

    const socket = new PartySocket({
      host: PARTYKIT_HOST,
      party: "presence",
      room: roomName(articleId),
      // Fetched per connection, so a reconnect after a long idle presents a
      // fresh ticket rather than the expired one it started with. A signed-out
      // reader gets none, the party refuses, and the bar stays empty — which
      // is the intended outcome, not a failure.
      query: async () => {
        try {
          const response = await fetch("/api/presence/token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ articleId }),
          });
          if (!response.ok) return { mode };
          const data = (await response.json()) as { token?: string };
          return { token: data.token ?? "", mode };
        } catch {
          return { mode };
        }
      },
    });

    socket.addEventListener("message", (event) => {
      if (!active) return;
      try {
        setOthers(JSON.parse(event.data as string) as Presence[]);
      } catch {
        // Presence is decoration; a malformed frame just leaves the last list.
      }
    });

    // The socket retries on its own, but while it is down the names on screen
    // are stale — better to show nobody than people who may have left.
    socket.addEventListener("close", () => {
      if (active) setOthers([]);
    });

    return () => {
      active = false;
      socket.close();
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
