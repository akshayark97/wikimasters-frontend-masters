import Link from "next/link";
import CommentForm from "@/components/comments/comment-form";
import DeleteCommentButton from "@/components/comments/delete-comment-button";
import ReplyBox from "@/components/comments/reply-box";
import { countComments, type ThreadedComment } from "@/lib/comments";
import { getCommentThreads } from "@/lib/data/comments";
import { stackServerApp } from "@/stack/server";

/** One comment's own content, the same whether it opens a thread or replies. */
function CommentBody({
  comment,
  articleId,
  canDelete,
}: {
  comment: ThreadedComment;
  articleId: number;
  canDelete: boolean;
}) {
  if (comment.deleted) {
    return (
      <p className="text-sm italic text-muted-foreground">
        This comment was deleted.
      </p>
    );
  }

  return (
    <>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium">{comment.author ?? "Unknown"}</p>
        <div className="flex items-center gap-3">
          <time className="text-xs text-muted-foreground">
            {new Date(comment.createdAt).toLocaleDateString()}
          </time>
          {canDelete && (
            <DeleteCommentButton commentId={comment.id} articleId={articleId} />
          )}
        </div>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm">{comment.body}</p>
    </>
  );
}

/** Discussion under an article. Readable by anyone; posting needs a sign-in. */
export default async function ArticleComments({
  articleId,
}: {
  articleId: number;
}) {
  const [threads, user] = await Promise.all([
    getCommentThreads(articleId),
    stackServerApp.getUser(),
  ]);

  const total = countComments(threads);

  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold">
        Discussion
        {total > 0 && (
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {total}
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
        {threads.map((thread) => (
          <li key={thread.id} className="rounded-md border p-4">
            <CommentBody
              comment={thread}
              articleId={articleId}
              canDelete={user?.id === thread.authorId}
            />

            {thread.replies.length > 0 && (
              <ul className="mt-4 flex flex-col gap-4 border-l pl-4">
                {thread.replies.map((reply) => (
                  <li key={reply.id}>
                    <CommentBody
                      comment={reply}
                      articleId={articleId}
                      canDelete={user?.id === reply.authorId}
                    />
                  </li>
                ))}
              </ul>
            )}

            {user && (
              <div className="mt-3">
                {/* Replies attach to the thread, so every box in it — including
                    one opened under a reply — points at the same parent. */}
                <ReplyBox
                  articleId={articleId}
                  parentId={thread.id}
                  replyingTo={
                    thread.deleted
                      ? "this thread"
                      : (thread.author ?? "this comment")
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ul>

      {threads.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">No comments yet.</p>
      )}
    </section>
  );
}
