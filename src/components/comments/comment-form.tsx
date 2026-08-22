"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addComment } from "@/app/actions/comments";
import { Button } from "@/components/ui/button";

export default function CommentForm({ articleId }: { articleId: number }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;

    startTransition(async () => {
      try {
        const result = await addComment(articleId, body);
        if (!result.success) {
          setError(result.message);
          return;
        }
        setBody("");
        setError(null);
        router.refresh();
      } catch {
        setError("Could not post your comment. Please try again.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <textarea
        name="comment"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Add to the discussion..."
        aria-label="Add a comment"
        rows={3}
        className="w-full resize-y rounded-md border bg-background p-3 text-sm"
      />

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending || !body.trim()}>
          {isPending ? "Posting..." : "Post comment"}
        </Button>
      </div>
    </form>
  );
}
