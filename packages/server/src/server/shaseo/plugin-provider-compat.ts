import path from "node:path";
import type { ProviderPersistence, ProviderRegistration } from "@getpaseo/plugin/server/provider";
import type { AgentPersistenceHandle } from "../agent/agent-sdk-types.js";
import { z } from "zod";

export interface ShaseoProviderContext {
  home: string;
  provider: string;
}
const contexts = new WeakMap<ProviderRegistration, ShaseoProviderContext>();

/** Mark registrations at the trusted built-in boundary, never by a client-supplied provider ID. */
export function shaseoProviderRegistration(input: {
  registration: ProviderRegistration;
  pluginId: string;
  settingsDirectory?: string;
}): ProviderRegistration {
  if (
    (input.pluginId === "shaseo-openai-compatible-provider" || input.pluginId === "shaseo-brain") &&
    input.settingsDirectory &&
    path.isAbsolute(input.settingsDirectory) &&
    path.basename(input.settingsDirectory) === "plugin-settings"
  )
    contexts.set(input.registration, {
      home: path.dirname(input.settingsDirectory),
      provider: input.registration.id,
    });
  return input.registration;
}
export function shaseoProviderContext(
  registration: ProviderRegistration,
): ShaseoProviderContext | undefined {
  return contexts.get(registration);
}

/** COMPAT(shaseo09ProviderHistory): v0.10.0, review after 2027-04-22.
 * Only our built-in may receive an old native handle; its backend verifies the saved
 * endpoint and retains an original copy before importing supported history.
 */
export function shaseoLegacyPersistence(input: {
  context?: ShaseoProviderContext;
  handle: AgentPersistenceHandle;
}): ProviderPersistence | null {
  const { context, handle } = input;
  if (
    !context ||
    context.provider !== handle.provider ||
    handle.sessionId.startsWith("plugin:") ||
    handle.metadata?.pluginProviderPersistence !== undefined
  )
    return null;
  return {
    version: 1,
    data: { format: "shaseo-openai-0.9-handle-v1", handle: z.json().parse(handle) },
  };
}
