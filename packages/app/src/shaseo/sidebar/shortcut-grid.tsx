import { memo, useCallback, useState, type ReactNode, type Ref } from "react";
import { View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { sidebarShortcutColumns } from "./navigation-layout";

export function SidebarShortcutGrid({
  items,
  trailing,
  groupRef,
  style,
}: {
  items: readonly { key: string; content: ReactNode }[];
  trailing?: ReactNode;
  groupRef: Ref<View>;
  style?: StyleProp<ViewStyle>;
}) {
  const [columns, setColumns] = useState<1 | 2>(1);
  // FORK(sidebar-grid): a plugin item that renders nothing (host offline, surface error) still
  // took a half-width cell and pushed the next items down out of the capped nav block.
  const [emptyKeys, setEmptyKeys] = useState<ReadonlySet<string>>(() => new Set());
  const measure = useCallback((event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    // Hidden retained panels do not choose the visible sidebar's responsive layout.
    if (width > 0) setColumns(sidebarShortcutColumns(width));
  }, []);
  const measureCell = useCallback((key: string, empty: boolean) => {
    setEmptyKeys((current) => {
      if (current.has(key) === empty) return current;
      const next = new Set(current);
      if (empty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  return (
    <View ref={groupRef} collapsable={false} style={style} testID="sidebar-shortcuts">
      <View style={styles.row}>
        <View style={styles.grid} onLayout={measure} testID="sidebar-shortcuts-grid">
          {items.map((item) => (
            <ShortcutCell
              key={item.key}
              cellKey={item.key}
              empty={emptyKeys.has(item.key)}
              columns={columns}
              onMeasure={measureCell}
            >
              {item.content}
            </ShortcutCell>
          ))}
        </View>
        {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      </View>
    </View>
  );
}

const ShortcutCell = memo(function ShortcutCell({
  cellKey,
  empty,
  columns,
  onMeasure,
  children,
}: {
  cellKey: string;
  empty: boolean;
  columns: 1 | 2;
  onMeasure: (key: string, empty: boolean) => void;
  children: ReactNode;
}) {
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => onMeasure(cellKey, event.nativeEvent.layout.height === 0),
    [cellKey, onMeasure],
  );
  return (
    <View onLayout={handleLayout} style={cellStyle(empty, columns)}>
      {children}
    </View>
  );
});

function cellStyle(empty: boolean, columns: 1 | 2) {
  if (empty) return styles.empty;
  return columns === 2 ? styles.half : styles.full;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start" },
  grid: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", rowGap: 2 },
  half: { width: "50%", flexGrow: 0, flexShrink: 0, minWidth: 0 },
  full: { width: "100%", flexGrow: 0, flexShrink: 0, minWidth: 0 },
  // Zero width keeps the cell mounted and measurable, so it reclaims its place once it renders.
  empty: { width: 0, flexGrow: 0, flexShrink: 0, minWidth: 0, overflow: "hidden" },
  trailing: { flexShrink: 0 },
});
