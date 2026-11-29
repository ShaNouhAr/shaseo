// FORK(antigravity-usage): fork-owned usage source, see fork/README.md.
import { z } from "zod";

export const inputSchema = z
  .object({
    store: z.literal("file"),
    locator: z.string().min(1),
  })
  .strict();
export type UsageInput = z.infer<typeof inputSchema>;
