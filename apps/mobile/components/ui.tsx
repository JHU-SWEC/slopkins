// The app's basic pieces: text, buttons, empty and error states. Screens use
// these so they all match, like lib/ui.tsx on the website.
import { avatarSrc, shownName, type Profile } from "@slopkins/core/profile/shared";
import { formatScore } from "@slopkins/core/ranking/score";
import type { Sentiment } from "@slopkins/core/ranking/types";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableProps, type TextProps, type TextStyle } from "react-native";
import { SUPABASE_URL } from "@/lib/env";
import { FONTS, useColors, type Colors } from "@/lib/theme";

const SIZES = {
  /** A screen's own big heading. */
  title: { fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  heading: { fontSize: 21, lineHeight: 27, letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 19 },
  tiny: { fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>;

export type TxtProps = TextProps & {
  size?: keyof typeof SIZES;
  weight?: keyof typeof FONTS;
  color?: keyof Colors;
};

/** Text in Geist. Grows with the phone's text size setting. */
export function Txt({ size = "body", weight = "regular", color = "foreground", style, ...props }: TxtProps) {
  const colors = useColors();
  return <Text {...props} style={[SIZES[size], { fontFamily: FONTS[weight], color: colors[color] }, style]} />;
}

type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  label: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  small?: boolean;
  /** Shows a spinner and stops taps. */
  busy?: boolean;
  icon?: React.ReactNode;
};

export function Button({ label, variant = "primary", small = false, busy = false, disabled, icon, ...props }: ButtonProps) {
  const colors = useColors();
  const look = {
    primary: { box: { backgroundColor: colors.brand, borderColor: colors.brand }, text: "onBrand" as const },
    secondary: { box: { borderColor: colors.gray300 }, text: "foreground" as const },
    ghost: { box: { borderColor: "transparent" }, text: "gray600" as const },
    danger: { box: { backgroundColor: colors.danger, borderColor: colors.danger }, text: "background" as const },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || busy, busy }}
      {...props}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button, small && styles.buttonSmall, look.box,
        (disabled || pressed) && { opacity: disabled ? 0.45 : 0.7 },
      ]}
    >
      {busy ? <ActivityIndicator color={colors[look.text]} /> : icon}
      <Txt weight="medium" size={small ? "small" : "body"} color={look.text} style={styles.buttonText}>{label}</Txt>
    </Pressable>
  );
}

/** A tappable icon with a full-size (44 pt) target. */
export function IconButton({ label, children, style, ...props }: Omit<PressableProps, "style"> & { label: string; style?: object }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      {...props}
      style={({ pressed }) => [styles.iconButton, style, pressed && { opacity: 0.5 }]}
    >
      {children}
    </Pressable>
  );
}

/** A quiet text link. */
export function LinkText({ children, onPress, ...props }: TxtProps & { onPress: () => void }) {
  return (
    <Txt accessibilityRole="link" onPress={onPress} suppressHighlighting={false} {...props}
      style={[{ textDecorationLine: "underline" }, props.style]}>
      {children}
    </Txt>
  );
}

export function Loading() {
  const colors = useColors();
  return <ActivityIndicator accessibilityLabel="Loading" color={colors.gray500} style={{ padding: 40 }} />;
}

/** What a list or screen shows when there's nothing in it, with at most one next step. */
export function Empty({ children, action, onAction }: { children: React.ReactNode; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.empty}>
      <Txt size="heading" color="gray500" style={styles.center}>{children}</Txt>
      {action && onAction && <Button label={action} variant="secondary" small onPress={onAction} />}
    </View>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Empty action="Try again" onAction={onRetry}>{message}</Empty>;
}

export function Divider() {
  const colors = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.gray300 }} />;
}

/** A profile photo, or their first letter. Decorative: the name beside it is what VoiceOver reads. */
export function Avatar({ person, size = 40 }: { person: Pick<Profile, "username" | "display_name" | "avatar_url">; size?: number }) {
  const colors = useColors();
  const box = { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.gray100 };
  const src = avatarSrc(SUPABASE_URL, person.avatar_url);
  if (src) return <Image source={src} style={box} contentFit="cover" recyclingKey={src} accessible={false} />;
  return (
    <View style={[box, styles.letter]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Txt allowFontScaling={false} weight="medium" color="gray600" style={{ fontSize: size * 0.42, lineHeight: size * 0.55 }}>
        {shownName(person).replace(/^@/, "").charAt(0).toUpperCase()}
      </Txt>
    </View>
  );
}

/** A score in its verdict's color. */
export function Score({ score, sentiment, size = 20 }: { score: number; sentiment: Sentiment; size?: number }) {
  return (
    <Txt weight="medium" color={sentiment} accessibilityLabel={`Score ${formatScore(score)}`}
      style={{ fontSize: size, lineHeight: size * 1.2, fontVariant: ["tabular-nums"] }}>
      {formatScore(score)}
    </Txt>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999, borderWidth: 1,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  buttonSmall: { minHeight: 40, paddingHorizontal: 16, paddingVertical: 8 },
  buttonText: { textAlign: "center", flexShrink: 1 },
  iconButton: { minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 16, paddingHorizontal: 32, paddingVertical: 48 },
  center: { textAlign: "center" },
  letter: { alignItems: "center", justifyContent: "center" },
});
