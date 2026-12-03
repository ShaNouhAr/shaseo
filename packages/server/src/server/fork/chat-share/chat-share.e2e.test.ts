// FORK(chat-share): a guest link opens one chat, read-only, and nothing else of the daemon.
import { hashSync } from "bcryptjs";
import { expect, test } from "vitest";
import { parseChatShareLink } from "@getpaseo/protocol/fork/chat-share";
import { DaemonClient } from "../../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../../test-utils/paseo-daemon.js";

test("a share link reads its chat live and nothing else, until it is revoked", async () => {
  const daemon = await createTestPaseoDaemon({
    mcpEnabled: false,
    // Links need a relay offer; nothing listens there and the test talks to the daemon directly.
    relayEnabled: true,
    relayEndpoint: "127.0.0.1:9",
    relayUseTls: false,
    auth: { password: hashSync("owner-password", 4) },
  });
  const url = `ws://127.0.0.1:${daemon.port}/ws`;
  const owner = new DaemonClient({ url, appVersion: "0.18.2", password: "owner-password" });
  let guest: DaemonClient | null = null;
  try {
    await owner.connect();
    const shared = await owner.createAgent({
      provider: "codex",
      cwd: daemon.staticDir,
      title: "Shared",
    });
    const hidden = await owner.createAgent({
      provider: "codex",
      cwd: daemon.staticDir,
      title: "Hidden",
    });

    await expect(
      owner.createChatShare({ agentId: "missing", expiresInSeconds: 3600 }),
    ).rejects.toThrow(/not found/);
    const { share, link } = await owner.createChatShare({
      agentId: shared.id,
      expiresInSeconds: 3600,
    });
    expect(share).toMatchObject({ agentId: shared.id, role: "viewer" });
    expect(await owner.listChatShares(shared.id)).toEqual([share]);
    const parsed = parseChatShareLink(link);
    expect(parsed?.agentId).toBe(shared.id);

    guest = new DaemonClient({ url, appVersion: "0.18.2", chatShareToken: parsed!.token });
    await guest.connect();

    const fetched = await guest.fetchAgent(shared.id);
    expect(fetched?.agent.id).toBe(shared.id);
    const timeline = await guest.fetchAgentTimeline(shared.id, { direction: "tail", limit: 20 });
    expect(timeline.agentId).toBe(shared.id);

    // Another chat, a prefix of the shared one, the agent list and any write are all refused.
    await expect(guest.fetchAgent(hidden.id)).rejects.toThrow(/not authorized/);
    await expect(guest.fetchAgent(shared.id.slice(0, 8))).rejects.toThrow(/not authorized/);
    await expect(guest.fetchAgents()).rejects.toThrow(/not authorized/);
    await expect(guest.sendAgentMessage(shared.id, "hello")).rejects.toThrow();
    await expect(guest.listChatShares()).rejects.toThrow(/not authorized/);

    expect(await owner.revokeChatShare(share.id)).toBe(true);
    await expect
      .poll(() => guest?.getConnectionState().status, { timeout: 10_000 })
      .not.toBe("connected");
    expect(await owner.listChatShares()).toEqual([]);

    const again = new DaemonClient({ url, appVersion: "0.18.2", chatShareToken: parsed!.token });
    await expect(again.connect()).rejects.toThrow();
    await again.close().catch(() => undefined);
  } finally {
    await guest?.close().catch(() => undefined);
    await owner.close().catch(() => undefined);
    await daemon.close();
  }
}, 60_000);
