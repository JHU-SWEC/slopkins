import { Image } from "expo-image";
import { useColors } from "@/lib/theme";

/** The stacked "SLOP / KINS", in the theme's blue. */
export function Logo({ height = 40 }: { height?: number }) {
  const colors = useColors();
  return (
    <Image source={require("../assets/logo-mask.png")} tintColor={colors.accent} contentFit="contain"
      accessibilityLabel="Slopkins" accessible style={{ height, width: (height * 405) / 300 }} />
  );
}
