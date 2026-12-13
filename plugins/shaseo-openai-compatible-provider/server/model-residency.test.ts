// FORK(model-residency): load and unload against a local llama-swap stand-in.
import { createServer } from "node:http";
import { once } from "node:events";
import { afterEach, expect, test } from "vitest";
import { providerSettings } from "../shared/settings.js";
import { createModelResidency } from "./model-residency.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
});

async function llamaSwap() {
  const loaded = new Set<string>(["qwen"]);
  const requests: string[] = [];
  let releaseLoad: (() => void) | undefined;
  const server = createServer(async (request, response) => {
    requests.push(`${request.method} ${request.url} ${request.headers.authorization ?? "-"}`);
    if (request.url === "/v1/models") {
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          data: [
            ...["qwen", "gyro"].map((id) => ({
              id,
              meta: { llamaswap: { type: "model" } },
              status: { value: loaded.has(id) ? "loaded" : "unloaded" },
            })),
            { id: "plain" },
          ],
        }),
      );
      return;
    }
    const unload = /^\/api\/models\/unload\/(.+)$/.exec(request.url ?? "");
    if (request.method === "POST" && unload) {
      loaded.delete(decodeURIComponent(unload[1]!));
      response.end("OK");
      return;
    }
    const upstream = /^\/upstream\/([^/]+)\/health$/.exec(request.url ?? "");
    if (upstream) {
      await new Promise<void>((resolve) => (releaseLoad = resolve));
      loaded.add(decodeURIComponent(upstream[1]!));
      response.end('{"status":"ok"}');
      return;
    }
    response.writeHead(404);
    response.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanup.push(async () => {
    releaseLoad?.();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing endpoint");
  return {
    base: `http://127.0.0.1:${address.port}/v1`,
    loaded,
    requests,
    finishLoad: () => releaseLoad?.(),
  };
}

test("loads and unloads one llama-swap model through the connection's own endpoint", async () => {
  const swap = await llamaSwap();
  const residency = createModelResidency(
    new Map([
      [
        "pc",
        {
          settings: async () => providerSettings.schema.parse({ baseUrl: swap.base }),
          apiKey: async () => "local-key",
        },
      ],
    ]),
  );
  expect(await residency.state({ provider: "pc", model: "qwen" })).toBe("loaded");
  expect(await residency.state({ provider: "pc", model: "plain" })).toBe("unsupported");
  expect(await residency.state({ provider: "other", model: "qwen" })).toBe("unsupported");

  expect(await residency.change({ provider: "pc", model: "qwen", action: "unload" })).toBe(
    "unloaded",
  );
  expect(swap.loaded.has("qwen")).toBe(false);

  expect(await residency.change({ provider: "pc", model: "gyro", action: "load" })).toBe("loading");
  await expect
    .poll(() => swap.requests.some((line) => line.startsWith("GET /upstream/")))
    .toBe(true);
  expect(await residency.state({ provider: "pc", model: "gyro" })).toBe("loading");
  swap.finishLoad();
  await expect.poll(() => residency.state({ provider: "pc", model: "gyro" })).toBe("loaded");

  expect(swap.requests).toContain("POST /api/models/unload/qwen Bearer local-key");
  expect(swap.requests).toContain("GET /upstream/gyro/health Bearer local-key");
  // Only the named model was unloaded: no bulk `/api/models/unload` or `/unload` call.
  expect(swap.requests.filter((line) => /unload( |$)/.test(line.split(" ")[1] ?? ""))).toEqual([]);
  await expect(
    residency.change({ provider: "pc", model: "plain", action: "unload" }),
  ).rejects.toThrow("not served by llama-swap");
});
