// An invite someone opened or pasted before signing up, kept until their
// account gets its name (the website keeps it in a cookie, for the same week).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { validReferralCode } from "@slopkins/core/invites/code";

const KEY = "invite";
const WEEK = 7 * 86_400_000;

export const saveInvite = (code: string) => AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => {});
export const forgetInvite = () => AsyncStorage.removeItem(KEY).catch(() => {});

export const readInvite = async () => inviteIn(await AsyncStorage.getItem(KEY).catch(() => null), Date.now());

/** The code in what `saveInvite` kept, if it's from the last week. A date ahead of `now` (the clock was wrong) doesn't count. */
export function inviteIn(saved: string | null, now: number): string | null {
  try {
    const { code, at } = JSON.parse(saved ?? "{}") as { code?: unknown; at?: unknown };
    const age = typeof at === "number" ? now - at : NaN;
    return typeof code === "string" && validReferralCode(code) && age >= 0 && age < WEEK ? code : null;
  } catch {
    return null;
  }
}
