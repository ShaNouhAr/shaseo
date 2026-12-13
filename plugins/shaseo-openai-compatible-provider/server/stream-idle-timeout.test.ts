import { createServer, type ServerResponse } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import type { ProviderEvent } from "@getpaseo/plugin/server/provider";
import { OpenAiSession } from "./session.js";

// FORK(stream-idle-timeout): timeoutMs bounds silence on the stream, not total duration.
type Mode = "slow-live" | "silent-start" | "silent-mid";

const chunk = (delta: object, finish: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

async function fixture(mode: Mode) {
  const open: ServerResponse[] = [];
  const server = createServer(async (request, response) => {
    for await (const _ of request);
    open.push(response);
    response.writeHead(200, { "content-type": "text/event-stream" });
    if (mode === "silent-start") return;
    if (mode === "silent-mid") {
      response.write(chunk({ content: "Start " }));
      return;
    }
    for (let i = 0; i < 12; i++) {
      response.write(chunk({ content: `word${i} ` }));
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    response.end(`${chunk({}, "stop")}data: [DONE]\n\n`);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing endpoint");
  const events: ProviderEvent[] = [];
  const session = new OpenAiSession({
    id: `idle-${mode}`,
    config: {
      cwd: process.cwd(),
      env: {},
      model: "fixture",
      settings: { auto_compact: "off" },
      mcpServers: {},
      persist: true,
    },
    settings: {
      baseUrl: `http://127.0.0.1:${address.port}/v1`,
      model: "fixture",
      apiKeyEnv: "OPENAI_API_KEY",
      maxToolRounds: 3,
      timeoutMs: 1000,
    },
    emit: (event) => events.push(event),
  });
  const send = async () => {
    session.start({
      clientMessageId: "message",
      delivery: "auto",
      input: { type: "message", content: [{ type: "text", text: "Hello" }] },
    });
    await expect.poll(() => session.running, { timeout: 8000 }).toBe(false);
    return events.findLast((event) => event.type === "session.turn");
  };
  return {
    session,
    send,
    close: async () => {
      await session.close();
      for (const response of open) response.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

it("keeps a slow but live stream running past the configured timeout", async () => {
  const test = await fixture("slow-live");
  try {
    const started = Date.now();
    expect(await test.send()).toMatchObject({ state: "completed" });
    expect(Date.now() - started).toBeGreaterThan(3000);
  } finally {
    await test.close();
  }
});

it.each(["silent-start", "silent-mid"] as const)(
  "stops a stream that stays silent for the configured timeout (%s)",
  async (mode) => {
    const test = await fixture(mode);
    try {
      const started = Date.now();
      expect(await test.send()).toMatchObject({
        state: "failed",
        error: { message: expect.stringContaining("sent nothing for 1 seconds") },
      });
      expect(Date.now() - started).toBeLessThan(2500);
    } finally {
      await test.close();
    }
  },
);
