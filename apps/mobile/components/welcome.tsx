import { shownName } from "@slopkins/core/profile/shared";
import { router } from "expo-router";
import { Modal, StyleSheet, View } from "react-native";
import { useMe } from "@/lib/me";
import { signOut } from "@/lib/sign-in";
import { useColors } from "@/lib/theme";
import { Avatar, Button, Txt } from "./ui";

/**
 * Shown once to a new account. Someone who already uses the website with
 * Google, and tapped Apple here, sees from the name that this isn't theirs.
 */
export function Welcome({ onDone }: { onDone: () => void }) {
  const colors = useColors();
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDone}>
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: colors.background }]}>
          <Avatar person={me} size={64} />
          <Txt size="title" accessibilityRole="header" style={styles.center}>You&apos;re in</Txt>
          <Txt color="gray500" style={styles.center}>
            This is a new account, <Txt weight="medium">@{me.username}</Txt>
            {me.display_name && me.display_name !== me.username ? ` (${shownName(me)})` : ""}. You can change the name any time.
          </Txt>
          <View style={styles.buttons}>
            <Button label="See today's menus" onPress={() => { onDone(); router.navigate("/dining"); }} />
            <Button label="Edit profile" variant="secondary" onPress={() => { onDone(); router.push("/edit-profile"); }} />
            <Button
              label="Wrong account? Switch"
              variant="ghost"
              onPress={async () => { onDone(); await signOut(); router.navigate("/sign-in"); }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", padding: 24 },
  card: { borderRadius: 24, padding: 24, alignItems: "center", gap: 12 },
  center: { textAlign: "center" },
  buttons: { alignSelf: "stretch", gap: 8, marginTop: 12 },
});
