// FORK(chat-share): the owner's dialog: choose a lifetime, create a link (shown once), see and
// revoke the chat's live links. Mounted once in the root layout, opened from the chat tab menu.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { create } from "zustand";
import {
  CHAT_SHARE_DEFAULT_LIFETIME_SECONDS,
  type ChatShare,
} from "@getpaseo/protocol/fork/chat-share";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/contexts/toast-context";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { confirmDialog } from "@/utils/confirm-dialog";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import { useChatShareStrings } from "./strings";

interface Request {
  serverId: string;
  agentId: string;
}

const useShareDialog = create<{ request: Request | null }>(() => ({ request: null }));
const close = () => useShareDialog.setState({ request: null });

export function openChatShareDialog(request: Request): void {
  useShareDialog.setState({ request });
}

/** The tab menu's "Share live" action, or undefined when the host cannot share or the tab is no chat. */
export function useChatShareMenuAction(
  serverId: string,
  agentId: string | null,
): (() => void) | undefined {
  const supported = useHostFeature(serverId, "shaseoChatShare");
  const open = useCallback(() => {
    if (agentId) openChatShareDialog({ serverId, agentId });
  }, [agentId, serverId]);
  return supported && agentId ? open : undefined;
}

type Lifetime = "3600" | "86400" | "604800" | "none";

function lifetimeSeconds(value: Lifetime): number | null {
  return value === "none" ? null : Number(value);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ChatShareDialog() {
  const request = useShareDialog((state) => state.request);
  return request ? <ShareDialog request={request} /> : null;
}

function ShareDialog({ request }: { request: Request }) {
  const { s, format, locale } = useChatShareStrings();
  const client = useHostRuntimeClient(request.serverId);
  const toast = useToast();
  const [lifetime, setLifetime] = useState<Lifetime>(
    String(CHAT_SHARE_DEFAULT_LIFETIME_SECONDS) as Lifetime,
  );
  const [link, setLink] = useState<string | null>(null);
  const [shares, setShares] = useState<ChatShare[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");

  const refresh = useCallback(async () => {
    if (!client) return;
    try {
      setShares(await client.listChatShares(request.agentId));
    } catch (error) {
      setFailure(errorText(error));
    }
  }, [client, request.agentId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createLink = useCallback(async () => {
    if (!client || pending) return;
    setPending(true);
    setFailure("");
    try {
      const created = await client.createChatShare({
        agentId: request.agentId,
        expiresInSeconds: lifetimeSeconds(lifetime),
      });
      setLink(created.link);
      await refresh();
    } catch (error) {
      setFailure(errorText(error));
    } finally {
      setPending(false);
    }
  }, [client, lifetime, pending, refresh, request.agentId]);

  const copyLink = useCallback(async () => {
    if (!link) return;
    try {
      await copyToClipboard(link);
      toast.copied(s.copied);
    } catch (error) {
      toast.error(errorText(error));
    }
  }, [link, s.copied, toast]);

  const revoke = useCallback(
    async (shareId: string) => {
      if (!client) return;
      const confirmed = await confirmDialog({
        title: s.revokeConfirmTitle,
        message: s.revokeConfirmBody,
        confirmLabel: s.revoke,
        destructive: true,
      });
      if (!confirmed) return;
      try {
        await client.revokeChatShare(shareId);
        await refresh();
      } catch (error) {
        setFailure(errorText(error));
      }
    },
    [client, refresh, s.revoke, s.revokeConfirmBody, s.revokeConfirmTitle],
  );

  const formatDate = useCallback(
    (iso: string) =>
      new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
    [locale],
  );
  const onCreate = useCallback(() => void createLink(), [createLink]);
  const onCopy = useCallback(() => void copyLink(), [copyLink]);
  const lifetimeOptions = useMemo(
    () => [
      { value: "3600" as const, label: s.lifetime1h },
      { value: "86400" as const, label: s.lifetime24h },
      { value: "604800" as const, label: s.lifetime7d },
      { value: "none" as const, label: s.lifetimeNone },
    ],
    [s.lifetime1h, s.lifetime24h, s.lifetime7d, s.lifetimeNone],
  );
  const header = useMemo(() => ({ title: s.dialogTitle }), [s.dialogTitle]);

  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={close}
      desktopMaxWidth={520}
      testID="chat-share-dialog"
    >
      <View style={styles.content}>
        <Text style={styles.hint}>{s.dialogIntro}</Text>
        {failure ? <Alert variant="error" description={failure} /> : null}
        <View style={styles.section}>
          <Text style={styles.label}>{s.lifetime}</Text>
          <SegmentedControl<Lifetime>
            options={lifetimeOptions}
            value={lifetime}
            onValueChange={setLifetime}
            testID="chat-share-lifetime"
          />
          <Button
            variant="default"
            onPress={onCreate}
            disabled={!client || pending}
            loading={pending}
            testID="chat-share-create"
          >
            {pending ? s.creating : s.create}
          </Button>
        </View>
        {link ? (
          <View style={styles.section}>
            <Text style={styles.link} selectable numberOfLines={3} testID="chat-share-link">
              {link}
            </Text>
            <Text style={styles.hint}>{s.linkOnce}</Text>
            <Button variant="secondary" onPress={onCopy} testID="chat-share-copy">
              {s.copy}
            </Button>
          </View>
        ) : null}
        <View style={styles.section}>
          <Text style={styles.label}>{s.active}</Text>
          {shares.length === 0 ? <Text style={styles.hint}>{s.none}</Text> : null}
          {shares.map((share) => (
            <ShareRow
              key={share.id}
              share={share}
              label={
                share.expiresAt
                  ? format(s.expires, { date: formatDate(share.expiresAt) })
                  : s.noExpiry
              }
              revokeLabel={s.revoke}
              onRevoke={revoke}
            />
          ))}
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

function ShareRow({
  share,
  label,
  revokeLabel,
  onRevoke,
}: {
  share: ChatShare;
  label: string;
  revokeLabel: string;
  onRevoke: (shareId: string) => Promise<void>;
}) {
  const handlePress = useCallback(() => void onRevoke(share.id), [onRevoke, share.id]);
  return (
    <View style={styles.shareRow} testID={`chat-share-row-${share.id}`}>
      <Text style={styles.shareText}>{label}</Text>
      <Button
        variant="destructive"
        size="sm"
        onPress={handlePress}
        testID={`chat-share-revoke-${share.id}`}
      >
        {revokeLabel}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[4], padding: theme.spacing[4] },
  section: { gap: theme.spacing[2] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  link: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.code,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[2],
  },
  shareRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  shareText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
