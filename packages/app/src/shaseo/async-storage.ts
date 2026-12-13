// The app keeps its state (paired hosts, settings, drafts, preferences) under Shaseo-named
// storage keys: `@shaseo:...`, `@shaseo/...`, `shaseo-drafts`. Paseo code uses the same keys with
// Paseo names. Metro resolves `@react-native-async-storage/async-storage` to this module (see
// metro.config.cjs), which stores every Paseo-named key under its Shaseo name, so Paseo call
// sites stay untouched.

import RawAsyncStorage, {
  useAsyncStorage as baseUseAsyncStorage,
  type AsyncStorageStatic,
} from "@react-native-async-storage/async-storage";
import { createLegacyStorageKeyMigration } from "./legacy-storage-keys";
import { createShaseoStorageContinuity } from "./storage-continuity";

const BaseAsyncStorage = createLegacyStorageKeyMigration(
  createShaseoStorageContinuity(RawAsyncStorage),
);

export type { AsyncStorageStatic };

export function toShaseoStorageKey(key: string): string {
  return key.replace(/^@paseo(?=[:/])/, "@shaseo").replace(/^paseo(?=[:-])/, "shaseo");
}

export function fromShaseoStorageKey(key: string): string {
  return key.replace(/^@shaseo(?=[:/])/, "@paseo").replace(/^shaseo(?=[:-])/, "paseo");
}

type KeyValuePair = [string, string | null];

function toShaseoPairs(pairs: readonly (readonly [string, string])[]): [string, string][] {
  return pairs.map(([key, value]) => [toShaseoStorageKey(key), value]);
}

function fromShaseoPairs(pairs: readonly KeyValuePair[]): KeyValuePair[] {
  return pairs.map(([key, value]) => [fromShaseoStorageKey(key), value]);
}

const ShaseoAsyncStorage: AsyncStorageStatic = {
  getItem: (key, callback) => BaseAsyncStorage.getItem(toShaseoStorageKey(key), callback),
  setItem: (key, value, callback) =>
    BaseAsyncStorage.setItem(toShaseoStorageKey(key), value, callback),
  removeItem: (key, callback) => BaseAsyncStorage.removeItem(toShaseoStorageKey(key), callback),
  mergeItem: (key, value, callback) =>
    BaseAsyncStorage.mergeItem(toShaseoStorageKey(key), value, callback),
  clear: (callback) => BaseAsyncStorage.clear(callback),
  getAllKeys: async (callback) => {
    const keys = (await BaseAsyncStorage.getAllKeys()).map(fromShaseoStorageKey);
    callback?.(null, keys);
    return keys;
  },
  flushGetRequests: () => BaseAsyncStorage.flushGetRequests(),
  multiGet: async (keys, callback) => {
    const pairs = fromShaseoPairs(await BaseAsyncStorage.multiGet(keys.map(toShaseoStorageKey)));
    callback?.(null, pairs);
    return pairs;
  },
  multiSet: (pairs, callback) => BaseAsyncStorage.multiSet(toShaseoPairs(pairs), callback),
  multiRemove: (keys, callback) =>
    BaseAsyncStorage.multiRemove(keys.map(toShaseoStorageKey), callback),
  multiMerge: (pairs, callback) => BaseAsyncStorage.multiMerge(toShaseoPairs(pairs), callback),
};

export function useAsyncStorage(key: string): ReturnType<typeof baseUseAsyncStorage> {
  return baseUseAsyncStorage(toShaseoStorageKey(key));
}

export default ShaseoAsyncStorage;
