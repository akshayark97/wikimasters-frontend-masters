import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ArticleComments from "@/components/comments/article-comments";
import PresenceBar from "@/components/presence/presence-bar";
import RelatedArticles from "@/components/related-articles";
import WikiArticleViewer from "@/components/wiki-article-viewer";
import {
  authorizeUserToDeleteArticle,
  authorizeUserToEditArticle,
} from "@/db/authz";
import { getArticleById } from "@/lib/data/articles";
import { getTagsForArticle } from "@/lib/data/tags";
import { stackServerApp } from "@/stack/server";

interface ViewArticlePageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function ViewArticlePage({
  params,
}: ViewArticlePageProps) {
  const { id } = await params;

  // If someone navigates to /wiki/new, redirect them to the editor create page.
  // Also guard against non-numeric ids to avoid passing `NaN` into DB queries.
  if (id === "new") {
    redirect(`/wiki/edit/new`);
  }

  if (Number.isNaN(Number(id))) {
    notFound();
  }

  // Determine what the currently-logged-in user may do with this article.
  // If there's no logged-in user, `stackServerApp.getUser()` will return nullish
  // and both stay false. Editing is open to anyone signed in; deleting is not,
  // so they are asked separately rather than sharing one answer.
  let canEdit = false;
  let canDelete = false;
  try {
    const user = await stackServerApp.getUser();
    if (user) {
      [canEdit, canDelete] = await Promise.all([
        authorizeUserToEditArticle(user.id, +id),
        authorizeUserToDeleteArticle(user.id, +id),
      ]);
    }
  } catch (_err) {
    // On error, default to not allowing edits. Keeps behavior safe.
    canEdit = false;
    canDelete = false;
  }

  const article = await getArticleById(+id);

  if (!article) {
    notFound();
  }

  const tags = await getTagsForArticle(+id);

  return (
    <>
      <WikiArticleViewer
        article={article}
        canEdit={canEdit}
        canDelete={canDelete}
        tags={tags}
      />
      <div className="container mx-auto max-w-4xl px-4 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PresenceBar articleId={article.id} mode="viewing" />
          <Link
            href={`/wiki/${id}/history`}
            className="text-sm text-muted-foreground hover:underline"
          >
            View history
          </Link>
        </div>

        <RelatedArticles articleId={article.id} />
        <ArticleComments articleId={article.id} />
      </div>
    </>
  );
}
