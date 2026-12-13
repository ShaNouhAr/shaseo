/** Browser/automation management keeps its canonical entry points, outside New tab. */
export function showWorkspacePluginPanel(pluginId: string, panelId: string): boolean {
  if (pluginId === "shaseo-schedules" || pluginId === "shaseo-workflows") return false;
  return !(pluginId === "shaseo-browser" && panelId === "preview");
}
