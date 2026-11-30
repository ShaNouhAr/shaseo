// FORK(desktop-identity): Shaseo desktop installs next to Otto desktop. Its managed daemon gets
// its own home and port, so it never converts, locks or listens over Otto's ~/.otto daemon and
// both apps can run at once. OTTO_HOME (mapped just before) still wins.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { OTTO_APP_BASE_URL, OTTO_APP_ORIGIN } from "@getpaseo/protocol/otto/identity";

export const SHASEO_DESKTOP_HOME = path.join(os.homedir(), ".shaseo");
export const SHASEO_DESKTOP_LISTEN = "127.0.0.1:6869";

process.env.PASEO_HOME ??= SHASEO_DESKTOP_HOME;

// A managed launch drops PASEO_LISTEN, so the port lives in the home's config. Seed it once, with
// the daemon's own defaults (persisted-config.ts) except the port; never touch an existing file.
if (path.resolve(process.env.PASEO_HOME) === SHASEO_DESKTOP_HOME) {
  const configPath = path.join(SHASEO_DESKTOP_HOME, "config.json");
  if (!existsSync(configPath)) {
    mkdirSync(SHASEO_DESKTOP_HOME, { recursive: true, mode: 0o700 });
    const seed = {
      version: 1,
      daemon: {
        listen: SHASEO_DESKTOP_LISTEN,
        cors: { allowedOrigins: [OTTO_APP_ORIGIN] },
        relay: { enabled: false },
      },
      app: { baseUrl: OTTO_APP_BASE_URL },
    };
    writeFileSync(configPath, `${JSON.stringify(seed, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  }
}
