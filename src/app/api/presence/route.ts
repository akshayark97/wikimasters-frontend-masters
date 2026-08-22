import { NextResponse } from "next/server";
import { heartbeat, type PresenceMode } from "@/lib/presence";
import { stackServerApp } from "@/stack/server";

/**
 * Presence heartbeat for <PresenceBar>, polled every few seconds.
 *
 * Deliberately a route handler rather than a server action: invoking an action
 * re-renders the current route's server components, which on the edit page
 * would reset the form under whoever is typing.
 */
export async function POST(request: Request) {
  const user = await stackServerApp.getUser();
  // Signed-out readers simply see nobody.
  if (!user) return NextResponse.json([]);

  let body: { articleId?: unknown; mode?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json([], { status: 400 });
  }

  const articleId = Number(body.articleId);
  const mode = body.mode === "editing" ? "editing" : "viewing";

  if (!Number.isInteger(articleId) || articleId <= 0) {
    return NextResponse.json([], { status: 400 });
  }

  const present = await heartbeat(
    articleId,
    { id: user.id, name: user.displayName ?? "Someone" },
    mode as PresenceMode,
  );

  return NextResponse.json(present);
}
