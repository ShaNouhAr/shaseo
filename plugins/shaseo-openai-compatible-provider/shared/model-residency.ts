// FORK(model-residency): load or unload the chat's model on a llama-swap endpoint from the composer.
import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const target = z.object({
  provider: z.string().min(1).max(128),
  model: z.string().min(1).max(512),
});

/** `unsupported`: the model is not served by llama-swap, so the composer shows no control. */
export const residencyState = z.enum(["unsupported", "unloaded", "loading", "loaded"]);
export type ResidencyState = z.infer<typeof residencyState>;

export const modelResidency = defineRpc({
  name: "model.residency",
  input: target,
  output: z.object({ state: residencyState }),
});

/** Loading answers at once with `loading`; poll `model.residency` until the model is ready. */
export const changeModelResidency = defineRpc({
  name: "model.residency.change",
  input: target.extend({ action: z.enum(["load", "unload"]) }),
  output: z.object({ state: residencyState }),
});
