// FORK(model-residency): a composer switch that loads or unloads the chat's model on llama-swap.
// It shows only when the chat's model is served by llama-swap, and follows the model's state
// (another chat or llama-swap's own TTL can unload it).
import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PluginComposerItemProps } from "@getpaseo/plugin/client";
import { defineTranslations, useComposer, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Toggle } from "@getpaseo/plugin/client/ui";
import { changeModelResidency, modelResidency } from "../shared/model-residency.js";

const messages = defineTranslations({
  resources: {
    en: {
      loaded: "Model loaded on its host",
      unloaded: "Model unloaded",
      loading: "Loading the model",
      failed: "The model did not load. Check llama-swap on its host.",
    },
    fr: {
      loaded: "Modèle chargé sur son hôte",
      unloaded: "Modèle déchargé",
      loading: "Chargement du modèle",
      failed: "Le modèle ne s'est pas chargé. Vérifie llama-swap sur son hôte.",
    },
  },
});

const TITLE = { loaded: "loaded", loading: "loading", unloaded: "unloaded" } as const;
const POLL_MS = 2_000;
const IDLE_POLL_MS = 15_000;
const LOAD_WAIT_MS = 10 * 60_000;

export function ModelResidencyItem({ host }: PluginComposerItemProps) {
  const composer = useComposer();
  const { t } = useTranslation(messages);
  const read = useRpc(modelResidency);
  const change = useRpc(changeModelResidency);
  const provider = composer.agent.provider;
  const model = composer.agent.model;
  const query = useQuery({
    queryKey: ["shaseo-model-residency", host.id, provider, model],
    enabled: Boolean(provider && model),
    queryFn: () => read({ provider: provider!, model: model! }),
    refetchInterval: (state) => (state.state.data?.state === "loading" ? POLL_MS : IDLE_POLL_MS),
    retry: false,
  });
  const { refetch } = query;
  const toggle = useCallback(
    async ({ value }: { value: boolean }) => {
      if (!provider || !model) return;
      const target = { provider, model };
      let next = (await change({ ...target, action: value ? "load" : "unload" })).state;
      const deadline = Date.now() + LOAD_WAIT_MS;
      while (next === "loading" && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        next = (await read(target)).state;
      }
      await refetch();
      if (value && next !== "loaded") throw new Error(t("failed"));
    },
    [change, model, provider, read, refetch, t],
  );
  const state = query.data?.state;
  if (!provider || !model || !state || state === "unsupported") return null;

  return (
    <Toggle
      title={t(TITLE[state])}
      icon="Cpu"
      value={state === "loaded"}
      disabled={state === "loading"}
      onValueChange={toggle}
    />
  );
}
