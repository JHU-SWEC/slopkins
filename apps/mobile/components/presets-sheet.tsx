import { plateSentence } from "@slopkins/core/dining/sections";
import { getHall, type HallSlug } from "@slopkins/core/halls";
import type { MenuDish } from "@slopkins/core/menu-types";
import { MAX_PRESET_NAME, MAX_PRESETS, matchPreset, type PlatePreset } from "@slopkins/core/presets/presets";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { usePresets, useChangePreset } from "@/lib/presets";
import { tap } from "@/lib/haptics";
import { FONTS, useColors } from "@/lib/theme";
import { Sheet } from "./sheet";
import { Button, Divider, Loading, LoadError, Txt } from "./ui";

/**
 * Your presets, from the menu: tap one to add its dishes that are on this
 * menu to your plate. With dishes on your plate, it also saves them as a new
 * preset.
 */
export function PresetsSheet({ open, onClose, ...props }: {
  open: boolean;
  onClose: () => void;
  /** This tab's dishes, to match presets against. */
  menu: MenuDish[];
  /** What's on your plate now. */
  picks: { id: number; name: string }[];
  hallSlug: HallSlug;
  onAdd: (preset: PlatePreset, found: MenuDish[], missing: string[]) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Presets" subtitle="Plates you eat often, added in one tap">
      {open && <Presets {...props} />}
    </Sheet>
  );
}

function Presets({ menu, picks, hallSlug, onAdd }: Omit<Parameters<typeof PresetsSheet>[0], "open" | "onClose">) {
  const presets = usePresets();
  if (presets.isPending) return <Loading />;
  if (presets.isError) return <LoadError message="Couldn't load your presets." onRetry={() => void presets.refetch()} />;
  const list = presets.data;
  return (
    <>
      {list.length === 0 ? (
        <Txt color="gray600">No presets yet. Put a plate you eat often together from the menu, then save it here.</Txt>
      ) : (
        <View>
          <Divider />
          {list.map((preset) => (
            <View key={preset.id}>
              <PresetRow preset={preset} menu={menu} hallSlug={hallSlug} onAdd={onAdd} />
              <Divider />
            </View>
          ))}
        </View>
      )}
      {picks.length > 0 && <SavePlate key={picks.map((d) => d.id).join(",")} picks={picks} hallSlug={hallSlug} full={list.length >= MAX_PRESETS} />}
      {list.length > 0 && <Txt size="small" color="gray500">Rename or delete presets on your profile.</Txt>}
    </>
  );
}

function PresetRow({ preset, menu, hallSlug, onAdd }: {
  preset: PlatePreset; menu: MenuDish[]; hallSlug: HallSlug; onAdd: (preset: PlatePreset, found: MenuDish[], missing: string[]) => void;
}) {
  const { found, missing } = matchPreset(preset.items, menu);
  const total = preset.items.length;
  const status = found.length === 0 ? "Not on this menu" : missing.length === 0 ? (total === 1 ? "On this menu" : `All ${total} here`) : `${found.length} of ${total} here`;
  const hall = preset.hallSlug && preset.hallSlug !== hallSlug ? getHall(preset.hallSlug)?.name : null;
  const dishes = plateSentence(preset.items.map((item) => item.name));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: found.length === 0 }}
      accessibilityLabel={`${preset.name}: ${dishes}. ${status}`}
      accessibilityHint={found.length > 0 ? "Adds these dishes to your plate" : undefined}
      disabled={found.length === 0}
      onPress={() => onAdd(preset, found, missing)}
      style={({ pressed }) => [styles.row, found.length === 0 && { opacity: 0.45 }, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontSize: 17, lineHeight: 21 }}>{preset.name}</Txt>
        <Txt size="small" color="gray500">{dishes}</Txt>
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        {found.length > 0 && <Txt size="small" weight="medium" color="accent">Add</Txt>}
        <Txt size="small" color="gray500">{status}</Txt>
        {hall && <Txt size="small" color="gray400">{hall}</Txt>}
      </View>
    </Pressable>
  );
}

/** "Save this plate as a preset": a name, then Save. */
function SavePlate({ picks, hallSlug, full }: { picks: { id: number; name: string }[]; hallSlug: HallSlug; full: boolean }) {
  const colors = useColors();
  const change = useChangePreset();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  if (saved) return <Txt accessibilityLiveRegion="polite">Saved {saved}. It&apos;s in your presets now.</Txt>;

  function save() {
    if (change.isPending || !name.trim()) return;
    setError(null);
    change.mutate({ kind: "create", name, dishes: picks, hallSlug }, {
      onSuccess: (problem) => {
        if (problem) return setError(problem);
        tap();
        setSaved(name.replace(/\s+/g, " ").trim());
      },
      onError: () => setError("Couldn't reach Slopkins. Check your connection and try again."),
    });
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ gap: 2 }}>
        <Txt>Save this plate as a preset</Txt>
        <Txt size="small" color="gray500">{plateSentence(picks.map((dish) => dish.name))}</Txt>
      </View>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={MAX_PRESET_NAME}
        placeholder="Name it, like “Usual lunch”"
        placeholderTextColor={colors.gray500}
        accessibilityLabel="Preset name"
        editable={!full}
        returnKeyType="done"
        onSubmitEditing={save}
        style={[styles.input, { borderColor: colors.gray300, color: colors.foreground }]}
      />
      <Button label="Save" onPress={save} busy={change.isPending} disabled={full || !name.trim()} />
      {full && <Txt size="small" color="gray500">You have {MAX_PRESETS} presets. Delete one on your profile to save another.</Txt>}
      {error && <Txt size="small" color="disliked" accessibilityRole="alert">{error}</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 56 },
  input: { borderWidth: 1, borderRadius: 999, minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, fontFamily: FONTS.regular, fontSize: 16 },
});
