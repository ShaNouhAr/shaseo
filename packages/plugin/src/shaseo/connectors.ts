import { z } from "zod";
import { defineRpc } from "../rpc.js";
export const saveGoogleClient = defineRpc({
  name: "shaseo.connectors.google.configure",
  input: z.object({ hostId: z.string().min(1), json: z.string().min(1).max(16384) }).strict(),
  output: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), value: z.boolean() }),
    z.object({ ok: z.literal(false), error: z.object({ message: z.string() }) }),
  ]),
});
