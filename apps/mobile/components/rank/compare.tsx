import { formatDay, todayISO } from "@slopkins/core/dates";
import { mealTitle, plateName } from "@slopkins/core/ranking/format";
import type { RankedPlate } from "@slopkins/core/ranking/types";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { photoUrl } from "@/lib/photo";
import { useReduceMotion } from "@/lib/reduce-motion";
import { useColors } from "@/lib/theme";
import { LinkText, Txt } from "../ui";
import { TopBar } from "./top-bar";

const eaten = (date: string) => (date === todayISO() ? "Today" : formatDay(date, { weekday: undefined }));

/** "Which was better?": your plate over one you ranked before. */
export function Compare({ names, context, date, photo, opponent, question, most, notice, backLabel, onBack, onAnswer }: {
  names: string;
  context: string;
  date: string;
  photo: string | null;
  opponent: RankedPlate;
  question: number;
  most: number;
  notice: string | null;
  backLabel: string;
  onBack: () => void;
  onAnswer: (yoursWon: boolean | null) => void;
}) {
  return (
    <>
      <TopBar onBack={onBack} backLabel={backLabel} title="Which plate was better?" right={`${question}/${most}`} />
      <ScrollView contentContainerStyle={styles.page}>
        {notice && <Txt size="small" color="gray600" accessibilityLiveRegion="polite" style={styles.center}>{notice}</Txt>}
        <Card who="This plate" names={names} context={`${context} · ${eaten(date)}`} photo={photo} onPress={() => onAnswer(true)} />
        <Txt color="gray500" style={styles.center} accessible={false}>or</Txt>
        <Appear key={`${question}-${opponent.meal_id}`}>
          <Card
            who="Your past plate"
            names={plateName(opponent.dish_names)}
            context={`${mealTitle(opponent)} · ${eaten(opponent.eaten_on)}`}
            photo={opponent.photo_path && photoUrl(opponent.photo_path)}
            onPress={() => onAnswer(false)}
          />
        </Appear>
        <LinkText onPress={() => onAnswer(null)} style={styles.tie} color="gray600">Too close to call</LinkText>
      </ScrollView>
    </>
  );
}

function Card({ who, names, context, photo, onPress }: { who: string; names: string; context: string; photo: string | null; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${who}: ${names}. ${context}`}
      accessibilityHint="Picks this plate as the better one"
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: colors.panel, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      {photo && <Image source={photo} contentFit="cover" transition={0} accessible={false} style={styles.photo} />}
      <View style={styles.words}>
        <Txt size="heading" weight="medium">{names}</Txt>
        <Txt size="small" color="gray600">{context}</Txt>
      </View>
    </Pressable>
  );
}

/** Slides the next plate in, unless Reduce Motion is on. */
function Appear({ children }: { children: React.ReactNode }) {
  const still = useReduceMotion();
  const [shown] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (!still) Animated.timing(shown, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [shown, still]);
  return (
    <Animated.View style={{ flexGrow: 1, opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 20, paddingTop: 8, gap: 10 },
  // Both fill the screen, and grow past it when large text needs the room.
  card: { flexGrow: 1, minHeight: 170, borderRadius: 22, overflow: "hidden" },
  photo: { width: "100%", flexGrow: 1, minHeight: 120 },
  words: { padding: 18, gap: 4, marginTop: "auto" },
  center: { textAlign: "center" },
  tie: { textAlign: "center", paddingVertical: 14 },
});
