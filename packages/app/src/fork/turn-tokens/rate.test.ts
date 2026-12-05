// FORK(turn-tokens)
import { describe, expect, it } from "vitest";
import { currentRate, formatTokens, recordSample, STALE_AFTER_MS, type TokenSample } from "./rate";

describe("turn token rate", () => {
  it("measures tokens per second over the recent samples", () => {
    let samples: TokenSample[] = [];
    samples = recordSample(samples, 100, 0);
    samples = recordSample(samples, 150, 1000);
    samples = recordSample(samples, 250, 2000);
    expect(currentRate(samples, 2500)).toBe(75);
  });

  it("has no rate while the count stands still, nor right after the first sample", () => {
    let samples = recordSample([], 100, 0);
    expect(currentRate(samples, 100)).toBeNull();
    samples = recordSample(samples, 200, 2000);
    expect(currentRate(samples, 2000 + STALE_AFTER_MS + 1)).toBeNull();
  });

  it("starts over when a new turn counts from zero", () => {
    let samples = recordSample([], 5000, 0);
    samples = recordSample(samples, 6000, 1000);
    samples = recordSample(samples, 40, 2000);
    expect(samples).toEqual([{ at: 2000, tokens: 40 }]);
  });

  it("formats counts compactly", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(1234)).toBe("1.2k");
    expect(formatTokens(123_456)).toBe("123k");
  });
});
