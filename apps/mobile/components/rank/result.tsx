import { plateName } from "@slopkins/core/ranking/format";
import { formatScore } from "@slopkins/core/ranking/score";
import type { RankedPlate } from "@slopkins/core/ranking/types";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Animated, ScrollView, StyleSheet, View } from "react-native";
import type { Plate } from "@/lib/plates";
import { useReduceMotion } from "@/lib/reduce-motion";
import { Confetti } from "../confetti";
import { Button, Txt } from "../ui";
import { AskForPush } from "./ask-for-push";

/** Big moments only: the first plate, and the top three of the ones you liked. */
function milestone(ranking: RankedPlate, total: number) {
  if (total === 1) return "Your first ranked plate";
  if (ranking.sentiment !== "liked") return null;
  return ranking.rank === 1 ? "Your new #1" : ranking.rank <= 3 ? "Top 3" : null;
}

/** The score, and where the plate landed on your list. */
export function Result({ plate, mealId, list }: { plate: Plate; mealId: number; list: RankedPlate[] }) {
  const still = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (!still) Animated.spring(shown, { toValue: 1, friction: 6, useNativeDriver: true }).start();
  }, [shown, still]);

  const ranking = list.find((item) => item.meal_id === mealId);
  const headline = ranking ? milestone(ranking, list.length) : null;
  return (
    <>
      <Confetti />
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.middle}>
          <Txt color="gray500" accessibilityRole="header">{headline ?? "Posted"}</Txt>
          {ranking && (
            <>
              <Animated.View style={{ opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }}>
                <Txt weight="medium" color={ranking.sentiment} maxFontSizeMultiplier={1.3} accessibilityLabel={`Score ${formatScore(ranking.score)} out of 10`} style={styles.score}>
                  {formatScore(ranking.score)}
                </Txt>
              </Animated.View>
              <Txt>#{ranking.rank} of {list.length} on your list</Txt>
            </>
          )}
          <Txt size="heading" color="gray500" style={styles.name}>{plate.title.trim() || plateName(plate.dishes.map((dish) => dish.name))}</Txt>
        </View>
        <AskForPush />
        <Button label="Done" onPress={() => router.dismissTo("/feed")} />
        <Button label="See your list" variant="ghost" onPress={() => router.dismissTo("/profile")} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 24, gap: 8 },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  score: { fontSize: 92, lineHeight: 104, letterSpacing: -3, fontVariant: ["tabular-nums"] },
  name: { textAlign: "center", paddingTop: 16 },
});
