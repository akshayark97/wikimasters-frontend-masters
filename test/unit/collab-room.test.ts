import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { fromBase64, toBase64 } from "@/lib/collab/encoding";
import { CONTENT_FIELD, TITLE_FIELD } from "@/lib/collab/fields";
import { getArticleById } from "@/lib/data/articles";

/**
 * The collaborative session, exercised the way the browser drives it: several
 * clients each running the sync loop against one shared room.
 *
 * The point of these is the properties the design leans on — a single seed, no
 * duplicated base text, convergence regardless of order, and recovery from a
 * clobbered write — none of which are observable by reading the code alone.
 */

const store = new Map<string, unknown>();

vi.mock("@/cache", () => ({
  default: {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: unknown, opts?: { nx?: boolean }) => {
      if (opts?.nx && store.has(key)) return null;
      store.set(key, value);
      return "OK";
    }),
    del: vi.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
  },
}));

vi.mock("@/lib/data/articles", () => ({ getArticleById: vi.fn() }));

// Imported after the mocks so the room picks them up.
const { syncRoom, clearRoom } = await import("@/lib/collab/room");

const ARTICLE_ID = 42;
const SAVED_CONTENT = "# Saved\n\nThe article as it sits in Postgres.";

/** A browser tab: holds a document and runs one round of sync at a time. */
class Client {
  doc = new Y.Doc();
  private serverSv: Uint8Array | undefined;

  async sync() {
    const pending = this.serverSv
      ? Y.encodeStateAsUpdate(this.doc, this.serverSv)
      : undefined;

    const result = await syncRoom(
      ARTICLE_ID,
      pending && pending.length > 0 ? toBase64(pending) : undefined,
      toBase64(Y.encodeStateVector(this.doc)),
    );

    Y.applyUpdate(this.doc, fromBase64(result.update));
    this.serverSv = fromBase64(result.sv);
    return result;
  }

  type(field: string, index: number, text: string) {
    this.doc.getText(field).insert(index, text);
  }

  text(field: string) {
    return this.doc.getText(field).toString();
  }
}

describe("collaborative room", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
    vi.mocked(getArticleById).mockResolvedValue({
      id: ARTICLE_ID,
      title: "Saved title",
      content: SAVED_CONTENT,
      createdAt: "2026-01-01",
      author: "Ada",
      imageUrl: null,
    });
  });

  it("seeds a new room from the saved article", async () => {
    const alice = new Client();
    const result = await alice.sync();

    expect(result.seeded).toBe(true);
    expect(alice.text(CONTENT_FIELD)).toBe(SAVED_CONTENT);
    expect(alice.text(TITLE_FIELD)).toBe("Saved title");
  });

  it("tells a later joiner the room already existed", async () => {
    await new Client().sync();
    const bob = new Client();

    expect((await bob.sync()).seeded).toBe(false);
    expect(bob.text(CONTENT_FIELD)).toBe(SAVED_CONTENT);
  });

  it("seeds the article text exactly once when two tabs join at the same moment", async () => {
    // The failure this guards against: both tabs independently inserting the
    // saved text into their own document, which merges into it twice.
    const [alice, bob] = [new Client(), new Client()];
    await Promise.all([alice.sync(), bob.sync()]);

    expect(alice.text(CONTENT_FIELD)).toBe(SAVED_CONTENT);
    expect(bob.text(CONTENT_FIELD)).toBe(SAVED_CONTENT);
    expect(getArticleById).toHaveBeenCalled();
  });

  it("merges edits made at the same time in different places", async () => {
    const [alice, bob] = [new Client(), new Client()];
    await alice.sync();
    await bob.sync();

    // Neither has seen the other yet.
    alice.type(CONTENT_FIELD, 0, "ALICE ");
    bob.type(CONTENT_FIELD, bob.text(CONTENT_FIELD).length, "\nBOB");

    await alice.sync();
    await bob.sync();
    await alice.sync();

    expect(alice.text(CONTENT_FIELD)).toBe(bob.text(CONTENT_FIELD));
    expect(alice.text(CONTENT_FIELD)).toContain("ALICE ");
    expect(alice.text(CONTENT_FIELD)).toContain("BOB");
    // The base text survived intact, exactly once.
    expect(
      alice.text(CONTENT_FIELD).split("The article as it sits").length,
    ).toBe(2);
  });

  it("converges when the same client syncs repeatedly with nothing to say", async () => {
    const alice = new Client();
    await alice.sync();
    const before = alice.text(CONTENT_FIELD);

    await alice.sync();
    await alice.sync();

    expect(alice.text(CONTENT_FIELD)).toBe(before);
  });

  it("re-sends an edit that a racing write dropped, within two ticks", async () => {
    // Two servers reading and writing the same key can clobber each other.
    // Recovery takes two ticks, and it is worth being precise about why: the
    // client sends the difference against the state vector the server last
    // advertised, and right after the clobber that vector still claims the
    // edit was received. The *reply* to that tick carries the rolled-back
    // vector, and the tick after it sees the gap and resends.
    const alice = new Client();
    await alice.sync();

    const stale = store.get(`collab:${ARTICLE_ID}`);
    alice.type(CONTENT_FIELD, 0, "IMPORTANT ");
    await alice.sync();
    expect(store.get(`collab:${ARTICLE_ID}`)).not.toBe(stale);

    // Someone else's write lands on top, built from the pre-edit state.
    store.set(`collab:${ARTICLE_ID}`, stale);

    // First tick: still trusting the old acknowledgement, so nothing is sent —
    // but the reply reveals the room has gone backwards.
    await alice.sync();
    const midway = new Client();
    await midway.sync();
    expect(midway.text(CONTENT_FIELD)).not.toContain("IMPORTANT ");

    // Second tick: the gap is visible, and the edit goes again.
    await alice.sync();

    const bob = new Client();
    await bob.sync();
    expect(bob.text(CONTENT_FIELD)).toContain("IMPORTANT ");
    expect(alice.text(CONTENT_FIELD)).toBe(bob.text(CONTENT_FIELD));
  });

  it("never loses the edit from the client that made it", async () => {
    // Whatever the network does, the typist's own document is authoritative
    // for their own keystrokes — this is what makes a dropped write survivable.
    const alice = new Client();
    await alice.sync();
    alice.type(CONTENT_FIELD, 0, "MINE ");

    store.delete(`collab:${ARTICLE_ID}`);

    expect(alice.text(CONTENT_FIELD)).toContain("MINE ");
    await alice.sync();
    expect(alice.text(CONTENT_FIELD)).toContain("MINE ");
  });

  it("keeps a title edit separate from a content edit", async () => {
    const [alice, bob] = [new Client(), new Client()];
    await alice.sync();
    await bob.sync();

    alice.type(TITLE_FIELD, 0, "New: ");
    bob.type(CONTENT_FIELD, 0, "Body first. ");

    await alice.sync();
    await bob.sync();
    await alice.sync();

    expect(alice.text(TITLE_FIELD)).toBe("New: Saved title");
    expect(alice.text(CONTENT_FIELD)).toBe(`Body first. ${SAVED_CONTENT}`);
    expect(bob.text(TITLE_FIELD)).toBe(alice.text(TITLE_FIELD));
  });

  it("re-seeds from the saved article after the room is cleared", async () => {
    // What a revert relies on: the room holds the pre-revert text, and dropping
    // it is what stops the next editor from picking that text back up.
    const alice = new Client();
    await alice.sync();
    alice.type(CONTENT_FIELD, 0, "STALE ");
    await alice.sync();

    await clearRoom(ARTICLE_ID);
    vi.mocked(getArticleById).mockResolvedValue({
      id: ARTICLE_ID,
      title: "Saved title",
      content: "Restored body.",
      createdAt: "2026-01-01",
      author: "Ada",
      imageUrl: null,
    });

    const bob = new Client();
    expect((await bob.sync()).seeded).toBe(true);
    expect(bob.text(CONTENT_FIELD)).toBe("Restored body.");
  });

  it("starts an empty room for an article with no saved content", async () => {
    vi.mocked(getArticleById).mockResolvedValue(null);

    const alice = new Client();
    await alice.sync();

    expect(alice.text(CONTENT_FIELD)).toBe("");
    expect(alice.text(TITLE_FIELD)).toBe("");
  });
});
