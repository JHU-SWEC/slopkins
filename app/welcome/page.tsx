import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { logOut } from "@/features/auth-social/actions";
import { PickUsernameForm } from "@/features/auth-social/profile/pick-username-form";
import { createClient } from "@/lib/supabase/server";
import { accountName, getOnboardingProfile, hasChosenUsername, suggestUsername } from "@slopkins/core/profile/onboarding";

export const metadata: Metadata = { title: "Pick a username · Slopkins", robots: { index: false } };

// Where a new account picks its username before using the app. proxy.ts sends
// anyone still on the automatic "user_…" name here.
export default function WelcomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xs flex-col justify-center px-6 py-16 text-center text-foreground">
      <h1 className="font-serif text-3xl">Pick a username</h1>
      <p className="mb-8 mt-3 text-[15px] text-gray-500">
        It&apos;s how friends find you on Slopkins. You can change it any time.
      </p>
      <Suspense fallback={<div className="h-56 animate-pulse rounded-2xl bg-gray-100" />}>
        <PickUsername />
      </Suspense>
    </main>
  );
}

async function PickUsername() {
  // Wait for the real request: the sign-in check reads cookies.
  await connection();
  const supabase = await createClient();
  // The whole account, for its Google or Apple name.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await getOnboardingProfile(supabase, user.id);
  if (!profile) {
    return (
      <p className="text-sm text-gray-500">
        Your account couldn&apos;t be loaded. <a href="/welcome" className="text-foreground underline underline-offset-4">Try again</a>
      </p>
    );
  }
  // Already picked one, e.g. pressed Back after saving.
  if (hasChosenUsername(profile)) redirect("/feed");

  return (
    <>
      <PickUsernameForm suggestion={await suggestUsername(supabase, user)} name={accountName(user)} />
      <form action={logOut} className="mt-6 text-[13px] text-gray-500">
        {user.email && <p className="truncate">Signed in as {user.email}</p>}
        <button type="submit" className="mt-1 underline underline-offset-4 transition hover:text-foreground">
          Not you? Log out
        </button>
      </form>
    </>
  );
}
