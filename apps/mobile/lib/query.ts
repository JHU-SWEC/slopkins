import { focusManager, QueryClient } from "@tanstack/react-query";
import { AppState } from "react-native";
import { ApiError } from "./api";

// Coming back to the app counts as focusing it, which reloads old data.
AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Only retry what another try could fix.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && !["offline", "failed", "menu_unavailable"].includes(error.code)),
      },
    },
  });
}
