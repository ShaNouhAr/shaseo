// FORK(chat-share): read-only live shares of one chat. See packages/protocol/src/fork/chat-share.ts.
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Logger } from "pino";
import {
  CHAT_SHARE_LIFETIMES_SECONDS,
  formatChatShareLink,
  type ChatShare,
} from "@getpaseo/protocol/fork/chat-share";
import { parseConnectionOfferFromUrl } from "@getpaseo/protocol/connection-offer";
import { generateLocalPairingOffer } from "../../pairing-offer.js";

interface StoredShare extends ChatShare {
  /** sha256 of the token, hex. The token itself is never stored. */
  tokenHash: string;
}

export interface ChatShareOfferSource {
  paseoHome: string;
  appBaseUrl: string;
  relay: {
    enabled: boolean;
    endpoint?: string;
    publicEndpoint?: string;
    useTls?: boolean;
    publicUseTls?: boolean;
    requireProtectedSecurity?: boolean;
  };
}

interface ChatShareServiceOptions {
  paseoHome: string;
  logger: Logger;
  now?: () => Date;
}

type EndedListener = (shareId: string) => void;

/** Subscribes to share ends when this host has shares at all. */
export function onChatShareEnded(
  service: ChatShareService | undefined,
  listener: EndedListener,
): void {
  service?.onEnded(listener);
}

const FILE_NAME = "chat-shares.json";
// setTimeout clamps longer delays to 1 ms; no offered lifetime comes close.
const MAX_TIMER_MS = 2_147_483_647;

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function publicShare(share: StoredShare): ChatShare {
  return {
    id: share.id,
    agentId: share.agentId,
    role: share.role,
    createdAt: share.createdAt,
    expiresAt: share.expiresAt,
  };
}

function parseStored(entry: unknown): StoredShare | null {
  const share = entry as Partial<StoredShare> | null;
  if (
    typeof share?.id !== "string" ||
    typeof share.agentId !== "string" ||
    typeof share.tokenHash !== "string" ||
    typeof share.createdAt !== "string" ||
    (share.expiresAt !== null && typeof share.expiresAt !== "string")
  )
    return null;
  return {
    id: share.id,
    agentId: share.agentId,
    role: "viewer",
    createdAt: share.createdAt,
    expiresAt: share.expiresAt,
    tokenHash: share.tokenHash,
  };
}

export class ChatShareService {
  private readonly file: string;
  private readonly shares = new Map<string, StoredShare>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<EndedListener>();
  private offerSource: (() => ChatShareOfferSource) | null = null;
  private writes: Promise<void> = Promise.resolve();

  /** Loads the saved shares; an unreadable file grants nothing. */
  static async open(options: ChatShareServiceOptions): Promise<ChatShareService> {
    const service = new ChatShareService(options);
    await service.load();
    return service;
  }

  private constructor(private readonly options: ChatShareServiceOptions) {
    this.file = path.join(options.paseoHome, FILE_NAME);
  }

  /** Bound once the relay configuration exists (after the websocket server is built). */
  bindOfferSource(source: () => ChatShareOfferSource): void {
    this.offerSource = source;
  }

  onEnded(listener: EndedListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async create(input: { agentId: string; expiresInSeconds: number | null }): Promise<{
    share: ChatShare;
    token: string;
  }> {
    const lifetimes: readonly number[] = CHAT_SHARE_LIFETIMES_SECONDS;
    if (input.expiresInSeconds !== null && !lifetimes.includes(input.expiresInSeconds)) {
      throw new Error("Unsupported share lifetime");
    }
    const now = this.now();
    const token = randomBytes(32).toString("base64url");
    const share: StoredShare = {
      id: `shr_${randomBytes(9).toString("base64url")}`,
      agentId: input.agentId,
      role: "viewer",
      createdAt: now.toISOString(),
      expiresAt:
        input.expiresInSeconds === null
          ? null
          : new Date(now.getTime() + input.expiresInSeconds * 1000).toISOString(),
      tokenHash: hashToken(token),
    };
    this.shares.set(share.id, share);
    await this.persist();
    this.schedule(share);
    return { share: publicShare(share), token };
  }

  list(agentId?: string): ChatShare[] {
    this.pruneExpired();
    return [...this.shares.values()]
      .filter((share) => !agentId || share.agentId === agentId)
      .map(publicShare);
  }

  async revoke(shareId: string): Promise<boolean> {
    if (!this.shares.delete(shareId)) return false;
    this.end(shareId);
    await this.persist();
    return true;
  }

  /** The live share a guest token opens, or null when unknown, revoked or expired. */
  resolveToken(token: string): ChatShare | null {
    if (token.length < 16 || token.length > 256) return null;
    const tokenHash = hashToken(token);
    for (const share of this.shares.values()) {
      if (share.tokenHash !== tokenHash) continue;
      if (this.expired(share)) {
        this.pruneExpired();
        return null;
      }
      return publicShare(share);
    }
    return null;
  }

  /** The guest link for a token, or null when the relay is off (shares travel through it). */
  async link(agentId: string, token: string): Promise<string | null> {
    const source = this.offerSource?.();
    if (!source || !source.relay.enabled) return null;
    const pairing = await generateLocalPairingOffer({
      paseoHome: source.paseoHome,
      relayEnabled: true,
      relayEndpoint: source.relay.endpoint,
      relayPublicEndpoint: source.relay.publicEndpoint,
      relayUseTls: source.relay.useTls,
      relayPublicUseTls: source.relay.publicUseTls,
      relayRequireProtectedSecurity: source.relay.requireProtectedSecurity ?? false,
      appBaseUrl: source.appBaseUrl,
      includeQr: false,
      logger: this.options.logger,
    });
    const offer = pairing.url ? parseConnectionOfferFromUrl(pairing.url) : null;
    if (!offer) return null;
    return formatChatShareLink({
      appBaseUrl: source.appBaseUrl,
      link: { v: 1, offer, token, agentId },
      encodeBase64Url: (json) => Buffer.from(json, "utf8").toString("base64url"),
    });
  }

  /** Waits for pending writes; tests and shutdown use it. */
  async flush(): Promise<void> {
    await this.writes;
  }

  async close(): Promise<void> {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.listeners.clear();
    await this.flush();
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }

  private expired(share: StoredShare): boolean {
    return share.expiresAt !== null && Date.parse(share.expiresAt) <= this.now().getTime();
  }

  private pruneExpired(): void {
    const ended = [...this.shares.values()].filter((share) => this.expired(share));
    if (ended.length === 0) return;
    for (const share of ended) {
      this.shares.delete(share.id);
      this.end(share.id);
    }
    void this.persist().catch(() => undefined);
  }

  private schedule(share: StoredShare): void {
    if (share.expiresAt === null) return;
    const delay = Math.max(0, Date.parse(share.expiresAt) - this.now().getTime());
    if (delay > MAX_TIMER_MS) return;
    const timer = setTimeout(() => this.pruneExpired(), delay);
    timer.unref?.();
    this.timers.set(share.id, timer);
  }

  private end(shareId: string): void {
    const timer = this.timers.get(shareId);
    if (timer) clearTimeout(timer);
    this.timers.delete(shareId);
    for (const listener of this.listeners) {
      try {
        listener(shareId);
      } catch (error) {
        this.options.logger.warn({ err: error, shareId }, "chat share end listener failed");
      }
    }
  }

  private async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as { shares?: unknown };
      for (const entry of Array.isArray(parsed.shares) ? parsed.shares : []) {
        const share = parseStored(entry);
        if (share) this.shares.set(share.id, share);
      }
    } catch (error) {
      this.options.logger.warn({ err: error }, "chat shares file unreadable, ignoring it");
      this.shares.clear();
    }
    this.pruneExpired();
    for (const share of this.shares.values()) this.schedule(share);
  }

  /** Writes are queued so a later state never lands before an earlier one. */
  private persist(): Promise<void> {
    const snapshot = `${JSON.stringify({ shares: [...this.shares.values()] }, null, 2)}\n`;
    const previous = this.writes;
    const write = (async () => {
      await previous;
      await mkdir(path.dirname(this.file), { recursive: true });
      const temp = `${this.file}.${process.pid}.tmp`;
      await writeFile(temp, snapshot, { mode: 0o600 });
      await rename(temp, this.file);
    })();
    this.writes = write.catch((error: unknown) => {
      this.options.logger.error({ err: error }, "failed to save chat shares");
    });
    return write;
  }
}
