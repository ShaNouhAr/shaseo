import { activityPluginId } from "@getpaseo/protocol/shaseo/activity";

// Shaseo-owned providers use Paseo's public plugin contract, not private agent adapters.
export const shaseoBuiltinPlugins = [
  "shaseo-openai-compatible-provider",
  "shaseo-brain",
  "shaseo-kanban",
  "shaseo-integrations",
  "shaseo-project-knowledge",
  "shaseo-browser",
  "shaseo-artifacts",
  "shaseo-architectural-views",
  "shaseo-visualizer",
  "shaseo-widgets",
  "shaseo-suggested-tasks",
  "shaseo-speech",
  "shaseo-terminal",
  "shaseo-editor",
  "shaseo-workflows",
  "shaseo-schedules",
] as const;

/** Essential daemon routes are reserved identities, without a plugin module/worker to load. */
const shaseoHostRpcIds = [
  "shaseo-workspace-git",
  "shaseo-observed-subagents",
  activityPluginId,
] as const;
export function withShaseoHostRpcIds(pluginIds: ReadonlySet<string>): ReadonlySet<string> {
  return new Set([...pluginIds, ...shaseoHostRpcIds]);
}
