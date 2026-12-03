// FORK(chat-share): what a share session may send and receive. Deny by default: a message type
// missing here is refused, including the ones ordinary sessions may always send (`null` in
// operation-permissions.ts). Every allowed message must name the shared agent exactly; an agent
// prefix or title, which some handlers resolve, never matches.
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";

type Loose = Record<string, unknown>;

function only(ids: unknown, agentId: string): boolean {
  return Array.isArray(ids) && ids.length > 0 && ids.every((id) => id === agentId);
}

function keysOnly(record: unknown, agentId: string): boolean {
  if (record === undefined) return true;
  if (!record || typeof record !== "object") return false;
  return Object.keys(record).every((key) => key === agentId);
}

export function chatShareAllowsInbound(
  message: Pick<SessionInboundMessage, "type">,
  agentId: string,
): boolean {
  const msg = message as Loose;
  switch (message.type) {
    case "fetch_agent_request":
    case "fetch_agent_timeline_request":
      return msg.agentId === agentId;
    case "agent.timeline.set_subscription.request":
      return only(msg.agentIds, agentId) && keysOnly(msg.cursors, agentId);
    case "subscription.release.request":
      return true;
    default:
      return false;
  }
}

export function chatShareAllowsOutbound(message: SessionOutboundMessage, agentId: string): boolean {
  const payload = (message as { payload?: Loose }).payload ?? {};
  switch (message.type) {
    case "rpc_error":
    case "subscription.release.response":
      return true;
    case "fetch_agent_response": {
      const agent = payload.agent as Loose | null | undefined;
      return !agent || agent.id === agentId;
    }
    case "fetch_agent_timeline_response":
    case "agent_stream":
    case "agent_status":
    case "agent.timeline.replacement":
      return payload.agentId === agentId;
    case "agent.timeline.set_subscription.response":
      return (
        only(payload.agentIds, agentId) &&
        keysOnly(payload.timelines, agentId) &&
        keysOnly(payload.agents, agentId)
      );
    case "agent_update":
      return payload.kind === "upsert"
        ? (payload.agent as Loose | undefined)?.id === agentId
        : payload.agentId === agentId;
    default:
      return false;
  }
}

/**
 * Last line for raw socket writes that skip the session gate (legacy broadcasts, server_info):
 * only pong, server_info and session messages the policy allows reach a share socket.
 */
export function chatShareAllowsWire(message: unknown, agentId: string): boolean {
  const wire = message as { type?: unknown; message?: SessionOutboundMessage };
  if (wire.type === "pong") return true;
  if (wire.type !== "session" || !wire.message) return false;
  const inner = wire.message;
  if (inner.type === "status") {
    return (inner.payload as Loose | undefined)?.status === "server_info";
  }
  return chatShareAllowsOutbound(inner, agentId);
}
