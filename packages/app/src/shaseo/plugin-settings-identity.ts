import { SHASEO_OPENAI_PROVIDER_LABEL } from "./provider-identity";

export function shaseoPluginSettingsTitle(pluginId: string, screenId: string): string | null {
  if (pluginId === "shaseo-openai-compatible-provider" && screenId === "connection")
    return SHASEO_OPENAI_PROVIDER_LABEL;
  return null;
}
