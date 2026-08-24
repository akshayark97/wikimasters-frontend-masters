"use client";

import { useState } from "react";
import CommentForm from "@/components/comments/comment-form";

/**
 * The "Reply" control under a comment, which opens a form in place.
 *
 * Collapsed by default: a thread with a dozen comments would otherwise carry a
 * dozen textareas, and only one of them is ever wanted at a time.
 */
export default function ReplyBox({
  articleId,
  parentId,
  replyingTo,
}: {
  articleId: number;
  parentId: number;
  /** Named in the button's label, so every "Reply" on the page is distinct. */
  replyingTo: string;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        aria-label={`Reply to ${replyingTo}`}
        onClick={() => setOpen(true)}
        className="text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        Reply
      </button>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-1">
      <CommentForm
        articleId={articleId}
        parentId={parentId}
        autoFocus
        onPosted={() => setOpen(false)}
      />
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="self-end text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        Cancel
      </button>
    </div>
  );
}
