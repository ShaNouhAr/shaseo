export function editorAvailable(runtime: { supportsBuiltinRpc?(id: string): boolean } | undefined) {
  return runtime?.supportsBuiltinRpc?.("shaseo-editor") === true;
}
