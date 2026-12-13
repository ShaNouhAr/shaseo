import { beforeEach, describe, expect, it } from "vitest";
import BaseStorage from "@react-native-async-storage/async-storage";
import ShaseoStorage, { fromShaseoStorageKey, toShaseoStorageKey } from "./async-storage";

beforeEach(async () => {
  await BaseStorage.clear();
});

describe("Shaseo storage keys", () => {
  it("reads existing host pairings and drafts from Shaseo keys", async () => {
    await BaseStorage.multiSet([
      ["@shaseo:daemon-registry", "saved-hosts"],
      ["shaseo-drafts", "unsent-text"],
    ]);
    expect(await ShaseoStorage.getItem("@paseo:daemon-registry")).toBe("saved-hosts");
    expect(await ShaseoStorage.multiGet(["@paseo:daemon-registry", "paseo-drafts"])).toEqual([
      ["@paseo:daemon-registry", "saved-hosts"],
      ["paseo-drafts", "unsent-text"],
    ]);
    expect(await ShaseoStorage.getAllKeys()).toEqual(["@paseo:daemon-registry", "paseo-drafts"]);
  });

  // COMPAT(legacyStorageKeys)
  it("moves state saved under the pre-rename keys the first time it is used", async () => {
    await BaseStorage.multiSet([
      ["@otto:daemon-registry", "saved-hosts"],
      ["otto-drafts", "unsent-text"],
      ["@otto:app-settings", '{"sidebar":["plugin:otto-artifacts:artifacts","plugin:x:otto-y"]}'],
      ["@otto/provider-snapshot/v2", "stale"],
    ]);
    expect(await ShaseoStorage.getAllKeys()).toEqual([
      "@paseo:daemon-registry",
      "paseo-drafts",
      "@paseo:app-settings",
      "@paseo/provider-snapshot/v2",
    ]);
    expect(await ShaseoStorage.getItem("@paseo:daemon-registry")).toBe("saved-hosts");
    expect(await ShaseoStorage.multiGet(["paseo-drafts", "@paseo:app-settings"])).toEqual([
      ["paseo-drafts", "unsent-text"],
      [
        "@paseo:app-settings",
        '{"sidebar":["plugin:shaseo-artifacts:artifacts","plugin:x:otto-y"]}',
      ],
    ]);
    await ShaseoStorage.setItem("@paseo/provider-snapshot/v2", "fresh");
    expect(await BaseStorage.getAllKeys()).toEqual(
      expect.arrayContaining([
        "@shaseo:daemon-registry",
        "shaseo-drafts",
        "@shaseo:app-settings",
        "@shaseo/provider-snapshot/v2",
      ]),
    );
    expect((await BaseStorage.getAllKeys()).filter((key) => /^@?otto[:/-]/.test(key))).toEqual([]);
    expect(await BaseStorage.getItem("@shaseo/provider-snapshot/v2")).toBe("fresh");
  });

  it("writes and removes through Shaseo keys without creating parallel Paseo state", async () => {
    await ShaseoStorage.setItem("paseo-drafts", "new-text");
    await ShaseoStorage.multiSet([["@paseo/provider-snapshot/v2", "snapshot"]]);
    expect(await BaseStorage.getItem("shaseo-drafts")).toBe("new-text");
    expect(await BaseStorage.getItem("@shaseo/provider-snapshot/v2")).toBe("snapshot");
    expect(await BaseStorage.getItem("paseo-drafts")).toBeNull();
    await ShaseoStorage.removeItem("paseo-drafts");
    await ShaseoStorage.multiRemove(["@paseo/provider-snapshot/v2"]);
    expect(await ShaseoStorage.getAllKeys()).toEqual([]);
  });

  it("stores Paseo-named keys under the names Shaseo 0.9 used", () => {
    expect(toShaseoStorageKey("@paseo:daemon-registry")).toBe("@shaseo:daemon-registry");
    expect(toShaseoStorageKey("@paseo/provider-snapshot/v2")).toBe("@shaseo/provider-snapshot/v2");
    expect(toShaseoStorageKey("paseo-drafts")).toBe("shaseo-drafts");
  });

  it("leaves keys without a Paseo name unchanged", () => {
    expect(toShaseoStorageKey("panel-state")).toBe("panel-state");
    expect(toShaseoStorageKey("@paseoish:other")).toBe("@paseoish:other");
  });

  it("maps stored Shaseo keys back to the names Paseo code asks for", () => {
    for (const key of ["@paseo:settings", "@paseo/provider-snapshot-index/v1", "paseo-drafts"]) {
      expect(fromShaseoStorageKey(toShaseoStorageKey(key))).toBe(key);
    }
  });
});
