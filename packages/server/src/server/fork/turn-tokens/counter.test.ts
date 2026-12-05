// FORK(turn-tokens)
import { describe, expect, it } from "vitest";
import { TURN_TOKENS_EMIT_INTERVAL_MS, TurnOutputCounter } from "./counter.js";

const text = (chars: number) => ({
  type: "content_block_delta",
  delta: { type: "text_delta", text: "x".repeat(chars) },
});

describe("turn output counter", () => {
  it("estimates from streamed text, then takes each request's exact count", () => {
    const counter = new TurnOutputCounter();
    counter.begin();
    expect(counter.observe({ type: "message_start" }, 0)).toBe(true);
    // Within the interval since the last send the count moves without asking for another.
    expect(counter.observe(text(400), 10)).toBe(false);
    expect(counter.value()).toBe(100);
    expect(counter.observe(text(400), TURN_TOKENS_EMIT_INTERVAL_MS)).toBe(true);
    expect(counter.value()).toBe(200);
    expect(counter.observe({ type: "message_delta", usage: { output_tokens: 180 } }, 30)).toBe(
      true,
    );
    expect(counter.value()).toBe(180);
    // A second request (after a tool call) adds to the first.
    counter.observe({ type: "message_start" }, 40);
    counter.observe(text(40), 40 + TURN_TOKENS_EMIT_INTERVAL_MS);
    expect(counter.value()).toBe(190);
  });

  it("starts each turn from zero and ignores unrelated events", () => {
    const counter = new TurnOutputCounter();
    counter.observe({ type: "message_start" }, 0);
    counter.observe({ type: "message_delta", usage: { output_tokens: 500 } }, 1);
    counter.begin();
    expect(counter.value()).toBe(0);
    expect(counter.observe({ type: "content_block_start" }, 2)).toBe(false);
    expect(counter.observe({ type: "message_delta", usage: {} }, 3)).toBe(false);
  });
});
