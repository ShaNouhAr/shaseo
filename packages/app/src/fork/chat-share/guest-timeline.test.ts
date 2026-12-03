// FORK(chat-share)
import { describe, expect, it } from "vitest";
import { parseChatShareLink } from "@getpaseo/protocol/fork/chat-share";
import { applyStreamEvent, EMPTY_GUEST_TIMELINE, type GuestTimeline } from "./guest-timeline";

type StreamPayload = Parameters<typeof applyStreamEvent>[1];

const synced: GuestTimeline = { ...EMPTY_GUEST_TIMELINE, epoch: "e1", lastSeq: 10 };

function event(seq: number, epoch: string): StreamPayload {
  return {
    agentId: "a",
    seq,
    epoch,
    timestamp: "2026-12-03T10:00:00.000Z",
    event: { type: "timeline", provider: "claude", item: { type: "user_message", text: "hi" } },
  } as unknown as StreamPayload;
}

describe("guest timeline", () => {
  it("asks for a fresh tail when the host starts a new timeline epoch", () => {
    const step = applyStreamEvent(synced, event(11, "e2"));
    expect(step).toEqual({ timeline: synced, refetch: true });
  });

  it("ignores stream rows it already holds", () => {
    expect(applyStreamEvent(synced, event(10, "e1"))).toEqual({ timeline: synced, refetch: false });
  });
});

describe("share link", () => {
  const offer = {
    v: 2,
    serverId: "srv_1",
    daemonPublicKeyB64: "key",
    relay: { endpoint: "relay.example.test:443", useTls: true },
  };
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  it("reads the offer, token and chat from the fragment", () => {
    const link = { v: 1, offer, token: "t".repeat(43), agentId: "agent-1" };
    expect(parseChatShareLink(`https://x.test/app/#share=${encode(link)}`)).toEqual(link);
    expect(parseChatShareLink("https://x.test/app/#offer=abc")).toBeNull();
  });

  it("refuses a link without a real token", () => {
    const link = { v: 1, offer, token: "short", agentId: "agent-1" };
    expect(() => parseChatShareLink(`#share=${encode(link)}`)).toThrow(/token/);
  });
});
