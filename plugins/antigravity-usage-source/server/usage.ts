// FORK(antigravity-usage): Antigravity (agy) quota for the Usage panel.
//
// Source: the Google session of Antigravity CLI (`agy acp --login`), stored in
// ~/.gemini/antigravity-cli/antigravity-oauth-token. The file is never written: agy owns it.
// When the access token has expired it is refreshed in memory only, which needs agy's OAuth
// desktop client (public, embedded in the agy binary). Its id and secret are read from
// AGY_OAUTH_CLIENT_ID / AGY_OAUTH_CLIENT_SECRET so they never live in this repository.
//
// Calls observed on agy 1.5.17 (2026-11-25):
//   POST {endpoint}/v1internal:loadCodeAssist            {"metadata":{"ideType":"ANTIGRAVITY"}} -> plan name
//   POST {endpoint}/v1internal:retrieveUserQuotaSummary  {"project":"aicode-consumers"}          -> groups / buckets
import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  unavailable,
  windowFromUsedPct,
  type UsageAccount,
  type UsageReport,
  type UsageWindow,
} from "@getpaseo/plugin/server/usage";
import type { UsageInput } from "../shared/input.js";

const DEFAULT_ENDPOINT = "https://daily-cloudcode-pa.googleapis.com";
const QUOTA_PROJECT = "aicode-consumers";
const USER_AGENT =
  "antigravity/cli/1.5.17 (aidev_client; os_type=linux; arch=amd64; auth_method=consumer)";
const EXPIRY_MARGIN_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

const WINDOW_LABELS: Record<string, { label: string; shortLabel: string }> = {
  "5h": { label: "Session", shortLabel: "5h" },
  daily: { label: "Daily", shortLabel: "day" },
  weekly: { label: "Weekly", shortLabel: "wk" },
};

const TokenFileSchema = z.object({
  token: z
    .object({
      access_token: z.string().optional(),
      refresh_token: z.string().optional(),
      expiry: z.string().optional(),
    })
    .passthrough()
    .optional(),
  access_token: z.string().optional(),
  refresh_token: z.string().optional(),
  expiry: z.string().optional(),
});

const BucketSchema = z
  .object({
    bucketId: z.string().optional(),
    displayName: z.string().optional(),
    window: z.string().optional(),
    remainingFraction: z.union([z.number(), z.string()]).optional(),
    resetTime: z.string().nullable().optional(),
    disabled: z.boolean().optional(),
  })
  .passthrough();

const QuotaSummarySchema = z
  .object({
    groups: z
      .array(
        z
          .object({
            displayName: z.string().optional(),
            buckets: z.array(BucketSchema).optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

const LoadCodeAssistSchema = z
  .object({
    paidTier: z.object({ name: z.string().optional() }).passthrough().optional(),
    currentTier: z.object({ name: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

interface Session {
  accessToken: string | null;
  refreshToken: string | null;
  expiresAtMs: number;
}

/** Access tokens refreshed in memory, keyed by refresh token. Never written to disk. */
const refreshedTokens = new Map<string, { accessToken: string; expiresAtMs: number }>();

export function defaultTokenPath(): string {
  return (
    process.env["AGY_OAUTH_TOKEN_FILE"] ||
    join(homedir(), ".gemini", "antigravity-cli", "antigravity-oauth-token")
  );
}

function endpoint(): string {
  return process.env["AGY_CLOUD_CODE_ENDPOINT"] || DEFAULT_ENDPOINT;
}

async function readSession(path: string): Promise<Session | null> {
  let raw: unknown;
  try {
    raw = JSON.parse(await fs.readFile(path, "utf8"));
  } catch {
    return null;
  }
  const parsed = TokenFileSchema.safeParse(raw);
  if (!parsed.success) return null;
  const token = parsed.data.token ?? parsed.data;
  if (!token.access_token && !token.refresh_token) return null;
  const expiresAtMs = token.expiry ? Date.parse(token.expiry) : 0;
  return {
    accessToken: token.access_token ?? null,
    refreshToken: token.refresh_token ?? null,
    expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : 0,
  };
}

async function accessToken(
  session: Session,
  fetchApi: typeof fetch,
  now: number,
): Promise<string | null> {
  if (session.accessToken && session.expiresAtMs - EXPIRY_MARGIN_MS > now) {
    return session.accessToken;
  }
  if (!session.refreshToken) return null;
  const cached = refreshedTokens.get(session.refreshToken);
  if (cached && cached.expiresAtMs - EXPIRY_MARGIN_MS > now) return cached.accessToken;

  const clientId = process.env["AGY_OAUTH_CLIENT_ID"];
  const clientSecret = process.env["AGY_OAUTH_CLIENT_SECRET"];
  if (!clientId || !clientSecret) return null;

  const res = await fetchApi("https://oauth2.googleapis.com/token", {
    method: "POST",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });
  if (!res.ok) return null;
  const body = z
    .object({
      access_token: z.string().optional(),
      expires_in: z.coerce.number().optional(),
    })
    .passthrough()
    .parse(await res.json());
  if (!body.access_token) return null;
  refreshedTokens.set(session.refreshToken, {
    accessToken: body.access_token,
    expiresAtMs: now + (body.expires_in || 3600) * 1000,
  });
  return body.access_token;
}

function callApi(fetchApi: typeof fetch, token: string, method: string, payload: unknown) {
  return fetchApi(`${endpoint()}/v1internal:${method}`, {
    method: "POST",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify(payload),
  });
}

async function planLabel(fetchApi: typeof fetch, token: string): Promise<string | undefined> {
  try {
    const res = await callApi(fetchApi, token, "loadCodeAssist", {
      metadata: { ideType: "ANTIGRAVITY" },
    });
    if (!res.ok) return undefined;
    const body = LoadCodeAssistSchema.parse(await res.json());
    const name = body.paidTier?.name ?? body.currentTier?.name;
    return name ? name.replace(/^Antigravity\s+/i, "") : undefined;
  } catch {
    return undefined;
  }
}

function groupShortName(displayName: string | undefined): string {
  const name = (displayName ?? "").trim();
  if (/^gemini/i.test(name)) return "Gemini";
  if (/claude|gpt/i.test(name)) return "Claude/GPT";
  return name.replace(/\s+models?$/i, "") || "Models";
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** One decimal: the quota API reports fractions such as 0.01304. */
function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function toneFromUsedPct(usedPct: number | null): UsageWindow["tone"] {
  if (usedPct === null) return "default";
  if (usedPct >= 90) return "danger";
  if (usedPct >= 70) return "warning";
  return "ok";
}

/** One usage window per enabled bucket, Session (5h) first within each model group. */
export function antigravityWindowsFromSummary(payload: unknown): UsageWindow[] {
  const summary = QuotaSummarySchema.safeParse(payload);
  if (!summary.success) return [];
  const windows: UsageWindow[] = [];
  for (const group of summary.data.groups ?? []) {
    const short = groupShortName(group.displayName);
    const buckets = [...(group.buckets ?? [])].sort(
      (a, b) => (a.window === "5h" ? -1 : 0) - (b.window === "5h" ? -1 : 0),
    );
    for (const bucket of buckets) {
      if (bucket.disabled) continue;
      const fraction = Number(bucket.remainingFraction);
      const usedPct = Number.isFinite(fraction)
        ? roundPct(Math.max(0, Math.min(100, (1 - fraction) * 100)))
        : null;
      const key = (bucket.window ?? "").toLowerCase();
      const named = WINDOW_LABELS[key];
      const label =
        named?.label ??
        (bucket.displayName || bucket.bucketId || "Limit").replace(/\s+Limit Remaining$/i, "");
      const window = windowFromUsedPct({
        id: `${slug(short)}_${slug(bucket.bucketId || bucket.window || String(windows.length))}`,
        label: `${label} · ${short}`,
        shortLabel: named?.shortLabel,
        summary: key === "5h" && short === "Gemini",
        utilizationPct: usedPct,
        resetsAt: bucket.resetTime ?? null,
        tone: toneFromUsedPct(usedPct),
      });
      // 100 - 98.7 is 1.2999999999999972 in floating point: keep one decimal on both sides.
      if (window.remainingPct != null) window.remainingPct = roundPct(window.remainingPct);
      windows.push(window);
    }
  }
  return windows;
}

export async function fetchUsage(
  input: UsageInput,
  fetchApi: typeof fetch = fetch,
  now: number = Date.now(),
): Promise<UsageReport> {
  const session = await readSession(input.locator);
  if (!session) throw new Error("Antigravity login store no longer exists");
  const token = await accessToken(session, fetchApi, now);
  if (!token) {
    return unavailable({
      kind: "expired",
      expiresAt: new Date(session.expiresAtMs || now).toISOString(),
      refreshedBy: "agy acp --login",
    });
  }
  const [summaryRes, plan] = await Promise.all([
    callApi(fetchApi, token, "retrieveUserQuotaSummary", {
      project: QUOTA_PROJECT,
    }),
    planLabel(fetchApi, token),
  ]);
  if (summaryRes.status === 401 || summaryRes.status === 403) {
    return unavailable({ kind: "rejected", status: summaryRes.status });
  }
  if (!summaryRes.ok) throw new Error(`Antigravity quota API returned ${summaryRes.status}`);
  const windows = antigravityWindowsFromSummary(await summaryRes.json());
  if (windows.length === 0) return unavailable({ kind: "no_quota", detail: "No quota reported" });
  return {
    status: "available",
    planLabel: plan,
    windows,
    balances: [],
    details: [],
  };
}

export async function discover(): Promise<UsageAccount[]> {
  const locator = defaultTokenPath();
  if (!(await readSession(locator))) return [];
  return [{ key: "default", input: { store: "file", locator } }];
}
