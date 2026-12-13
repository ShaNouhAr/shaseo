import { it, expect } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectorChallenges, seal } from "@getpaseo/plugin/shaseo/connectors";
import { FileIntegrationRegistry } from "../../../shaseo/integrations/registry.js";
import { IntegrationAuthorizationSecrets } from "../../../shaseo/integrations/authorization-secrets.js";
import { encryptedVault } from "../../integrations/vault.js";
import { Bitwarden } from "./service.js";
import type { Runner } from "./cli.js";
it("consumes each encrypted input once", () => {
  const challenge = new ConnectorChallenges();
  const fixture = randomUUID();
  const value = seal(challenge.issue(), fixture);
  expect(JSON.stringify(value)).not.toContain(fixture);
  expect(challenge.open(value)).toBe(fixture);
  expect(() => challenge.open(value)).toThrow();
});
it("persists only authorized sessions and projects metadata before returning results", async () => {
  const root = await mkdtemp(join(tmpdir(), "bw-"));
  try {
    const key = join(root, "key");
    await writeFile(key, randomBytes(32));
    const secret = randomUUID(),
      master = randomUUID(),
      token = randomUUID(),
      id = randomUUID();
    const started = Promise.withResolvers<void>();
    let writes = 0;
    const runner: Runner = async (account, signal, args, input, password) => {
      signal.throwIfAborted();
      if (args[0] === "unlock") {
        expect(password).toBe(master);
        return token;
      }
      if (["login", "config", "lock"].includes(args[0]!)) return "";
      expect(account.session).toBe(token);
      if (args[0] === "sync") {
        started.resolve();
        return new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error(secret)), { once: true }),
        );
      }
      if (args[0] === "delete") {
        expect(args).toEqual(["delete", "item", id]);
        return "";
      }
      if (args[0] === "create") {
        expect(input).toMatchObject({ login: { password: expect.any(String) } });
      }
      const row = {
        id: args[2] ?? id,
        name: "fixture",
        type: 1,
        login: {
          username: secret,
          password: secret,
          totp: secret,
          uris: [{ uri: "https://" + secret + "@example.org/path?key=" + secret }],
        },
        fields: [{ value: secret }],
        notes: secret,
      };
      if (args[0] === "list") return JSON.stringify([row]);
      if (args[0] === "edit") {
        writes++;
        expect(JSON.stringify(input)).toContain(secret);
      }
      return JSON.stringify(row);
    };
    const open = () =>
      new Bitwarden(
        new IntegrationAuthorizationSecrets({
          hostId: "fixture",
          registry: new FileIntegrationRegistry(join(root, "auth")),
          vault: () => encryptedVault(join(root, "vault"), key),
        }),
        runner,
      );
    const host = open();
    await host.manage({
      kind: "login",
      server: "bitwarden.eu",
      clientId: "fixture",
      clientSecret: secret,
    });
    await host.manage({ kind: "unlock", password: master });
    host.close();
    const restarted = open();
    const tools = await restarted.definitions();
    const run = (name: string, value: unknown = {}) =>
      tools.find((t) => t.title === "Bitwarden: " + name)!.handler(value, {});
    for (const name of ["search_items", "get_item"]) {
      const result = JSON.stringify(await run(name, { id }));
      expect(result).toContain("https://example.org");
      expect(result).not.toContain(secret);
    }
    const generated = await run("generate_password");
    const ref = JSON.parse(generated.content[0]!.text!);
    expect(Object.keys(ref).sort()).toEqual(["expiresInSeconds", "passwordRef"]);
    const create = { name: "fixture", passwordRef: ref.passwordRef };
    expect((await run("create_item", create)).isError).toBeUndefined();
    expect((await run("create_item", create)).isError).toBe(true);
    expect((await run("trash_item", { id })).isError).toBeUndefined();
    const moves = [
      { id, folderId: null },
      { id: randomUUID(), folderId: null },
    ];
    await run("plan_bulk_changes", { moves });
    expect(writes).toBe(0);
    const state = await restarted.manage({ kind: "status" });
    const action = { kind: "approve" as const, id: state.plan!.id };
    await restarted.manage(action);
    expect(writes).toBe(2);
    await expect(restarted.manage(action)).rejects.toThrow();
    const syncing = run("sync");
    await started.promise;
    await restarted.manage({ kind: "lock" });
    const canceled = await syncing;
    expect(canceled.isError).toBe(true);
    expect(JSON.stringify(canceled)).not.toContain(secret);
    expect((await run("get_item", { id })).isError).toBe(true);
    expect((await open().manage({ kind: "status" })).state).toBe("locked");
  } finally {
    await rm(root, { recursive: true });
  }
});
