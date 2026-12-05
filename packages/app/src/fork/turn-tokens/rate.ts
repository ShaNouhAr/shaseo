// FORK(turn-tokens): tokens per second over the recent stretch of generation. Tool calls make
// the count stand still; once it has not moved for a while there is no current rate to show.

export interface TokenSample {
  at: number;
  tokens: number;
}

const WINDOW_MS = 8000;
const MIN_SPAN_MS = 1000;
export const STALE_AFTER_MS = 4000;

/** Appends a sample when the count moved; drops the ones older than the window. */
export function recordSample(samples: TokenSample[], tokens: number, at: number): TokenSample[] {
  const last = samples[samples.length - 1];
  if (last && last.tokens === tokens) return samples;
  // A smaller count means a new turn: start over.
  const kept = last && tokens < last.tokens ? [] : samples.filter((s) => at - s.at <= WINDOW_MS);
  return [...kept, { at, tokens }];
}

export function currentRate(samples: TokenSample[], now: number): number | null {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || last === first) return null;
  if (now - last.at > STALE_AFTER_MS) return null;
  const span = last.at - first.at;
  if (span < MIN_SPAN_MS) return null;
  return ((last.tokens - first.tokens) * 1000) / span;
}

export function formatTokens(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  const thousands = tokens / 1000;
  return `${thousands >= 100 ? Math.round(thousands) : thousands.toFixed(1)}k`;
}
