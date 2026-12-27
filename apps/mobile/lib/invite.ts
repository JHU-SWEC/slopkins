// An invite someone opened or pasted before signing up, kept until their
// account gets its name (the website keeps it in a cookie, for the same week).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { validReferralCode } from "@slopkins/core/invites/code";

const KEY = "invite";
const WEEK = 7 * 86_400_000;

export const saveInvite = (code: string) => AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => {});
export const forgetInvite = () => AsyncStorage.removeItem(KEY).catch(() => {});

export async function readInvite(): Promise<string | null> {
  try {
    const { code, at } = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}") as { code?: string; at?: number };
    return validReferralCode(code) && Date.now() - (at ?? 0) < WEEK ? code : null;
  } catch {
    return null;
  }
}
