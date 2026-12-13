import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import type { ProviderEvent } from "@getpaseo/plugin/server/provider";
import { OpenAiSession } from "./session.js";

// FORK(stream-retry): a stream cut by a crashed local server is retried once.
const chunk = (delta: object, finish: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

async function fixture(cuts: number) {
  let requests = 0;
  const server = createServer(async (request, response) => {
    for await (const _ of request);
    requests++;
    response.writeHead(200, { "content-type": "text/event-stream" });
    if (requests <= cuts) {
      response.write(chunk({ content: "Partial " }));
      setTimeout(() => response.socket?.destroy(), 50);
      return;
    }
    response.end(`${chunk({ content: "Answer." }, "stop")}data: [DONE]\n\n`);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing endpoint");
  const events: ProviderEvent[] = [];
  const session = new OpenAiSession({
    id: `retry-${cuts}`,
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
  session.start({
    clientMessageId: "message",
    delivery: "auto",
    input: { type: "message", content: [{ type: "text", text: "Hello" }] },
  });
  await expect.poll(() => session.running, { timeout: 8000 }).toBe(false);
  await session.close();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return { requests, events, session };
}

it("retries once and completes when the stream is cut", async () => {
  const test = await fixture(1);
  expect(test.requests).toBe(2);
  expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
    state: "completed",
  });
  expect(test.session.messages.at(-1)).toMatchObject({ role: "assistant", content: "Answer." });
});

it("fails after a second interruption without retrying again", async () => {
  const test = await fixture(5);
  expect(test.requests).toBe(2);
  expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
    state: "failed",
  });
});
