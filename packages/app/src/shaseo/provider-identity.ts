export const SHASEO_OPENAI_PROVIDER_LABEL = "OpenAI Compatible API";

export function shaseoProviderLabel(provider: string, label: string): string {
  return provider === "openai-compatible" ? SHASEO_OPENAI_PROVIDER_LABEL : label;
}
