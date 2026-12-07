// FORK(app-updates): the commit an app build comes from, written into the app config
// (`extra.shaseoBuild`) so the app can tell a newer published build from its own.
// Builds without git (an exported tree) pass SHASEO_BUILD_COMMIT and SHASEO_BUILD_COMMITTED_AT.
const { execFileSync } = require("node:child_process");

module.exports = function shaseoBuildInfo(cwd = __dirname) {
  const commit = process.env.SHASEO_BUILD_COMMIT;
  const committedAt = process.env.SHASEO_BUILD_COMMITTED_AT;
  if (commit && committedAt) return { commit: commit.slice(0, 9), committedAt };
  try {
    const [hash, date] = execFileSync("git", ["log", "-1", "--format=%h%n%cI", "--abbrev=9"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .split("\n");
    return hash && date ? { commit: hash, committedAt: date } : null;
  } catch {
    return null;
  }
};
