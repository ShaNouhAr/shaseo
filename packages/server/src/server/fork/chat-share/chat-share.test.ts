// FORK(chat-share)
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseChatShareLink } from "@getpaseo/protocol/fork/chat-share";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { resolveSessionAdmission } from "../../session-admission-auth.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import { ChatShareAuthorization } from "./authorization.js";
import { chatShareAllowsInbound, chatShareAllowsOutbound, chatShareAllowsWire } from "./policy.js";
import { ChatShareService } from "./service.js";

const AGENT = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const logger = createTestLogger();
const homes: string[] = [];

function home(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "chat-share-"));
  homes.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of homes.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function inbound(message: Record<string, unknown>): SessionInboundMessage {
  return message as unknown as SessionInboundMessage;
}
function outbound(message: Record<string, unknown>): SessionOutboundMessage {
  return message as unknown as SessionOutboundMessage;
}

describe("chat share service", () => {
  it("stores only a token hash, privately, and resolves the token to its chat", async () => {
    const paseoHome = home();
    const service = await ChatShareService.open({ paseoHome, logger });
    const { share, token } = await service.create({ agentId: AGENT, expiresInSeconds: 86_400 });
    const file = path.join(paseoHome, "chat-shares.json");
    expect(readFileSync(file, "utf8")).not.toContain(token);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(service.resolveToken(token)).toEqual(share);
    expect(service.resolveToken(`${token}x`)).toBeNull();
    expect(service.list(AGENT)).toEqual([share]);
    expect(service.list(OTHER)).toEqual([]);
    await service.close();
  });

  it("survives a restart, then forgets a revoked share and tells its listeners", async () => {
    const paseoHome = home();
    const first = await ChatShareService.open({ paseoHome, logger });
    const { share, token } = await first.create({ agentId: AGENT, expiresInSeconds: null });
    await first.close();
    const second = await ChatShareService.open({ paseoHome, logger });
    expect(second.resolveToken(token)?.id).toBe(share.id);
    const ended: string[] = [];
    second.onEnded((id) => ended.push(id));
    expect(await second.revoke(share.id)).toBe(true);
    expect(await second.revoke(share.id)).toBe(false);
    expect(ended).toEqual([share.id]);
    expect(second.resolveToken(token)).toBeNull();
    await second.close();
  });

  it("ends a share once it expires and refuses lifetimes it does not offer", async () => {
    let now = new Date("2026-12-03T10:00:00Z");
    const service = await ChatShareService.open({ paseoHome: home(), logger, now: () => now });
    const { share, token } = await service.create({ agentId: AGENT, expiresInSeconds: 3600 });
    const ended: string[] = [];
    service.onEnded((id) => ended.push(id));
    now = new Date("2026-12-03T11:00:01Z");
    expect(service.resolveToken(token)).toBeNull();
    expect(ended).toEqual([share.id]);
    expect(service.list()).toEqual([]);
    await expect(service.create({ agentId: AGENT, expiresInSeconds: 42 })).rejects.toThrow(
      /lifetime/,
    );
    await service.close();
  });

  it("links through the relay offer and refuses to link while the relay is off", async () => {
    const paseoHome = home();
    const service = await ChatShareService.open({ paseoHome, logger });
    const { token } = await service.create({ agentId: AGENT, expiresInSeconds: null });
    expect(await service.link(AGENT, token)).toBeNull();
    service.bindOfferSource(() => ({
      paseoHome,
      appBaseUrl: "https://example.test/app/",
      relay: { enabled: false },
    }));
    expect(await service.link(AGENT, token)).toBeNull();
    service.bindOfferSource(() => ({
      paseoHome,
      appBaseUrl: "https://example.test/app/",
      relay: { enabled: true, endpoint: "relay.example.test:443", useTls: true },
    }));
    const link = await service.link(AGENT, token);
    expect(link?.startsWith("https://example.test/app/#share=")).toBe(true);
    const parsed = parseChatShareLink(link ?? "");
    expect(parsed?.token).toBe(token);
    expect(parsed?.agentId).toBe(AGENT);
    expect(parsed?.offer.relay.endpoint).toBe("relay.example.test:443");
    await service.close();
  });
});

describe("chat share policy", () => {
  it("lets a guest read only the shared chat, by exact id", () => {
    expect(
      chatShareAllowsInbound(inbound({ type: "fetch_agent_request", agentId: AGENT }), AGENT),
    ).toBe(true);
    expect(
      chatShareAllowsInbound(inbound({ type: "fetch_agent_request", agentId: OTHER }), AGENT),
    ).toBe(false);
    // Handlers resolve prefixes and titles; the policy never does.
    expect(
      chatShareAllowsInbound(
        inbound({ type: "fetch_agent_request", agentId: AGENT.slice(0, 8) }),
        AGENT,
      ),
    ).toBe(false);
    expect(
      chatShareAllowsInbound(
        inbound({ type: "agent.timeline.set_subscription.request", agentIds: [AGENT] }),
        AGENT,
      ),
    ).toBe(true);
    expect(
      chatShareAllowsInbound(
        inbound({ type: "agent.timeline.set_subscription.request", agentIds: [AGENT, OTHER] }),
        AGENT,
      ),
    ).toBe(false);
    expect(
      chatShareAllowsInbound(
        inbound({
          type: "agent.timeline.set_subscription.request",
          agentIds: [AGENT],
          cursors: { [OTHER]: { epoch: "e", seq: 1 } },
        }),
        AGENT,
      ),
    ).toBe(false);
  });

  it("refuses writes and every other request, including ones ordinary sessions always may send", () => {
    for (const type of [
      "send_agent_message_request",
      "cancel_agent_request",
      "set_agent_model_request",
      "fetch_agents_request",
      "fetch_workspaces_request",
      "hosts.route.open.request",
      "chat.share.create.request",
    ])
      expect(chatShareAllowsInbound(inbound({ type, agentId: AGENT }), AGENT)).toBe(false);
  });

  it("delivers only the shared chat's updates", () => {
    const agent = { id: AGENT };
    expect(
      chatShareAllowsOutbound(
        outbound({ type: "agent_stream", payload: { agentId: AGENT } }),
        AGENT,
      ),
    ).toBe(true);
    expect(
      chatShareAllowsOutbound(
        outbound({ type: "agent_stream", payload: { agentId: OTHER } }),
        AGENT,
      ),
    ).toBe(false);
    expect(
      chatShareAllowsOutbound(
        outbound({ type: "agent.timeline.replacement", payload: { agentId: AGENT } }),
        AGENT,
      ),
    ).toBe(true);
    expect(
      chatShareAllowsOutbound(
        outbound({ type: "agent.timeline.replacement", payload: { agentId: OTHER } }),
        AGENT,
      ),
    ).toBe(false);
    expect(
      chatShareAllowsOutbound(
        outbound({ type: "agent_update", payload: { kind: "upsert", agent } }),
        AGENT,
      ),
    ).toBe(true);
    expect(
      chatShareAllowsOutbound(
        outbound({ type: "agent_update", payload: { kind: "upsert", agent: { id: OTHER } } }),
        AGENT,
      ),
    ).toBe(false);
    expect(
      chatShareAllowsOutbound(
        outbound({
          type: "agent.timeline.set_subscription.response",
          payload: { agentIds: [AGENT], agents: { [OTHER]: {} } },
        }),
        AGENT,
      ),
    ).toBe(false);
    for (const type of [
      "agent_list",
      "workspace_update",
      "status",
      "daemon.get_pairing_offer.response",
    ])
      expect(chatShareAllowsOutbound(outbound({ type, payload: {} }), AGENT)).toBe(false);
  });

  it("lets only pong, server_info and allowed session messages through raw socket writes", () => {
    expect(chatShareAllowsWire({ type: "pong" }, AGENT)).toBe(true);
    const status = (s: string) => ({
      type: "session",
      message: { type: "status", payload: { status: s } },
    });
    expect(chatShareAllowsWire(status("server_info"), AGENT)).toBe(true);
    expect(chatShareAllowsWire(status("daemon_config_changed"), AGENT)).toBe(false);
    expect(
      chatShareAllowsWire(
        { type: "session", message: { type: "agent_stream", payload: { agentId: OTHER } } },
        AGENT,
      ),
    ).toBe(false);
  });

  it("gives a share session no daemon permission", () => {
    const authorization = new ChatShareAuthorization(AGENT);
    authorization.replacePermissions(["workspace.write", "access.manage"]);
    expect(authorization.listPermissions()).toEqual([]);
    expect(authorization.allowsPermission("workspace.read")).toBe(false);
    expect(authorization.allowsInbound({ type: "fetch_agent_request" })).toBe(false);
  });
});

describe("chat share admission", () => {
  const resolveChatShare = (token: string) =>
    token === "a-valid-share-token-123" ? { id: "shr_1", agentId: AGENT } : null;

  it("admits a guest without any permission, even on a daemon without a password", async () => {
    for (const passwordHash of [
      undefined,
      "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva",
    ]) {
      const resolved = await resolveSessionAdmission({
        credential: { kind: "share", token: "a-valid-share-token-123" },
        passwordHash,
        localCredential: null,
        resolveChatShare,
      });
      expect(resolved).toEqual({
        admission: {
          principalId: "share:shr_1",
          permissions: [],
          chatShare: { id: "shr_1", agentId: AGENT },
        },
      });
    }
  });

  it("rejects an unknown share token instead of falling back to owner", async () => {
    const resolved = await resolveSessionAdmission({
      credential: { kind: "share", token: "an-unknown-share-token-00" },
      passwordHash: undefined,
      localCredential: null,
      resolveChatShare,
    });
    expect(resolved).toEqual({ rejection: "incorrect_password" });
  });
});
