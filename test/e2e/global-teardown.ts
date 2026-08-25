import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

async function globalTeardown() {
  // Kill the dev server first
  const serverPidPath = join(process.cwd(), ".test-server-pid.json");
  if (existsSync(serverPidPath)) {
    try {
      const { pid, partyPid } = JSON.parse(
        readFileSync(serverPidPath, "utf-8"),
      );
      console.log(`Stopping dev server (PID: ${pid})...`);
      process.kill(pid, "SIGTERM");

      if (partyPid) {
        console.log(`Stopping collaboration worker (PID: ${partyPid})...`);
        // Its own child holds port 8787, so kill the group rather than the
        // wrapper — otherwise the next run finds the port taken.
        try {
          process.kill(-partyPid, "SIGTERM");
        } catch {
          process.kill(partyPid, "SIGTERM");
        }
      }

      unlinkSync(serverPidPath);
    } catch (error) {
      console.error("Failed to stop dev server:", error);
    }
  }
}

export default globalTeardown;
