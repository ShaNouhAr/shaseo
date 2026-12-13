import { createCipheriv, createDecipheriv, randomBytes, randomUUID, createHash } from "node:crypto";
import { mkdir, readFile, link, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CredentialVaultUnavailableError,
  type CredentialVault,
  type CredentialVaultKey,
} from "../../shaseo/integrations/credential-vault.js";

function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
async function protect<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch {
    throw new CredentialVaultUnavailableError();
  }
}

export async function encryptedVault(directory: string, keyFile: string): Promise<CredentialVault> {
  const key = await protect(async () => {
    const bytes = await readFile(keyFile);
    if (bytes.length !== 32) throw new CredentialVaultUnavailableError();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    return bytes;
  });
  function identity(k: CredentialVaultKey) {
    const aad = Buffer.from(
      JSON.stringify(["shaseo-v1", k.hostId, k.integrationId, k.connectionId]),
    );
    return { aad, path: join(directory, createHash("sha256").update(aad).digest("hex")) };
  }
  return {
    get: (k) =>
      protect(async () => {
        const { aad, path } = identity(k);
        let bytes: Buffer;
        try {
          bytes = await readFile(path);
        } catch (error) {
          if (missing(error)) return null;
          throw error;
        }
        const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12), {
          authTagLength: 16,
        });
        cipher.setAAD(aad);
        cipher.setAuthTag(bytes.subarray(12, 28));
        return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString();
      }),
    put: (k, value) =>
      protect(async () => {
        const { aad, path } = identity(k);
        const nonce = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, nonce);
        cipher.setAAD(aad);
        const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
        const tmp = join(directory, randomUUID());
        try {
          await writeFile(tmp, Buffer.concat([nonce, cipher.getAuthTag(), data]), {
            mode: 0o600,
            flag: "wx",
            flush: true,
          });
          // Publish atomically without replacing a concurrent writer's immutable credential.
          await link(tmp, path);
        } finally {
          await unlink(tmp).catch((error) => {
            if (!missing(error)) throw error;
          });
        }
      }),
    delete: (k) =>
      protect(async () => {
        try {
          await unlink(identity(k).path);
          return true;
        } catch (error) {
          if (missing(error)) return false;
          throw error;
        }
      }),
  };
}
