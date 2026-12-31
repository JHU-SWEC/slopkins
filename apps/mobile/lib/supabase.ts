import "./crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Database } from "@slopkins/core/database.types";
import { createClient, processLock } from "@supabase/supabase-js";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";
import { endSession } from "./end-session";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";
import { createSessionStore } from "./session-store";

const SESSION_KEY = "slopkins-session";
const INSTALLED_KEY = "installed";

// Readable after the first unlock, so a refresh works with the phone locked.
// Never copied to a new phone through a backup.
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const store = createSessionStore({
  getItemAsync: (key) => SecureStore.getItemAsync(key, options),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, options),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, options),
}, randomUUID);

// The Keychain outlives the app: after deleting and reinstalling it, or
// passing the phone on, the old login would still be there. Files don't
// outlive it, so no marker file means this is a fresh install.
// A failure is tried again on the next launch, and never stops the app: every
// read and write of the login waits for this.
const ready = (async () => {
  if (await AsyncStorage.getItem(INSTALLED_KEY)) return;
  const removed = await Promise.allSettled(
    [SESSION_KEY, `${SESSION_KEY}-code-verifier`, `${SESSION_KEY}-user`].map((key) => store.removeItem(key)));
  if (removed.every((result) => result.status === "fulfilled")) await AsyncStorage.setItem(INSTALLED_KEY, "1");
})().catch(() => {});

const storage = {
  getItem: (key: string) => ready.then(() => store.getItem(key)),
  setItem: (key: string, value: string) => ready.then(() => store.setItem(key, value)),
  removeItem: (key: string) => ready.then(() => store.removeItem(key)),
};

/** Supabase as whoever is signed in. Row-level security decides what they can see and change. */
export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storageKey: SESSION_KEY,
    storage,
    // The default would put the login itself in the link back to the app.
    flowType: "pkce",
    // Only the sign-in sheet may finish a login (lib/sign-in.ts), never a link.
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
    lock: processLock,
  },
});

// Timers stop while the app is in the background, so refresh only in front.
AppState.addEventListener("change", (state) => {
  if (state === "active") void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});

/** Signs out of this phone only, also offline with an expired login (end-session.ts). */
export const endLocalSession = () => endSession(supabase.auth, storage, SESSION_KEY);
