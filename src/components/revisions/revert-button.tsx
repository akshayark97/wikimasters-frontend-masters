"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { revertToRevision } from "@/app/actions/revisions";

/**
 * Restore an article to one earlier version.
 *
 * Confirmation is a second inline click rather than a native `confirm()`: the
 * dialog would block the page, and this way the whole flow stays in the DOM
 * where it can be styled and tested.
 */
export default function RevertButton({
  articleId,
  revisionId,
  label,
}: {
  articleId: number;
  revisionId: number;
  /** Names the version in the button's accessible label, e.g. "Edit 2". */
  label: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const restore = () =>
    startTransition(async () => {
      try {
        const result = await revertToRevision(articleId, revisionId);
        setConfirming(false);
        if (!result.success) {
          setError(result.message);
          return;
        }
        // History gains an entry for the revert itself, so re-read it.
        router.refresh();
      } catch {
        setConfirming(false);
        setError("Restore failed");
      }
    });

  return (
    <span className="flex items-center gap-3 text-xs">
      {confirming ? (
        <>
          <button
            type="button"
            disabled={isPending}
            onClick={restore}
            className="font-medium text-amber-700 underline-offset-2 hover:underline dark:text-amber-400"
          >
            {isPending ? "Restoring..." : "Confirm restore"}
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => setConfirming(false)}
            className="text-muted-foreground underline-offset-2 hover:underline"
          >
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          aria-label={`Restore the version before ${label}`}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          className="text-muted-foreground underline-offset-2 hover:underline"
        >
          Restore this version
        </button>
      )}

      {error && (
        <output className="text-red-600 dark:text-red-400">{error}</output>
      )}
    </span>
  );
}
