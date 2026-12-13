import { useMemo } from "react";
import invariant from "tiny-invariant";
import { BrowserPane } from "@/desktop/browser/pane";
import { usePaneContext, usePaneFocus } from "@/panels/pane-context";
import { definePanel, type PanelDescriptor } from "@/panels/panel-registry";
import { browserTabLabel } from "@/panels/tab-labels";
import { createShaseoBrowserTabIcon } from "@/shaseo/browser/tab-icon"; // SHASEO(browser-favicon)
import { useBrowserStore } from "@/desktop/browser/store";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { BrowserSurface } from "@/shaseo/browser/host/surface"; // SHASEO(browser-host): positive persisted ownership precedes any native guest.
import { useHostBrowserBinding } from "@/shaseo/browser/host/ownership"; // SHASEO(browser-host)

function useBrowserPanelDescriptor(target: {
  kind: "browser";
  browserId: string;
}): PanelDescriptor {
  const browser = useBrowserStore((state) => state.browsersById[target.browserId] ?? null);
  const url = browser?.url ?? "about:blank";
  const faviconUrl = browser?.faviconUrl ?? null;
  const pageUrl = browser?.url ?? null;
  const binding = useHostBrowserBinding(target.browserId); // SHASEO(browser-host): host localhost/favicon requests stay on the host.
  const nativeIcon = binding.phase === "ready" && binding.value === null;
  // SHASEO(browser-favicon): preserve Paseo descriptor ownership; icon fetching/decoding lives in Shaseo files.
  const icon = useMemo(
    () =>
      createShaseoBrowserTabIcon(
        pageUrl && nativeIcon ? { browserId: target.browserId, faviconUrl, pageUrl } : null,
      ),
    [target.browserId, faviconUrl, pageUrl, nativeIcon],
  );
  const label = browserTabLabel({ title: browser?.title ?? "", url });

  return {
    label,
    subtitle: url,
    tooltip: url || label,
    titleState: "ready",
    icon,
    statusBucket: browser?.isLoading ? "running" : null,
  };
}

function BrowserPanel() {
  const { serverId, workspaceId, target } = usePaneContext();
  const { focusPane, isInteractive } = usePaneFocus();
  const cwd = useWorkspaceDirectory(serverId, workspaceId);
  invariant(target.kind === "browser", "BrowserPanel requires browser target");
  return (
    <BrowserSurface
      browserId={target.browserId}
      serverId={serverId}
      workspaceId={workspaceId}
      cwd={cwd}
      isInteractive={isInteractive}
      onFocusPane={focusPane}
    >
      <BrowserPane
        browserId={target.browserId}
        serverId={serverId}
        workspaceId={workspaceId}
        cwd={cwd}
        isInteractive={isInteractive}
        onFocusPane={focusPane}
      />
    </BrowserSurface>
  );
}

export const browserPanelRegistration = definePanel("browser", {
  component: BrowserPanel,
  useDescriptor: useBrowserPanelDescriptor,
});
