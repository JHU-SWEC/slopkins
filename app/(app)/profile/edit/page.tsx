import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loginPath } from "@/features/auth-social/return-path";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { getBasicProfile, getProfileDetails } from "@slopkins/core/profile/queries";
import { EditProfileForm } from "@/features/auth-social/profile/edit-profile-form";
import { ProfileMessage } from "@/features/auth-social/profile/profile-shell";
import { usernameIdeas } from "@slopkins/core/profile/onboarding";
import { isPlaceholderUsername } from "@slopkins/core/profile/shared";
import { connection } from "next/server";
import { PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Edit profile · Slopkins" };

// /profile/edit — change your photo, name, username, major, and bio.
export default function EditProfilePage() {
  return (
    <>
      <h1 className={`mb-8 ${PAGE_TITLE}`}>Edit profile</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-gray-100" />}>
        <EditProfile />
      </Suspense>
      <Link
        href="/profile/delete"
        className="mt-12 inline-block text-sm text-gray-500 transition hover:text-red-700 dark:hover:text-red-300"
      >
        Delete account
      </Link>
    </>
  );
}

async function EditProfile() {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(loginPath("/profile/edit"));

  const [basic, details] = await Promise.all([
    getBasicProfile(supabase, { id: user.id }),
    getProfileDetails(supabase, user.id),
  ]);

  if (!basic) {
    return (
      <ProfileMessage
        title="Your profile isn't ready yet"
        body="Try refreshing in a moment."
        linkHref="/feed"
        linkLabel="Go to feed"
      />
    );
  }

  // Starting values from the Google account, used only where the profile is still blank.
  // Nothing is saved until the user presses Save.
  const googleName = user.user_metadata?.full_name ?? user.user_metadata?.name;
  const suggestedName = basic.display_name ? null : typeof googleName === "string" ? googleName : null;
  const suggested = {
    displayName: suggestedName,
    username: isPlaceholderUsername(basic.username)
      ? usernameIdeas(basic.display_name ?? suggestedName ?? "", user.email)[0]
      : null,
  };

  const profile = { ...basic, ...details.details };
  return (
    <EditProfileForm
      // Next.js keeps this page alive when you leave it, and a saved form
      // resets its boxes to their starting values. Keying on what's saved
      // rebuilds the form whenever the profile changed, so it always opens
      // with your latest bio, name, major, and so on.
      key={JSON.stringify([
        profile.username,
        profile.display_name,
        profile.avatar_url,
        profile.major,
        profile.bio,
      ])}
      profile={profile}
      detailsReady={details.ready}
      suggested={suggested}
    />
  );
}
