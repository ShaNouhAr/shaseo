import { envelope } from "./private.js";
export * from "./private.js";
import { z } from "zod";
import { defineRpc } from "../rpc.js";
export const saveGoogleClient = defineRpc({
  name: "shaseo.connectors.google.configure",
  input: z.object({ hostId: z.string().min(1), sealed: envelope }).strict(),
  output: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), value: z.boolean() }),
    z.object({ ok: z.literal(false), error: z.object({ message: z.string() }) }),
  ]),
});
export const bitwardenAction = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("login"),
    server: z.string().max(512),
    clientId: z.string().min(1).max(256),
    clientSecret: z.string().min(1).max(2048),
  }),
  z.object({ kind: z.literal("unlock"), password: z.string().min(1).max(4096) }),
  z.object({ kind: z.literal("approve"), id: z.string().uuid() }),
  z.object({ kind: z.enum(["status", "lock", "disconnect", "reject"]) }),
]);
export const vaultState = z.object({
  state: z.enum(["disconnected", "locked", "unlocked"]),
  requested: z.boolean(),
  plan: z.object({ id: z.string(), summary: z.string() }).nullable(),
});
export const manageBitwarden = defineRpc({
  name: "shaseo.connectors.bitwarden.manage",
  input: z.object({ hostId: z.string(), sealed: envelope }).strict(),
  output: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), value: vaultState }),
    z.object({ ok: z.literal(false), error: z.object({ message: z.string() }) }),
  ]),
});
