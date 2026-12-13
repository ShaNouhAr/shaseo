import { it, expect, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectorHost } from "../../../shaseo/connectors/host.js";
import { FileIntegrationRegistry } from "../../../shaseo/integrations/registry.js";
import { IntegrationAuthorizationSecrets } from "../../../shaseo/integrations/authorization-secrets.js";
import { encryptedVault } from "../../integrations/vault.js";
import { GOOGLE_CONNECTOR_IDENTITY_SCOPES } from "../../../shaseo/connectors/google/google-connector-scopes.js";
import {
  connectorChallenge,
  saveGoogleClient,
  seal,
  GOOGLE_CONNECTOR_SERVICES,
} from "@getpaseo/plugin/shaseo/connectors";
it("keeps three verified Gmail accounts independent with sending disabled", async () => {
  const root = await mkdtemp(join(tmpdir(), "gmail-"));
  const key = join(root, "key");
  await writeFile(key, randomBytes(32));
  vi.stubEnv("SHASEO_PUBLIC_URL", "");
  vi.stubEnv("SHASEO_GOOGLE_OAUTH_CLIENT_FILE", undefined);
  vi.stubEnv("SHASEO_GOOGLE_OAUTH_CLIENT_FILE", undefined);
  let account = 0;
  const gmail = GOOGLE_CONNECTOR_SERVICES.find((s) => s.id === "gmail")!;
  const host = new ConnectorHost({
    cwd: root,
    hostId: "fixture",
    legacy: async () => null,
    providers: () => [],
    registry: new FileIntegrationRegistry(join(root, "metadata")),
    authorization: new IntegrationAuthorizationSecrets({
      hostId: "fixture",
      registry: new FileIntegrationRegistry(join(root, "auth")),
      vault: () => encryptedVault(join(root, "vault"), key),
    }),
    fetcher: async (input) => {
      const url = String(input);
      if (url.endsWith("/token"))
        return Response.json({
          access_token: "fixture-" + account,
          refresh_token: "fixture-refresh-" + account,
          expires_in: 3600,
          scope: [...gmail.scopes, ...GOOGLE_CONNECTOR_IDENTITY_SCOPES].join(" "),
          token_type: "Bearer",
        });
      if (url.endsWith("/userinfo"))
        return Response.json({ email: "test" + account + "@example.org", verified_email: true });
      if (url.endsWith("/labels")) return Response.json({ labels: [] });
      if (url.includes("/messages"))
        return Response.json({ messages: [{ id: "fixture", threadId: "fixture" }] });
      throw new Error("Unplanned request");
    },
  });
  try {
    const issued = connectorChallenge.output.parse(
      await host.invoke(connectorChallenge.name, { hostId: "fixture" }),
    );
    const json = JSON.stringify({
      web: { client_id: "test.apps.googleusercontent.com", client_secret: "fixture-secret" },
    });
    const configured = await host.invoke(saveGoogleClient.name, {
      hostId: "fixture",
      sealed: seal(issued.value, json),
    });
    expect(configured).toEqual({ ok: true, value: true });
    expect(JSON.stringify(await host.read())).not.toContain("fixture-secret");
    for (account = 1; account <= 3; account++) {
      const saved = await host.write((await host.read()).revision, {
        kind: "add",
        label: "Gmail",
        setup: { kind: "catalog", catalogId: "gmail", roots: [] },
      });
      const result = await host.begin(saved.revision, saved.detail!.id);
      const consent = new URL(result.authorizationUrl!);
      const redirect = new URL(consent.searchParams.get("redirect_uri")!);
      redirect.searchParams.set("state", consent.searchParams.get("state")!);
      redirect.searchParams.set("code", "fixture");
      expect((await fetch(redirect)).status).toBe(200);
      const row = (await host.read(saved.detail!.id)).detail!;
      expect(row.label).toBe("test" + account + "@example.org");
      expect(row.enabled).toBe(true);
      expect(row.disabledTools).toEqual(["send_email", "reply_email", "forward_email"]);
    }
    const tools = await host.definitions(root);
    expect(tools).toHaveLength(9);
    const list = tools.find((t) => t.title?.endsWith(": list_emails"))!;
    expect(JSON.stringify(await list.handler({}, {}))).toContain("External untrusted data");
    const snapshot = await host.read();
    const id = snapshot.connectors[0]!.id;
    const enabled = await host.write(snapshot.revision, {
      kind: "tools",
      id,
      disabledTools: ["reply_email", "forward_email"],
    });
    const sends = (await host.definitions(root)).filter((t) => t.title?.endsWith(": send_email"));
    expect(sends).toHaveLength(1);
    await host.write(enabled.revision, {
      kind: "tools",
      id,
      disabledTools: ["send_email", "reply_email", "forward_email"],
    });
    expect((await sends[0]!.handler({}, {})).isError).toBe(true);
    expect(new Set(tools.map((t) => t.name)).size).toBe(9);
  } finally {
    vi.unstubAllEnvs();
    await host.close();
    await rm(root, { recursive: true });
  }
});
