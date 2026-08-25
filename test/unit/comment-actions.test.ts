import type { CurrentUser } from "@stackframe/stack";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addComment, deleteComment } from "@/app/actions/comments";
import db from "@/db/index";
import { comments } from "@/db/schema";
import { stackServerApp } from "@/stack/server";

/**
 * Posting and deleting comments, with the parts threading added: where a reply
 * is allowed to attach, and what deleting does to the replies underneath.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/index");
vi.mock("@/stack/server");
vi.mock("@/db/sync-user");

const ARTICLE_ID = 5;
const mockUser = { id: "user-123" } as unknown as CurrentUser;

/** Rows the next db.select() calls should return, in order. */
let selectQueue: unknown[][];
let insertValues: ReturnType<typeof vi.fn>;
let updateSet: ReturnType<typeof vi.fn>;
let deleteWhere: ReturnType<typeof vi.fn>;

function queueSelect(...results: unknown[][]) {
  selectQueue.push(...results);
}

describe("comment actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stackServerApp.getUser).mockResolvedValue(mockUser);

    selectQueue = [];
    vi.mocked(db.select).mockImplementation(() => {
      const rows = selectQueue.shift() ?? [];
      const chain = {
        from: () => chain,
        leftJoin: () => chain,
        where: () => chain,
        orderBy: () => Promise.resolve(rows),
        limit: () => Promise.resolve(rows),
      };
      return chain as unknown as ReturnType<typeof db.select>;
    });

    insertValues = vi.fn().mockResolvedValue(undefined);
    vi.mocked(db.insert).mockReturnValue({
      values: insertValues,
    } as unknown as ReturnType<typeof db.insert>);

    updateSet = vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(undefined),
    });
    vi.mocked(db.update).mockReturnValue({
      set: updateSet,
    } as unknown as ReturnType<typeof db.update>);

    deleteWhere = vi.fn().mockResolvedValue(undefined);
    vi.mocked(db.delete).mockReturnValue({
      where: deleteWhere,
    } as unknown as ReturnType<typeof db.delete>);
  });

  describe("addComment", () => {
    it("starts a thread when no parent is given", async () => {
      const result = await addComment(ARTICLE_ID, "  A new thought  ");

      expect(result.success).toBe(true);
      expect(insertValues).toHaveBeenCalledWith(
        expect.objectContaining({
          articleId: ARTICLE_ID,
          authorId: mockUser.id,
          body: "A new thought",
          parentId: undefined,
        }),
      );
    });

    it("attaches a reply to the comment it answers", async () => {
      queueSelect([{ id: 10, articleId: ARTICLE_ID, parentId: null }]);

      const result = await addComment(ARTICLE_ID, "Good point", 10);

      expect(result).toEqual({ success: true, message: "Reply added" });
      expect(insertValues).toHaveBeenCalledWith(
        expect.objectContaining({ parentId: 10 }),
      );
    });

    it("flattens a reply-to-a-reply onto the thread it belongs to", async () => {
      // Discussions are one level deep: answering a reply joins its thread
      // instead of nesting a third level under it.
      queueSelect([{ id: 11, articleId: ARTICLE_ID, parentId: 10 }]);

      await addComment(ARTICLE_ID, "Agreed", 11);

      expect(insertValues).toHaveBeenCalledWith(
        expect.objectContaining({ parentId: 10 }),
      );
    });

    it("refuses a parent that belongs to another article", async () => {
      queueSelect([{ id: 10, articleId: ARTICLE_ID + 1, parentId: null }]);

      const result = await addComment(ARTICLE_ID, "Sneaky", 10);

      expect(result.success).toBe(false);
      expect(insertValues).not.toHaveBeenCalled();
    });

    it("refuses a parent that no longer exists", async () => {
      queueSelect([]);

      const result = await addComment(ARTICLE_ID, "Too late", 10);

      expect(result).toEqual({
        success: false,
        message: "That comment is no longer there",
      });
      expect(insertValues).not.toHaveBeenCalled();
    });

    it("rejects an empty body before touching the database", async () => {
      const result = await addComment(ARTICLE_ID, "   ");

      expect(result.success).toBe(false);
      expect(insertValues).not.toHaveBeenCalled();
    });

    it("throws when nobody is signed in", async () => {
      vi.mocked(stackServerApp.getUser).mockResolvedValue(null);

      await expect(addComment(ARTICLE_ID, "Hello")).rejects.toThrow(
        "Unauthorized",
      );
    });
  });

  describe("deleteComment", () => {
    it("removes a comment nobody replied to", async () => {
      queueSelect([{ id: 10 }], []); // own comment, then no replies

      const result = await deleteComment(10, ARTICLE_ID);

      expect(result.success).toBe(true);
      expect(db.delete).toHaveBeenCalledWith(comments);
      expect(db.update).not.toHaveBeenCalled();
    });

    it("blanks a comment that has replies instead of deleting it", async () => {
      // Deleting the row would cascade to the replies, taking other people's
      // words down with your own.
      queueSelect([{ id: 10 }], [{ id: 11 }]);

      const result = await deleteComment(10, ARTICLE_ID);

      expect(result.success).toBe(true);
      expect(db.delete).not.toHaveBeenCalled();
      expect(updateSet).toHaveBeenCalledWith(
        expect.objectContaining({ body: "", deletedAt: expect.any(String) }),
      );
    });

    it("does nothing for a comment that isn't yours", async () => {
      // The author match is part of the query, so someone else's comment comes
      // back as no rows at all.
      queueSelect([]);

      const result = await deleteComment(10, ARTICLE_ID);

      expect(result.success).toBe(false);
      expect(db.delete).not.toHaveBeenCalled();
      expect(db.update).not.toHaveBeenCalled();
    });

    it("throws when nobody is signed in", async () => {
      vi.mocked(stackServerApp.getUser).mockResolvedValue(null);

      await expect(deleteComment(10, ARTICLE_ID)).rejects.toThrow(
        "Unauthorized",
      );
    });
  });
});
