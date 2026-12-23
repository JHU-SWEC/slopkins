import { todayISO } from "@slopkins/core/dates";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

function subscribe(onChange: () => void) {
  const app = AppState.addEventListener("change", onChange);
  const timer = setInterval(onChange, 60_000);
  return () => {
    app.remove();
    clearInterval(timer);
  };
}

/** Today in Baltimore. Moves on at midnight, or when the app is opened again the next day. */
export const useToday = () => useSyncExternalStore(subscribe, () => todayISO());
