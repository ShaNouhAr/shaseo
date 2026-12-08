import type { TFunction } from "i18next";
import { i18n } from "@/i18n/i18next";
import { usageCopy } from "./copy"; // FORK(usage-labels)
import {
  formatPct,
  formatDisplayPct,
  formatProviderUsageLabel,
  formatUsageAccountName,
} from "./format";
import { displayPercent, resolveUsageSnapshot } from "./model";
import { effectiveUsagePins, usageReportsOn, type UsagePreferences } from "./preferences";
import { windowTone } from "./tone";
import type { UsageReportEntry, UsageTone } from "./types";

/** One summary window of one account, as the sidebar Usage item shows it. */
export interface PinnedUsageWindow {
  key: string;
  /** Accessible description, including the source, account, window and percent meaning. */
  label: string;
  /** The window's short name ("5h"), empty for none, or its label when the source sends none. */
  shortLabel: string;
  /** Bare period token ("5h", "wk", "mo") used when full short labels overflow the sidebar row. */
  compactLabel: string;
  /** The share shown, under the user's used/remaining preference. */
  percent: number;
  percentText: string;
  tone: UsageTone;
}

/** One account's summary windows, under its source's icon. */
export interface PinnedUsageSource {
  key: string;
  icon: string | null;
  /** The displayed values are retained from before a failed refresh. */
  hasError: boolean;
  windows: PinnedUsageWindow[];
  unavailableLabel?: string; // FORK(usage-labels)
}

/** How much of each window the one-line summary has room for. */
// FORK(usage-labels): "wrapped" moves groups to the next line while keeping their compact shorthands.
export type PinnedUsageLayout = "meters" | "labels" | "compact" | "wrapped" | "percents";

// A meter narrower than this is a sliver that reads as noise rather than a share.
export const MIN_METER_WIDTH = 16;
/** The space between a meter and its text. */
export const METER_GAP = 4;

const DURATION_TOKEN_PATTERN = /^\d+[smhd]$/i;

function normalizePeriodToken(token: string): string | null {
  const lower = token.toLowerCase();
  if (lower === "wk" || lower === "weekly") return "wk";
  if (lower === "mo" || lower === "monthly") return "mo";
  if (DURATION_TOKEN_PATTERN.test(token)) return lower;
  return null;
}

/**
 * Extracts a bare period token ("5h", "wk", "mo") from a window's short label so tight sidebar
 * rows can keep shorthands visible instead of dropping every label when one window is scoped.
 */
function compactShortLabel(shortLabel: string): string {
  const trimmed = shortLabel.trim();
  if (trimmed === "") return "";
  const exact = normalizePeriodToken(trimmed);
  if (exact !== null) return exact;
  const parts = trimmed.split(/\s+/);
  if (parts.length > 1) {
    const first = normalizePeriodToken(parts[0]!);
    if (first !== null) return first;
    const last = normalizePeriodToken(parts[parts.length - 1]!);
    if (last !== null) return last;
  }
  return "";
}

/**
 * The richest layout that fits on one line: every window's meter, else its short label, else its
 * bare period shorthand, else its percent alone. Meters are all or none; a line never mixes them.
 * Until the widths are known it shows labels, which never flashes meters that turn out not to fit.
 */
export function choosePinnedUsageLayout(input: {
  available: number | null;
  labelsWidth: number | null;
  compactWidth: number | null;
  percentsWidth: number | null;
  windowCount: number;
}): PinnedUsageLayout {
  const { available, labelsWidth, compactWidth, percentsWidth, windowCount } = input;
  if (
    available === null ||
    labelsWidth === null ||
    compactWidth === null ||
    percentsWidth === null
  ) {
    return "labels";
  }
  if (labelsWidth + windowCount * (MIN_METER_WIDTH + METER_GAP) <= available) return "meters";
  if (labelsWidth <= available) return "labels";
  if (compactWidth <= available && compactWidth > percentsWidth) return "compact";
  // FORK(usage-labels): a percent without its window reads as noise; wrap rather than drop them.
  if (compactWidth > percentsWidth || percentsWidth > available) return "wrapped";
  return percentsWidth < labelsWidth ? "percents" : "labels";
}

// FORK(usage-labels): fixed provider order in the footer, with card order within each provider.
const SIDEBAR_SOURCE_ORDER = new Map([
  ["claude", 0],
  ["codex", 1],
  ["antigravity", 2],
]);

function sidebarSourceRank(sourceId: string): number {
  return SIDEBAR_SOURCE_ORDER.get(sourceId) ?? SIDEBAR_SOURCE_ORDER.size;
}

function describe(entry: UsageReportEntry, windowLabel: string): string {
  return `${formatUsageAccountName(entry)} ${windowLabel}`;
}

/**
 * The sidebar Usage item's summary: one group per account, each with its windows in report order.
 */
export function resolvePinnedUsage(
  reports: readonly UsageReportEntry[],
  preferences: UsagePreferences,
  t: TFunction = i18n.t,
): PinnedUsageSource[] {
  const pins = effectiveUsagePins(preferences, reports);
  const ordered = usageReportsOn(reports, preferences).sort(
    (a, b) => sidebarSourceRank(a.sourceId) - sidebarSourceRank(b.sourceId),
  );
  return ordered.flatMap((entry): PinnedUsageSource[] => {
    const source = {
      key: entry.id,
      icon: entry.icon ?? null,
      hasError: entry.report.status === "error",
    };
    const snapshot = resolveUsageSnapshot(entry);
    if (!snapshot) {
      // FORK(usage-labels): keep the primary sources identifiable during a quota outage.
      if (
        entry.report.status !== "unavailable" ||
        !SIDEBAR_SOURCE_ORDER.has(entry.sourceId) ||
        (preferences.pins !== null && !pins.some((pin) => pin.sourceId === entry.sourceId))
      ) {
        return [];
      }
      return [
        {
          ...source,
          windows: [],
          unavailableLabel: describe(entry, usageCopy.problem(entry.report.problem, undefined, t)),
        },
      ];
    }
    const windows = snapshot.report.windows
      .filter(
        (window) =>
          displayPercent(window, preferences.displayAs) !== null &&
          pins.some((pin) => pin.sourceId === entry.sourceId && pin.windowId === window.id),
      )
      .map((window) => {
        const percent = displayPercent(window, preferences.displayAs) ?? 0;
        const percentText = formatPct(percent);
        const shortLabel =
          window.shortLabel ?? formatProviderUsageLabel(window.id, window.label, t);
        return {
          key: `${entry.id}/${window.id}`,
          label: `${describe(entry, formatProviderUsageLabel(window.id, window.label, t))} ${formatDisplayPct(percent, preferences.displayAs, undefined, t)}`,
          shortLabel,
          compactLabel: compactShortLabel(shortLabel),
          percent,
          percentText,
          tone: windowTone(window),
        };
      });
    return windows.length === 0 ? [] : [{ ...source, windows }];
  });
}
