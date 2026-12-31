import { plateSentence } from "@slopkins/core/dining/sections";
import { getHall } from "@slopkins/core/halls";
import { MAX_PRESET_NAME, type PlatePreset } from "@slopkins/core/presets/presets";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { choose, confirm, tell } from "@/lib/alerts";
import { tick } from "@/lib/haptics";
import { useChangePreset, usePresets } from "@/lib/presets";
import { useColors } from "@/lib/theme";
import { Icon } from "../icon";
import { Divider, IconButton, Txt } from "../ui";

/**
 * Your plate presets, on your own profile only (they're private): a closed
 * dropdown with Rename and Delete. Nothing shows until you've saved one; they're
 * saved from a menu.
 */
export function ProfilePresets() {
  const colors = useColors();
  const presets = usePresets();
  const [open, setOpen] = useState(false);
  const list = presets.data ?? [];
  if (list.length === 0) return null;
  return (
    <View style={styles.box}>
      <Divider />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => { tick(); setOpen(!open); }}
        style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]}>
        <View style={{ flex: 1 }}>
          <Txt>Your presets <Txt color="gray500">· {list.length}</Txt></Txt>
          <Txt size="small" color="gray500">Only you can see these</Txt>
        </View>
        <View style={open && { transform: [{ rotate: "180deg" }] }}>
          <Icon name="down" size={16} color={colors.gray500} />
        </View>
      </Pressable>
      {open && list.map((preset) => (
        <View key={preset.id}>
          <Divider />
          <PresetRow preset={preset} />
        </View>
      ))}
      <Divider />
    </View>
  );
}

function PresetRow({ preset }: { preset: PlatePreset }) {
  const colors = useColors();
  const change = useChangePreset();
  const hall = preset.hallSlug ? getHall(preset.hallSlug)?.name : null;

  function run(next: Parameters<typeof change.mutate>[0], failed: string) {
    change.mutate(next, {
      onSuccess: (problem) => problem && tell(failed, problem),
      onError: () => tell(failed, "Check your connection and try again."),
    });
  }
  function rename() {
    Alert.prompt("Rename preset", `Up to ${MAX_PRESET_NAME} characters.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Save", onPress: (name?: string) => name?.trim() && run({ kind: "rename", preset, name }, "Couldn't rename it") },
    ], "plain-text", preset.name);
  }
  async function remove() {
    if (!(await confirm(`Delete ${preset.name}?`, "Your posts and rankings stay. Only the preset goes.", "Delete preset"))) return;
    run({ kind: "delete", preset }, "Couldn't delete it");
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontSize: 17, lineHeight: 21 }}>{preset.name}</Txt>
        <Txt size="small" color="gray500">
          {plateSentence(preset.items.map((item) => item.name))}{hall ? ` · ${hall}` : ""}
        </Txt>
      </View>
      <IconButton label={`Options for ${preset.name}`} disabled={change.isPending}
        onPress={() => choose([{ label: "Rename", onPress: rename }, { label: "Delete preset", onPress: () => void remove(), destructive: true }], preset.name)}>
        <Icon name="dots" size={18} color={colors.gray500} />
      </IconButton>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginHorizontal: 20, marginTop: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, marginRight: -10 },
});
