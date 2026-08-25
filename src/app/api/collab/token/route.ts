import { NextResponse } from "next/server";
import { authorizeUserToEditArticle } from "@/db/authz";
import { COLLAB_SECRET } from "@/lib/collab/config";
import { signCollabToken } from "@/lib/collab/token";
import { stackServerApp } from "@/stack/server";

/**
 * Issues a short-lived ticket for joining an article's PartyKit room.
 *
 * This is where collaboration is actually authorized. The party can only check
 * that a token is ours and unexpired; whether this person may edit this article
 * is a question about the session and the database, and both live here.
 */
export async function POST(request: Request) {
  if (!COLLAB_SECRET) {
    return NextResponse.json(
      { error: "Collaboration is not configured" },
      { status: 503 },
    );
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

  if (!(await authorizeUserToEditArticle(user.id, articleId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    token: await signCollabToken({ articleId, userId: user.id }, COLLAB_SECRET),
  });
}
