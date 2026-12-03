// FORK(chat-share): share one chat live, read-only, with someone outside the daemon.
//
// The owner creates a share for one agent. The daemon keeps only a hash of its random token and
// returns a link to the Shaseo web app: `<app>/#share=<base64url JSON>`. The fragment never reaches
// the web server. The guest's app opens a relay connection with the offer inside the link and says
// hello with `auth: { kind: "share", token }`; the daemon admits it as `share:<id>`, a session that
// can only read that one agent's timeline (see the server's chat-share authorization).
import { z } from "zod";
import {
  decodeOfferFragmentPayload,
  parseConnectionOffer,
  type ConnectionOffer,
} from "../connection-offer-wire.js";

/** Lifetimes offered when creating a share; `null` keeps it until revoked. */
export const CHAT_SHARE_LIFETIMES_SECONDS = [3600, 86_400, 604_800] as const;
export const CHAT_SHARE_DEFAULT_LIFETIME_SECONDS = 86_400;
/** Close code sent to a guest whose share was revoked or expired. */
export const CHAT_SHARE_ENDED_CLOSE_CODE = 4410;

export const ChatShareSchema = z.object({
  id: z.string(),
  agentId: z.string(),
  role: z.literal("viewer"),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
});
export type ChatShare = z.infer<typeof ChatShareSchema>;

const createRequest = z.object({
  type: z.literal("chat.share.create.request"),
  requestId: z.string(),
  agentId: z.string().min(1),
  /** One of CHAT_SHARE_LIFETIMES_SECONDS, or null for no expiry. */
  expiresInSeconds: z.number().int().positive().nullable(),
});
const listRequest = z.object({
  type: z.literal("chat.share.list.request"),
  requestId: z.string(),
  agentId: z.string().min(1).optional(),
});
const revokeRequest = z.object({
  type: z.literal("chat.share.revoke.request"),
  requestId: z.string(),
  shareId: z.string().min(1),
});

const createResponse = z.object({
  type: z.literal("chat.share.create.response"),
  payload: z.object({
    requestId: z.string(),
    share: ChatShareSchema.nullable(),
    /** The only time the link (and its token) is ever returned. */
    link: z.string().nullable(),
    error: z.string().nullable(),
  }),
});
const listResponse = z.object({
  type: z.literal("chat.share.list.response"),
  payload: z.object({
    requestId: z.string(),
    shares: z.array(ChatShareSchema),
  }),
});
const revokeResponse = z.object({
  type: z.literal("chat.share.revoke.response"),
  payload: z.object({
    requestId: z.string(),
    revoked: z.boolean(),
  }),
});

export const chatShareRequests = [createRequest, listRequest, revokeRequest] as const;
export const chatShareResponses = [createResponse, listResponse, revokeResponse] as const;

export type ChatShareRequest =
  | z.infer<typeof createRequest>
  | z.infer<typeof listRequest>
  | z.infer<typeof revokeRequest>;

export function isChatShareRequest(message: { type: string }): boolean {
  return message.type.startsWith("chat.share.");
}

/** What a share link carries: where to reach the daemon, the secret, and the chat it opens. */
export interface ChatShareLink {
  v: 1;
  offer: ConnectionOffer;
  token: string;
  agentId: string;
}

const SHARE_FRAGMENT_PREFIX = "#share=";

/** Builds the guest link; `encodeBase64Url` is the caller's (Node Buffer on the daemon). */
export function formatChatShareLink(args: {
  appBaseUrl: string;
  link: ChatShareLink;
  encodeBase64Url: (json: string) => string;
}): string {
  const encoded = args.encodeBase64Url(JSON.stringify(args.link));
  return `${args.appBaseUrl.replace(/\/$/, "")}/${SHARE_FRAGMENT_PREFIX}${encoded}`;
}

/** Returns null when the input has no `#share=` fragment; throws when the fragment is malformed. */
export function parseChatShareLink(input: string): ChatShareLink | null {
  const trimmed = input.trim();
  const index = trimmed.indexOf(SHARE_FRAGMENT_PREFIX);
  if (index === -1) return null;
  const encoded = trimmed.slice(index + SHARE_FRAGMENT_PREFIX.length).trim();
  if (!encoded) return null;
  const payload = decodeOfferFragmentPayload(encoded);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Invalid share link");
  }
  const record = payload as Record<string, unknown>;
  if (record.v !== 1) throw new Error("Unsupported share link version");
  if (typeof record.token !== "string" || record.token.length < 16) {
    throw new Error("Invalid share link token");
  }
  if (typeof record.agentId !== "string" || record.agentId.length === 0) {
    throw new Error("Invalid share link chat");
  }
  return {
    v: 1,
    offer: parseConnectionOffer(record.offer),
    token: record.token,
    agentId: record.agentId,
  };
}
