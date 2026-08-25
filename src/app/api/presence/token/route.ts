import { NextResponse } from "next/server";
import { COLLAB_SECRET } from "@/lib/collab/config";
import { signCollabToken } from "@/lib/collab/token";
import { stackServerApp } from "@/stack/server";

/**
 * A ticket for an article's presence room.
 *
 * Deliberately a lighter check than the co-editing ticket: being *on* an
 * article is not editing it, so this asks only that you are signed in, which
 * is what the Redis version asked too. What it does carry is the display
 * name, taken from the session — the party shows it to everyone else on the
 * page, so it must not be something the client can choose.
 *
 * Signed-out readers get no token and simply see nobody, exactly as before.
 */
export async function POST(request: Request) {
  if (!COLLAB_SECRET) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  let body: { articleId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad body" }, { status: 400 });
  }

  const articleId = Number(body.articleId);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return NextResponse.json({ error: "Bad article id" }, { status: 400 });
  }

  const user = await stackServerApp.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    token: await signCollabToken(
      {
        articleId,
        userId: user.id,
        name: user.displayName ?? "Someone",
      },
      COLLAB_SECRET,
    ),
  });
}
