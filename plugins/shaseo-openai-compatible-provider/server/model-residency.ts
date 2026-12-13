// FORK(model-residency): llama-swap keeps local models in memory on demand. Its catalog marks each
// model `loaded` or `unloaded` (under `meta.llamaswap`), `GET /upstream/<model>/...` loads one and
// `POST /api/models/unload/<model>` frees exactly one. Only the connection's own endpoint and
// models from its catalog are ever touched; the client names a provider and a model, never a URL.
import { z } from "zod";
import type { ConnectionSettings } from "../shared/settings.js";
import type { ResidencyState } from "../shared/model-residency.js";
import { type EndpointProfile, endpointProfiles, modelReference } from "./endpoints.js";
import { authorization, endpoint } from "./http.js";

export interface ResidencySource {
  settings(): Promise<ConnectionSettings>;
  apiKey(profile: EndpointProfile): Promise<string | undefined>;
}

export interface ResidencyTarget {
  provider: string;
  model: string;
}

const catalog = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      meta: z.object({ llamaswap: z.unknown().optional() }).passthrough().nullable().optional(),
      status: z.object({ value: z.string() }).passthrough().nullable().optional(),
    }),
  ),
});

const STATUS_TIMEOUT_MS = 8_000;
/** A big model can take minutes to read from disk; llama-swap answers once it is ready. */
const LOAD_TIMEOUT_MS = 10 * 60_000;

/** llama-swap's own routes sit beside the OpenAI `/v1` routes. */
function serverRoot(baseUrl: string): string {
  const url = new URL(baseUrl);
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
  return url.href.replace(/\/$/, "");
}

export function createModelResidency(
  sources: ReadonlyMap<string, ResidencySource>,
  fetchImpl: typeof fetch = fetch,
) {
  const loading = new Set<string>();

  async function locate(target: ResidencyTarget) {
    const source = sources.get(target.provider);
    if (!source) return undefined;
    const reference = modelReference(target.model);
    const profile = endpointProfiles(await source.settings()).find(
      (entry) => entry.id === reference.profileId,
    );
    if (!profile?.settings.baseUrl) return undefined;
    return {
      key: `${profile.settings.baseUrl}\0${reference.modelId}`,
      baseUrl: profile.settings.baseUrl,
      root: serverRoot(profile.settings.baseUrl),
      model: reference.modelId,
      headers: authorization(await source.apiKey(profile)),
    };
  }
  type Located = NonNullable<Awaited<ReturnType<typeof locate>>>;

  async function read(found: Located): Promise<ResidencyState> {
    const response = await fetchImpl(endpoint(found.baseUrl, "models"), {
      headers: found.headers,
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
    if (!response.ok)
      throw new Error(`The endpoint's model list returned HTTP ${response.status}.`);
    const model = catalog.parse(await response.json()).data.find((m) => m.id === found.model);
    if (!model || model.meta?.llamaswap === undefined) return "unsupported";
    const status = model.status?.value;
    if (status === "loaded" || status === "ready") return "loaded";
    if (loading.has(found.key) || status === "starting" || status === "loading") return "loading";
    return "unloaded";
  }

  async function state(target: ResidencyTarget): Promise<ResidencyState> {
    const found = await locate(target);
    return found ? read(found) : "unsupported";
  }

  async function change(
    target: ResidencyTarget & { action: "load" | "unload" },
  ): Promise<ResidencyState> {
    const found = await locate(target);
    const current = found ? await read(found) : "unsupported";
    if (!found || current === "unsupported")
      throw new Error("This model is not served by llama-swap.");
    const model = encodeURIComponent(found.model);
    if (target.action === "unload") {
      const response = await fetchImpl(`${found.root}/api/models/unload/${model}`, {
        method: "POST",
        headers: found.headers,
        signal: AbortSignal.timeout(STATUS_TIMEOUT_MS * 4),
      });
      if (!response.ok) throw new Error(`llama-swap refused to unload (HTTP ${response.status}).`);
      return read(found);
    }
    if (current === "loaded" || loading.has(found.key)) return current;
    loading.add(found.key);
    void fetchImpl(`${found.root}/upstream/${model}/health`, {
      headers: found.headers,
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    })
      .then((response) => response.body?.cancel())
      .catch(() => undefined)
      .finally(() => loading.delete(found.key));
    return "loading";
  }

  return { state, change };
}
