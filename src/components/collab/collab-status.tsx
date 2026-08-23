"use client";

import type { CollabStatus } from "@/lib/collab/use-collab-fields";

/**
 * Whether this editor is sharing edits right now. Renders nothing when
 * collaboration is off, so the new-article page looks untouched.
 */
export default function CollabStatusBadge({
  status,
}: {
  status: CollabStatus;
}) {
  if (status === "off") return null;

  const label = {
    connecting: "Connecting…",
    live: "Live — edits are shared",
    offline: "Offline — your edits are safe here",
  }[status];

  const dot = {
    connecting: "bg-muted-foreground/50",
    live: "bg-emerald-500",
    offline: "bg-amber-500",
  }[status];

  return (
    <span
      aria-live="polite"
      className="flex items-center gap-1.5 text-xs text-muted-foreground"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
