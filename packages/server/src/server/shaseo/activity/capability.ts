import { activityPluginId } from "@getpaseo/protocol/shaseo/activity";

export function activityAvailable(
  runtime: { supportsBuiltinRpc?(id: string): boolean } | undefined,
): boolean {
  return runtime?.supportsBuiltinRpc?.(activityPluginId) === true;
}
