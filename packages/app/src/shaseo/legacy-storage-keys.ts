// COMPAT(legacyStorageKeys): added 2026-12-13, remove after 2027-06-13 once every app has
// opened once since the rename. Until then the app finds its state (paired hosts, settings,
// drafts, preferences) under the `@otto:`, `@otto/`, `otto-` and `otto:` keys the intermediate
// base used. A key moves the first time it is read, written or listed, so no startup step races
// the stores that hydrate on import. Built-in plugin ids inside a moved value follow.
import type { AsyncStorageStatic } from "@react-native-async-storage/async-storage";

const LEGACY_PREFIX = /^(@?)otto(?=[:/-])/;
const CURRENT_PREFIX = /^(@?)shaseo(?=[:/-])/;
const LEGACY_PLUGIN_ID =
  /\botto-(architectural-views|artifacts|brain|browser|editor|integrations|kanban|openai-compatible-provider|project-knowledge|schedules|speech|suggested-tasks|terminal|visualizer|widgets|workflows)\b/g;

export function legacyStorageKey(key: string): string | null {
  return CURRENT_PREFIX.test(key) ? key.replace(CURRENT_PREFIX, "$1otto") : null;
}

export function currentStorageKey(key: string): string {
  return key.replace(LEGACY_PREFIX, "$1shaseo");
}

export function renameLegacyPluginIds(value: string): string {
  return value.replace(LEGACY_PLUGIN_ID, "shaseo-$1");
}

export function createLegacyStorageKeyMigration(backing: AsyncStorageStatic): AsyncStorageStatic {
  async function read(key: string): Promise<string | null> {
    const value = await backing.getItem(key);
    if (value !== null) return value;
    const legacy = legacyStorageKey(key);
    if (legacy === null) return null;
    const legacyValue = await backing.getItem(legacy);
    if (legacyValue === null) return null;
    const moved = renameLegacyPluginIds(legacyValue);
    await backing.setItem(key, moved);
    await backing.removeItem(legacy);
    return moved;
  }
  async function dropLegacy(key: string): Promise<void> {
    const legacy = legacyStorageKey(key);
    if (legacy !== null) await backing.removeItem(legacy);
  }
  return {
    ...backing,
    async getItem(key, callback) {
      const value = await read(key);
      callback?.(null, value);
      return value;
    },
    async setItem(key, value, callback) {
      await backing.setItem(key, value);
      await dropLegacy(key);
      callback?.(null);
    },
    async removeItem(key, callback) {
      await backing.removeItem(key);
      await dropLegacy(key);
      callback?.(null);
    },
    async mergeItem(key, value, callback) {
      await read(key);
      await backing.mergeItem(key, value);
      callback?.(null);
    },
    async getAllKeys(callback) {
      const keys = [...new Set((await backing.getAllKeys()).map(currentStorageKey))];
      callback?.(null, keys);
      return keys;
    },
    async multiGet(keys, callback) {
      const pairs = await Promise.all(
        keys.map(async (key): Promise<[string, string | null]> => [key, await read(key)]),
      );
      callback?.(null, pairs);
      return pairs;
    },
    async multiSet(pairs, callback) {
      await backing.multiSet(pairs);
      await Promise.all(pairs.map(([key]) => dropLegacy(key)));
      callback?.(null);
    },
    async multiRemove(keys, callback) {
      await backing.multiRemove(keys);
      await Promise.all(keys.map(dropLegacy));
      callback?.(null);
    },
    async multiMerge(pairs, callback) {
      await Promise.all(pairs.map(([key]) => read(key)));
      await backing.multiMerge(pairs);
      callback?.(null);
    },
  };
}
