import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import type { ProviderEvent, ProviderPersistence } from "@getpaseo/plugin/server/provider";
import { OpenAiSession } from "./session.js";
import type { ChatMessage } from "./completions.js";

async function fixture() {
  const requests: Array<{ messages: ChatMessage[]; tools?: unknown[] }> = [];
  let outcome: "success" | "empty" | "hang" = "success";
  let contextRejections = 0;
  let rejectInTwoRounds = false;
  let lengthCutoffs = 0;
  let promptTokens = 10;
  let toolRound = 0;
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    requests.push(input);
    const summary = input.messages[0]?.content?.startsWith("Summarize the supplied");
    if (!summary && rejectInTwoRounds) {
      toolRound++;
      if (toolRound === 1 || toolRound === 3) contextRejections++;
      if (toolRound === 2) {
        const toolResponse = {
          choices: [
            {
              index: 0,
              delta: {
                content: "Synthetic analysis before the next request. ".repeat(220),
                tool_calls: [
                  {
                    index: 0,
                    id: "synthetic-tool",
                    type: "function",
                    function: { name: "unavailable_test_tool", arguments: "{}" },
                  },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
        };
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.end("data: " + JSON.stringify(toolResponse) + "\n\ndata: [DONE]\n\n");
        return;
      }
    }
    if (!summary && contextRejections > 0) {
      contextRejections--;
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { type: "exceed_context_size_error" } }));
      return;
    }
    if (!summary && lengthCutoffs > 0) {
      lengthCutoffs--;
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(
        `data: ${JSON.stringify({
          choices: [{ index: 0, delta: { reasoning_content: "Cut off" }, finish_reason: "length" }],
        })}\n\ndata: ${JSON.stringify({
          choices: [],
          usage: { prompt_tokens: promptTokens, completion_tokens: 2 },
        })}\n\ndata: [DONE]\n\n`,
      );
      return;
    }
    response.writeHead(200, { "content-type": "text/event-stream" });
    if (summary && outcome === "hang") {
      response.write(": waiting\n\n");
      return;
    }
    let content = "Answer.";
    if (summary) content = outcome === "empty" ? "" : "Remember the original objective and file A.";
    response.end(
      `data: ${JSON.stringify({
        choices: [
          {
            index: 0,
            delta: {
              content,
            },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: summary ? 10 : promptTokens, completion_tokens: 5 },
      })}\n\ndata: [DONE]\n\n`,
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing endpoint");
  const settings = {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    model: "fixture",
    apiKeyEnv: "OPENAI_API_KEY",
    maxToolRounds: 3,
    timeoutMs: 5000,
  };
  const config = {
    cwd: process.cwd(),
    env: {},
    model: "fixture",
    settings: { auto_compact: "off" },
    mcpServers: {},
    persist: true,
  };
  const events: ProviderEvent[] = [];
  let session = new OpenAiSession({
    id: "one",
    config,
    settings,
    emit: (event) => events.push(event),
  });
  const message = async (id: string, text: string) => {
    session.start({
      clientMessageId: id,
      delivery: "auto",
      input: { type: "message", content: [{ type: "text", text }] },
    });
    await expect.poll(() => session.running).toBe(false);
  };
  const compact = () =>
    session.start({
      clientMessageId: "compact",
      delivery: "auto",
      input: { type: "command", name: "compact", arguments: "Keep file A" },
    });
  const summaries = () =>
    requests.filter(
      (value) =>
        typeof value.messages[0]?.content === "string" &&
        value.messages[0].content.startsWith("Summarize the supplied"),
    );
  return {
    requests,
    events,
    message,
    compact,
    summaries,
    session: () => session,
    rejectContext: (count: number) => {
      contextRejections = count;
    },
    cutOff: (count: number) => {
      lengthCutoffs = count;
    },
    measurePrompt: (tokens: number) => {
      promptTokens = tokens;
    },
    rejectInTwoRounds: () => {
      rejectInTwoRounds = true;
    },
    outcome: (value: typeof outcome) => {
      outcome = value;
    },
    resume: async (persistence: ProviderPersistence) => {
      await session.close();
      session = new OpenAiSession({
        id: "resumed",
        config,
        settings,
        emit: (event) => events.push(event),
        persistence,
      });
    },
    close: async () => {
      await session.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

it("compacts model context without deleting transcript history and resumes the summary after restart", async () => {
  const test = await fixture();
  try {
    const old = "Original objective and file A. ".repeat(300);
    await test.message("old", old);
    await test.message("recent", "Recent work remains verbatim.");
    const archive = structuredClone(test.session().messages);
    test.compact();
    await expect.poll(() => test.session().running).toBe(false);
    expect(test.session().messages).toEqual(archive);
    expect(test.summaries()).toHaveLength(1);
    expect(test.summaries()[0]!.tools).toBeUndefined();
    expect(test.events.findLast((event) => event.type === "session.usage")).toMatchObject({
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
      state: "completed",
    });
    const persisted = test.events.findLast((event) => event.type === "session.persistence");
    if (persisted?.type !== "session.persistence") throw Error("Missing persistence");
    await test.resume(persisted.persistence);
    await test.message("next", "Continue.");
    const wire = test.requests.at(-1)!.messages;
    expect(wire).not.toContainEqual({ role: "user", content: old });
    expect(wire).toContainEqual({ role: "user", content: "Recent work remains verbatim." });
    expect(JSON.stringify(wire)).toContain("Remember the original objective and file A.");
    expect(test.session().messages).toContainEqual({ role: "user", content: old });
  } finally {
    await test.close();
  }
});

it.each(["empty", "hang"] as const)(
  "retains original context when manual compaction returns %s",
  async (outcome) => {
    const test = await fixture();
    try {
      await test.message("old", "Important original context. ".repeat(300));
      const archive = structuredClone(test.session().messages);
      test.outcome(outcome);
      test.compact();
      await expect.poll(() => test.summaries().length).toBe(1);
      if (outcome === "hang") await test.session().interrupt();
      await expect.poll(() => test.session().running).toBe(false);
      expect(test.session().messages).toEqual(archive);
      expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
        state: outcome === "hang" ? "canceled" : "failed",
      });
      expect(
        test.events.findLast(
          (event) => event.type === "timeline.item" && event.item.type === "compaction",
        ),
      ).toMatchObject({ item: { status: "completed" } });
      test.outcome("success");
      await test.message("next", "Continue unchanged.");
      expect(test.requests.at(-1)!.messages.slice(0, archive.length)).toEqual(archive);
    } finally {
      await test.close();
    }
  },
);

it("automatically compacts older turns, includes summary usage and retains the current turn", async () => {
  const test = await fixture();
  try {
    const old = "OLD_ONLY".repeat(2500);
    const current = "NEW_ONLY".repeat(2500);
    await test.message("old", old);
    test.session().configure({ settings: { auto_compact: "80" } });
    await test.message("current", current);
    expect(test.summaries()).toHaveLength(1);
    const wire = test.requests.at(-1)!.messages;
    expect(wire).not.toContainEqual({ role: "user", content: old });
    expect(wire).toContainEqual({ role: "user", content: current });
    expect(test.session().messages).toContainEqual({ role: "user", content: old });
    expect(test.events.findLast((event) => event.type === "session.usage")).toMatchObject({
      usage: { inputTokens: 20, outputTokens: 10 },
    });
    expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
      state: "completed",
    });
  } finally {
    await test.close();
  }
});

it("continues with original context after an automatic failure without retrying every model request", async () => {
  const test = await fixture();
  try {
    const old = "OLD_ONLY".repeat(2500);
    await test.message("old", old);
    test.session().configure({ settings: { auto_compact: "80" } });
    test.outcome("empty");
    await test.message("current", "NEW_ONLY".repeat(2500));
    await test.message("continue", "Continue.");
    expect(test.summaries()).toHaveLength(1);
    expect(test.requests.at(-1)!.messages).toContainEqual({ role: "user", content: old });
    expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
      state: "completed",
    });
    expect(
      test.events.findLast(
        (event) => event.type === "timeline.item" && event.item.type === "notification",
      ),
    ).toMatchObject({ item: { level: "warning" } });
  } finally {
    await test.close();
  }
});

it.each([
  { mode: "90", rejections: 1, attempts: 2, state: "completed" },
  { mode: "90", rejections: 2, attempts: 2, state: "failed" },
  { mode: "off", rejections: 1, attempts: 1, state: "failed" },
])("handles $rejections context rejection(s) with compaction $mode", async (scenario) => {
  const test = await fixture();
  try {
    const old = "Original decisions and file A. ".repeat(300);
    await test.message("old", old);
    test.session().configure({ settings: { auto_compact: scenario.mode } });
    test.rejectContext(scenario.rejections);
    const index = test.requests.length;
    await test.message("recent", "Keep this current request.");
    const summaries = test.summaries();
    expect(summaries).toHaveLength(scenario.mode === "off" ? 0 : 1);
    expect(
      test.requests.slice(index).filter((request) => !summaries.includes(request)),
    ).toHaveLength(scenario.attempts);
    expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
      state: scenario.state,
    });
    const wire = test.requests.at(-1)!.messages;
    expect(wire).toContainEqual({ role: "user", content: "Keep this current request." });
    if (scenario.mode !== "off") {
      expect(wire).not.toContainEqual({ role: "user", content: old });
      expect(JSON.stringify(wire)).toContain("Remember the original objective and file A.");
    }
    expect(test.session().messages).toContainEqual({ role: "user", content: old });
  } finally {
    await test.close();
  }
});

it("recovers separately from two context overflows across tool rounds in one user turn", async () => {
  const test = await fixture();
  try {
    await test.message("old", "Original decisions and file A. ".repeat(300));
    test.session().configure({ settings: { auto_compact: "90" } });
    test.rejectInTwoRounds();
    const before = test.requests.length;
    await test.message("new", "Keep this current request.");
    expect(test.summaries()).toHaveLength(2);
    expect(test.requests.slice(before)).toHaveLength(6);
    expect(test.session().messages.filter((message) => message.role === "tool")).toHaveLength(1);
    expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
      state: "completed",
    });
  } finally {
    await test.close();
  }
});

it.each([
  { mode: "90", cutoffs: 1, attempts: 2, state: "completed" },
  { mode: "90", cutoffs: 2, attempts: 2, state: "failed" },
  { mode: "off", cutoffs: 1, attempts: 1, state: "failed" },
])(
  "compacts and retries when generation stops at the context limit ($cutoffs cutoff(s), compaction $mode)",
  async (scenario) => {
    const test = await fixture();
    try {
      const old = "Original decisions and file A. ".repeat(300);
      await test.message("old", old);
      test.session().configure({ settings: { auto_compact: scenario.mode } });
      test.cutOff(scenario.cutoffs);
      const index = test.requests.length;
      await test.message("recent", "Keep this current request.");
      const summaries = test.summaries();
      expect(summaries).toHaveLength(scenario.mode === "off" ? 0 : 1);
      expect(
        test.requests.slice(index).filter((request) => !summaries.includes(request)),
      ).toHaveLength(scenario.attempts);
      expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
        state: scenario.state,
      });
      expect(test.session().messages).toContainEqual({ role: "user", content: old });
    } finally {
      await test.close();
    }
  },
);

it.each([
  { measured: 10, summaries: 0 },
  { measured: 20000, summaries: 1 },
])("scales the compaction trigger with measured prompt tokens ($measured)", async (scenario) => {
  const test = await fixture();
  try {
    test.measurePrompt(scenario.measured);
    await test.message("old", "Original decisions and file A. ".repeat(300));
    test.session().configure({ settings: { auto_compact: "80" } });
    await test.message("recent", "Keep this current request.");
    expect(test.summaries()).toHaveLength(scenario.summaries);
    expect(test.events.findLast((event) => event.type === "session.turn")).toMatchObject({
      state: "completed",
    });
  } finally {
    await test.close();
  }
});
