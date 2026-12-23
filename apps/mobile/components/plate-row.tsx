import type { Sentiment } from "@slopkins/core/ranking/types";
import { Image } from "expo-image";
import { Pressable, StyleSheet, View } from "react-native";
import { photoUrl } from "@/lib/photo";
import { useColors } from "@/lib/theme";
import { Icon } from "./icon";
import { Score, Txt } from "./ui";

/**
 * One line of a list of plates or dishes: a photo, the name with a quiet line
 * under it, and the score. Taps only if there's somewhere to go.
 */
export function PlateRow({ photo, lead, over, title, detail, score, right, faded, onPress }: {
  /** A path, null for a plate without a photo, or left out for no picture. */
  photo?: string | null;
  /** Before the photo: a rank or an emoji. */
  lead?: React.ReactNode;
  over?: string;
  title: string;
  detail?: string;
  score?: { score: number; sentiment: Sentiment } | null;
  right?: React.ReactNode;
  faded?: boolean;
  onPress?: () => void;
}) {
  return (
    <View style={[styles.row, faded && { opacity: 0.4 }]}>
      <Pressable accessible={!!onPress} accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.6 }]}>
        {lead}
        {photo !== undefined && <PlateThumb photo={photo} />}
        <View style={{ flex: 1, gap: 2 }}>
          {over && <Txt size="small" color="gray500">{over}</Txt>}
          <Txt style={{ fontSize: 17, lineHeight: 21 }}>{title}</Txt>
          {!!detail && <Txt size="small" color="gray500">{detail}</Txt>}
        </View>
        {score && <Score {...score} size={17} />}
      </Pressable>
      {right}
    </View>
  );
}

function PlateThumb({ photo }: { photo: string | null }) {
  const colors = useColors();
  const box = [styles.thumb, { backgroundColor: colors.gray100 }];
  if (photo) return <Image source={photoUrl(photo)} recyclingKey={photo} contentFit="cover" accessible={false} style={box} />;
  return <View style={box}><Icon name="menus" size={22} color={colors.gray400} /></View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16 },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 56 },
  thumb: { width: 56, height: 56, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
