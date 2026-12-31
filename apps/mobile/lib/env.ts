// Settings built into the app. EXPO_PUBLIC_ values ship to every phone, so
// never put a secret behind that prefix. Expo swaps in each value by its full
// name at build time, so they can't be read in a loop.
import { checkAddress } from "./address";

function need(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} isn't set. See "iPhone app" in the README.`);
  return value;
}

export const SUPABASE_URL = checkAddress("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL, { dev: __DEV__ });
export const SUPABASE_KEY = need("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
/** The website, which also serves /api/v1. */
export const SITE_URL = checkAddress("EXPO_PUBLIC_SITE_URL", process.env.EXPO_PUBLIC_SITE_URL, { dev: __DEV__ });
