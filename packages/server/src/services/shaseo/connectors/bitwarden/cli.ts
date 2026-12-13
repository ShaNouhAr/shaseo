import { spawn } from "node:child_process";
import { mkdir, chmod } from "node:fs/promises";
import { join } from "node:path";
export interface Account {
  id: string;
  clientId: string;
  clientSecret: string;
  session?: string;
}
export type Runner = (
  account: Account,
  signal: AbortSignal,
  args: string[],
  input?: unknown,
  password?: string,
) => Promise<string>;
export function createRunner(home: string): Runner {
  return async (account, signal, args, input, password) => {
    const dir = join(home, "integrations", "bitwarden", account.id);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700);
    signal.throwIfAborted();
    const executable =
      process.env.SHASEO_BW_CLI ??
      process.env.SHASEO_BW_CLI ??
      "/opt/shaseo/bitwarden/node_modules/.bin/bw";
    if (!executable.startsWith("/")) throw new Error();
    const env: NodeJS.ProcessEnv = {
      HOME: dir,
      PATH: "/usr/local/bin:/usr/bin:/bin",
      BITWARDENCLI_APPDATA_DIR: dir,
      BW_NOINTERACTION: "true",
    };
    if (args[0] === "login") {
      env.BW_CLIENTID = account.clientId;
      env.BW_CLIENTSECRET = account.clientSecret;
    }
    if (password) env.SHASEO_UNLOCK = password;
    if (account.session) env.BW_SESSION = account.session;
    return new Promise<string>((resolve, reject) => {
      const child = spawn(executable, args, {
        cwd: dir,
        env,
        signal,
        timeout: 60000,
        killSignal: "SIGKILL",
        stdio: ["pipe", "pipe", "ignore"],
      });
      const chunks: Buffer[] = [];
      let size = 0;
      child.stdout.on("data", (data: Buffer) => {
        size += data.length;
        if (size > 16 * 1024 * 1024) child.kill("SIGKILL");
        else chunks.push(data);
      });
      const fail = () => reject(new Error("Bitwarden command failed"));
      child.on("error", fail);
      child.stdin.on("error", fail);
      child.on("close", (code) => {
        if (code === 0 && size <= 16 * 1024 * 1024)
          resolve(Buffer.concat(chunks).toString().trim());
        else fail();
      });
      child.stdin.end(
        input === undefined ? undefined : Buffer.from(JSON.stringify(input)).toString("base64"),
      );
    });
  };
}
export function serverUrl(server: string) {
  if (["bitwarden.com", "bitwarden.eu"].includes(server)) return "https://vault." + server;
  const url = new URL(server);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error();
  return url.href.replace(/\/$/, "");
}
