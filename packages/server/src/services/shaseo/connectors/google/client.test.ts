import { it, expect } from "vitest";
import { parseClient } from "./client.js";
import { createServer } from "node:http";
import { once } from "node:events";
import { ConnectorOAuthBroker } from "../../../shaseo/connectors/oauth-broker.js";
import {
  connectorServerSummary,
  type ConnectorBundle,
} from "../../../shaseo/connectors/configuration.js";
it("distinguishes web clients and rejects malformed registrations without echoing input", () => {
  const fixture = { client_id: "fixture.apps.googleusercontent.com", client_secret: "synthetic" };
  expect(parseClient(JSON.stringify({ installed: fixture }))).toEqual(fixture);
  expect(parseClient(JSON.stringify({ web: fixture })).web).toBe(true);
  expect(() => parseClient("invalid")).toThrow("Import a Google");
});
it("routes a public callback only to its pending flow and rejects replay", async () => {
  const bundle: ConnectorBundle = {
    server: { type: "http", url: "https://fixture.invalid", headers: {} },
    oauth: true,
  };
  const entry = {
    id: "test",
    generation: "test",
    fingerprint: "test",
    label: "test",
    catalogId: null,
    enabled: false,
    disabledTools: [],
    server: connectorServerSummary(bundle.server),
    authorization: { state: "disconnected" as const, account: null, scopes: [], message: null },
    verification: {
      state: "unverified" as const,
      checkedAt: null,
      fingerprint: null,
      message: null,
      tools: [],
    },
  };
  const open = async () => ({ revision: "test", entry, bundle });
  const server = createServer((req, res) => broker.publicCallback(req, res));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error();
  const host = "127.0.0.1:" + address.port;
  const path = "/integrations/google/callback";
  let calls = 0;
  const broker: ConnectorOAuthBroker = new ConnectorOAuthBroker({
    store: {
      open,
      readBundleVersion: async () => ({ revision: "test", value: null }),
      writeBundle: async () => "",
    },
    settled: async () => {},
    publicOrigin: () => "https://" + host,
    callbackPathFor: () => path,
    session: async (options) => ({
      begin: async () => {
        expect(options.redirectUri).toBe("https://" + host + path);
        options.onRedirect!(new URL("https://fixture.invalid?state=" + options.state));
        return "REDIRECT";
      },
      complete: async () => {
        calls++;
      },
      access: async () => {
        throw new Error();
      },
      disconnect: async () => {},
      status: () => ({ connected: false, account: null, scopes: [], message: null }),
    }),
  });
  try {
    const result = await broker.begin(await open());
    expect(result.callback).toBe("hosted");
    const url = "http://" + host + path + new URL(result.authorizationUrl).search + "&code=fixture";
    expect((await fetch(url + "&state=x")).status).toBe(404);
    expect((await fetch(url)).status).toBe(200);
    expect((await fetch(url)).status).toBe(404);
    expect(calls).toBe(1);
  } finally {
    await broker.close();
    server.close();
  }
});
