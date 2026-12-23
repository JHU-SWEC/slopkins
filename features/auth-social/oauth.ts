import "server-only";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type OAuthProvider = "google" | "apple";

const NAMES: Record<OAuthProvider, string> = { google: "Google", apple: "Apple" };

/**
 * A link that signs someone in with Google or Apple and returns them to
 * /auth/callback, or a message if it can't be made.
 */
export async function oauthUrl(
  provider: OAuthProvider,
  { chooseAccount = false }: { /** Make Google ask which account, even with only one. */ chooseAccount?: boolean } = {},
): Promise<{ url: string } | { error: string }> {
  // signInWithOAuth only builds a link; it doesn't check that the provider is turned on.
  // Ask Supabase first, so people see a clear message instead of a raw error page.
  if (!(await isEnabled(provider))) {
    return { error: `${NAMES[provider]} sign-in isn't turned on in Supabase yet.` };
  }

  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin") ?? `http://${requestHeaders.get("host")}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${origin}/auth/callback`,
      queryParams: chooseAccount && provider === "google" ? { prompt: "select_account" } : undefined,
    },
  });
  return error || !data.url ? { error: `Couldn't reach ${NAMES[provider]}. Please try again.` } : { url: data.url };
}

/** Whether a sign-in method is on in Supabase. True if the check itself fails, so sign-in can try anyway. */
export async function isEnabled(provider: OAuthProvider) {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
    });
    const settings = (await response.json()) as { external?: Partial<Record<OAuthProvider, boolean>> };
    return settings.external?.[provider] === true;
  } catch {
    return true;
  }
}
