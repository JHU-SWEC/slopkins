import Link from "next/link";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { ProfileMessage } from "../profile/profile-shell";
import { getBasicProfile } from "../profile/queries";
import { shownName } from "../profile/shared";
import { FollowTabs } from "./follow-tabs";
import { PeopleList } from "./people-list";
import { getFollowCounts, getFollowList } from "./queries";
import { connection } from "next/server";
import { PAGE_TITLE } from "@/lib/ui";

// /u/<username>/followers and /u/<username>/following.
// Like Instagram: two tabs at the top, a list of people underneath.
export async function FollowListPage({
  username,
  kind,
}: {
  username: string;
  kind: "followers" | "following";
}) {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    profile,
  ] = await Promise.all([getSignedInUser(supabase), getBasicProfile(supabase, { username })]);

  if (!profile) {
    return (
      <ProfileMessage
        title="Profile not found"
        body={`There's no one called @${username} on Slopkins.`}
        linkHref="/explore"
        linkLabel="Search people"
      />
    );
  }

  const viewerId = user?.id ?? null;
  // Both lists at once (each is capped at LIST_LIMIT), so the tabs switch
  // without going back to the server.
  const [counts, followers, following] = await Promise.all([
    getFollowCounts(supabase, profile.id),
    getFollowList(supabase, profile.id, "followers", viewerId),
    getFollowList(supabase, profile.id, "following", viewerId),
  ]);
  const isMe = profile.id === viewerId;

  return (
    <div className="text-heritage-blue dark:text-white">
      <Link
        href={`/u/${profile.username}`}
        className="text-sm font-semibold underline-offset-2 hover:underline"
      >
        ‹ Back to profile
      </Link>
      <h1 className={`mt-3 break-words ${PAGE_TITLE}`}>{shownName(profile)}</h1>
      {profile.display_name && <p className="text-gray-500">@{profile.username}</p>}

      <FollowTabs
        username={profile.username}
        initial={kind}
        tabs={[
          {
            id: "followers",
            label: `${counts.followers} ${counts.followers === 1 ? "Follower" : "Followers"}`,
            panel: (
              <PeopleList
                people={followers}
                viewerId={viewerId}
                empty={isMe ? "No followers yet. Share your profile so friends can find you." : "No followers yet."}
              />
            ),
          },
          {
            id: "following",
            label: `${counts.following} Following`,
            panel: (
              <PeopleList
                people={following}
                viewerId={viewerId}
                empty={isMe ? "You aren't following anyone yet." : "Not following anyone yet."}
                emptyAction={isMe ? { label: "Find people to follow", href: "/explore" } : undefined}
              />
            ),
          },
        ]}
      />
    </div>
  );
}
