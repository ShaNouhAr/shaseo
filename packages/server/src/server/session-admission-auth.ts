import { compare } from "bcryptjs";
import type { WSHelloMessage } from "@getpaseo/protocol/messages";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import { matchesLocalCredential } from "./local-credential.js";
import type { SessionAdmission } from "./websocket-server.js";

export type AdmissionFailure = "password_required" | "incorrect_password";

// FORK(chat-share): resolves a guest token to the one agent it may read.
type ResolveChatShare = (token: string) => { id: string; agentId: string } | null;

type AdmissionResolution = { admission: SessionAdmission } | { rejection: AdmissionFailure };

export async function resolveSessionAdmission(input: {
  credential: WSHelloMessage["auth"];
  passwordHash: string | undefined;
  localCredential: string | null;
  resolveChatShare?: ResolveChatShare; // FORK(chat-share)
}): Promise<AdmissionResolution> {
  const { credential, passwordHash, localCredential } = input;
  // FORK(chat-share): before the passwordless branch, so a share is never admitted as owner.
  if (credential?.kind === "share") {
    const share = input.resolveChatShare?.(credential.token);
    return share
      ? {
          admission: {
            principalId: `share:${share.id}`,
            permissions: [],
            chatShare: { id: share.id, agentId: share.agentId },
          },
        }
      : { rejection: "incorrect_password" };
  }
  if (!passwordHash) {
    return { admission: { principalId: "owner", permissions: OWNER_PERMISSIONS } };
  }
  if (!credential) {
    return { rejection: "password_required" };
  }
  if (credential.kind === "localCredential") {
    if (localCredential && matchesLocalCredential(localCredential, credential.token)) {
      return { admission: { principalId: "owner", permissions: OWNER_PERMISSIONS } };
    }
    return { rejection: "incorrect_password" };
  }
  return (await compare(credential.password, passwordHash))
    ? { admission: { principalId: "owner", permissions: OWNER_PERMISSIONS } }
    : { rejection: "incorrect_password" };
}
