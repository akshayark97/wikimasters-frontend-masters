import { describe, expect, it } from "vitest";
import { buildThreads, type CommentRow, countComments } from "@/lib/comments";

/**
 * Threading a flat list of comments. These cover the rules the UI depends on
 * and the two failure modes that would quietly lose someone's words: an orphan
 * reply, and a tombstone left standing after its replies are gone.
 */

let nextId = 1;

function row(overrides: Partial<CommentRow> = {}): CommentRow {
  const id = overrides.id ?? nextId++;
  return {
    id,
    body: `Comment ${id}`,
    // Descending ids sort to ascending times, which is how the fixtures read.
    createdAt: `2026-01-${String(id).padStart(2, "0")}T00:00:00.000Z`,
    authorId: "user-1",
    author: "Ada",
    parentId: null,
    deletedAt: null,
    ...overrides,
  };
}

describe("buildThreads", () => {
  it("keeps a top-level comment as its own thread", () => {
    const threads = buildThreads([row({ id: 1 })]);

    expect(threads).toHaveLength(1);
    expect(threads[0].id).toBe(1);
    expect(threads[0].replies).toEqual([]);
  });

  it("nests a reply under the comment it answers", () => {
    const threads = buildThreads([row({ id: 1 }), row({ id: 2, parentId: 1 })]);

    expect(threads).toHaveLength(1);
    expect(threads[0].replies.map((r) => r.id)).toEqual([2]);
  });

  it("keeps threads newest first and replies oldest first", () => {
    // The query hands rows over newest first; within a thread that has to
    // invert, because a conversation reads downward.
    const threads = buildThreads([
      row({ id: 5 }),
      row({ id: 4, parentId: 1 }),
      row({ id: 3, parentId: 1 }),
      row({ id: 1 }),
    ]);

    expect(threads.map((t) => t.id)).toEqual([5, 1]);
    expect(threads[1].replies.map((r) => r.id)).toEqual([3, 4]);
  });

  it("promotes a reply whose parent is missing rather than dropping it", () => {
    const threads = buildThreads([row({ id: 2, parentId: 99 })]);

    expect(threads.map((t) => t.id)).toEqual([2]);
  });

  it("keeps a deleted comment that still has replies, as a tombstone", () => {
    const threads = buildThreads([
      row({ id: 1, body: "", deletedAt: "2026-02-01T00:00:00.000Z" }),
      row({ id: 2, parentId: 1 }),
    ]);

    expect(threads).toHaveLength(1);
    expect(threads[0].deleted).toBe(true);
    expect(threads[0].replies.map((r) => r.id)).toEqual([2]);
  });

  it("drops a tombstone once its last reply is gone", () => {
    const threads = buildThreads([
      row({ id: 1, body: "", deletedAt: "2026-02-01T00:00:00.000Z" }),
    ]);

    expect(threads).toEqual([]);
  });

  it("marks a live comment as not deleted", () => {
    expect(buildThreads([row({ id: 1 })])[0].deleted).toBe(false);
  });
});

describe("countComments", () => {
  it("counts replies alongside the comments that opened each thread", () => {
    const threads = buildThreads([
      row({ id: 1 }),
      row({ id: 2, parentId: 1 }),
      row({ id: 3, parentId: 1 }),
      row({ id: 4 }),
    ]);

    expect(countComments(threads)).toBe(4);
  });

  it("is zero for an empty discussion", () => {
    expect(countComments([])).toBe(0);
  });
});
