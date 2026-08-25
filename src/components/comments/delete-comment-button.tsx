"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { deleteComment } from "@/app/actions/comments";

export default function DeleteCommentButton({
  commentId,
  articleId,
}: {
  commentId: number;
  articleId: number;
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <button
      type="button"
      // Distinct from the article's own "Delete" control on the same page.
      aria-label="Delete comment"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await deleteComment(commentId, articleId);
          router.refresh();
        })
      }
      className="text-xs text-muted-foreground underline-offset-2 hover:underline"
    >
      {isPending ? "Deleting..." : "Delete"}
    </button>
  );
}
