// FORK(turn-tokens): "1.2k tokens · 48 tok/s" beside the working spinner, from the running turn's
// output count the host streams in the agent's usage (providers that do not stream it show
// nothing). The rate covers the last seconds of generation and hides while the count stands still.
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSwitch } from "@/components/settings";
import { STREAM_METADATA_FONT_SIZE } from "@/components/message";
import { useAppSettings, useSettings } from "@/hooks/use-settings";
import { useSessionStore } from "@/stores/session-store";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { i18n } from "@/i18n/i18next";
import { currentRate, formatTokens, recordSample, type TokenSample } from "./rate";

function french(): boolean {
  return (i18n.language ?? "en").startsWith("fr");
}

export const TurnTokenStats = memo(function TurnTokenStats({
  serverId,
  agentId,
}: {
  serverId: string | undefined;
  agentId: string;
}) {
  const active = useRetainedPanelActive();
  const enabled = useSettings((settings) => settings.showTurnTokenRate);
  const tokens = useSessionStore((state) =>
    serverId
      ? state.sessions[serverId]?.agents.get(agentId)?.lastUsage?.turnOutputTokens
      : undefined,
  );
  const samples = useRef<TokenSample[]>([]);
  const [now, setNow] = useState(() => Date.now());

  if (typeof tokens === "number")
    samples.current = recordSample(samples.current, tokens, Date.now());

  useEffect(() => {
    if (!enabled || !active) return;
    const handle = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(handle);
  }, [active, enabled]);

  if (!enabled || typeof tokens !== "number") return null;
  const rate = currentRate(samples.current, now);
  const text =
    rate === null
      ? `${formatTokens(tokens)} tokens`
      : `${formatTokens(tokens)} tokens · ${Math.round(rate)} tok/s`;
  return (
    <Text style={styles.stats} testID="turn-working-tokens">
      {text}
    </Text>
  );
});

export function TurnTokenRateSetting() {
  const { settings, updateSettings } = useAppSettings();
  const change = useCallback(
    (showTurnTokenRate: boolean) => void updateSettings({ showTurnTokenRate }),
    [updateSettings],
  );
  const fr = french();
  return (
    <SettingsSwitch
      label={fr ? "Tokens du tour en cours" : "Running turn tokens"}
      hint={
        fr
          ? "Affiche les tokens générés et le débit (tok/s) à côté de l'indicateur d'activité, quand le fournisseur les transmet."
          : "Show generated tokens and the rate (tok/s) beside the working indicator, when the provider reports them."
      }
      value={settings.showTurnTokenRate}
      onValueChange={change}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  stats: {
    color: theme.colors.foregroundMuted,
    fontSize: STREAM_METADATA_FONT_SIZE,
    fontVariant: ["tabular-nums"],
  },
}));
