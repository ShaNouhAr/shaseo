import { SHASEO_DEFAULT_HOME } from "@getpaseo/protocol/shaseo/identity";
import os from "node:os";
import path from "node:path";

function expandHomeDir(input: string): string {
  if (input.startsWith("~/")) {
    return path.join(os.homedir(), input.slice(2));
  }
  if (input === "~") {
    return os.homedir();
  }
  return input;
}

export function resolvePaseoHome(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.PASEO_HOME ?? SHASEO_DEFAULT_HOME; // SHASEO(identity)
  const resolved = path.resolve(expandHomeDir(raw));
  return resolved;
}
