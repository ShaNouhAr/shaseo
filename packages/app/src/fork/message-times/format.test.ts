import { describe, expect, it } from "vitest";
import { formatMessageDateTime } from "./format";

describe("formatMessageDateTime", () => {
  const now = new Date(2026, 11, 8, 9, 0);

  it("always shows the day and the time, even today", () => {
    const text = formatMessageDateTime(new Date(2026, 11, 8, 0, 15), now);
    expect(text).toMatch(/8/);
    expect(text).toMatch(/\b(0?0|12):15/);
    expect(text).not.toMatch(/2026/);
  });

  it("adds the year for another year", () => {
    expect(formatMessageDateTime(new Date(2025, 0, 3, 14, 5), now)).toMatch(/2025/);
  });
});
