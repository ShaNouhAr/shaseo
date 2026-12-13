/** Advertise the composed, loaded built-in, not just the presence of source files. */
export function shaseoWorkflowsAvailable(
  runtime: { supportsBuiltinRpc?(id: string): boolean } | undefined,
) {
  return runtime?.supportsBuiltinRpc?.("shaseo-workflows") === true;
}
