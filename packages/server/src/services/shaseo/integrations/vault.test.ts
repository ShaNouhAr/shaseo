import { it, expect } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm, readdir, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encryptedVault } from "./vault.js";
it("persists immutable authenticated credentials bound to their identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "vault-"));
  try {
    const file = join(root, "key"),
      dir = join(root, "records");
    const open = () => encryptedVault(dir, file);
    await expect(open()).rejects.toThrow("unavailable");
    await writeFile(file, randomBytes(32));
    const vault = await open();
    const a = { hostId: "test", connectionId: "a", integrationId: "test" },
      b = { ...a, connectionId: "b" };
    const value = randomBytes(32).toString("hex");
    await vault.put(a, value);
    await expect(vault.put(a, value)).rejects.toThrow("unavailable");
    expect(await (await open()).get(a)).toBe(value);
    const first = (await readdir(dir))[0]!;
    expect((await readFile(join(dir, first))).includes(value)).toBe(false);
    await vault.put(b, value);
    await copyFile(join(dir, first), join(dir, (await readdir(dir)).find((x) => x !== first)!));
    await expect(vault.get(b)).rejects.toThrow("unavailable");
    await writeFile(file, randomBytes(32));
    await expect((await open()).get(a)).rejects.toThrow("unavailable");
    expect(await vault.delete(a)).toBe(true);
    expect(await vault.get(a)).toBeNull();
  } finally {
    await rm(root, { recursive: true });
  }
});
