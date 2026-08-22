import Link from "next/link";
import CommentForm from "@/components/comments/comment-form";
import DeleteCommentButton from "@/components/comments/delete-comment-button";
import { getComments } from "@/lib/data/comments";
import { stackServerApp } from "@/stack/server";

/** Discussion under an article. Readable by anyone; posting needs a sign-in. */
export default async function ArticleComments({
  articleId,
}: {
  articleId: number;
}) {
  const [comments, user] = await Promise.all([
    getComments(articleId),
    stackServerApp.getUser(),
  ]);

  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold">
        Discussion
        {comments.length > 0 && (
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {comments.length}
          </span>
        )}
      </h2>

      {user ? (
        <CommentForm articleId={articleId} />
      ) : (
        <p className="text-sm text-muted-foreground">
          <Link href="/handler/sign-in" className="underline">
            Sign in
          </Link>{" "}
          to join the discussion.
        </p>
      )}

      <ul className="mt-6 flex flex-col gap-4">
        {comments.map((comment) => (
          <li key={comment.id} className="rounded-md border p-4">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-sm font-medium">
                {comment.author ?? "Unknown"}
              </p>
              <div className="flex items-center gap-3">
                <time className="text-xs text-muted-foreground">
                  {new Date(comment.createdAt).toLocaleDateString()}
                </time>
                {user?.id === comment.authorId && (
                  <DeleteCommentButton
                    commentId={comment.id}
                    articleId={articleId}
                  />
                )}
              </div>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm">{comment.body}</p>
          </li>
        ))}
      </ul>

      {comments.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">No comments yet.</p>
      )}
    </section>
  );
}
