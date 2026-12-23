import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useColors } from "@/lib/theme";
import { Icon } from "./icon";
import { IconButton, Txt } from "./ui";

/** An iOS sheet that slides up over the screen. Swipe down or tap × to close. */
export function Sheet({ title, subtitle, open, onClose, onClosed, children }: {
  title: string; subtitle?: string; open: boolean; onClose: () => void;
  /** Once it's off the screen. iOS can't show another modal screen before then. */
  onClosed?: () => void;
  children: React.ReactNode;
}) {
  const colors = useColors();
  return (
    <Modal visible={open} onRequestClose={onClose} onDismiss={onClosed} allowSwipeDismissal animationType="slide" presentationStyle="pageSheet">
      {/* A modal is its own window, so it needs its own safe area. */}
      <SafeAreaProvider>
        <SafeAreaView edges={["bottom", "left", "right"]} style={{ flex: 1, backgroundColor: colors.background }}>
          <View style={styles.head}>
            <View style={styles.titles}>
              <Txt size="heading" weight="medium" accessibilityRole="header">{title}</Txt>
              {!!subtitle && <Txt size="small" color="gray500">{subtitle}</Txt>}
            </View>
            <IconButton label="Close" onPress={onClose}><Icon name="close" size={20} color={colors.gray500} /></IconButton>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {children}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingLeft: 20, paddingRight: 10, paddingTop: 20 },
  titles: { flex: 1, gap: 4, paddingTop: 6 },
  body: { padding: 20, gap: 20 },
});
