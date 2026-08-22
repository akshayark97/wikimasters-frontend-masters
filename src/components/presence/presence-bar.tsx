"use client";

import { useEffect, useState } from "react";
import type { Presence, PresenceMode } from "@/lib/presence";

/** Must stay below STALE_AFTER_MS in src/lib/presence.ts. */
const POLL_MS = 5000;

/**
 * "Who else is here" for an article. Checks in on a timer and shows everyone
 * else currently present. Renders nothing when you're alone, so the page is
 * unchanged for the common case.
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
    let active = true;

    const tick = async () => {
      try {
        // A plain fetch, not a server action: an action would re-render this
        // route's server components and reset the editor form mid-edit.
        const response = await fetch("/api/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ articleId, mode }),
        });
        if (!response.ok) return;
        const present: Presence[] = await response.json();
        if (active) setOthers(present);
      } catch {
        // Presence is decoration — a failed poll just leaves the last list up.
      }
    };

    tick();
    const timer = setInterval(tick, POLL_MS);

    return () => {
      active = false;
      clearInterval(timer);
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
