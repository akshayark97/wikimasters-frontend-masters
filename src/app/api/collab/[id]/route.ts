import { NextResponse } from "next/server";
import { authorizeUserToEditArticle } from "@/db/authz";
import { syncRoom } from "@/lib/collab/room";
import { stackServerApp } from "@/stack/server";

/**
 * One round of document sync for the collaborative editor.
 *
 * A route handler rather than a server action for the same reason presence is:
 * an action re-renders the route's server components, which would reset the
 * editor form under whoever is typing — the exact thing this feature exists to
 * prevent.
 *
 * The room carries unsaved article text, so it is gated on the same check that
 * guards editing itself.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const articleId = Number(id);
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

  let body: { update?: unknown; sv?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad body" }, { status: 400 });
  }

  const update = typeof body.update === "string" ? body.update : undefined;
  const sv = typeof body.sv === "string" ? body.sv : undefined;

  try {
    return NextResponse.json(await syncRoom(articleId, update, sv));
  } catch (err) {
    // A broken sync must not take the editor with it — the client keeps its
    // own copy of the document and retries on the next tick.
    console.warn(`⚠️ Collab sync failed for article ${articleId}`, err);
    return NextResponse.json({ error: "Sync failed" }, { status: 503 });
  }
}
