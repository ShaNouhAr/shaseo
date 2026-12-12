import { z } from "zod";
import type { IntegrationAuthorizationSecrets } from "../../../otto/integrations/authorization-secrets.js";
import { ConnectorError } from "../../../otto/connectors/configuration.js";
const client = z.object({
  client_id: z.string().endsWith(".apps.googleusercontent.com"),
  client_secret: z.string().min(1),
});
export type Registration = z.infer<typeof client> & { web?: boolean };
export function parseClient(json: string): Registration {
  try {
    if (json.length > 16384) throw new Error();
    const obj = z
      .union([z.object({ web: client }), z.object({ installed: client })])
      .parse(JSON.parse(json));
    return "web" in obj ? { ...obj.web, web: true } : obj.installed;
  } catch {
    throw new ConnectorError("validation", "Import a Google Web or Desktop OAuth client JSON.");
  }
}
export function publicOrigin() {
  const value = process.env.SHASEO_PUBLIC_URL ?? process.env.OTTO_PUBLIC_URL;
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && [url.origin, url.origin + "/"].includes(value))
      return url.origin;
  } catch {
    /* reject invalid origins below */
  }
  throw new ConnectorError("validation", "Configure a public HTTPS origin without a path.");
}
export function clientFile() {
  return process.env.SHASEO_GOOGLE_OAUTH_CLIENT_FILE ?? process.env.OTTO_GOOGLE_OAUTH_CLIENT_FILE;
}
export const scope = { integrationId: "shaseo-google", connectionId: "registration" };
export async function saveClient(store: IntegrationAuthorizationSecrets, json: string) {
  if (clientFile() !== undefined)
    throw new ConnectorError("validation", "The mounted Google client takes precedence.");
  const registration = parseClient(json);
  if (publicOrigin() && !registration.web)
    throw new ConnectorError("validation", "Remote sign-in requires a Web client.");
  const { revision } = await store.read(scope);
  await store.replace({ ...scope, expectedRevision: revision, value: json });
  return true;
}
