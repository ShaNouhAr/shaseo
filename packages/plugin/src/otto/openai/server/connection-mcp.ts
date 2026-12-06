// FORK(connection-mcp): the connection's own MCP servers join every chat it opens, without
// replacing a server of the same name the chat already has. Their `preapprove` tools join the
// chat's tool policy, so read-only tools such as web search run without a permission prompt.
import type { ProviderMcpServerConfig, ProviderToolPolicy } from "../../../server/provider.js";
import type { ConnectionSettings } from "../shared/settings.js";

interface McpConfig {
  mcpServers: Readonly<Record<string, ProviderMcpServerConfig>>;
  toolPolicy?: ProviderToolPolicy;
}

export function withConnectionMcp<T extends McpConfig>(config: T, settings: ConnectionSettings): T {
  const added = Object.entries(settings.mcpServers ?? {}).filter(
    ([name, server]) => server.enabled !== false && !(name in config.mcpServers),
  );
  if (added.length === 0) return config;
  const mcpServers: Record<string, ProviderMcpServerConfig> = { ...config.mcpServers };
  const preapproved = [...(config.toolPolicy?.preapproved ?? [])];
  for (const [server, value] of added) {
    mcpServers[server] = { type: "http", url: value.url };
    for (const tool of value.preapprove) preapproved.push({ kind: "mcp", server, tool });
  }
  return { ...config, mcpServers, toolPolicy: { ...config.toolPolicy, preapproved } };
}
