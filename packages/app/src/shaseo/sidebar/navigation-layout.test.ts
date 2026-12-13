import { describe, expect, it } from "vitest";
import { sidebarShortcutColumns } from "./navigation-layout";

describe("Shaseo sidebar shortcut grid", () => {
  it.each([
    { width: 240, columns: 1 },
    { width: 271, columns: 1 },
    { width: 272, columns: 2 },
    { width: 320, columns: 2 },
    { width: 800, columns: 2 },
    { width: 0, columns: 1 },
    { width: Number.NaN, columns: 1 },
    { width: Number.POSITIVE_INFINITY, columns: 1 },
  ])("uses $columns columns at width $width", ({ width, columns }) => {
    expect(sidebarShortcutColumns(width)).toBe(columns);
  });
});
