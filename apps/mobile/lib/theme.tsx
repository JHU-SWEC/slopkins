// The website's colors and font (app/globals.css), as plain values. The app
// follows the phone's light or dark setting unless Settings says otherwise.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Sentiment } from "@slopkins/core/ranking/types";
import { createContext, use, useEffect, useMemo, useState } from "react";
import { Appearance, useColorScheme } from "react-native";

const light = {
  background: "#faf9f7",
  foreground: "#1a1917",
  /** A step off the page: panels, pressed rows. */
  panel: "#f0ece4",
  liked: "#2f8a62",
  fine: "#a8741a",
  disliked: "#b4435a",
  /** The eatmap. */
  jhuBlue: "#002d72",
  /** The logo and the selected tab. */
  accent: "#102abf",
  onAccent: "#ffffff",
  brand: "#1a1917",
  onBrand: "#faf9f7",
  danger: "#c10007",
  gray50: "#f5f2ec",
  gray100: "#eeeae3",
  gray200: "#e3dfd8",
  gray300: "#cfcac1",
  gray400: "#a3a09a",
  gray500: "#6f6c66",
  gray600: "#57544f",
  gray700: "#3b3833",
  /** The warning tint, for raw meat reports. */
  warningPanel: "#fdf3f2",
  backdrop: "rgba(26,25,23,0.4)",
};

export type Colors = typeof light;

const dark: Colors = {
  background: "#0d1117",
  foreground: "#e6edf3",
  panel: "#161b22",
  liked: "#3fb950",
  fine: "#d29922",
  disliked: "#f85149",
  jhuBlue: "#58a6ff",
  accent: "#58a6ff",
  onAccent: "#0d1117",
  brand: "#e6edf3",
  onBrand: "#0d1117",
  danger: "#ff6b61",
  gray50: "#161b22",
  gray100: "#21262d",
  gray200: "#30363d",
  gray300: "#484f58",
  gray400: "#7d8590",
  gray500: "#8b949e",
  gray600: "#b1bac4",
  gray700: "#c9d1d9",
  warningPanel: "#2a1517",
  backdrop: "rgba(0,0,0,0.6)",
};

export const FONTS = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
} as const;

export const SPACE = 16;

export type ThemeChoice = "system" | "light" | "dark";
const CHOICE_KEY = "theme";

type Theme = { colors: Colors; dark: boolean; choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void };
const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  const system = useColorScheme();

  useEffect(() => {
    AsyncStorage.getItem(CHOICE_KEY).then((saved) => {
      if (saved === "light" || saved === "dark") setChoice(saved);
    }, () => {});
  }, []);

  // Also tells iOS, so alerts, keyboards and the photo picker match.
  useEffect(() => Appearance.setColorScheme?.(choice === "system" ? "unspecified" : choice), [choice]);

  const isDark = choice === "system" ? system === "dark" : choice === "dark";
  const theme = useMemo<Theme>(() => ({
    colors: isDark ? dark : light,
    dark: isDark,
    choice,
    setChoice: (next) => {
      setChoice(next);
      AsyncStorage.setItem(CHOICE_KEY, next).catch(() => {});
    },
  }), [isDark, choice]);

  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

export function useTheme(): Theme {
  const theme = use(ThemeContext);
  if (!theme) throw new Error("useTheme needs a ThemeProvider above it.");
  return theme;
}

export const useColors = () => useTheme().colors;

/** The color a score or verdict shows in. */
export const verdictColor = (colors: Colors, sentiment: Sentiment) => colors[sentiment];
