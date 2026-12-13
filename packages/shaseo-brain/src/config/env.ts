/**
 * Env-var overrides layered over persisted config, matching Shaseo's precedence
 * (CLI → env → file → default). The brain keeps its own `SHASEO_BRAIN_*` namespace
 * (like `SHASEO_RELAY_*`), plus it honors `SHASEO_HOME` via the path resolver.
 * Overrides are applied in memory only; they are never written back to the file.
 */
import type { BrainConfig } from "./schema.js";

const TRUE = new Set(["1", "true", "yes", "on"]);
const FALSE = new Set(["0", "false", "no", "off"]);

export function parseBooleanEnv(value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  const v = value.trim().toLowerCase();
  if (TRUE.has(v)) return true;
  if (FALSE.has(v)) return false;
  return undefined;
}

export function applyEnvOverrides(config: BrainConfig, env: NodeJS.ProcessEnv): BrainConfig {
  const next: BrainConfig = {
    ...config,
    listen: { ...config.listen },
    auth: { ...config.auth },
    tls: { ...config.tls },
    runtime: { ...config.runtime },
    defaults: { ...config.defaults },
  };

  const enabled = parseBooleanEnv(env.SHASEO_BRAIN_ENABLED);
  if (enabled !== undefined) next.enabled = enabled;

  const autoStart = parseBooleanEnv(env.SHASEO_BRAIN_AUTOSTART);
  if (autoStart !== undefined) next.autoStart = autoStart;

  if (env.SHASEO_BRAIN_LISTEN) next.listen.host = env.SHASEO_BRAIN_LISTEN;
  if (env.SHASEO_BRAIN_PORT) {
    const port = Number(env.SHASEO_BRAIN_PORT);
    if (Number.isFinite(port)) next.listen.port = port;
  }

  if (env.SHASEO_BRAIN_TOKEN) {
    next.auth = { mode: "token", token: env.SHASEO_BRAIN_TOKEN };
  }

  // Back-compat: the old runtime override env var points at a runtime directory.
  if (env.SHASEO_BRAIN_LLAMA_SERVER) {
    next.runtime = { ...next.runtime, path: env.SHASEO_BRAIN_LLAMA_SERVER };
  }
  if (env.SHASEO_BRAIN_MODELS_DIR) next.modelsDir = env.SHASEO_BRAIN_MODELS_DIR;
  if (env.SHASEO_BRAIN_MODEL) next.defaultModel = env.SHASEO_BRAIN_MODEL;

  return next;
}
