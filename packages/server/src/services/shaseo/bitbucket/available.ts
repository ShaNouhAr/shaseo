export function shaseoBitbucketAvailable(
  runtime: { supportsBuiltinRpc?: (id: string) => boolean } | null | undefined,
): boolean {
  return runtime?.supportsBuiltinRpc?.("shaseo-integrations") === true;
}
