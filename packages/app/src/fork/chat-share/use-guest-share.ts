// FORK(chat-share): the guest's connection to one shared chat. Nothing is saved: no host, no
// workspace, no client identity kept between visits.
import { useCallback, useEffect, useRef, useState } from "react";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ConnectionState } from "@getpaseo/client/internal/daemon-client";
import { parseChatShareLink, type ChatShareLink } from "@getpaseo/protocol/fork/chat-share";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { isWeb } from "@/constants/platform";
import { TIMELINE_FETCH_PAGE_SIZE } from "@/timeline/timeline-fetch-policy";
import { relayConnectionFromOffer } from "@/types/host-connection";
import { buildClientConfig } from "@/utils/test-daemon-connection";
import {
  applyStreamEvent,
  applyTimelinePage,
  EMPTY_GUEST_TIMELINE,
  type GuestTimeline,
} from "./guest-timeline";
import { pendingChatShareFragment } from "./pending-link";

export type GuestPhase =
  | { kind: "invalid" }
  | { kind: "connecting" }
  | { kind: "live"; offline: boolean }
  | { kind: "ended" }
  | { kind: "failed"; error: string };

// A closed socket or a refused token both mean the share is gone; the daemon never says why.
const ENDED_REASONS = ["Share ended", "Incorrect password", "Password required"];

function isEnded(text: string | undefined): boolean {
  return Boolean(text && ENDED_REASONS.some((reason) => text.includes(reason)));
}

export function readShareLink(): ChatShareLink | null {
  const fragment = pendingChatShareFragment() ?? (isWeb ? window.location.hash : null);
  if (!fragment) return null;
  try {
    return parseChatShareLink(fragment);
  } catch {
    return null;
  }
}

function guestClientId(): string {
  const random = Math.random().toString(36).slice(2, 12);
  return `chat-share-${Date.now().toString(36)}-${random}`;
}

async function openGuestClient(link: ChatShareLink): Promise<DaemonClient> {
  const config = await buildClientConfig(relayConnectionFromOffer(link.offer), link.offer.serverId);
  return new DaemonClient({
    ...config,
    clientId: guestClientId(),
    chatShareToken: link.token,
    reconnect: { enabled: true },
  });
}

function phaseForConnection(current: GuestPhase, status: ConnectionState): GuestPhase {
  if (current.kind !== "live") return current;
  if (status.status === "connected") return { kind: "live", offline: false };
  if (status.status === "disconnected") return { kind: "live", offline: true };
  return current;
}

/** One guest session: connect, read the chat, follow it live, page back on demand. */
class GuestSession {
  private readonly cleanups: Array<() => void> = [];
  private disposed = false;
  client: DaemonClient | null = null;
  timeline: GuestTimeline = EMPTY_GUEST_TIMELINE;

  constructor(
    private readonly link: ChatShareLink,
    private readonly sink: {
      phase: (update: (current: GuestPhase) => GuestPhase) => void;
      agent: (agent: AgentSnapshotPayload) => void;
      timeline: (timeline: GuestTimeline) => void;
    },
  ) {}

  async start(): Promise<void> {
    const client = await openGuestClient(this.link);
    if (this.disposed) return;
    this.client = client;
    this.cleanups.push(client.subscribeConnectionStatus((status) => this.onConnection(status)));
    await client.connect();
    const fetched = await client.fetchAgent(this.link.agentId);
    if (!fetched) throw new Error("not found");
    if (this.disposed) return;
    this.sink.agent(fetched.agent);
    await this.refetchTail();
    const subscription = client.subscribeAgentTimeline(this.link.agentId, (message) => {
      if (message.type === "agent_stream") this.onStream(message.payload);
      // A replaced timeline or a restored subscription after a reconnect: read the tail again.
      else if (message.type !== "agent.timeline.error") this.refetchQuietly();
    });
    this.cleanups.push(() => void subscription.release().catch(() => undefined));
    this.cleanups.push(client.on("agent_update", (message) => this.onAgentUpdate(message.payload)));
    if (!this.disposed) this.sink.phase(() => ({ kind: "live", offline: false }));
  }

  fail(error: unknown): void {
    if (this.disposed) return;
    const text = error instanceof Error ? error.message : String(error);
    if (isEnded(text)) this.end();
    else this.sink.phase(() => ({ kind: "failed", error: text }));
  }

  async loadOlder(): Promise<boolean> {
    const cursor = this.timeline.cursor;
    if (!this.client || !cursor) return false;
    const page = await this.client.fetchAgentTimeline(this.link.agentId, {
      direction: "before",
      cursor: { epoch: cursor.epoch, seq: cursor.startSeq },
      limit: TIMELINE_FETCH_PAGE_SIZE,
      projection: "projected",
    });
    this.commit(applyTimelinePage(this.timeline, page).timeline);
    return true;
  }

  dispose(): void {
    this.disposed = true;
    for (const cleanup of this.cleanups) cleanup();
    void this.client?.close().catch(() => undefined);
    this.client = null;
  }

  private commit(timeline: GuestTimeline): void {
    if (this.disposed) return;
    this.timeline = timeline;
    this.sink.timeline(timeline);
  }

  private async refetchTail(): Promise<void> {
    if (!this.client || this.disposed) return;
    const page = await this.client.fetchAgentTimeline(this.link.agentId, {
      direction: "tail",
      limit: TIMELINE_FETCH_PAGE_SIZE,
      projection: "projected",
    });
    this.commit(applyTimelinePage(EMPTY_GUEST_TIMELINE, page).timeline);
  }

  private refetchQuietly(): void {
    void this.refetchTail().catch(() => undefined);
  }

  private onStream(payload: Parameters<typeof applyStreamEvent>[1]): void {
    const step = applyStreamEvent(this.timeline, payload);
    this.commit(step.timeline);
    if (step.refetch) this.refetchQuietly();
  }

  private onAgentUpdate(
    payload: { kind: "upsert"; agent: AgentSnapshotPayload } | { kind: "remove"; agentId: string },
  ): void {
    if (payload.kind === "upsert" && payload.agent.id === this.link.agentId)
      this.sink.agent(payload.agent);
  }

  private onConnection(status: ConnectionState): void {
    if (this.disposed) return;
    if (status.status === "disconnected" && isEnded(status.reason)) this.end();
    else this.sink.phase((current) => phaseForConnection(current, status));
  }

  private end(): void {
    this.sink.phase(() => ({ kind: "ended" }));
    void this.client?.close().catch(() => undefined);
  }
}

export function useGuestShare(link: ChatShareLink | null) {
  const [phase, setPhase] = useState<GuestPhase>(
    link ? { kind: "connecting" } : { kind: "invalid" },
  );
  const [agent, setAgent] = useState<AgentSnapshotPayload | null>(null);
  const [timeline, setTimeline] = useState<GuestTimeline>(EMPTY_GUEST_TIMELINE);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const sessionRef = useRef<GuestSession | null>(null);

  useEffect(() => {
    if (!link) return;
    const session = new GuestSession(link, {
      phase: setPhase,
      agent: setAgent,
      timeline: setTimeline,
    });
    sessionRef.current = session;
    void session.start().catch((error: unknown) => session.fail(error));
    return () => {
      session.dispose();
      sessionRef.current = null;
    };
  }, [link]);

  const loadOlder = useCallback(async (): Promise<boolean> => {
    const session = sessionRef.current;
    if (!session || isLoadingOlder) return false;
    setIsLoadingOlder(true);
    try {
      return await session.loadOlder();
    } catch {
      return false;
    } finally {
      setIsLoadingOlder(false);
    }
  }, [isLoadingOlder]);

  return { phase, agent, timeline, isLoadingOlder, loadOlder };
}
