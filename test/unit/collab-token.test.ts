import { afterEach, describe, expect, it, vi } from "vitest";
import {
  articleIdFromRoom,
  roomName,
  signCollabToken,
  verifyCollabToken,
} from "@/lib/collab/token";

/**
 * The ticket a browser presents to join an article's PartyKit room.
 *
 * This is the whole of collaboration's authentication: the party can't see the
 * session cookie or reach Postgres, so if a forged, stale, or borrowed token
 * were accepted here, an unauthenticated socket could read and rewrite
 * unsaved article text.
 */

const SECRET = "test-secret";

afterEach(() => {
  vi.useRealTimers();
});

describe("collab tokens", () => {
  it("verifies a token it just signed", async () => {
    const token = await signCollabToken(
      { articleId: 7, userId: "user-1" },
      SECRET,
    );

    const claims = await verifyCollabToken(token, SECRET);

    expect(claims).toMatchObject({ articleId: 7, userId: "user-1" });
  });

  it("rejects a token signed with a different secret", async () => {
    const token = await signCollabToken(
      { articleId: 7, userId: "user-1" },
      "someone-elses-secret",
    );

    expect(await verifyCollabToken(token, SECRET)).toBeNull();
  });

  it("rejects a token whose claims were edited after signing", async () => {
    // The attack this stops: lifting your own valid token and pointing it at
    // an article you may not edit.
    const token = await signCollabToken(
      { articleId: 7, userId: "user-1" },
      SECRET,
    );
    const [, signature] = token.split(".");
    const forged = btoa(
      JSON.stringify({ articleId: 8, userId: "user-1", exp: 9e9 }),
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    expect(
      await verifyCollabToken(`${forged}.${signature}`, SECRET),
    ).toBeNull();
  });

  it("rejects a token that has expired", async () => {
    vi.useFakeTimers();
    const token = await signCollabToken(
      { articleId: 7, userId: "user-1" },
      SECRET,
      60,
    );

    vi.advanceTimersByTime(61_000);

    expect(await verifyCollabToken(token, SECRET)).toBeNull();
  });

  it("accepts a token that has not expired yet", async () => {
    vi.useFakeTimers();
    const token = await signCollabToken(
      { articleId: 7, userId: "user-1" },
      SECRET,
      60,
    );

    vi.advanceTimersByTime(30_000);

    expect(await verifyCollabToken(token, SECRET)).not.toBeNull();
  });

  it("returns null rather than throwing on junk", async () => {
    // Every caller is deciding whether to accept a socket; an exception there
    // would read as a server fault rather than a refusal.
    for (const junk of ["", "not-a-token", "a.b", "....", null, undefined]) {
      expect(await verifyCollabToken(junk, SECRET)).toBeNull();
    }
  });
});

describe("room names", () => {
  it("round-trips an article id", () => {
    expect(articleIdFromRoom(roomName(42))).toBe(42);
  });

  it("refuses a room name that isn't one we would have issued", () => {
    for (const name of ["article-", "article-abc", "lobby", "article-1-2"]) {
      expect(articleIdFromRoom(name)).toBeNull();
    }
  });
});
