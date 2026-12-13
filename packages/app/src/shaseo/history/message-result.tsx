import MessageSquareText from "lucide-react-native/icons/message-square-text";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { useQueryHighlightRanges } from "@/command-center/row-state";

export interface ChatMessageResult {
  kind: "message";
  id: string;
  title: string;
  subtitle: string;
  snippet: string;
  run(): Promise<void>;
}

const MessageIcon = withUnistyles(MessageSquareText, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** Reads the query from the command center's row state, like Paseo's own result rows. */
export function ChatMessageSearchRow({ result }: { result: ChatMessageResult }) {
  const ranges = useQueryHighlightRanges(result.snippet);
  return (
    <View style={styles.row} testID="command-center-chat-message">
      <View style={styles.icon}>
        <MessageIcon size={16} />
      </View>
      <View style={styles.body}>
        <Text numberOfLines={1} style={styles.title}>
          {result.title} · {result.subtitle}
        </Text>
        <HighlightedText
          text={result.snippet}
          ranges={ranges}
          numberOfLines={1}
          style={styles.snippet}
        />
      </View>
    </View>
  );
}

/** The search field's progress label: file search keeps Paseo's wording while it runs. */
export function chatSearchLoadingLabel(fileSearchLoading: boolean, searchingFiles: string): string {
  return fileSearchLoading ? searchingFiles : "Searching chat messages";
}

export function ChatSearchStatus({ message }: { message: string }) {
  return message ? (
    <Text
      style={styles.status}
      accessibilityLiveRegion="polite"
      testID="command-center-chat-search-status"
    >
      {message}
    </Text>
  ) : null;
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], flex: 1 },
  icon: { width: 16, justifyContent: "center", alignItems: "center" },
  body: { flex: 1, minWidth: 0 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  snippet: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  status: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
