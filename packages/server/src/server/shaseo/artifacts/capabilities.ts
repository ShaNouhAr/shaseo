/** Keep the Paseo handshake seam declarative and advertise only a composed owner. */
export function shaseoArtifactsAvailable(
  runtime: { supportsBuiltinRpc?(id: string): boolean } | undefined,
) {
  return runtime?.supportsBuiltinRpc?.("shaseo-artifacts") === true;
}
