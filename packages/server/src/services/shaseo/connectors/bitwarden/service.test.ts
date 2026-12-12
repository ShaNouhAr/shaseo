import { it, expect } from "vitest";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectorChallenges, seal } from "@getpaseo/plugin/otto/connectors";
import { FileIntegrationRegistry } from "../../../otto/integrations/registry.js";
import { IntegrationAuthorizationSecrets } from "../../../otto/integrations/authorization-secrets.js";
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
    let writes = 0;
    const runner: Runner = async (account, signal, args, input, password) => {
      signal.throwIfAborted();
      if (args[0] === "unlock") {
        expect(password).toBe(master);
        return token;
      }
      if (["login", "config", "lock"].includes(args[0]!)) return "";
      expect(account.session).toBe(token);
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
    await restarted.manage({ kind: "lock" });
    expect((await run("get_item", { id })).isError).toBe(true);
    expect((await open().manage({ kind: "status" })).state).toBe("locked");
  } finally {
    await rm(root, { recursive: true });
  }
});
