// Signing in with Apple (the native sheet) and Google (the system browser).
// Both end in a normal Supabase session, which SessionProvider picks up.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { User } from "@supabase/supabase-js";
import * as Apple from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { forgetInvite } from "./invite";
import { codeFromCallback, usesSha256 } from "./oauth-url";
import { unregisterPhone } from "./push";
import { forgetEverything } from "./saved";
import { endLocalSession, supabase } from "./supabase";

export type Provider = "apple" | "google";
export const PROVIDER_NAMES: Record<Provider, string> = { apple: "Apple", google: "Google" };

/** Must be in Supabase's redirect list exactly like this, with no wildcard. */
const CALLBACK = "slopkins://auth/callback";
const APPLE_NAME_KEY = "apple-name";

/** Something to tell the person. Closing the sheet isn't one: that returns null. */
export class SignInError extends Error {}

type SignedIn = { userId: string; /** Apple only, and works once: lets the server revoke the login. */ appleCode?: string };

const failed = (provider: Provider) => new SignInError(`Couldn't sign in with ${PROVIDER_NAMES[provider]}. Please try again.`);

/** Shows Apple's sheet. Null if they closed it. */
async function askApple() {
  // Apple puts the hash in the token and Supabase checks it against the
  // original, so a token taken from somewhere else can't be used here.
  const nonce = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let credential: Apple.AppleAuthenticationCredential;
  try {
    credential = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return null;
    throw failed("apple");
  }
  if (!credential.identityToken) throw failed("apple");
  // Apple sends the name only the very first time, so keep it until the
  // account has a username (account-name.ts), whatever goes wrong in between.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ").trim();
  if (name) await AsyncStorage.setItem(APPLE_NAME_KEY, JSON.stringify({ user: credential.user, name })).catch(() => {});
  return { token: credential.identityToken, nonce, code: credential.authorizationCode ?? undefined };
}

/** The name Apple sent for this account, if it's still waiting to be used. */
export async function savedAppleName(user: User): Promise<string | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(APPLE_NAME_KEY)) ?? "null") as { user: string; name: string } | null;
    const isTheirs = user.identities?.some((identity) => identity.provider === "apple" && identity.identity_data?.sub === saved?.user);
    return saved && isTheirs ? saved.name : null;
  } catch {
    return null;
  }
}
export const forgetAppleName = () => AsyncStorage.removeItem(APPLE_NAME_KEY).catch(() => {});

/** Opens a sign-in link in iOS's own sign-in window. Null if they closed it. */
async function openGoogle(url: string | null, flowId: string | null | undefined): Promise<SignedIn | null> {
  if (!url) throw failed("google");
  const result = await WebBrowser.openAuthSessionAsync(url, CALLBACK);
  if (result.type !== "success") return null;
  const code = codeFromCallback(result.url, CALLBACK);
  if (!code) throw failed("google");
  const { data, error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (error || !data.user) throw failed("google");
  return { userId: data.user.id };
}

/** Null if they closed the sheet. Throws a SignInError if it didn't work. */
export async function signIn(provider: Provider, { chooseAccount = false } = {}): Promise<SignedIn | null> {
  if (provider === "apple") {
    const apple = await askApple();
    if (!apple) return null;
    const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: apple.token, nonce: apple.nonce });
    if (error || !data.user) throw failed("apple");
    return { userId: data.user.id, appleCode: apple.code };
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: CALLBACK,
      skipBrowserRedirect: true,
      queryParams: chooseAccount ? { prompt: "select_account" } : undefined,
    },
  });
  // Stop rather than sign in with the weaker challenge (see crypto.ts).
  if (error || !data.url || !usesSha256(data.url)) throw failed("google");
  return openGoogle(data.url, data.flowId);
}

/** Adds a second login to the account that's signed in. False if they closed the sheet. */
export async function linkLogin(provider: Provider): Promise<boolean> {
  const taken = `That ${PROVIDER_NAMES[provider]} account already has its own Slopkins account.`;
  const problem = (error: { code?: string }) => new SignInError(
    error.code === "identity_already_exists" ? taken : `Couldn't add ${PROVIDER_NAMES[provider]}. Please try again.`);

  if (provider === "apple") {
    const apple = await askApple();
    if (!apple) return false;
    const { error } = await supabase.auth.linkIdentity({ provider: "apple", token: apple.token, nonce: apple.nonce });
    if (error) throw problem(error);
    return true;
  }
  const { data, error } = await supabase.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: CALLBACK, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) throw problem(error);
  const result = await WebBrowser.openAuthSessionAsync(data.url ?? "", CALLBACK);
  if (result.type !== "success") return false;
  const code = codeFromCallback(result.url, CALLBACK);
  // Supabase puts the reason in the link back.
  if (!code) throw problem({ code: new URL(result.url).searchParams.get("error_code") ?? undefined });
  const exchanged = await supabase.auth.exchangeCodeForSession(code, data.flowId ? { flowId: data.flowId } : undefined);
  if (exchanged.error) throw problem(exchanged.error);
  return true;
}

/** Signs out of this phone only. Other devices and the website stay signed in. */
export async function signOut() {
  // First, while this account can still speak for the phone.
  await unregisterPhone().catch(() => {});
  // Works offline too: the saved session goes even if Supabase can't be told.
  await endLocalSession();
  // Never throws, so the button can't stay on "Logging out…".
  // A held invite was this account's to use: the next one starts without it.
  await Promise.allSettled([forgetEverything(), forgetAppleName(), forgetInvite()]);
}
