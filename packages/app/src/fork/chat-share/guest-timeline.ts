// FORK(chat-share): the guest's copy of one timeline, folded with the app's own reducers.
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  processAgentStreamEvent,
  processTimelineResponse,
  type TimelineCursor,
} from "@/timeline/session-stream-reducers";
import type { StreamItem } from "@/types/stream";

type TimelinePayload = Extract<
  SessionOutboundMessage,
  { type: "fetch_agent_timeline_response" }
>["payload"];
type StreamPayload = Extract<SessionOutboundMessage, { type: "agent_stream" }>["payload"];

export interface GuestTimeline {
  tail: StreamItem[];
  head: StreamItem[];
  cursor: TimelineCursor | undefined;
  epoch: string | null;
  lastSeq: number;
  hasOlder: boolean;
}

export const EMPTY_GUEST_TIMELINE: GuestTimeline = {
  tail: [],
  head: [],
  cursor: undefined,
  epoch: null,
  lastSeq: 0,
  hasOlder: false,
};

/** `refetch` asks for a fresh tail: the host reset the timeline or the stream skipped rows. */
export interface GuestTimelineStep {
  timeline: GuestTimeline;
  refetch: boolean;
}

export function applyTimelinePage(
  current: GuestTimeline,
  payload: TimelinePayload,
): GuestTimelineStep {
  const freshEpoch = current.epoch !== null && current.epoch !== payload.epoch;
  const base = payload.reset || freshEpoch ? EMPTY_GUEST_TIMELINE : current;
  const result = processTimelineResponse({
    payload,
    currentTail: base.tail,
    currentHead: base.head,
    currentCursor: base.cursor,
    isInitializing: base.cursor === undefined,
    hasActiveInitDeferred: false,
    initRequestDirection: "tail",
    sendingClientMessageIds: [],
  });
  if (result.error) throw new Error(result.error);
  if (result.commit === "discard") return { timeline: current, refetch: false };
  const endSeq = result.cursor?.endSeq ?? 0;
  return {
    timeline: {
      tail: result.tail,
      head: result.head,
      cursor: result.cursor ?? undefined,
      epoch: payload.epoch,
      lastSeq: base === current ? Math.max(current.lastSeq, endSeq) : endSeq,
      hasOlder: result.older === "unchanged" ? base.hasOlder : result.older === "available",
    },
    refetch: false,
  };
}

export function applyStreamEvent(
  current: GuestTimeline,
  payload: StreamPayload,
): GuestTimelineStep {
  if (payload.epoch && current.epoch && payload.epoch !== current.epoch) {
    return { timeline: current, refetch: true };
  }
  if (payload.seq !== undefined && payload.seq <= current.lastSeq) {
    return { timeline: current, refetch: false };
  }
  const next = processAgentStreamEvent({
    event: payload.event,
    seq: payload.seq,
    epoch: payload.epoch,
    currentTail: current.tail,
    currentHead: current.head,
    currentCursor: current.cursor,
    hasAuthoritativeBaseline: current.cursor !== undefined,
    timestamp: new Date(payload.timestamp),
  });
  return {
    timeline: {
      ...current,
      tail: next.tail,
      head: next.head,
      cursor: next.cursor ?? current.cursor,
      epoch: payload.epoch ?? current.epoch,
      lastSeq: payload.seq ?? current.lastSeq,
    },
    refetch: next.sideEffects.some((effect) => effect.type === "catch_up"),
  };
}
