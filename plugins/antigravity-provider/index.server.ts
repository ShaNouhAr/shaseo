import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createAntigravityProvider } from "./server/provider.js";

export default function contribute(server: PluginServerContext) {
  // FORK(antigravity-usage): the Shaseo usage plugin owns this source ID, including Gemini aliases.
  server.registerProvider(createAntigravityProvider());
  return () => {};
}
