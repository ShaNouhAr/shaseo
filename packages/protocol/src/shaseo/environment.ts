// Shaseo configuration uses `SHASEO_*` environment variables; Paseo source reads
// `PASEO_*`. Each process entry point calls applyShaseoEnvironment() before any
// Paseo module reads the environment, so Shaseo setups work without editing
// Paseo's readers.
//
// A `PASEO_*` value that is already set wins. Paseo sets those itself for the
// processes it spawns (for example `PASEO_HOME` for an agent's CLI calls), and
// that more specific value must not be overwritten by a user's shell-wide
// `SHASEO_*` setting inherited alongside it.

const USER_PREFIX = "SHASEO_";
const PASEO_PREFIX = "PASEO_";

type MutableEnvironment = Record<string, string | undefined>;

export function applyShaseoEnvironment(env: MutableEnvironment): void {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined || !key.startsWith(USER_PREFIX)) continue;
    const paseoKey = PASEO_PREFIX + key.slice(USER_PREFIX.length);
    if (env[paseoKey] === undefined) env[paseoKey] = value;
  }
}
