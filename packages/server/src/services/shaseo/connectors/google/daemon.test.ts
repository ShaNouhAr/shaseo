import { it, expect } from "vitest";
import { request } from "node:http";
import { createTestPaseoDaemon } from "../../../../server/test-utils/paseo-daemon.js";
it("checks Host before dispatch and does not expose an idle callback", async () => {
  const daemon = await createTestPaseoDaemon({
    agentClients: {},
    relayEnabled: false,
    hostnames: ["127.0.0.1"],
  });
  try {
    const get = (host: string) =>
      new Promise((resolve, reject) => {
        const req = request(
          {
            hostname: "127.0.0.1",
            port: daemon.port,
            path: "/integrations/google/callback",
            headers: { host },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        );
        req.on("error", reject);
        req.end();
      });
    expect(await get("forbidden.invalid")).toBe(403);
    expect(await get("127.0.0.1")).toBe(404);
  } finally {
    await daemon.close();
  }
}, 30000);
