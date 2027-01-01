import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loginPath } from "@/features/auth-social/return-path";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { getPlateCount, getProfileData, getProfileTab, profileSelection } from "@slopkins/core/profile/queries";
import { ProfileView } from "@/features/auth-social/profile/profile-view";
import { ProfileMessage, ProfileSkeleton } from "@/features/auth-social/profile/profile-shell";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Your profile · Slopkins" };

// /profile — your own profile. Sends you to log in if you aren't.
export default function MyProfilePage({ searchParams }: PageProps<"/profile">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <MyProfile searchParams={searchParams} />
    </Suspense>
  );
}

async function MyProfile({ searchParams }: Pick<PageProps<"/profile">, "searchParams">) {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  if (!user) redirect(loginPath("/profile"));

  // Your id is known already, so the tabs start loading alongside the header.
  const selection = profileSelection(await searchParams);
  const tabs = getProfileTab(supabase, user.id, user.id, selection);
  const [data, plates] = await Promise.all([
    getProfileData(supabase, { id: user.id }),
    getPlateCount(supabase, user.id),
  ]);
  if (!data) {
    return (
      <ProfileMessage
        title="Your profile isn't ready yet"
        body="Your account exists, but its profile couldn't be loaded. Try refreshing in a moment."
        linkHref="/feed"
        linkLabel="Go to feed"
      />
    );
  }

  return <ProfileView data={{ ...data, plates }} tabs={tabs} selection={selection} path="/profile" viewerId={user.id} isOwner />;
}
