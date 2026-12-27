import { formatDay } from "@slopkins/core/dates";
import { useEffect, useRef } from "react";
import { FlatList, Pressable, StyleSheet } from "react-native";
import { tick } from "@/lib/haptics";
import { useColors } from "@/lib/theme";
import { Txt } from "./ui";

const WIDTH = 54;
const GAP = 4;

/** The days you can look at, side by side, opened around the picked one. */
export function DayStrip({ days, date, today, onPick }: { days: string[]; date: string; today: string; onPick: (date: string) => void }) {
  const colors = useColors();
  const list = useRef<FlatList<string>>(null);
  const index = Math.max(days.indexOf(date), 0);

  useEffect(() => {
    list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
  }, [index]);

  return (
    <FlatList
      ref={list}
      horizontal
      data={days}
      keyExtractor={(day) => day}
      showsHorizontalScrollIndicator={false}
      initialScrollIndex={Math.max(index - 2, 0)}
      getItemLayout={(_data, at) => ({ length: WIDTH + GAP, offset: (WIDTH + GAP) * at, index: at })}
      contentContainerStyle={styles.row}
      renderItem={({ item: day }) => {
        const on = day === date;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={day === today ? "Today" : formatDay(day, { weekday: "long", month: "long" })}
            onPress={() => { tick(); onPick(day); }}
            style={[styles.day, { borderColor: day === today && !on ? colors.gray300 : "transparent" }, on && { backgroundColor: colors.brand }]}
          >
            {/* Fixed-width cells, so the text may only grow a little. */}
            <Txt size="tiny" maxFontSizeMultiplier={1.3} color={on ? "onBrand" : "gray500"}>
              {day === today ? "Today" : formatDay(day, { month: undefined, day: undefined })}
            </Txt>
            <Txt weight="medium" maxFontSizeMultiplier={1.3} color={on ? "onBrand" : "foreground"}>{Number(day.slice(8))}</Txt>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: { gap: GAP, paddingHorizontal: 20 },
  day: { width: WIDTH, minHeight: 52, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
