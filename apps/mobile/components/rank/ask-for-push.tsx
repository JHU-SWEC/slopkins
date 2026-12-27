import { useQuery, useQueryClient } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";
import { useAskForPush, usePushPermission } from "@/lib/push";
import { readSaved, save } from "@/lib/saved";
import { useColors } from "@/lib/theme";
import { Button, Txt } from "../ui";

const KEY = "push-asked";

/**
 * After ranking, never on launch: offers notifications, until there's an
 * answer. iOS shows its own question only once, so "Not now" here keeps that
 * chance for Settings.
 */
export function AskForPush() {
  const colors = useColors();
  const queries = useQueryClient();
  const { data: permission } = usePushPermission();
  const asked = useQuery({ queryKey: [KEY], queryFn: async () => (await readSaved<boolean>(KEY)) ?? false });
  const ask = useAskForPush();
  if (permission !== "ask" || asked.data !== false) return null;
  const done = () => {
    void save(KEY, true);
    queries.setQueryData([KEY], true);
  };
  return (
    <View style={[styles.card, { backgroundColor: colors.panel }]}>
      <Txt weight="medium">Hear back about your plates?</Txt>
      <Txt size="small" color="gray500">Get a notification when someone comments, tags you or follows you. You can change this in Settings.</Txt>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}><Button small label="Turn on" busy={ask.isPending} onPress={() => ask.mutate(undefined, { onSettled: done })} /></View>
        <View style={{ flex: 1 }}><Button small variant="secondary" label="Not now" onPress={done} /></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, gap: 8, marginBottom: 8 },
  buttons: { flexDirection: "row", gap: 10, paddingTop: 4 },
});
