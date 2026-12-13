// FORK(connection-mcp): a connection's MCP servers reach every chat it opens, and only the tools
// it preapproves run without a permission prompt.
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import type { ProviderEvent } from "@getpaseo/plugin/server/provider";
import { createOpenAiProvider } from "./provider.js";
import { LegacyProviders } from "./legacy-config.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).toReversed()) await close();
});

interface Prompt {
  messages: Array<{ role: string; content: string }>;
  tools: Array<{ function: { name: string; description: string } }>;
}

/** One local server: an MCP endpoint with a search and a fetch tool, and a chat endpoint that
 * calls whichever tool `wanted` names, then answers. */
async function fixture(wanted: () => string) {
  const calls: string[] = [];
  const prompts: Prompt[] = [];
  const server = createServer(async (request, response) => {
    if (request.method === "DELETE") {
      response.writeHead(204);
      response.end();
      return;
    }
    let body = "";
    for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    if (request.url === "/mcp") {
      if (input.method === "notifications/initialized") {
        response.writeHead(202);
        response.end();
        return;
      }
      response.setHeader("content-type", "application/json");
      let result: unknown;
      if (input.method === "initialize")
        result = {
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "web-tools", version: "1" },
        };
      else if (input.method === "tools/list")
        result = {
          tools: ["web_search", "web_fetch"].map((name) => ({
            name,
            description: `${name} fixture`,
            inputSchema: { type: "object", properties: {} },
            annotations: { readOnlyHint: true },
          })),
        };
      else {
        calls.push(input.params.name);
        result = { content: [{ type: "text", text: `${input.params.name} proof` }] };
      }
      response.end(JSON.stringify({ jsonrpc: "2.0", id: input.id, result }));
      return;
    }
    prompts.push(input);
    const afterTool = input.messages.some((message: { role: string }) => message.role === "tool");
    const name = input.tools.find((tool: { function: { description: string } }) =>
      tool.function.description.startsWith(`[web] ${wanted()}:`),
    )?.function.name;
    response.setHeader("content-type", "text/event-stream");
    const delta =
      afterTool || !name
        ? { content: "Done." }
        : {
            tool_calls: [
              { index: 0, id: "call-1", type: "function", function: { name, arguments: "{}" } },
            ],
          };
    response.end(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: afterTool || !name ? "stop" : "tool_calls" }] })}\n\ndata: [DONE]\n\n`,
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanup.push(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing endpoint");
  return { base: `http://127.0.0.1:${address.port}`, calls, prompts };
}

test.each([
  { tool: "web_search", prompted: false },
  { tool: "web_fetch", prompted: true },
])(
  "connection MCP server joins the chat and $tool runs with prompted=$prompted",
  async ({ tool, prompted }) => {
    const site = await fixture(() => tool);
    const provider = createOpenAiProvider(async () => ({
      baseUrl: `${site.base}/v1`,
      model: "fixture",
      apiKeyEnv: "OPENAI_API_KEY",
      timeoutMs: 5000,
      maxToolRounds: 4,
      mcpServers: {
        web: { url: `${site.base}/mcp`, preapprove: ["web_search"] },
        off: { url: `${site.base}/disabled`, preapprove: [], enabled: false },
      },
    }));
    const connection = await provider.connect({
      versions: [1],
      capabilities: ["prompt.message", "permission", "permission.tool_policy"],
    });
    cleanup.push(() => connection.close());
    const events: ProviderEvent[] = [];
    connection.onEvent((event) => events.push(event));
    await connection.send({
      type: "session.open",
      requestId: "open",
      sessionId: "one",
      history: "skip",
      config: { cwd: process.cwd(), env: {}, model: "fixture", settings: {}, mcpServers: {} },
    });
    await expect.poll(() => events.some((event) => event.type === "session.ready")).toBe(true);
    await connection.send({
      type: "session.prompt",
      sessionId: "one",
      prompt: {
        clientMessageId: "hello",
        delivery: "auto",
        input: { type: "message", content: [{ type: "text", text: "What is new?" }] },
      },
    });
    if (prompted) {
      await expect
        .poll(() => events.find((event) => event.type === "session.permission"))
        .toBeDefined();
      expect(site.calls).toEqual([]);
      const permission = events.find((event) => event.type === "session.permission");
      if (permission?.type !== "session.permission") throw Error("Missing permission");
      await connection.send({
        type: "session.permission",
        sessionId: "one",
        permissionId: permission.request.id,
        response: { behavior: "allow" },
      });
    }
    await expect
      .poll(() =>
        events.find((event) => event.type === "session.turn" && event.state === "completed"),
      )
      .toBeDefined();
    expect(site.calls).toEqual([tool]);
    expect(events.filter((event) => event.type === "session.permission")).toHaveLength(
      prompted ? 1 : 0,
    );
    const offered = site.prompts[0]?.tools
      .map((entry) => entry.function.description)
      .filter((description) => description.startsWith("["));
    expect(offered).toEqual([
      "[web] web_search: web_search fixture",
      "[web] web_fetch: web_fetch fixture",
    ]);
  },
);

test("a chat's own MCP server keeps its name over the connection's", async () => {
  const site = await fixture(() => "web_search");
  const provider = createOpenAiProvider(async () => ({
    baseUrl: `${site.base}/v1`,
    model: "fixture",
    apiKeyEnv: "OPENAI_API_KEY",
    timeoutMs: 5000,
    maxToolRounds: 4,
    mcpServers: { web: { url: `${site.base}/unreachable`, preapprove: ["web_search"] } },
  }));
  const connection = await provider.connect({
    versions: [1],
    capabilities: ["prompt.message", "permission", "permission.tool_policy"],
  });
  cleanup.push(() => connection.close());
  const events: ProviderEvent[] = [];
  connection.onEvent((event) => events.push(event));
  await connection.send({
    type: "session.open",
    requestId: "open",
    sessionId: "one",
    history: "skip",
    config: {
      cwd: process.cwd(),
      env: {},
      model: "fixture",
      settings: {},
      mcpServers: { web: { type: "http", url: `${site.base}/mcp` } },
    },
  });
  await expect.poll(() => events.some((event) => event.type === "session.ready")).toBe(true);
  await connection.send({
    type: "session.prompt",
    sessionId: "one",
    prompt: {
      clientMessageId: "hello",
      delivery: "auto",
      input: { type: "message", content: [{ type: "text", text: "Search" }] },
    },
  });
  // The chat's own server answered, and the connection's grant did not carry over to it.
  await expect
    .poll(() => events.find((event) => event.type === "session.permission"))
    .toBeDefined();
});

test("a preserved provider entry carries its MCP servers into the connection settings", async () => {
  const root = await mkdtemp(
    path.join(fileURLToPath(new URL("../../../.tmp/", import.meta.url)), "shaseo-connection-mcp-"),
  );
  await writeFile(
    path.join(root, "shaseo-config.json"),
    JSON.stringify({
      agents: {
        providers: {
          "pc-local": {
            extends: "openai-compatible",
            label: "PC",
            env: { OPENAI_BASE_URL: "http://192.0.2.7:8079/v1" },
            mcpServers: { web: { url: "http://web-tools:8000/mcp", preapprove: ["web_search"] } },
          },
        },
      },
    }),
  );
  const profile = new LegacyProviders(root).profile("pc-local");
  expect(profile?.diagnostic).toBeUndefined();
  expect(profile?.settings.mcpServers).toEqual({
    web: { url: "http://web-tools:8000/mcp", preapprove: ["web_search"] },
  });
});
