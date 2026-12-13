/** Shaseo sidebar seam: null plugin contributions must not leave empty footer chrome. */
import { useCallback, useState, type ReactNode, type RefObject } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";

/**
 * Paseo's footer rows (Usage and plugin rows) with their padding and the hairline gap under them,
 * both dropped while every row renders nothing.
 */
export function ShaseoSidebarFooterContent({
  children,
  rowsRef,
  knownContent,
}: {
  children: ReactNode;
  rowsRef: RefObject<View | null>;
  knownContent: boolean;
}) {
  const [hasRenderedRows, setHasRenderedRows] = useState(false);
  const onRowsLayout = useCallback((event: LayoutChangeEvent) => {
    setHasRenderedRows(event.nativeEvent.layout.height > 0);
  }, []);
  const hasContent = knownContent || hasRenderedRows;
  return (
    <>
      <View style={hasContent ? styles.spacing : undefined}>
        <View ref={rowsRef} collapsable={false} style={styles.rows} onLayout={onRowsLayout}>
          {children}
        </View>
      </View>
      {hasContent ? <View style={styles.gap} /> : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  spacing: { paddingVertical: theme.spacing[1.5] },
  rows: { paddingHorizontal: theme.spacing[2], gap: 2 },
  gap: { height: theme.borderWidth[1] },
}));
