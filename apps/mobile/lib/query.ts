import { focusManager, QueryClient } from "@tanstack/react-query";
import { AppState } from "react-native";
import { shouldRetry } from "./retry";

// Coming back to the app counts as focusing it, which reloads old data.
AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Only retry what another try could fix.
        retry: shouldRetry,
      },
    },
  });
}
