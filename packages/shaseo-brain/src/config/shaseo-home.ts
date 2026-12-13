/**
 * Resolves $SHASEO_HOME exactly as the Shaseo daemon does (see
 * packages/server/src/server/shaseo-home.ts): env override, else `~/.shaseo`, tilde
 * expanded, made private. Sharing this rule is what lets shaseo-brain's config sit
 * next to Shaseo's - and follow it into the dev home whenever the dev scripts export
 * SHASEO_HOME. There is deliberately no dev-path logic here; that lives in shell.
 */
import { homedir } from "node:os";
import path from "node:path";

import { ensurePrivateDirectory } from "./private-files.js";

function expandHomeDir(input: string): string {
  if (input.startsWith("~/")) return path.join(homedir(), input.slice(2));
  if (input === "~") return homedir();
  return input;
}

export function resolveShaseoHome(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.SHASEO_HOME ?? "~/.shaseo";
  const resolved = path.resolve(expandHomeDir(raw));
  ensurePrivateDirectory(resolved);
  return resolved;
}
