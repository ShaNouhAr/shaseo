import { describe, expect, it } from "vitest";
import { buildsManifest, desktopPlatform, newerBuild, parseBuildIdentity } from "./builds";

const own = { commit: "1c479a891", committedAt: "2026-12-07T22:11:35+01:00" };

describe("newerBuild", () => {
  it("offers a published build committed after this one", () => {
    const published = {
      commit: "9f00aa112",
      committedAt: "2026-12-08T10:00:00+01:00",
      url: "https://github.com/ShaNouhAr/shaseo/releases/download/v0.18.2/x.apk",
    };
    expect(newerBuild(own, published)).toEqual(published);
  });

  it("stays quiet for the same commit, an older build, or no entry", () => {
    expect(newerBuild(own, { commit: "1c479a8", committedAt: "2026-12-09T00:00:00Z" })).toBe(null);
    expect(newerBuild(own, { commit: "4610a5660", committedAt: "2026-12-06T19:00:00Z" })).toBe(
      null,
    );
    expect(newerBuild(own, undefined)).toBe(null);
  });
});

describe("build data", () => {
  it("reads the build identity written into the app config", () => {
    expect(parseBuildIdentity(own)).toEqual(own);
    expect(parseBuildIdentity(null)).toBe(null);
    expect(parseBuildIdentity({ commit: "abc", committedAt: "nope" })).toBe(null);
  });

  it("parses a manifest that lists only some platforms", () => {
    const manifest = buildsManifest.parse({ builds: { web: own } });
    expect(manifest.builds.web).toEqual(own);
    expect(manifest.builds.android).toBeUndefined();
  });

  it("tells desktop systems apart from the user agent", () => {
    expect(desktopPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/39")).toBe(
      "windows",
    );
    expect(desktopPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("macos");
    expect(desktopPlatform("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
  });
});
