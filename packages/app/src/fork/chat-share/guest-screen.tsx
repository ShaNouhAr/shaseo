// FORK(chat-share): the page a share link opens: one chat, read-only, followed live.
import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { AgentStreamView } from "@/agent-stream/view";
import type { AgentScreenAgent } from "@/hooks/use-agent-screen-state-machine";
import { createPaneFocusContextValue, PaneFocusProvider } from "@/panels/pane-context";
import type { TurnPresentation } from "@/timeline/turn-liveness";
import type { PendingPermission } from "@/types/shared";
import { useChatShareStrings } from "./strings";
import { readShareLink, useGuestShare, type GuestPhase } from "./use-guest-share";

const NO_PERMISSIONS = new Map<string, PendingPermission>();
// The page is one pane, always focused: the chat's find bar reads this like in a workspace.
const GUEST_PANE_FOCUS = createPaneFocusContextValue({
  isWorkspaceFocused: true,
  isPaneFocused: true,
});

type Strings = ReturnType<typeof useChatShareStrings>;

function noticeFor(phase: GuestPhase, { s, format }: Strings): string | null {
  switch (phase.kind) {
    case "invalid":
      return s.guestInvalid;
    case "connecting":
      return s.guestConnecting;
    case "ended":
      return s.guestEnded;
    case "failed":
      return format(s.guestFailed, { error: phase.error });
    case "live":
      return null;
  }
}

function statusFor(phase: GuestPhase, agent: AgentSnapshotPayload | null, { s }: Strings) {
  if (phase.kind !== "live") return null;
  if (phase.offline) return s.guestOffline;
  if (!agent) return null;
  return agent.status === "running" ? s.running : s.idle;
}

export function ChatShareGuestScreen() {
  const strings = useChatShareStrings();
  const insets = useSafeAreaInsets();
  const link = useMemo(readShareLink, []);
  const { phase, agent, timeline, isLoadingOlder, loadOlder } = useGuestShare(link);

  // A synthetic host id keeps the view away from any saved host's session state.
  const serverId = `chat-share:${link?.offer.serverId ?? "none"}`;
  const agentId = link?.agentId ?? "";
  const context = useMemo<AgentScreenAgent>(
    () => ({
      serverId,
      id: agentId,
      provider: agent?.provider,
      status: agent?.status ?? "initializing",
      cwd: agent?.cwd ?? "",
    }),
    [agent?.cwd, agent?.provider, agent?.status, agentId, serverId],
  );
  const turnPresentation = useMemo<TurnPresentation>(
    () => ({
      isActive: agent?.status === "running",
      isCancelling: false,
      startedAt: null,
      turnId: null,
    }),
    [agent?.status],
  );
  const progressKey =
    timeline.epoch && timeline.cursor ? `${timeline.epoch}:${timeline.cursor.startSeq}` : null;
  const historyPagination = useMemo(
    () => ({ hasOlder: timeline.hasOlder, isLoadingOlder, progressKey, onLoadOlder: loadOlder }),
    [isLoadingOlder, loadOlder, progressKey, timeline.hasOlder],
  );
  const pageStyle = useMemo(
    () => [styles.page, { paddingTop: insets.top, paddingBottom: insets.bottom }],
    [insets.bottom, insets.top],
  );

  const notice = noticeFor(phase, strings);
  const status = statusFor(phase, agent, strings);
  // An ended share keeps what was already on screen.
  const showStream = phase.kind === "live" || timeline.tail.length > 0;

  return (
    <View style={pageStyle}>
      <View style={styles.header} testID="chat-share-guest-header">
        <Text style={styles.title} numberOfLines={1}>
          {agent?.title || strings.s.guestTitle}
        </Text>
        <View style={styles.meta}>
          <Text style={styles.muted}>{strings.s.guestBadge}</Text>
          {status ? <Text style={styles.muted}>{status}</Text> : null}
        </View>
      </View>
      {showStream ? (
        <View style={styles.stream}>
          <PaneFocusProvider value={GUEST_PANE_FOCUS}>
            <AgentStreamView
              agentId={agentId}
              serverId={serverId}
              context={context}
              streamItems={timeline.tail}
              streamHead={timeline.head}
              turnPresentation={turnPresentation}
              pendingPermissions={NO_PERMISSIONS}
              isAuthoritativeHistoryReady
              readOnly
              historyPagination={historyPagination}
            />
          </PaneFocusProvider>
        </View>
      ) : null}
      {notice ? (
        <View style={styles.notice} testID="chat-share-guest-notice">
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  page: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  header: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    gap: theme.spacing[1],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  meta: { flexDirection: "row", gap: theme.spacing[3], alignItems: "center" },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  stream: { flex: 1, minHeight: 0 },
  notice: { padding: theme.spacing[6], alignItems: "center" },
  noticeText: { color: theme.colors.foregroundMuted, textAlign: "center" },
}));
