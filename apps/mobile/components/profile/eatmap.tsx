import { formatDay } from "@slopkins/core/dates";
import { plateCount } from "@slopkins/core/dining/queries";
import { placeName } from "@slopkins/core/halls";
import { eatmapStats, monthBlocks } from "@slopkins/core/ranking/eatmap-data";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { messageOf } from "@/lib/api";
import { tick } from "@/lib/haptics";
import { loadMore } from "@/lib/pages";
import { useEatmap, useEatmapDay } from "@/lib/profile";
import { useColors } from "@/lib/theme";
import { Icon } from "../icon";
import { Button, IconButton, Score, Txt } from "../ui";

const GAP = 3;
const MONTH_GAP = 8;
const INSET = 16;
/** Deeper the more plates that day: 0, 1, 2, 3+. */
const DEPTH = [1, 0.3, 0.65, 1];

/** The last six months, a square per day, darker the more plates were ranked. Tap one to see them. */
export function Eatmap({ id }: { id: string }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const { data } = useEatmap(id);
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return null;
  const months = monthBlocks(data.today);
  const { active, longest } = eatmapStats(months, data.days);
  if (active === 0) return null;

  const weeks = months.reduce((sum, block) => sum + block.weeks, 0);
  const gaps = (months.length - 1) * MONTH_GAP + months.reduce((sum, block) => sum + (block.weeks - 1) * GAP, 0);
  const cell = Math.min(16, Math.floor(((width - INSET * 2 - gaps) / weeks) * 10) / 10);

  return (
    <View style={styles.box}>
      <Txt size="small" color="gray500">
        <Txt size="small" weight="semibold">{active}</Txt> {active === 1 ? "active day" : "active days"}
        {longest >= 2 && <> · <Txt size="small" weight="semibold">{longest}</Txt>-day best streak</>}
      </Txt>
      <View style={styles.months}>
        {months.map((block) => (
          <View key={block.label}>
            <View style={{ flexDirection: "row", gap: GAP }}>
              {Array.from({ length: block.weeks }, (_, week) => (
                <View key={week} style={{ gap: GAP }}>
                  {Array.from({ length: 7 }, (_, weekday) => {
                    const day = block.days[week * 7 + weekday - block.offset];
                    if (!day) return <View key={weekday} style={{ width: cell, height: cell }} />;
                    const count = data.days[day] ?? 0;
                    const depth = Math.min(count, 3);
                    return (
                      <Pressable
                        key={weekday}
                        // Empty days would be 150 stops for VoiceOver.
                        accessible={count > 0}
                        accessibilityRole="button"
                        accessibilityLabel={`${formatDay(day, { weekday: "long" })}, ${plateCount(count)}`}
                        accessibilityState={{ expanded: open === day }}
                        hitSlop={GAP / 2}
                        onPress={() => { tick(); setOpen(open === day ? null : day); }}
                        style={[
                          { width: cell, height: cell, borderRadius: 3, alignItems: "stretch" },
                          (day === data.today || day === open) && { borderWidth: 1.5, borderColor: day === open ? colors.foreground : colors.gray400 },
                        ]}
                      >
                        <View style={{ flex: 1, borderRadius: 2.5, opacity: DEPTH[depth], backgroundColor: depth === 0 ? colors.gray100 : colors.jhuBlue }} />
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
            <Txt size="tiny" color="gray500" allowFontScaling={false} style={styles.month}>{block.label}</Txt>
          </View>
        ))}
      </View>
      {open && <Day key={open} id={id} day={open} today={data.today} onClose={() => setOpen(null)} />}
    </View>
  );
}

function Day({ id, day, today, onClose }: { id: string; day: string; today: string; onClose: () => void }) {
  const colors = useColors();
  const list = useEatmapDay(id, day, today);
  const plates = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages[0].total;
  return (
    <View style={[styles.day, { backgroundColor: colors.panel }]}>
      <View style={styles.dayHead}>
        <Txt size="small" weight="semibold" accessibilityRole="header" style={{ flex: 1 }}>
          {formatDay(day)}{total !== undefined && <Txt size="small" color="gray500"> · {total === 0 ? "no plates" : plateCount(total)}</Txt>}
        </Txt>
        <IconButton label="Close day" onPress={onClose}><Icon name="close" size={16} color={colors.gray500} /></IconButton>
      </View>
      {plates.map((plate) => (
        <Pressable key={plate.meal_id} accessibilityRole="button" onPress={() => router.push(`/post/${plate.meal_id}`)} style={styles.plate}>
          <Score score={plate.score} sentiment={plate.sentiment} size={15} />
          <Txt size="small" style={{ flex: 1 }}>{plate.dish_names.join(", ") || "A plate"}</Txt>
          <Txt size="tiny" color="gray500">{[plate.hall_slug && placeName(plate.hall_slug, plate.tabs), plate.meal].filter(Boolean).join(" · ")}</Txt>
        </Pressable>
      ))}
      {list.isError
        ? <Button small variant="ghost" label={`${messageOf(list.error, "Couldn't load these plates.")} Try again`} onPress={() => (plates.length ? loadMore(list) : void list.refetch())} />
        : list.isFetching ? <ActivityIndicator color={colors.gray500} />
        : list.hasNextPage && <Button small variant="ghost" label="More" onPress={() => loadMore(list)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: INSET, paddingTop: 16, gap: 12 },
  months: { flexDirection: "row", gap: MONTH_GAP },
  month: { textAlign: "center", marginTop: 6 },
  day: { borderRadius: 12, paddingLeft: 14, paddingRight: 6, paddingBottom: 12, gap: 8 },
  dayHead: { flexDirection: "row", alignItems: "center" },
  plate: { flexDirection: "row", alignItems: "center", gap: 10, paddingRight: 8, minHeight: 32 },
});
