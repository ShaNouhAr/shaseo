// FORK(antigravity-usage): tests for the fork-owned Antigravity usage source.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { antigravityWindowsFromSummary, fetchUsage } from "./usage.js";

const SUMMARY = {
  groups: [
    {
      displayName: "Gemini models",
      buckets: [
        {
          bucketId: "gemini-weekly",
          window: "weekly",
          remainingFraction: 0.75,
        },
        {
          bucketId: "gemini-5h",
          window: "5h",
          remainingFraction: 0.05,
          resetTime: "2026-11-29T20:00:00Z",
        },
      ],
    },
    {
      displayName: "Claude and GPT models",
      buckets: [
        { bucketId: "other-5h", window: "5h", remainingFraction: "1" },
        {
          bucketId: "off",
          window: "daily",
          remainingFraction: 0,
          disabled: true,
        },
      ],
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("antigravityWindowsFromSummary", () => {
  it("lists enabled buckets, session first, with tones", () => {
    const windows = antigravityWindowsFromSummary(SUMMARY);
    expect(windows.map((w) => w.label)).toEqual([
      "Session · Gemini",
      "Weekly · Gemini",
      "Session · Claude/GPT",
    ]);
    expect(windows[0]).toMatchObject({
      usedPct: 95,
      tone: "danger",
      summary: true,
      shortLabel: "5h",
    });
    expect(windows[1]).toMatchObject({
      usedPct: 25,
      remainingPct: 75,
      tone: "ok",
    });
    expect(windows[2]).toMatchObject({ usedPct: 0 });
  });

  it("rounds percentages to one decimal", () => {
    const [window] = antigravityWindowsFromSummary({
      groups: [
        {
          displayName: "Gemini",
          buckets: [
            {
              bucketId: "gemini-weekly",
              window: "weekly",
              remainingFraction: 0.01304,
            },
          ],
        },
      ],
    });
    expect(window).toMatchObject({ usedPct: 98.7, remainingPct: 1.3 });
  });

  it("ignores malformed payloads", () => {
    expect(antigravityWindowsFromSummary(null)).toEqual([]);
    expect(antigravityWindowsFromSummary({ groups: "nope" })).toEqual([]);
  });
});

describe("fetchUsage", () => {
  let dir: string;
  let tokenPath: string;
  const env = { ...process.env };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "agy-usage-"));
    tokenPath = join(dir, "antigravity-oauth-token");
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    process.env = { ...env };
  });

  it("uses a still-valid access token without refreshing", async () => {
    writeFileSync(
      tokenPath,
      JSON.stringify({
        token: { access_token: "live", expiry: "2099-01-01T00:00:00Z" },
      }),
    );
    const fetchApi = vi.fn(async (url: RequestInfo | URL) => {
      const u = url.toString();
      if (u.endsWith(":retrieveUserQuotaSummary")) return json(SUMMARY);
      if (u.endsWith(":loadCodeAssist"))
        return json({ currentTier: { name: "Antigravity Starter Quota" } });
      throw new Error(`unexpected ${u}`);
    }) as unknown as typeof fetch;
    const report = await fetchUsage({ store: "file", locator: tokenPath }, fetchApi);
    expect(report.status).toBe("available");
    if (report.status === "available") {
      expect(report.planLabel).toBe("Starter Quota");
      expect(report.windows).toHaveLength(3);
    }
  });

  it("reports an expired login when no OAuth client is configured", async () => {
    delete process.env["AGY_OAUTH_CLIENT_ID"];
    delete process.env["AGY_OAUTH_CLIENT_SECRET"];
    writeFileSync(
      tokenPath,
      JSON.stringify({
        token: { refresh_token: "r", expiry: "2000-01-01T00:00:00Z" },
      }),
    );
    const fetchApi = vi.fn() as unknown as typeof fetch;
    const report = await fetchUsage({ store: "file", locator: tokenPath }, fetchApi);
    expect(report).toMatchObject({
      status: "unavailable",
      problem: { kind: "expired" },
    });
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it("refreshes in memory with the configured client", async () => {
    process.env["AGY_OAUTH_CLIENT_ID"] = "id";
    process.env["AGY_OAUTH_CLIENT_SECRET"] = "secret";
    writeFileSync(
      tokenPath,
      JSON.stringify({
        token: { refresh_token: "r2", expiry: "2000-01-01T00:00:00Z" },
      }),
    );
    const fetchApi = vi.fn(async (url: RequestInfo | URL) => {
      const u = url.toString();
      if (u === "https://oauth2.googleapis.com/token")
        return json({ access_token: "fresh", expires_in: 3600 });
      if (u.endsWith(":retrieveUserQuotaSummary")) return json(SUMMARY);
      if (u.endsWith(":loadCodeAssist")) return json({}, 500);
      throw new Error(`unexpected ${u}`);
    }) as unknown as typeof fetch;
    const report = await fetchUsage({ store: "file", locator: tokenPath }, fetchApi);
    expect(report.status).toBe("available");
  });
});
