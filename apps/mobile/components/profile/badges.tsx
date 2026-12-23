import type { Badge } from "@slopkins/core/badges/badges";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useBadges } from "@/lib/profile";
import { useColors } from "@/lib/theme";
import { Sheet } from "../sheet";
import { Txt } from "../ui";

/** The badges they show on their profile. On your own, a sheet with all of them. */
export function Badges({ id, isOwner }: { id: string; isOwner: boolean }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const { data } = useBadges(id);
  if (!data || (!isOwner && data.featured.length === 0)) return null;
  const earned = data.badges.filter((badge) => badge.earned).length;
  // Earned first, then the closest to unlocking.
  const sorted = [...data.badges].sort((a, b) => Number(b.earned) - Number(a.earned) || b.progress / b.goal - a.progress / a.goal);
  return (
    <View style={{ gap: 8 }}>
      {data.featured.length > 0 && (
        <View style={styles.chips}>
          {data.featured.map((badge) => (
            <View key={badge.id} accessible accessibilityLabel={`Badge: ${badge.name}`} accessibilityHint={badge.description}
              style={[styles.chip, { borderColor: colors.gray200 }]}>
              <Txt size="tiny">{badge.icon}</Txt>
              <Txt size="tiny" weight="medium" color="accent">{badge.name}</Txt>
            </View>
          ))}
        </View>
      )}
      {isOwner && (
        <>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setOpen(true)}>
            <Txt size="small" color="gray500">
              {earned} of {data.badges.length} badges · <Txt size="small" weight="medium">See all</Txt>
            </Txt>
          </Pressable>
          <Sheet title="Badges" subtitle={`${earned} of ${data.badges.length} earned`} open={open} onClose={() => setOpen(false)}>
            <View style={{ gap: 16 }}>{sorted.map((badge) => <BadgeRow key={badge.id} badge={badge} />)}</View>
          </Sheet>
        </>
      )}
    </View>
  );
}

function BadgeRow({ badge }: { badge: Badge }) {
  const colors = useColors();
  const { icon, name, description, earned, progress, goal } = badge;
  return (
    <View accessible accessibilityLabel={`${name}, ${earned ? "earned" : `${progress} of ${goal}`}. ${description}`} style={styles.row}>
      <Txt allowFontScaling={false} style={[styles.icon, !earned && { opacity: 0.4 }]}>{icon}</Txt>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt weight="medium" color={earned ? "accent" : "foreground"}>{name}</Txt>
        <Txt size="small" color="gray500">{description}</Txt>
        {!earned && (
          <View style={styles.progress}>
            <View style={[styles.track, { backgroundColor: colors.gray100 }]}>
              <View style={[styles.bar, { width: `${(progress / goal) * 100}%`, backgroundColor: colors.gray400 }]} />
            </View>
            <Txt size="tiny" color="gray500">{progress}/{goal}</Txt>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  row: { flexDirection: "row", gap: 14, alignItems: "center" },
  icon: { fontSize: 28, lineHeight: 36, width: 40, textAlign: "center" },
  progress: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 4 },
  track: { flex: 1, height: 5, borderRadius: 3 },
  bar: { height: 5, borderRadius: 3 },
});
