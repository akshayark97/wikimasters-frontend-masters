/**
 * Carry view counts from the old Upstash Redis into the `views` party:
 *
 *   npm run views:backfill                      # dry run, and save a snapshot
 *   npm run views:backfill -- --apply           # seed the rooms
 *   npm run views:backfill -- --from-snapshot --apply   # replay after Upstash is gone
 *
 * Reports without writing unless asked, because this is a one-off against a
 * store that is about to be deleted and there is no second chance to look.
 *
 * Safe to re-run: the party takes the higher of what it holds and what it is
 * offered, so a second pass is a no-op rather than double-counting or throwing
 * away views recorded in between.
 *
 * Talks to Upstash over its REST API rather than the SDK — the SDK was removed
 * with the rest of Redis, and re-adding a dependency for a script that runs
 * once would be a poor trade.
 *
 * IMPORTANT: rooms live wherever the party runs. Point this at the same party
 * the deployed app uses (NEXT_PUBLIC_PARTYKIT_HOST), or the counts will land in
 * a local dev party and go nowhere.
 */
import { readFileSync, writeFileSync } from "node:fs";
import "dotenv/config";

/**
 * Where the counts read out of Redis are kept, so they outlive it.
 *
 * Rooms live wherever the party runs: counts seeded into a local `partykit
 * dev` do not follow a deploy. Once Upstash is gone there is no second read,
 * so every run that touches Redis writes this file, and `--from-snapshot`
 * replays it into whatever party is named next.
 */
const SNAPSHOT_PATH = "view-counts.backup.json";

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const SECRET = process.env.COLLAB_SECRET;
const HOST = process.env.NEXT_PUBLIC_PARTYKIT_HOST ?? "127.0.0.1:1999";

const apply = process.argv.includes("--apply");
const fromSnapshot = process.argv.includes("--from-snapshot");

const partyOrigin = () =>
  HOST.startsWith("localhost") || HOST.startsWith("127.0.0.1")
    ? `http://${HOST}`
    : `https://${HOST}`;

async function redis<T>(path: string): Promise<T> {
  const response = await fetch(`${REDIS_URL}/${path}`, {
    headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
  });
  if (!response.ok) {
    throw new Error(`Redis ${path} -> ${response.status}`);
  }
  const { result } = (await response.json()) as { result: T };
  return result;
}

/** Every pageview key, following the cursor until it comes back to "0". */
async function scanViewKeys(): Promise<string[]> {
  const keys: string[] = [];
  let cursor = "0";

  do {
    const [next, batch] = await redis<[string, string[]]>(
      `scan/${cursor}?match=pageviews:articles:*&count=200`,
    );
    keys.push(...batch);
    cursor = next;
  } while (cursor !== "0");

  return keys;
}

async function seedRoom(articleId: number, views: number): Promise<number> {
  const response = await fetch(
    `${partyOrigin()}/parties/views/article-${articleId}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-collab-secret": SECRET as string,
      },
      body: JSON.stringify({ views }),
    },
  );
  if (!response.ok) {
    throw new Error(`Party refused article ${articleId}: ${response.status}`);
  }
  const { views: merged } = (await response.json()) as { views: number };
  return merged;
}

async function readRoom(articleId: number): Promise<number | null> {
  try {
    const response = await fetch(
      `${partyOrigin()}/parties/views/article-${articleId}`,
      { headers: { "x-collab-secret": SECRET as string } },
    );
    if (!response.ok) return null;
    const { views } = (await response.json()) as { views: number };
    return views;
  } catch {
    return null;
  }
}

async function main() {
  if (!SECRET) {
    throw new Error("COLLAB_SECRET must be set to write to the party.");
  }

  let source: Record<string, number>;

  if (fromSnapshot) {
    console.log(`📥 Reading view counts from ${SNAPSHOT_PATH}`);
    source = JSON.parse(readFileSync(SNAPSHOT_PATH, "utf-8"));
  } else {
    if (!REDIS_URL || !REDIS_TOKEN) {
      throw new Error(
        "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set — " +
          `put the old values back in .env, or replay ${SNAPSHOT_PATH} with ` +
          "--from-snapshot.",
      );
    }

    console.log("📥 Reading view counts from Redis");
    const keys = await scanViewKeys();
    if (keys.length === 0) {
      console.log("Nothing to migrate: no pageviews:articles:* keys in Redis.");
      return;
    }

    const counts = await redis<(string | number | null)[]>(
      `mget/${keys.join("/")}`,
    );

    source = {};
    for (const [index, key] of keys.entries()) {
      source[String(key.split(":").pop())] = Number(counts[index]);
    }

    // Written on every run, dry included: once Upstash is deleted there is no
    // second chance to read these.
    writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(source, null, 2)}\n`);
    console.log(`💾 Saved a copy to ${SNAPSHOT_PATH}`);
  }

  console.log(`📤 Target party: ${partyOrigin()}`);
  console.log(
    apply ? "✍️  Applying\n" : "🔍 Dry run — nothing will be written\n",
  );

  let migrated = 0;
  let skipped = 0;
  let unchanged = 0;

  for (const [key, raw] of Object.entries(source)) {
    const articleId = Number(key);
    const views = Number(raw);

    if (!Number.isInteger(articleId) || !Number.isInteger(views) || views < 1) {
      console.log(`  ⏭️  article ${key} — not a usable count (${raw})`);
      skipped++;
      continue;
    }

    const before = await readRoom(articleId);

    if (!apply) {
      const outcome =
        before === null
          ? "party unreachable"
          : before >= views
            ? `party already has ${before} — would stay`
            : `party has ${before} — would become ${views}`;
      console.log(`  article ${articleId}: redis ${views}, ${outcome}`);
      if (before !== null && before >= views) unchanged++;
      else migrated++;
      continue;
    }

    const merged = await seedRoom(articleId, views);
    if (before !== null && merged === before && before >= views) {
      console.log(`  article ${articleId}: left at ${merged} (already higher)`);
      unchanged++;
    } else {
      console.log(`  article ${articleId}: ${before ?? "?"} → ${merged}`);
      migrated++;
    }
  }

  console.log(
    `\n${apply ? "✅ Done" : "🔍 Dry run complete"} — ` +
      `${migrated} to migrate, ${unchanged} already current, ${skipped} skipped.`,
  );
  if (!apply) console.log("Re-run with --apply to write them.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Backfill failed:", err);
    process.exit(1);
  });
