// Otto configuration uses `OTTO_*` environment variables; Paseo source reads
// `PASEO_*`. Each process entry point calls applyOttoEnvironment() before any
// Paseo module reads the environment, so existing Otto setups keep working
// without editing Paseo's readers.
//
// A `PASEO_*` value that is already set wins. Paseo sets those itself for the
// processes it spawns (for example `PASEO_HOME` for an agent's CLI calls), and
// that more specific value must not be overwritten by a user's shell-wide
// `OTTO_*` setting inherited alongside it.

// FORK(identity): users configure Shaseo with `SHASEO_*`; `OTTO_*` is still read (internal
// plumbing between Otto modules, and setups that predate the rename). SHASEO_ wins over OTTO_.
const USER_PREFIXES = ["SHASEO_", "OTTO_"] as const;
const PASEO_PREFIX = "PASEO_";

type MutableEnvironment = Record<string, string | undefined>;

export function applyOttoEnvironment(env: MutableEnvironment): void {
  // Some Otto modules read their own OTTO_* names directly: SHASEO_* feeds those too.
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || !key.startsWith(USER_PREFIXES[0])) continue;
    const ottoKey = USER_PREFIXES[1] + key.slice(USER_PREFIXES[0].length);
    if (env[ottoKey] === undefined) env[ottoKey] = value;
  }
  for (const prefix of USER_PREFIXES) {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined || !key.startsWith(prefix)) {
        continue;
      }
      const paseoKey = PASEO_PREFIX + key.slice(prefix.length);
      if (env[paseoKey] === undefined) {
        env[paseoKey] = value;
      }
    }
  }
}
