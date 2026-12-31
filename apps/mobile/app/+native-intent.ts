import { Linking } from "react-native";
import { SITE_URL } from "@/lib/env";
import { whereTo } from "@/lib/incoming-link";

// Every link that opens the app passes through here first. `initial`: it
// started the app, so there must be some screen to show.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  const nowhere = initial ? "/" : null;
  const where = whereTo(path, SITE_URL, { dev: __DEV__ });
  if (where === "start") return "/";
  if (where === "ignore") return nowhere;
  if ("browser" in where) {
    // iOS sends an app's own web links to the browser, so this can't loop.
    void Linking.openURL(where.browser).catch(() => {});
    return nowhere;
  }
  return where.screen;
}
