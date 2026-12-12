import { it, expect, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConnectorHost } from "../../../otto/connectors/host.js";
import { FileIntegrationRegistry } from "../../../otto/integrations/registry.js";
import { IntegrationAuthorizationSecrets } from "../../../otto/integrations/authorization-secrets.js";
import { encryptedVault } from "../../integrations/vault.js";
import { GOOGLE_CONNECTOR_IDENTITY_SCOPES } from "../../../otto/connectors/google/google-connector-scopes.js";
import { GOOGLE_CONNECTOR_SERVICES } from "@getpaseo/plugin/otto/connectors";
it("keeps three verified Gmail accounts independent with sending disabled", async () => {
  const root = await mkdtemp(join(tmpdir(), "gmail-"));
  const key = join(root, "key");
  await writeFile(key, randomBytes(32));
  vi.stubEnv("SHASEO_PUBLIC_URL", "");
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
    registration: async () => ({
      client_id: "test.apps.googleusercontent.com",
      client_secret: "fixture",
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
      throw new Error("Unplanned request");
    },
  });
  try {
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
    expect(new Set(tools.map((t) => t.name)).size).toBe(9);
  } finally {
    vi.unstubAllEnvs();
    await host.close();
    await rm(root, { recursive: true });
  }
});
