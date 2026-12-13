import type { HostBrowserSource } from "./browser/host/views.js";
export type ShaseoBuiltinRoute = (
  method: string,
  input: unknown,
  clientId: string,
  source?: HostBrowserSource,
) => Promise<unknown> | undefined;
export function invokeShaseoBuiltin(
  routes: Readonly<Record<string, ShaseoBuiltinRoute>>,
  pluginId: string,
  method: string,
  input: unknown,
  clientId: string,
  source?: HostBrowserSource,
) {
  if (!Object.hasOwn(routes, pluginId)) return undefined;
  return routes[pluginId]?.(method, input, clientId, source);
}
/** Small host-owned seam for built-ins whose effects must share daemon services. */
export interface ShaseoBuiltinRpc {
  has(pluginId: string): boolean;
  invoke(
    pluginId: string,
    method: string,
    input: unknown,
    clientId: string,
    source?: HostBrowserSource,
  ): Promise<unknown> | undefined;
  releaseClient(clientId: string): void;
}
