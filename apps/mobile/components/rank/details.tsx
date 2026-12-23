import { formatDay, todayISO } from "@slopkins/core/dates";
import { plateName } from "@slopkins/core/ranking/format";
import { SENTIMENT_ORDER } from "@slopkins/core/ranking/insertion";
import type { Sentiment } from "@slopkins/core/ranking/types";
import { Image } from "expo-image";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { photoUrl } from "@/lib/photo";
import type { Plate } from "@/lib/plates";
import { FONTS, useColors } from "@/lib/theme";
import type { MealPhoto } from "@/lib/use-meal-photo";
import { Icon } from "../icon";
import { TagFriends } from "../tag-friends";
import { Button, Divider, IconButton, LoadError, Txt } from "../ui";
import { TopBar } from "./top-bar";

export const VERDICTS: Record<Sentiment, string> = { liked: "Loved it", fine: "It was fine", disliked: "Not for me" };

/** The first step: what goes on the post, all optional, and how the plate was. */
export function Details({ plate, context, photo, ready, error, onRetry, onEdit, onBack, onVerdict }: {
  plate: Plate;
  context: string;
  photo: MealPhoto;
  /** Your list has loaded, so a verdict can be compared. */
  ready: boolean;
  error: string | null;
  onRetry: () => void;
  onEdit: (edit: Partial<Plate>) => void;
  onBack: () => void;
  onVerdict: (verdict: Sentiment) => void;
}) {
  const colors = useColors();
  const field = [styles.field, { borderColor: colors.gray200, color: colors.foreground }];
  const day = plate.date === todayISO() ? "Today" : formatDay(plate.date);
  return (
    <>
      <TopBar close onBack={onBack} title={`${context} · ${day}`} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
        <Txt size="heading" weight="medium" accessibilityRole="header">{plateName(plate.dishes.map((dish) => dish.name))}</Txt>
        <Photo photo={photo} />
        <View>
          <TextInput value={plate.caption} onChangeText={(caption) => onEdit({ caption })} maxLength={500} multiline scrollEnabled={false}
            placeholder="Add a caption…" placeholderTextColor={colors.gray500} accessibilityLabel="Caption" style={field} />
          <TextInput value={plate.title} onChangeText={(title) => onEdit({ title })} maxLength={80}
            placeholder="Name your plate (optional)" placeholderTextColor={colors.gray500} accessibilityLabel="Plate name, optional" style={field} />
          <TagFriends tagged={plate.tagged} onChange={(tagged) => onEdit({ tagged })} />
        </View>
        <View style={styles.verdicts}>
          <Txt size="title" weight="medium" accessibilityRole="header" style={{ paddingBottom: 8 }}>How was it?</Txt>
          {error ? <LoadError message={error} onRetry={onRetry} /> : SENTIMENT_ORDER.map((verdict) => (
            <View key={verdict}>
              <Divider />
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => onVerdict(verdict)}
                style={({ pressed }) => [styles.verdict, (pressed || !ready) && { opacity: 0.5 }]}>
                <Txt size="heading" style={{ flex: 1 }}>{VERDICTS[verdict]}</Txt>
                <View style={[styles.dot, { backgroundColor: colors[verdict] }]} />
              </Pressable>
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

function Photo({ photo }: { photo: MealPhoto }) {
  const colors = useColors();
  const src = photo.local?.uri ?? (photo.path ? photoUrl(photo.path) : null);
  if (!src) {
    return (
      <View style={styles.photoButtons}>
        <View style={{ flex: 1 }}>
          <Button label="Take photo" small variant="secondary" icon={<Icon name="camera" size={20} color={colors.foreground} />} onPress={() => void photo.pick("camera")} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Choose photo" small variant="secondary" icon={<Icon name="photo" size={20} color={colors.foreground} />} onPress={() => void photo.pick("library")} />
        </View>
      </View>
    );
  }
  return (
    <View>
      <Image source={src} contentFit="cover" accessibilityLabel="Your photo" style={[styles.photo, { backgroundColor: colors.gray100 }]} />
      <View style={[styles.removePhoto, { backgroundColor: colors.background }]}>
        <IconButton label="Remove photo" onPress={photo.remove}><Icon name="close" size={18} color={colors.foreground} /></IconButton>
      </View>
      {photo.status !== "idle" && (
        <Txt size="small" color={photo.status === "failed" ? "disliked" : "gray500"} accessibilityLiveRegion="polite" style={{ paddingTop: 6 }}>
          {photo.status === "failed" ? "Your photo didn't upload. It'll be tried again when you post." : "Uploading photo…"}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 20, paddingTop: 8, gap: 18 },
  field: { borderBottomWidth: 1, minHeight: 48, paddingVertical: 12, fontSize: 16, fontFamily: FONTS.regular },
  photoButtons: { flexDirection: "row", gap: 10 },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: 18 },
  removePhoto: { position: "absolute", top: 10, right: 10, borderRadius: 999 },
  verdicts: { marginTop: "auto", paddingTop: 8 },
  verdict: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 14 },
  dot: { width: 14, height: 14, borderRadius: 7 },
});
