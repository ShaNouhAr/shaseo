// FORK(antigravity-usage): Antigravity (agy) quota in the Usage panel. Fork-owned plugin,
// replaces the former image patch (patches/add-antigravity-usage.mjs). See fork/README.md.
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { inputSchema } from "./shared/input.js";
import { discover, fetchUsage } from "./server/usage.js";

export default function contribute(server: PluginServerContext) {
  server.registerUsageSource({
    id: "antigravity",
    label: "Antigravity",
    icon: "icon.svg",
    providers: ["antigravity", "gemini"],
    input: inputSchema,
    discover: (scope) => (scope.kind === "global" ? discover() : Promise.resolve([])),
    fetch: (input) => fetchUsage(inputSchema.parse(input)),
  });
  return () => {};
}
