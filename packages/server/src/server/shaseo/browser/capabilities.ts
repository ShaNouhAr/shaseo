/** Advertise only the registered daemon-owned browser service. */
export function shaseoBrowserCapabilities(
  runtime: { supportsBuiltinRpc?(id: string): boolean } | undefined,
) {
  const available = runtime?.supportsBuiltinRpc?.("shaseo-browser") === true;
  return {
    shaseoBrowserHistory: available,
    shaseoPreview: available,
    shaseoHostBrowser: available,
  };
}
