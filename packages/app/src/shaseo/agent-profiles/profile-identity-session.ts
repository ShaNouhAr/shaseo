// Shaseo Profile identity (name, glyph, spinner colors, voice, effort) carried by Paseo's
// profile form session, so the modal sheet and the desktop drawer edit the same fields.
import { useCallback, useState } from "react";
import type { AgentProfile } from "@getpaseo/protocol/messages";
import { parseEffortLevel } from "@getpaseo/protocol/shaseo/profile-effort";
import { useHostFeature } from "@/runtime/host-features";
import { initialFields, type ProfileFields } from "./profile-fields";

export interface ShaseoProfileIdentity {
  extended: boolean;
  identity: ProfileFields;
  setIdentity: React.Dispatch<React.SetStateAction<ProfileFields>>;
}

export function useShaseoProfileIdentity(
  serverId: string,
  profile: AgentProfile | undefined,
): ShaseoProfileIdentity & { prepare: <T extends { thinkingOptionId?: string }>(value: T) => T } {
  const extended = useHostFeature(serverId, "shaseoAgentTeams");
  const [identity, setIdentity] = useState(() => initialFields(profile));
  const prepare = useCallback(
    <T extends { thinkingOptionId?: string }>(value: T): T => {
      if (!extended) return value;
      if (
        identity.spinner &&
        ![identity.spinner.glowA, identity.spinner.glowB].every((color) =>
          /^#[0-9a-f]{6}$/i.test(color),
        )
      )
        throw new Error(
          "Enter both spinner colors as six-digit hex colors, or clear both to use the provider colors.",
        );
      return {
        ...value,
        ...identity,
        effortLevel: value.thinkingOptionId
          ? (parseEffortLevel(value.thinkingOptionId) ?? undefined)
          : undefined,
      };
    },
    [extended, identity],
  );
  return { extended, identity, setIdentity, prepare };
}
