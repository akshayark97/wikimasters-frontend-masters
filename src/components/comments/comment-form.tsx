"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { addComment } from "@/app/actions/comments";
import { Button } from "@/components/ui/button";

export default function CommentForm({
  articleId,
  parentId,
  autoFocus,
  onPosted,
}: {
  articleId: number;
  /** Set to reply into an existing thread; omit to start one. */
  parentId?: number;
  /** For a box the user just opened, so the caret lands where they asked. */
  autoFocus?: boolean;
  onPosted?: () => void;
}) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  const isReply = parentId !== undefined;

  // Focused here rather than with the autoFocus attribute: this form is also
  // the one sitting on the page at load, where stealing focus would be wrong.
  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;

    startTransition(async () => {
      try {
        const result = await addComment(articleId, body, parentId);
        if (!result.success) {
          setError(result.message);
          return;
        }
        setBody("");
        setError(null);
        onPosted?.();
        router.refresh();
      } catch {
        setError(
          isReply
            ? "Could not post your reply. Please try again."
            : "Could not post your comment. Please try again.",
        );
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <textarea
        // A distinct name from the article-level form, so "the comment box" and
        // "a reply box" stay tellable apart in tests and assistive tech.
        name={isReply ? "reply" : "comment"}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={isReply ? "Write a reply..." : "Add to the discussion..."}
        aria-label={isReply ? "Write a reply" : "Add a comment"}
        rows={isReply ? 2 : 3}
        ref={textareaRef}
        className="w-full resize-y rounded-md border bg-background p-3 text-sm"
      />

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-end">
        <Button
          type="submit"
          size={isReply ? "sm" : "default"}
          disabled={isPending || !body.trim()}
        >
          {isPending ? "Posting..." : isReply ? "Post reply" : "Post comment"}
        </Button>
      </div>
    </form>
  );
}
