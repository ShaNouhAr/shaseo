// These entries are supplied by the host and remain external in author bundles.
export const PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS = [
  "@getpaseo/plugin/client",
  "@getpaseo/plugin/client/ui",
  // COMPAT(pluginReactNativeEntrypoint): added in v0.13.0, remove after 2027-04-20
  "@getpaseo/plugin/client/react-native",
  // SHASEO(brain-ui): renderer injection, kept out of the general plugin graphics API.
  "@getpaseo/plugin/client/shaseo-brain",
  "@getpaseo/plugin/client/shaseo-knowledge", // SHASEO(knowledge): app-owned Markdown/editor only.
  "@getpaseo/plugin/client/shaseo-preview", // SHASEO(preview): trusted app-owned workspace controls.
  "@getpaseo/plugin/client/shaseo-artifacts", // SHASEO(artifacts): app-owned isolated preview.
  "@getpaseo/plugin/client/shaseo-architectural-views", // SHASEO(architectural-views): trusted isolated viewer and ordinary chat composition.
  "@getpaseo/plugin/client/shaseo-workflows", // SHASEO(workflows): lazy app-owned authoring and inspection.
  "@getpaseo/plugin/client/shaseo-schedules", // SHASEO(schedules): trusted app-owned Settings presentation.
  "@getpaseo/plugin/client/shaseo-visualizer", // SHASEO(visualizer): trusted app-owned renderer and canonical timeline adapter.
  "@getpaseo/plugin/client/shaseo-widgets", // SHASEO(widgets): trusted app-owned timeline renderer.
  "@getpaseo/plugin/client/shaseo-suggested-tasks", // SHASEO(suggested-tasks): trusted chat actions.
  "@getpaseo/plugin/client/shaseo-bitbucket", // SHASEO(bitbucket): trusted built-in presentation and navigation.
  "@getpaseo/plugin/client/shaseo-connectors", // SHASEO(connectors): app-owned Settings presentation.
  "@getpaseo/plugin/client/shaseo-speech", // SHASEO(speech): trusted app-owned speech Settings presentation.
] as const;

const PLUGIN_SERVER_ONLY_SDK_SPECIFIERS = [
  "@getpaseo/plugin/server",
  "@getpaseo/plugin/server/provider",
  "@getpaseo/plugin/server/usage",
  "@getpaseo/plugin/server/acp",
  // SHASEO(provider-harness): full shared host-side agent/tool loop, never in client bundles.
  "@getpaseo/plugin/server/shaseo-openai",
  "@getpaseo/plugin/server/shaseo-brain",
  "@getpaseo/plugin/server/shaseo-kanban", // SHASEO(kanban): injected host library, never client transport.
  "@getpaseo/plugin/server/shaseo-preview", // SHASEO(preview): launch parser and provider approval stay Node-only.
  "@getpaseo/plugin/server/shaseo-browser", // SHASEO(browser-host): shared snapshot/ref engine stays Node-only.
] as const;

export const PLUGIN_SDK_SPECIFIERS = [
  "@getpaseo/plugin",
  // SHASEO(provider-harness): client-safe connection definitions, without Node imports.
  "@getpaseo/plugin/shaseo/openai-settings",
  "@getpaseo/plugin/shaseo/kanban", // SHASEO(kanban): shared structural contracts only.
  "@getpaseo/plugin/shaseo/atlassian-settings", // SHASEO(integration): account status/explicit write intents only.
  "@getpaseo/plugin/shaseo/bitbucket-connections", // SHASEO(bitbucket): structural RPC contracts, no credentials returned.
  "@getpaseo/plugin/shaseo/project-knowledge", // SHASEO(knowledge): client-safe scoped contracts.
  "@getpaseo/plugin/shaseo/preview", // SHASEO(preview): structural requests and responses only.
  "@getpaseo/plugin/shaseo/artifacts", // SHASEO(artifacts): structural library and mutation contracts.
  "@getpaseo/plugin/shaseo/architectural-views", // SHASEO(architectural-views): structural scoped RPC contracts only.
  "@getpaseo/plugin/shaseo/workflows", // SHASEO(workflows): documents and scoped RPC only.
  "@getpaseo/plugin/shaseo/schedules", // SHASEO(schedules): structural target, storage and audit contracts.
  "@getpaseo/plugin/shaseo/connectors", // SHASEO(connectors): catalog and sanitized RPC contracts only.
  "@getpaseo/plugin/shaseo/speech", // SHASEO(speech): structural speech settings and bounded audio contracts.
  "@getpaseo/plugin/shaseo/host-browser", // SHASEO(browser-host): scoped structural viewer contracts.
  "@getpaseo/plugin/shaseo/suggested-task", // SHASEO(suggested-tasks): structural timeline card only.
  ...PLUGIN_SERVER_ONLY_SDK_SPECIFIERS,
  ...PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS,
] as const;

export function isPluginClientOnlySdkSpecifier(name: string): boolean {
  return (PLUGIN_CLIENT_ONLY_SDK_SPECIFIERS as readonly string[]).includes(name);
}

export function isPluginServerOnlySdkSpecifier(name: string): boolean {
  return (PLUGIN_SERVER_ONLY_SDK_SPECIFIERS as readonly string[]).includes(name);
}
