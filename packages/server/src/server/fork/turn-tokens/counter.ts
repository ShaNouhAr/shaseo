// FORK(turn-tokens): output tokens of the running turn, for the live counter beside the chat's
// working spinner. Claude reports a request's exact output only in `message_delta`, usually once
// at its end, so between two of them the counter estimates from the streamed characters
// (about four per token) and the exact count replaces the estimate as soon as it arrives.
// Only the main loop's stream reaches it; subagent frames take another path.

const CHARS_PER_TOKEN = 4;

/** The agent's usage with the running turn's count, when the provider sent one. */
export function withTurnOutputTokens<T extends object>(
  usage: T,
  turnOutputTokens: number | undefined,
): T & { turnOutputTokens?: number } {
  return turnOutputTokens === undefined ? usage : { ...usage, turnOutputTokens };
}
/** Character-driven updates are sent at most this often; exact counts always go out. */
export const TURN_TOKENS_EMIT_INTERVAL_MS = 1000;

type Loose = Record<string, unknown>;

function record(value: unknown): Loose | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : null;
}

function deltaChars(event: Loose): number {
  const delta = record(event.delta);
  if (!delta) return 0;
  for (const key of ["text", "thinking", "partial_json"]) {
    const value = delta[key];
    if (typeof value === "string") return value.length;
  }
  return 0;
}

export class TurnOutputCounter {
  /** Exact or final counts of the requests this turn already finished. */
  private settled = 0;
  private exact: number | undefined;
  private chars = 0;
  private lastEmitAt = Number.NEGATIVE_INFINITY;

  begin(): void {
    this.settled = 0;
    this.exact = undefined;
    this.chars = 0;
    this.lastEmitAt = Number.NEGATIVE_INFINITY;
  }

  /** Folds one stream event in; true when the counter should be sent now. */
  observe(event: unknown, now: number = Date.now()): boolean {
    const streamEvent = record(event);
    if (!streamEvent) return false;
    switch (streamEvent.type) {
      case "message_start":
        this.settled += this.current();
        this.exact = undefined;
        this.chars = 0;
        return this.sent(now);
      case "message_delta": {
        const output = record(streamEvent.usage)?.output_tokens;
        if (typeof output !== "number" || !Number.isFinite(output) || output < 0) return false;
        this.exact = output;
        return this.sent(now);
      }
      case "content_block_delta": {
        const chars = deltaChars(streamEvent);
        if (chars === 0) return false;
        this.chars += chars;
        if (this.exact !== undefined || now - this.lastEmitAt < TURN_TOKENS_EMIT_INTERVAL_MS)
          return false;
        return this.sent(now);
      }
      default:
        return false;
    }
  }

  value(): number {
    return this.settled + this.current();
  }

  private current(): number {
    return this.exact ?? Math.round(this.chars / CHARS_PER_TOKEN);
  }

  private sent(now: number): boolean {
    this.lastEmitAt = now;
    return true;
  }
}
