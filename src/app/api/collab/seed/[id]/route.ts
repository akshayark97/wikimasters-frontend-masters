import { NextResponse } from "next/server";
import { COLLAB_SECRET } from "@/lib/collab/config";
import { getArticleById } from "@/lib/data/articles";

/**
 * The saved article, for a room that has no document yet.
 *
 * Called by the party, not by a browser: it is the party that decides a room
 * needs seeding, and doing the read here keeps database access on this side.
 * Guarded by the shared secret rather than a session — the caller is a server,
 * and it has no user.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!COLLAB_SECRET) {
    return NextResponse.json(
      { error: "Collaboration is not configured" },
      { status: 503 },
    );
  }

  if (request.headers.get("x-collab-secret") !== COLLAB_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const articleId = Number(id);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return NextResponse.json({ error: "Bad article id" }, { status: 400 });
  }

  const article = await getArticleById(articleId);
  // An empty room is the right answer for an article that has gone: the party
  // asked what to start from, and the answer is nothing.
  return NextResponse.json({
    title: article?.title ?? "",
    content: article?.content ?? "",
  });
}
