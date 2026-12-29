// Notifications on this phone: permission, telling the server which phone is
// yours, and what each person wants to hear about.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { tell } from "./alerts";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

/** Expo's name for this phone, kept so signing out can take it off the account. */
const TOKEN_KEY = "push-token";

/** `ask`: iOS hasn't been asked yet, and can be only once. After a no, only the Settings app can turn it on. */
export type PushPermission = "on" | "ask" | "off";

const toPermission = ({ granted, canAskAgain }: Notifications.NotificationPermissionsStatus): PushPermission =>
  granted ? "on" : canAskAgain ? "ask" : "off";

const permissionKey = ["push-permission"];

/** Checked again whenever you come back to the app, since it can change in the Settings app. */
export const usePushPermission = () => useQuery({
  queryKey: permissionKey, queryFn: async () => toPermission(await Notifications.getPermissionsAsync()), staleTime: 0,
});

/** Shows iOS's question. */
export function useAskForPush() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async () => toPermission(await Notifications.requestPermissionsAsync()),
    onSuccess: (answer) => {
      queries.setQueryData(permissionKey, answer);
      if (answer === "on") void registerPhone();
    },
  });
}

/** Sends this account's notifications to this phone, and no longer the last account's. Needs permission first. */
export async function registerPhone(): Promise<void> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return; // a build without an EAS project can't get a push token
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    // Kept first: if the app closes between the two, signing out still knows it.
    await AsyncStorage.setItem(TOKEN_KEY, token);
    const { error } = await supabase.rpc("register_push_token", { p_token: token });
    if (error) throw error;
  } catch (error) {
    // Offline, or a simulator. The next launch tries again.
    console.warn("push not registered:", error instanceof Error ? error.message : "unknown error");
  }
}

/** Call before signing out, while the account can still say this phone is no longer its own. */
export async function unregisterPhone(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
  if (!token) return;
  // Signing out waits for this, so a network that never answers mustn't hold it up.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 5_000);
  try {
    const { error } = await supabase.rpc("unregister_push_token", { p_token: token }).abortSignal(stop.signal);
    if (!error) await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Signed out while the server still thinks this phone is theirs: they were
 * offline, or the login was ended from elsewhere. Turning pushes off with Apple
 * stops them here at once, and the server forgets the phone when it next tries.
 */
export async function silenceIfLeftOver(): Promise<void> {
  if (!(await AsyncStorage.getItem(TOKEN_KEY).catch(() => null))) return;
  await Notifications.unregisterForNotificationsAsync().then(() => AsyncStorage.removeItem(TOKEN_KEY), () => {});
}

export type PushSettings = { comments: boolean; tags: boolean; follows: boolean; likes: boolean };
/** The same as the defaults in the push_settings table. */
const DEFAULTS: PushSettings = { comments: true, tags: true, follows: true, likes: false };

export function usePushSettings() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: ["push-settings", viewer],
    queryFn: async (): Promise<PushSettings> => {
      const { data, error } = await supabase.from("push_settings").select("comments, tags, follows, likes").eq("user_id", viewer!).maybeSingle();
      if (error) throw error;
      return data ?? DEFAULTS;
    },
    enabled: viewer !== null,
  });
}

export function useChangePushSettings() {
  const viewer = useViewerId();
  const queries = useQueryClient();
  const queryKey = ["push-settings", viewer];
  return useMutation({
    mutationKey: queryKey,
    scope: { id: "push-settings" },
    mutationFn: async (change: Partial<PushSettings>) => {
      const { error } = await supabase.from("push_settings").upsert({ user_id: viewer!, ...change });
      if (error) throw error;
    },
    onMutate: async (change) => {
      // A load already on its way would bring back the old value over this one.
      await queries.cancelQueries({ queryKey, exact: true });
      queries.setQueryData<PushSettings>(queryKey, (now) => now && { ...now, ...change });
    },
    onError: () => tell("Couldn't save that. Please try again."),
    onSettled: () => {
      if (queries.isMutating({ mutationKey: queryKey }) === 1) void queries.invalidateQueries({ queryKey });
    },
  });
}
