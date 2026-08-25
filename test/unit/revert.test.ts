import type { CurrentUser } from "@stackframe/stack";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateArticle } from "@/app/actions/articles";
import { revertToRevision } from "@/app/actions/revisions";
import { authorizeUserToEditArticle } from "@/db/authz";
import { clearRoom } from "@/lib/collab/room";
import { getRevision } from "@/lib/data/revisions";
import { getTagsForArticle } from "@/lib/data/tags";
import { stackServerApp } from "@/stack/server";

/**
 * Restoring an article to an earlier revision.
 *
 * The interesting parts are the ones a reader can't check by eye: that a revert
 * goes through the normal update path (so it snapshots what it replaces and is
 * itself undoable), that it can't be pointed at another article's revision, and
 * that it carries tags across — revisions don't store them, so a naive update
 * would read "no tags" and wipe them.
 */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/stack/server", () => ({ stackServerApp: { getUser: vi.fn() } }));
vi.mock("@/db/authz", () => ({ authorizeUserToEditArticle: vi.fn() }));
vi.mock("@/app/actions/articles", () => ({ updateArticle: vi.fn() }));
vi.mock("@/lib/data/revisions", () => ({ getRevision: vi.fn() }));
vi.mock("@/lib/data/tags", () => ({ getTagsForArticle: vi.fn() }));
vi.mock("@/lib/collab/room", () => ({ clearRoom: vi.fn() }));

const ARTICLE_ID = 7;
const REVISION_ID = 31;

const mockUser = { id: "user-123" } as unknown as CurrentUser;

const revision = {
  id: REVISION_ID,
  articleId: ARTICLE_ID,
  title: "The older title",
  content: "The older body.",
  createdAt: "2026-01-01T00:00:00.000Z",
  author: "Ada",
};

describe("revertToRevision", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stackServerApp.getUser).mockResolvedValue(mockUser);
    vi.mocked(authorizeUserToEditArticle).mockResolvedValue(true);
    vi.mocked(getRevision).mockResolvedValue(revision);
    vi.mocked(getTagsForArticle).mockResolvedValue([]);
    vi.mocked(updateArticle).mockResolvedValue({
      success: true,
      message: "ok",
    });
  });

  it("restores the revision's title and content through updateArticle", async () => {
    const result = await revertToRevision(ARTICLE_ID, REVISION_ID);

    expect(result).toEqual({ success: true, message: "Article restored" });
    // Through updateArticle, not a direct write: that is what snapshots the
    // version being replaced and keeps the revert undoable.
    expect(updateArticle).toHaveBeenCalledWith("7", {
      title: "The older title",
      content: "The older body.",
      tags: "",
    });
  });

  it("carries the article's current tags through the revert", async () => {
    vi.mocked(getTagsForArticle).mockResolvedValue([
      { id: 1, name: "React", slug: "react" },
      { id: 2, name: "Caching", slug: "caching" },
    ]);

    await revertToRevision(ARTICLE_ID, REVISION_ID);

    expect(updateArticle).toHaveBeenCalledWith(
      "7",
      expect.objectContaining({ tags: "React, Caching" }),
    );
  });

  it("drops the live editing session so the next editor re-seeds", async () => {
    await revertToRevision(ARTICLE_ID, REVISION_ID);

    expect(clearRoom).toHaveBeenCalledWith(ARTICLE_ID);
  });

  it("still reports success when the room can't be cleared", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(clearRoom).mockRejectedValue(new Error("party unreachable"));

    const result = await revertToRevision(ARTICLE_ID, REVISION_ID);

    expect(result.success).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("refuses a revision belonging to a different article", async () => {
    vi.mocked(getRevision).mockResolvedValue({
      ...revision,
      articleId: ARTICLE_ID + 1,
    });

    const result = await revertToRevision(ARTICLE_ID, REVISION_ID);

    expect(result.success).toBe(false);
    expect(updateArticle).not.toHaveBeenCalled();
  });

  it("reports a missing revision instead of writing", async () => {
    vi.mocked(getRevision).mockResolvedValue(null);

    const result = await revertToRevision(ARTICLE_ID, REVISION_ID);

    expect(result).toEqual({
      success: false,
      message: "That revision no longer exists",
    });
    expect(updateArticle).not.toHaveBeenCalled();
  });

  it("throws when nobody is signed in", async () => {
    vi.mocked(stackServerApp.getUser).mockResolvedValue(null);

    await expect(revertToRevision(ARTICLE_ID, REVISION_ID)).rejects.toThrow(
      "Unauthorized",
    );
    expect(updateArticle).not.toHaveBeenCalled();
  });

  it("throws when the user may not edit the article", async () => {
    vi.mocked(authorizeUserToEditArticle).mockResolvedValue(false);

    await expect(revertToRevision(ARTICLE_ID, REVISION_ID)).rejects.toThrow(
      "Forbidden",
    );
    expect(getRevision).not.toHaveBeenCalled();
    expect(updateArticle).not.toHaveBeenCalled();
  });
});
