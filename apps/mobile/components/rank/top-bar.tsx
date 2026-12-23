import { StyleSheet, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Icon } from "../icon";
import { IconButton, Txt } from "../ui";

export function TopBar({ onBack, backLabel = "Back", close = false, title, right }: {
  onBack: () => void; backLabel?: string; close?: boolean; title?: string; right?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        <IconButton label={close ? "Close" : backLabel} onPress={onBack}><Icon name={close ? "close" : "back"} size={22} color={colors.gray600} /></IconButton>
      </View>
      <Txt size="small" color="gray500" numberOfLines={2} style={styles.title}>{title}</Txt>
      <View style={[styles.side, { alignItems: "flex-end" }]}>
        {right && <Txt size="small" color="gray500" accessibilityLabel={`Question ${right.replace("/", " of up to ")}`}>{right}</Txt>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, minHeight: 48 },
  side: { minWidth: 48, justifyContent: "center" },
  title: { flex: 1, textAlign: "center" },
});
