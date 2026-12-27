import type { ApiConfig } from "@slopkins/core/api/types";
import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { api } from "./api";
import { isOlder } from "./version";

export const APP_NAME = "Slopkins";
export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

/**
 * The message to show instead of the app when this version is too old, or
 * null. If the check itself fails the app opens as usual.
 */
export function useForcedUpdate(): string | null {
  const { data } = useQuery({
    queryKey: ["config"],
    queryFn: () => api<ApiConfig>("/config"),
    staleTime: 60 * 60_000,
  });
  return data && isOlder(APP_VERSION, data.minimumVersion) ? data.message : null;
}
