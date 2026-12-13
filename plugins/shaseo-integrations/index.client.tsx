import type { PluginClientContext } from "@getpaseo/plugin/client";
import { AtlassianSettings } from "./client/settings.js";
import { BitbucketSettings } from "@getpaseo/plugin/client/shaseo-bitbucket";
import { ConnectorSettings } from "@getpaseo/plugin/client/shaseo-connectors";

// FORK(shaseo-connectors): Paseo's Plugins page lists installed plugins only, so this built-in
// plugin's settings screens open from Search instead.
const SEARCH_ENTRIES = [
  {
    screen: "connectors",
    title: "Connectors",
    icon: "Plug",
    keywords: ["gmail", "google", "bitwarden", "mcp", "connecteurs", "drive", "calendar"],
  },
  { screen: "atlassian", title: "Atlassian account", icon: "Plug", keywords: ["jira"] },
  {
    screen: "bitbucket",
    title: "Bitbucket connections",
    icon: "GitPullRequest",
    keywords: ["bitbucket"],
  },
] as const;

export default function contribute(client: PluginClientContext) {
  const connectors = client.addSettingsScreen({
    id: "connectors",
    title: "Connectors",
    icon: "Plug",
    Component: ConnectorSettings,
  });
  const account = client.addSettingsScreen({
    id: "atlassian",
    title: "Atlassian account",
    icon: "Plug",
    Component: AtlassianSettings,
  });
  const bitbucket = client.addSettingsScreen({
    id: "bitbucket",
    title: "Bitbucket connections",
    icon: "GitPullRequest",
    Component: BitbucketSettings,
  });
  const searchEntries = SEARCH_ENTRIES.map((entry) =>
    client.addCommandCenterItem({
      id: `open-${entry.screen}`,
      title: entry.title,
      icon: entry.icon,
      keywords: entry.keywords,
      context: "global",
      onSelect: ({ openSettings }) => openSettings(entry.screen),
    }),
  );
  return async () => {
    for (const remove of searchEntries) await remove();
    await connectors();
    await bitbucket();
    await account();
  };
}
