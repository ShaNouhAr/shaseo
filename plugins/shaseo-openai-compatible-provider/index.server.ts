import {
  registerProviderContext,
  type ContextInspectableProvider,
} from "@getpaseo/plugin/server/shaseo-openai";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createOpenAiProvider } from "./server/provider.js";
import path from "node:path";
import { HostCredentials } from "./server/credentials.js";
import { registerHostCredentials } from "./server/credential-handlers.js";
import { LegacyProviders, legacySettingsDefinition } from "./server/legacy-config.js";
import { legacyStatus } from "./shared/legacy.js";
import { z } from "zod";
import { endpoint } from "./server/http.js";
import { createModelResidency, type ResidencySource } from "./server/model-residency.js";
import { changeModelResidency, modelResidency } from "./shared/model-residency.js";

export default function contribute(server: PluginServerContext) {
  const contextProviders: ContextInspectableProvider[] = [];
  const register = (provider: ReturnType<typeof createOpenAiProvider> & { icon?: string }) => {
    contextProviders.push(provider);
    server.registerProvider(provider);
  };
  const home = process.env.SHASEO_PROVIDER_HOST_HOME;
  // The daemon owns its reserved identities. Plugin source compiles from a
  // separate resources directory in desktop builds, so depend only on the SDK
  // and its host-provided context rather than importing daemon-private packages.
  const reserved = new Set(
    z.array(z.string()).parse(JSON.parse(process.env.SHASEO_PROVIDER_RESERVED_IDS ?? "null")),
  );
  const legacy = home ? new LegacyProviders(home) : undefined;
  let initial;
  try {
    initial = legacy?.profile("openai-compatible");
  } catch {
    /* Report preserved-file errors through status without resetting anything. */
  }
  const settings = server.registerSettings(legacySettingsDefinition(initial?.settings));
  const credentials = home
    ? new HostCredentials(path.join(home, "shaseo-openai-compatible"))
    : undefined;
  const readSettings = async () => {
    const state = await settings.read();
    if (state.status !== "ready") throw new Error(state.error);
    return state;
  };
  registerHostCredentials({
    server,
    credentials,
    readSettings,
    legacyKey: (profile) => legacy?.key("openai-compatible", profile),
    onRetire: (profileId) => provider.retireProfile(profileId),
  });
  const legacyProfiles = () =>
    (legacy?.ids() ?? []).flatMap((id) => {
      const profile = legacy?.profile(id);
      return profile ? [profile] : [];
    });
  server.handle(legacyStatus, () => {
    try {
      return {
        providers: legacyProfiles().map(({ id, label, enabled, diagnostic }) => ({
          id,
          label,
          enabled,
          diagnostic: reserved.has(id)
            ? "This preserved identity conflicts with a Paseo built-in and was left inactive."
            : diagnostic,
        })),
      };
    } catch (error) {
      return {
        providers: [],
        error:
          error instanceof Error ? error.message : "Preserved provider settings could not be read.",
      };
    }
  });
  // FORK(model-residency): each registered provider's settings and key, for llama-swap control.
  const residencySources = new Map<string, ResidencySource>();
  const primaryKey = async (profile: Parameters<ResidencySource["apiKey"]>[0]) => {
    const old = legacy?.profile("openai-compatible");
    if (
      profile.id === "primary" &&
      old?.settings.baseUrl &&
      endpoint(old.settings.baseUrl, "chat/completions") ===
        endpoint(profile.settings.baseUrl, "chat/completions")
    ) {
      if (!old.enabled) throw new Error("This provider is disabled in preserved Shaseo settings.");
      if (old.diagnostic) throw new Error(old.diagnostic);
    }
    return (
      (await credentials?.key(profile.id, profile.settings.baseUrl)) ??
      legacy?.key("openai-compatible", profile)
    );
  };
  const primarySettings = async () => (await readSettings()).values;
  const provider = createOpenAiProvider(primarySettings, {
    imageDirectory: home ? path.join(home, "shaseo-openai-compatible", "images") : undefined,
    home,
    sessionDirectory: home ? path.join(home, "shaseo-openai-compatible", "sessions") : undefined,
    label: "OpenAI Compatible API",
    resolveApiKey: primaryKey,
  });
  register(provider);
  residencySources.set(provider.id, { settings: primarySettings, apiKey: primaryKey });
  let aliases: ReturnType<typeof legacyProfiles> = [];
  try {
    aliases = legacyProfiles();
  } catch {
    /* Exposed through legacy.status. */
  }
  for (const alias of aliases) {
    if (alias.id === "openai-compatible" || reserved.has(alias.id)) continue;
    const aliasSettings = async () => {
      const profile = legacy!.profile(alias.id);
      if (!profile)
        throw new Error(
          "Restore this provider's preserved Shaseo configuration before continuing.",
        );
      if (!profile.enabled)
        throw new Error("This provider is disabled in preserved Shaseo settings.");
      if (profile.diagnostic) throw new Error(profile.diagnostic);
      return profile.settings;
    };
    const aliasKey = async (profile: Parameters<ResidencySource["apiKey"]>[0]) =>
      legacy?.key(alias.id, profile);
    register(
      createOpenAiProvider(aliasSettings, {
        id: alias.id,
        label: alias.label,
        imageDirectory: home ? path.join(home, "shaseo-openai-compatible", "images") : undefined,
        home,
        sessionDirectory: home
          ? path.join(home, "shaseo-openai-compatible", "sessions")
          : undefined,
        resolveApiKey: aliasKey,
      }),
    );
    residencySources.set(alias.id, { settings: aliasSettings, apiKey: aliasKey });
  }
  registerProviderContext(server, contextProviders);
  const residency = createModelResidency(residencySources);
  server.handle(modelResidency, async (input) => ({ state: await residency.state(input) }));
  server.handle(changeModelResidency, async (input) => ({ state: await residency.change(input) }));
  return () => {};
}
