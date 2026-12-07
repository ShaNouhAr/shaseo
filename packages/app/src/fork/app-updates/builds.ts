// FORK(app-updates): which published Shaseo build each platform should run, and whether this one
// is older. Builds of one release share a version number (the release is republished with new
// files), so the app compares commits: its own (`extra.shaseoBuild`, written at build time by
// fork/release/build-info.cjs) and the platform's entry in fork/release/builds.json on main.
import { z } from "zod";

export const BUILDS_URL =
  "https://raw.githubusercontent.com/ShaNouhAr/shaseo/main/fork/release/builds.json";

export type BuildPlatform = "android" | "ios" | "windows" | "macos" | "linux" | "web";

const build = z.object({
  commit: z.string().min(7),
  committedAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
});
export type BuildIdentity = z.infer<typeof build>;

const publishedBuild = build.extend({ url: z.url().optional() });
export type PublishedBuild = z.infer<typeof publishedBuild>;

export const buildsManifest = z.object({
  builds: z.partialRecord(
    z.enum(["android", "ios", "windows", "macos", "linux", "web"]),
    publishedBuild,
  ),
});

export function parseBuildIdentity(value: unknown): BuildIdentity | null {
  const parsed = build.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The published build to offer, or null when this one is the same or newer. */
export function newerBuild(
  own: BuildIdentity,
  published: PublishedBuild | null | undefined,
): PublishedBuild | null {
  if (!published) return null;
  if (published.commit.startsWith(own.commit) || own.commit.startsWith(published.commit))
    return null;
  return Date.parse(published.committedAt) > Date.parse(own.committedAt) ? published : null;
}

export function desktopPlatform(userAgent: string): BuildPlatform {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "macos";
  return "linux";
}

export async function fetchPublishedBuild(
  platform: BuildPlatform,
  fetchImpl: typeof fetch = fetch,
): Promise<PublishedBuild | null> {
  // The query string keeps a stale browser cache from answering; GitHub caches 5 minutes anyway.
  const response = await fetchImpl(`${BUILDS_URL}?t=${Math.floor(Date.now() / 300_000)}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return buildsManifest.parse(await response.json()).builds[platform] ?? null;
}
