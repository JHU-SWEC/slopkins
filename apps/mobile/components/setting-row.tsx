import { Pressable, StyleSheet, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Icon } from "./icon";
import { Divider, Txt } from "./ui";

/** A titled group of rows, as in iOS's own Settings. */
export function SettingGroup({ title, note, children }: { title?: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingTop: 28 }}>
      {title && <Txt size="small" weight="semibold" color="gray500" accessibilityRole="header" style={styles.title}>{title}</Txt>}
      <Divider />
      {children}
      {note && <Txt size="small" color="gray500" style={styles.note}>{note}</Txt>}
    </View>
  );
}

/** One line: a label, and a value, a control or an arrow on the right. */
export function SettingRow({ label, value, right, danger, selected, onPress }: {
  label: string; value?: string; right?: React.ReactNode; danger?: boolean; selected?: boolean; onPress?: () => void;
}) {
  const colors = useColors();
  const line = (
    <>
      <Txt color={danger ? "danger" : "foreground"} style={{ flex: 1 }}>{label}</Txt>
      {value && <Txt size="small" color="gray500">{value}</Txt>}
      {right}
      {selected && <Icon name="check" size={18} color={colors.accent} strokeWidth={2.5} />}
      {onPress && !danger && selected === undefined && <Icon name="forward" size={16} color={colors.gray400} strokeWidth={2} />}
    </>
  );
  return (
    <>
      {onPress ? (
        <Pressable accessibilityRole={selected === undefined ? "button" : "radio"}
          accessibilityState={selected === undefined ? undefined : { checked: selected }}
          onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          {line}
        </Pressable>
      ) : <View style={styles.row}>{line}</View>}
      <Divider />
    </>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: 16, paddingBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, paddingHorizontal: 16, paddingVertical: 10 },
  note: { paddingHorizontal: 16, paddingTop: 8 },
});
