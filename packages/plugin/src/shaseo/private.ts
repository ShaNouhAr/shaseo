import nacl from "tweetnacl";
import { z } from "zod";
import { defineRpc } from "../rpc.js";
const bytes = z.array(z.number().int().min(0).max(255));
export const envelope = z
  .object({
    recipient: bytes.length(32),
    sender: bytes.length(32),
    nonce: bytes.length(24),
    ciphertext: bytes.max(65536),
  })
  .strict();
export const connectorChallenge = defineRpc({
  name: "shaseo.connectors.challenge",
  input: z.object({ hostId: z.string() }),
  output: z.object({ ok: z.literal(true), value: bytes.length(32) }),
});
export function seal(recipient: number[], data: unknown) {
  const sender = nacl.box.keyPair(),
    nonce = nacl.randomBytes(24);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  try {
    return {
      recipient,
      sender: Array.from(sender.publicKey),
      nonce: Array.from(nonce),
      ciphertext: Array.from(
        nacl.box(plaintext, nonce, Uint8Array.from(recipient), sender.secretKey),
      ),
    };
  } finally {
    plaintext.fill(0);
    sender.secretKey.fill(0);
  }
}
export class ConnectorChallenges {
  private keys = new Map<string, { key: Uint8Array; expires: number }>();
  issue() {
    const pair = nacl.box.keyPair();
    if (this.keys.size >= 64) this.keys.delete(this.keys.keys().next().value!);
    this.keys.set(pair.publicKey.join(), { key: pair.secretKey, expires: Date.now() + 60000 });
    return Array.from(pair.publicKey);
  }
  open(value: z.infer<typeof envelope>): unknown {
    const id = value.recipient.join();
    const challenge = this.keys.get(id);
    this.keys.delete(id);
    if (!challenge || Date.now() > challenge.expires) throw new Error();
    const data = nacl.box.open(
      Uint8Array.from(value.ciphertext),
      Uint8Array.from(value.nonce),
      Uint8Array.from(value.sender),
      challenge.key,
    );
    challenge.key.fill(0);
    if (!data) throw new Error();
    try {
      return JSON.parse(new TextDecoder().decode(data));
    } finally {
      data.fill(0);
    }
  }
}
