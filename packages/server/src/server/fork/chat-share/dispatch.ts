// FORK(chat-share): owner-side RPCs. They require `access.manage` (operation-permissions.ts):
// a share hands part of the daemon to someone else.
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ChatShareService } from "./service.js";

type ChatShareMessage = Extract<SessionInboundMessage, { type: `chat.share.${string}` }>;

export function isChatShareMessage(message: SessionInboundMessage): message is ChatShareMessage {
  return message.type.startsWith("chat.share.");
}

export async function dispatchChatShare(
  message: ChatShareMessage,
  host: {
    service: ChatShareService | undefined;
    /** True only for an exact, existing agent id; shares never resolve prefixes or titles. */
    agentExists(agentId: string): Promise<boolean>;
    emit(reply: SessionOutboundMessage): void;
  },
): Promise<void> {
  const { requestId } = message;
  try {
    if (!host.service) throw new Error("Chat sharing is unavailable on this host");
    switch (message.type) {
      case "chat.share.create.request": {
        if (!(await host.agentExists(message.agentId))) throw new Error("Chat not found");
        const created = await host.service.create({
          agentId: message.agentId,
          expiresInSeconds: message.expiresInSeconds,
        });
        const link = await host.service.link(message.agentId, created.token);
        if (!link) {
          await host.service.revoke(created.share.id);
          throw new Error("Enable the relay on this host to share a chat");
        }
        host.emit({
          type: "chat.share.create.response",
          payload: { requestId, share: created.share, link, error: null },
        });
        return;
      }
      case "chat.share.list.request":
        host.emit({
          type: "chat.share.list.response",
          payload: { requestId, shares: host.service.list(message.agentId) },
        });
        return;
      case "chat.share.revoke.request":
        host.emit({
          type: "chat.share.revoke.response",
          payload: { requestId, revoked: await host.service.revoke(message.shareId) },
        });
        return;
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (message.type === "chat.share.create.request") {
      host.emit({
        type: "chat.share.create.response",
        payload: { requestId, share: null, link: null, error: text },
      });
      return;
    }
    host.emit({
      type: "rpc_error",
      payload: { requestId, requestType: message.type, error: text },
    });
  }
}
