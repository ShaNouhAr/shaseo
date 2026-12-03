// FORK(chat-share): the authorization of a share session. It holds no daemon permission, so
// every direct `allowsPermission` check (binary frames, creation, automation) refuses, and the
// message gates defer to the share policy for the one agent it opens.
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import { SessionAuthorization, type DaemonPermission } from "../../authorization/index.js";
import { chatShareAllowsInbound, chatShareAllowsOutbound } from "./policy.js";

/** A share session gets the share authorization; every other session the ordinary one. */
export function createSessionAuthorization(
  permissions: readonly DaemonPermission[],
  chatShare: { agentId: string } | undefined,
): SessionAuthorization {
  return chatShare
    ? new ChatShareAuthorization(chatShare.agentId)
    : new SessionAuthorization(permissions);
}

export class ChatShareAuthorization extends SessionAuthorization {
  constructor(private readonly agentId: string) {
    super([]);
  }

  override allowsInbound(message: Pick<SessionInboundMessage, "type">): boolean {
    return chatShareAllowsInbound(message, this.agentId);
  }

  override allowsOutbound(message: SessionOutboundMessage): boolean {
    return chatShareAllowsOutbound(message, this.agentId);
  }

  /** A share never gains permissions, even if a principal update reaches it. */
  override replacePermissions(_permissions: readonly DaemonPermission[]): void {}

  override listPermissions(): DaemonPermission[] {
    return [];
  }

  override allowsPermission(_permission: DaemonPermission): boolean {
    return false;
  }
}
