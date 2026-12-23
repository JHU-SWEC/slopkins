import type { TaggedPerson } from "@slopkins/core/feed/queries";
import { shownName } from "@slopkins/core/profile/shared";
import { suggestPeople } from "@slopkins/core/social/queries";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { tick } from "@/lib/haptics";
import { useViewerId } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { FONTS, useColors } from "@/lib/theme";
import { Icon } from "./icon";
import { Sheet } from "./sheet";
import { Avatar, Button, Txt } from "./ui";

/** Same cap as log_meal and set_meal_tags. */
const MAX_TAGS = 10;

/** Suggestions for a typed name: people you follow first. With nothing typed, just them. */
export function usePeople(typed: string, enabled = true) {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["suggest-people", viewer, typed.trim().toLowerCase()],
    queryFn: () => suggestPeople(supabase, viewer!, typed, 12),
    enabled: enabled && viewer !== null,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Who you ate with: a button that names them, and a sheet to pick them. */
export function TagFriends({ tagged, onChange }: { tagged: TaggedPerson[]; onChange: (tagged: TaggedPerson[]) => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={[styles.field, { borderColor: colors.gray200 }]}>
        <Icon name="person" size={20} color={colors.gray500} />
        <Txt color={tagged.length ? "foreground" : "gray500"} style={{ flex: 1 }}>
          {tagged.length ? `With ${tagged.map(shownName).join(", ")}` : "Tag friends"}
        </Txt>
        <Icon name="forward" size={16} color={colors.gray400} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title="Tag friends" subtitle="Who did you eat with?">
        <People tagged={tagged} onChange={onChange} />
        <Button label="Done" onPress={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

function People({ tagged, onChange }: { tagged: TaggedPerson[]; onChange: (tagged: TaggedPerson[]) => void }) {
  const colors = useColors();
  const [typed, setTyped] = useState("");
  const { data: found = [], isPending } = usePeople(typed);
  const picked = new Set(tagged.map((person) => person.id));
  const full = tagged.length >= MAX_TAGS;
  const shown = [...tagged, ...found.filter((person) => !picked.has(person.id))];

  return (
    <View style={{ gap: 12 }}>
      <TextInput
        value={typed}
        onChangeText={setTyped}
        placeholder="Search people"
        placeholderTextColor={colors.gray500}
        accessibilityLabel="Search people"
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { borderColor: colors.gray300, color: colors.foreground }]}
      />
      {full && <Txt size="small" color="gray500">You can tag up to {MAX_TAGS} people.</Txt>}
      {shown.map((person) => {
        const on = picked.has(person.id);
        return (
          <Pressable
            key={person.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: full && !on }}
            accessibilityLabel={`${shownName(person)}, @${person.username}`}
            disabled={full && !on}
            onPress={() => {
              tick();
              onChange(on ? tagged.filter((other) => other.id !== person.id) : [...tagged, person]);
            }}
            style={[styles.person, full && !on && { opacity: 0.4 }]}
          >
            <Avatar person={person} size={36} />
            <View style={{ flex: 1 }}>
              <Txt>{shownName(person)}</Txt>
              <Txt size="small" color="gray500">@{person.username}</Txt>
            </View>
            {on && <Icon name="check" size={20} color={colors.accent} strokeWidth={2.4} />}
          </Pressable>
        );
      })}
      {shown.length === 0 && !isPending && (
        <Txt color="gray500">{typed.trim() ? "Nobody by that name." : "Follow people to see them here, or search for a name."}</Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderBottomWidth: 1 },
  input: { borderWidth: 1, borderRadius: 999, minHeight: 44, paddingHorizontal: 16, fontFamily: FONTS.regular, fontSize: 16 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
});
