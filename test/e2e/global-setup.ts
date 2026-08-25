import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import dotenv from "dotenv";

// playwright.config.ts loads .env.test and .env.test.local, not .env — and the
// app reads .env for COLLAB_SECRET. wrangler is handed its vars explicitly, so
// without this the two sides sign and verify with different secrets and every
// collaboration request 401s. dotenv does not override what is already set, so
// the test-specific files still win.
dotenv.config({ quiet: true, path: ".env" });

let devServer: ChildProcess | null = null;
let partyServer: ChildProcess | null = null;

/**
 * The collaboration worker. Live co-editing, presence, and view counts all run
 * against it, so none of them can be exercised without one. `wrangler dev`
 * serves the Durable Objects locally, with no Cloudflare account needed.
 */
async function startParty() {
  if (!process.env.COLLAB_SECRET) {
    throw new Error(
      "COLLAB_SECRET is not set. The app and the worker must share it, or " +
        "every collaboration request will be refused.",
    );
  }

  console.log("Starting collaboration worker...");
  partyServer = spawn(
    "npx",
    [
      "wrangler",
      "dev",
      "--port",
      "8787",
      // Secrets are not read from .env by wrangler the way partykit did, so
      // the two sides are handed the same values explicitly.
      "--var",
      `COLLAB_SECRET:${process.env.COLLAB_SECRET ?? ""}`,
      "--var",
      `APP_URL:${process.env.APP_URL ?? "http://localhost:3000"}`,
    ],
    {
      env: { ...process.env, PLAYWRIGHT: "1" },
      stdio: "inherit",
      shell: true,
    },
  );

  // Any HTTP answer means it is up: the worker 404s an unknown path, which
  // waitForServer would keep waiting through.
  await waitForAnyResponse("http://localhost:8787/views/warmup", 180000);
  console.log("✅ Collaboration worker is ready");
}

async function globalSetup() {
  // Build and start the production server for tests
  console.log("Building Next.js app...");
  await new Promise((resolve, reject) => {
    const build = spawn("npm", ["run", "build"], {
      env: { ...process.env, PLAYWRIGHT: "1" },
      stdio: "inherit",
      shell: true,
    });
    build.on("exit", (code) => {
      if (code === 0) resolve(undefined);
      else reject(new Error(`npm run build failed with code ${code}`));
    });
  });

  console.log("Starting production server...");
  devServer = spawn("npm", ["run", "start"], {
    env: { ...process.env, PLAYWRIGHT: "1" },
    stdio: "inherit",
    shell: true,
  });

  // Wait for server to be ready
  await waitForServer("http://localhost:3000", 120000);
  console.log("✅ Dev server is ready");

  // After the app, because the worker seeds rooms by calling back into it.
  await startParty();

  // Ensure Postgres sequences are at or above the current max(id) to avoid
  // duplicate-key errors when tests create rows. Some Neon branch operations
  // or inherited data can leave sequences behind the table max value.
  try {
    // Import the Neon client dynamically to avoid alias/resolution issues.
    // Use the DATABASE_URL already loaded into process.env by the dotenv calls above.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(process.env.DATABASE_URL || "");
    console.log(
      "🔁 Syncing articles sequence to MAX(id) to avoid PK collisions...",
    );
    await sql.query(
      `SELECT setval(pg_get_serial_sequence('articles','id'), COALESCE((SELECT MAX(id) FROM articles), 1), true);`,
    );
    console.log("✅ Sequence sync complete");
  } catch (err) {
    console.warn("⚠️ Failed to sync articles sequence:", err);
  }

  // Store the server process IDs for teardown
  writeFileSync(
    join(process.cwd(), ".test-server-pid.json"),
    JSON.stringify({ pid: devServer.pid, partyPid: partyServer?.pid }, null, 2),
  );
}

/** Resolves as soon as the host answers at all, whatever the status. */
async function waitForAnyResponse(url: string, timeout: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      await fetch(url);
      return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Server did not start within ${timeout}ms`);
}

async function waitForServer(url: string, timeout: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 404) {
        return;
      }
    } catch (_error) {
      // Server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Server did not start within ${timeout}ms`);
}

export default globalSetup;
