// The frozen Shaseo sidebar's minimum width for two complete compact shortcuts.
export const SIDEBAR_TWO_COLUMN_MIN_WIDTH = 272;

export function sidebarShortcutColumns(width: number): 1 | 2 {
  return Number.isFinite(width) && width >= SIDEBAR_TWO_COLUMN_MIN_WIDTH ? 2 : 1;
}
