import type { Metadata } from "next";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import {
  getBasicProfile,
  getProfileData,
  getPlateCount,
  getProfileTab,
  profileSelection,
} from "@/features/auth-social/profile/queries";
import { getRelationships } from "@/features/auth-social/social/queries";
import { didIBlock } from "@/features/auth-social/safety/queries";
import { ProfileView } from "@/features/auth-social/profile/profile-view";
import { ProfileMessage, ProfileSkeleton } from "@/features/auth-social/profile/profile-shell";
import { connection } from "next/server";

// Each profile gets its own title, e.g. "Jennifer (@jeli) · Slopkins", which
// link previews show next to the image from opengraph-image.tsx.
export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  // Same as the page below: the Supabase client reads the clock, which
  // Next.js doesn't allow while preparing pages ahead of time.
  await connection();
  const profile = await getBasicProfile(await createClient(), { username: decodeURIComponent(username) });
  if (!profile) return { title: "Profile not found · Slopkins" };
  const handle = `@${profile.username}`;
  const name = profile.display_name?.trim();
  return {
    title: name ? `${name} (${handle}) · Slopkins` : `${handle} · Slopkins`,
    description: `See what ${name || handle} is eating at JHU's dining halls on Slopkins.`,
  };
}

// /u/<username> — anyone's profile. This is the link the Share button gives out.
export default function UserProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      {params.then(({ username }) => (
        <UserProfile username={decodeURIComponent(username)} searchParams={searchParams} />
      ))}
    </Suspense>
  );
}

async function UserProfile({ username, searchParams }: { username: string } & Pick<PageProps<"/u/[username]">, "searchParams">) {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    data,
  ] = await Promise.all([getSignedInUser(supabase), getProfileData(supabase, { username })]);

  if (!data) {
    return (
      <ProfileMessage
        title="Profile not found"
        body={`There's no one called @${username} on Slopkins.`}
        linkHref="/feed"
        linkLabel="Go to feed"
      />
    );
  }

  const viewerId = user?.id ?? null;
  const isOwner = data.profile.id === viewerId;
  // Start everything under the header now; it streams in on its own.
  const selection = profileSelection(await searchParams);
  const tabs = getProfileTab(supabase, data.profile.id, viewerId, selection);
  // The header still needs their plate count and whether you follow each other.
  const [plates, { iFollow, followsMe }, iBlocked] = await Promise.all([
    getPlateCount(supabase, data.profile.id),
    getRelationships(supabase, viewerId, [data.profile.id]),
    didIBlock(supabase, viewerId, data.profile.id),
  ]);

  return (
    <ProfileView
      data={{ ...data, plates }}
      tabs={tabs}
      selection={selection}
      path={`/u/${encodeURIComponent(data.profile.username)}`}
      viewerId={viewerId}
      isOwner={isOwner}
      viewer={{
        signedIn: viewerId !== null,
        iFollow: iFollow.has(data.profile.id),
        followsMe: followsMe.has(data.profile.id),
        iBlocked,
      }}
    />
  );
}
