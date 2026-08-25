/**
 * Pure comment-threading helpers — no DB imports, so the tests can use them
 * directly and the shape of a thread is decided in one place.
 */

export type CommentRow = {
  id: number;
  body: string;
  createdAt: string;
  authorId: string;
  author: string | null;
  parentId: number | null;
  /** Set when the comment was deleted but kept as a tombstone for its replies. */
  deletedAt: string | null;
};

export type ThreadedComment = CommentRow & {
  deleted: boolean;
  replies: ThreadedComment[];
};

/**
 * Group a flat list of an article's comments into threads.
 *
 * Two rules that aren't obvious from the types:
 *
 * - A reply whose parent isn't in the list is promoted to a thread of its own,
 *   rather than being dropped. Cascade delete means that shouldn't happen, but
 *   silently losing someone's comment is the worse failure.
 * - A tombstone that ends up with no replies left is dropped entirely. Deleting
 *   a comment only leaves a tombstone because replies needed somewhere to hang;
 *   once they're gone, so is the reason to show "[deleted]" forever.
 *
 * Threads keep the order they arrive in (newest first, from the query); replies
 * are oldest first, because a thread reads as a conversation.
 */
export function buildThreads(rows: CommentRow[]): ThreadedComment[] {
  const byId = new Map<number, ThreadedComment>();
  for (const row of rows) {
    byId.set(row.id, { ...row, deleted: row.deletedAt !== null, replies: [] });
  }

  const threads: ThreadedComment[] = [];

  for (const row of rows) {
    const comment = byId.get(row.id);
    if (!comment) continue;

    const parent = row.parentId === null ? null : byId.get(row.parentId);
    if (parent) {
      parent.replies.push(comment);
    } else {
      threads.push(comment);
    }
  }

  for (const thread of threads) {
    thread.replies.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  return threads.filter(
    (thread) => !thread.deleted || thread.replies.length > 0,
  );
}

/** Comments in a thread, including the one that started it. */
export function countThread(thread: ThreadedComment): number {
  return 1 + thread.replies.length;
}

/** Total comments on show, so the heading can carry a number. */
export function countComments(threads: ThreadedComment[]): number {
  return threads.reduce((total, thread) => total + countThread(thread), 0);
}
