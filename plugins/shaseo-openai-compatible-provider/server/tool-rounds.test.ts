import { expect, it } from "vitest";
import type { ProviderEvent } from "@getpaseo/plugin/server/provider";
import { providerSettings } from "../shared/settings.js";
import { OpenAiSession } from "./session.js";

// FORK(unlimited-rounds): maxToolRounds 0 lifts the round limit; identical rounds still stop a loop.
const sse = (chunk: object) =>
  new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
    headers: { "content-type": "text/event-stream" },
  });

async function turn(maxToolRounds: number, reply: (request: number) => "tool" | "same" | "answer") {
  let requests = 0;
  const events: ProviderEvent[] = [];
  const session = new OpenAiSession({
    id: `rounds-${maxToolRounds}`,
    config: {
      cwd: process.cwd(),
      env: {},
      model: "fixture",
      settings: { auto_compact: "off" },
      mcpServers: {},
      persist: true,
    },
    settings: {
      baseUrl: "http://127.0.0.1:9/v1",
      model: "fixture",
      apiKeyEnv: "OPENAI_API_KEY",
      maxToolRounds,
      timeoutMs: 5000,
    },
    emit: (event) => events.push(event),
    transport: async () => {
      requests++;
      const kind = reply(requests);
      if (kind === "answer")
        return sse({ choices: [{ index: 0, delta: { content: "Done." }, finish_reason: "stop" }] });
      const args = kind === "same" ? "{}" : JSON.stringify({ step: requests });
      return sse({
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: `call-${requests}`,
                  type: "function",
                  function: { name: "unavailable_test_tool", arguments: args },
                },
              ],
            },
            finish_reason: "tool_calls",
          },
        ],
      });
    },
  });
  session.start({
    clientMessageId: "message",
    delivery: "auto",
    input: { type: "message", content: [{ type: "text", text: "Work." }] },
  });
  await expect.poll(() => session.running, { timeout: 20000 }).toBe(false);
  await session.close();
  return { requests, last: events.findLast((event) => event.type === "session.turn") };
}

it("accepts 0 as no limit and still bounds the setting", () => {
  const parse = (value: number) =>
    providerSettings.schema.safeParse({
      baseUrl: "http://127.0.0.1:8079/v1",
      maxToolRounds: value,
    });
  expect(parse(0).success).toBe(true);
  expect(parse(1000).success).toBe(true);
  expect(parse(1001).success).toBe(false);
});

it("runs past one hundred rounds when the limit is 0", async () => {
  const result = await turn(0, (request) => (request <= 130 ? "tool" : "answer"));
  expect(result.requests).toBe(131);
  expect(result.last).toMatchObject({ state: "completed" });
});

it("stops a model that repeats the same call with the same result", async () => {
  const result = await turn(0, () => "same");
  expect(result.requests).toBe(8);
  expect(result.last).toMatchObject({
    state: "failed",
    error: { message: expect.stringContaining("repeated the same tool calls") },
  });
});

it("keeps a finite limit when one is configured", async () => {
  const result = await turn(3, () => "tool");
  expect(result.requests).toBe(3);
  expect(result.last).toMatchObject({
    state: "failed",
    error: { message: expect.stringContaining("tool round limit (3)") },
  });
});
