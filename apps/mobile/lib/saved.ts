// Small things kept on the phone (not the login, which is in the Keychain).
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Belongs to whoever is signed in, so signing out clears it. */
const PERSONAL = "me.";

export async function readSaved<T>(key: string): Promise<T | null> {
  try {
    const text = await AsyncStorage.getItem(PERSONAL + key);
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}

export const save = (key: string, value: unknown) => AsyncStorage.setItem(PERSONAL + key, JSON.stringify(value)).catch(() => {});
export const forget = (key: string) => AsyncStorage.removeItem(PERSONAL + key).catch(() => {});

export async function forgetEverything() {
  const keys = (await AsyncStorage.getAllKeys().catch(() => [])).filter((key) => key.startsWith(PERSONAL));
  if (keys.length) await AsyncStorage.multiRemove(keys).catch(() => {});
}
