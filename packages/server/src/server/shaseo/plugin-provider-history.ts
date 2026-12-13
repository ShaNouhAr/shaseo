import { z } from "zod";
import path from "node:path";
import { readFileSync, statSync } from "node:fs";
import {
  ProviderEventSchema,
  type ProviderPersistence,
  type ProviderTimelineItem,
} from "@getpaseo/plugin/server/provider";
import type { AgentStreamEvent, AgentTimelineItem } from "../agent/agent-sdk-types.js";

const savedTimeline = z.object({
  format: z.literal("shaseo-openai-compatible-v1"),
  timeline: z.array(z.json()),
  timelineTimestamps: z.record(z.string(), z.string()).optional(),
});

// COMPAT(paseoPluginHistory): added in v0.10.0; review for removal after
// 2027-04-22 when upstream can replay authoritative plugin history after revert.
// Paseo 0.12 otherwise replays its old event cache, resurrecting rewound rows and
// both loading/completed versions of compaction rows. This format belongs to Shaseo.
// The snapshot type is the host mapper's own (Paseo 0.18 keeps only text snapshots).
interface ProviderHistoryInput<Snapshot> {
  provider: string;
  persistence: ProviderPersistence | null;
  home?: string;
  mapItem: (
    item: ProviderTimelineItem,
    snapshots: Map<string, Snapshot>,
  ) => AgentTimelineItem | null;
}

export function shaseoProviderHistory<Snapshot>({
  provider,
  persistence,
  mapItem,
  home,
}: ProviderHistoryInput<Snapshot>): AgentStreamEvent[] | null {
  let data = persistence?.data;
  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    data.format === "shaseo-openai-host-session-v1"
  ) {
    if (!home)
      throw new Error(
        "The Shaseo conversation archive has no bound host. Saved history was left intact.",
      );
    const pointer = z.object({ id: z.uuid() }).parse(data);
    const file = path.join(home, "shaseo-openai-compatible", "sessions", `${pointer.id}.json`);
    if (statSync(file).size > 128 * 1024 * 1024)
      throw new Error("The Shaseo conversation archive exceeds 128 MiB.");
    data = z.json().parse(JSON.parse(readFileSync(file, "utf8")));
  }
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    data.format !== "shaseo-openai-compatible-v1"
  )
    return null;
  const saved = savedTimeline.parse(data);
  const snapshots = new Map<string, Snapshot>();
  return saved.timeline.flatMap((raw): AgentStreamEvent[] => {
    const event = ProviderEventSchema.parse({
      type: "timeline.item",
      sessionId: "shaseo-replay",
      item: raw,
    });
    if (event.type !== "timeline.item")
      throw new Error("Invalid Shaseo provider timeline snapshot.");
    const item = mapItem(event.item, snapshots);
    return item
      ? [{ type: "timeline", provider, item, timestamp: saved.timelineTimestamps?.[event.item.id] }]
      : [];
  });
}
