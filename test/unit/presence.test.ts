import { beforeEach, describe, expect, it, vi } from "vitest";
import redis from "@/cache";
import { heartbeat, readPresence } from "@/lib/presence";

vi.mock("@/cache");

/** Matches STALE_AFTER_MS in src/lib/presence.ts. */
const STALE_AFTER_MS = 20_000;

const entry = (name: string, mode: "viewing" | "editing", ageMs = 0) =>
  JSON.stringify({ name, mode, ts: Date.now() - ageMs });

describe("presence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(redis.hset).mockResolvedValue(1);
    vi.mocked(redis.expire).mockResolvedValue(1);
    vi.mocked(redis.hdel).mockResolvedValue(1);
    vi.mocked(redis.hgetall).mockResolvedValue({});
  });

  describe("readPresence", () => {
    it("excludes the caller from their own list", async () => {
      vi.mocked(redis.hgetall).mockResolvedValue({
        "user-1": entry("Ada", "viewing"),
        "user-2": entry("Grace", "viewing"),
      });

      const present = await readPresence(1, "user-1");

      expect(present).toEqual([
        { userId: "user-2", name: "Grace", mode: "viewing" },
      ]);
    });

    it("drops entries past the freshness window and clears them", async () => {
      vi.mocked(redis.hgetall).mockResolvedValue({
        "user-1": entry("Ada", "viewing"),
        "user-2": entry("Grace", "viewing", STALE_AFTER_MS + 1000),
      });

      const present = await readPresence(1);

      expect(present).toEqual([
        { userId: "user-1", name: "Ada", mode: "viewing" },
      ]);
      expect(redis.hdel).toHaveBeenCalledWith("presence:1", "user-2");
    });

    it("sorts editors first, then by name", async () => {
      vi.mocked(redis.hgetall).mockResolvedValue({
        "user-1": entry("Zoe", "viewing"),
        "user-2": entry("Ada", "viewing"),
        "user-3": entry("Grace", "editing"),
      });

      const present = await readPresence(1);

      expect(present.map((p) => p.name)).toEqual(["Grace", "Ada", "Zoe"]);
    });

    it("tolerates entries Upstash has already parsed into objects", async () => {
      vi.mocked(redis.hgetall).mockResolvedValue({
        "user-1": { name: "Ada", mode: "editing", ts: Date.now() },
      });

      const present = await readPresence(1);

      expect(present).toEqual([
        { userId: "user-1", name: "Ada", mode: "editing" },
      ]);
    });

    it("returns an empty list when the key is missing", async () => {
      vi.mocked(redis.hgetall).mockResolvedValue(null);

      await expect(readPresence(1)).resolves.toEqual([]);
    });

    it("returns an empty list rather than throwing when Redis is down", async () => {
      vi.mocked(redis.hgetall).mockRejectedValue(new Error("unreachable"));

      await expect(readPresence(1)).resolves.toEqual([]);
    });
  });

  describe("heartbeat", () => {
    it("records the user, refreshes the key, and returns everyone else", async () => {
      vi.mocked(redis.hgetall).mockResolvedValue({
        "user-1": entry("Ada", "editing"),
        "user-2": entry("Grace", "viewing"),
      });

      const present = await heartbeat(
        7,
        { id: "user-1", name: "Ada" },
        "editing",
      );

      expect(redis.hset).toHaveBeenCalledWith("presence:7", {
        "user-1": expect.stringContaining('"mode":"editing"'),
      });
      expect(redis.expire).toHaveBeenCalledWith(
        "presence:7",
        expect.any(Number),
      );
      expect(present).toEqual([
        { userId: "user-2", name: "Grace", mode: "viewing" },
      ]);
    });

    it("returns an empty list rather than throwing when Redis is down", async () => {
      vi.mocked(redis.hset).mockRejectedValue(new Error("unreachable"));

      await expect(
        heartbeat(7, { id: "user-1", name: "Ada" }, "viewing"),
      ).resolves.toEqual([]);
    });
  });
});
