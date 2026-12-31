import { DeveloperBadge } from "./developer-badge";
import { ProfileBadges } from "@/features/badges/profile-badges";
import { ProfilePresets } from "@/features/presets/profile-presets";
import Link from "next/link";
import { Suspense } from "react";
import { Eatmap } from "@/features/ranking/components/eatmap";
import { RankingsList } from "@/features/ranking/components/rankings-list";
import { PaginatedBookmarks } from "@/features/ranking/components/WantToTry";
import { button } from "@/lib/ui";
import { ProfileTabs } from "./profile-tabs";
import { ProfilePosts } from "./profile-posts";
import { FollowButton } from "../social/follow-button";
import { Avatar } from "./avatar";
import { ShareButton } from "./share-button";
import { SafetyMenu } from "../safety/safety-menu";
import { UnblockButton } from "../safety/unblock-button";
import type { getProfileTab, profileSelection } from "@slopkins/core/profile/queries";
import { avatarSrc } from "./shared";
import { isPlaceholderUsername, shownName, type ProfileData } from "@slopkins/core/profile/shared";

/** How the person looking at the page relates to this profile. */
export type Viewer = {
  signedIn: boolean;
  iFollow: boolean;
  followsMe: boolean;
  /** You blocked them: Unblock replaces Follow, and their posts are hidden from you. */
  iBlocked?: boolean;
};

// The whole profile page. `isOwner` = you're looking at your own profile,
// which adds Edit, your own ranked list, and "add something" hints. Anyone else
// sees a Follow button instead.
//
// The header renders as soon as its one query is back; the tabs' data
// (`tabs`, already loading) streams in under it, so the page never waits on
// the slowest list.
export function ProfileView({
  data,
  tabs,
  selection,
  path,
  viewerId,
  isOwner,
  viewer = { signedIn: false, iFollow: false, followsMe: false },
}: {
  data: ProfileData;
  /** Everything under the header, started before the header was ready. */
  tabs: ReturnType<typeof getProfileTab>;
  selection: ReturnType<typeof profileSelection>;
  path: string;
  viewerId: string | null;
  isOwner: boolean;
  viewer?: Viewer;
}) {
  const { profile } = data;
  const name = shownName(profile);

  return (
    // On phones the ?, settings, and bell buttons float at the top right
    // (top-3, 36px tall, so they end 48px down). Main's py-8 starts the page at
    // 32px; pt-6 pushes it to 56px so the header starts just below them.
    // Laptops have no floating buttons (they're in the sidebar).
    <div className="winter-flush pt-6 text-heritage-blue md:pt-0 dark:text-white">
      {/* New accounts start with a placeholder username; nudge them to pick a real one. */}
      {isOwner && isPlaceholderUsername(profile.username) && (
        // One quiet line, like the empty states: no colored block.
        <Link
          href="/profile/edit"
          className="mb-4 flex items-center justify-between gap-3 border-b border-gray-200 pb-3 text-sm transition hover:text-brand"
        >
          <span>
            <span className="font-semibold">Finish your profile:</span>{" "}
            <span className="text-gray-500">add a photo and pick your username.</span>
          </span>
          <span aria-hidden="true" className="font-semibold text-brand">
            ›
          </span>
        </Link>
      )}

      {/* ---------- 1. Header ----------
          Phones (like Instagram's app):    Laptops (like Instagram and X on the web):
            photo  name                        photo  name ............ [Edit] [Share]
                   @username                          @username
            bio                                       48 plates  212 followers  …
            48 plates  212 followers  …               bio
            [ Edit profile ] [ Share ]
          One set of elements, placed by grid areas, so nothing renders twice.
          Margins rather than row gaps, so a missing bio leaves no hole. */}
      <section
        className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 pt-2 [grid-template-areas:'photo_name'_'bio_bio'_'stats_stats'_'actions_actions'_'note_note'] md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-start md:gap-x-8 md:[grid-template-areas:'photo_name_actions'_'photo_stats_stats'_'photo_bio_bio'_'photo_note_note']"
      >
        <div className={`relative rounded-full [grid-area:photo] ${profile.profile_skin_enabled
          ? "ring-2 ring-brand ring-offset-4 ring-offset-background"
          : "ring-1 ring-gray-200"}`}>
          <Avatar
            src={avatarSrc(profile.avatar_url)}
            name={name}
            size={128}
            eager
            className="size-20 text-[2rem] md:size-32 md:text-[3.25rem]"
          />
          {isOwner && <span className="winter-wreath" aria-hidden="true" />}
        </div>

        <div className="min-w-0 [grid-area:name] md:pt-1">
          {/* Long names wrap to a second line instead of cutting off. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="line-clamp-2 break-words font-serif text-[1.75rem] font-normal leading-none text-foreground md:text-[2rem]">{name}</h1>
            {profile.is_developer && <DeveloperBadge />}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500">
            {/* "@maya · Junior · Computer Science". The name above is the username when there's no display name. */}
            {(profile.display_name || profile.grade || profile.major) && (
              <span className="min-w-0 break-words">
                {[profile.display_name && `@${profile.username}`, profile.grade, profile.major].filter(Boolean).join(" · ")}
              </span>
            )}
            {/* Only once you follow back: until then the button says "Follow back". */}
            {!isOwner && viewer.followsMe && viewer.iFollow && (
              <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600">
                Follows you
              </span>
            )}
          </p>
        </div>

        {/* Only if they've written one. */}
        {profile.bio && <p className="mt-4 whitespace-pre-line text-sm text-gray-700 [grid-area:bio] md:mt-3">{profile.bio}</p>}

        {/* Stats, like the counts on an Instagram profile. */}
        <div aria-label="Stats" className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm [grid-area:stats] md:mt-3">
          <Stat value={data.plates} label={data.plates === 1 ? "plate" : "plates"} />
          <Stat
            value={data.followers}
            label={data.followers === 1 ? "follower" : "followers"}
            href={`/u/${profile.username}/followers`}
          />
          <Stat value={data.following} label="following" href={`/u/${profile.username}/following`} />
        </div>

        {/* Edit profile (yours) or Follow (anyone else's), then Share. Two equal
            halves on phones; sized to their labels beside the name on laptops. */}
        <div data-tour="profile-actions" className="mt-4 flex gap-3 [grid-area:actions] md:mt-0 md:gap-2 md:pt-1 [&>*]:flex-1 md:[&>*]:flex-none">
          {isOwner ? (
            <Link href="/profile/edit" className={button("secondary", { size: "sm" })}>
              Edit profile
            </Link>
          ) : viewer.iBlocked ? (
            <div className="md:min-w-28">
              <UnblockButton targetId={profile.id} />
            </div>
          ) : (
            <div className="md:min-w-28">
              <FollowButton
                targetId={profile.id}
                username={profile.username}
                following={viewer.iFollow}
                followsMe={viewer.followsMe}
                signedIn={viewer.signedIn}
                size="block"
              />
            </div>
          )}
          <ShareButton username={profile.username} className={`w-full cursor-pointer ${button("secondary", { size: "sm" })}`} />
          {/* Report and Block, on anyone else's profile. Its own size, not a third half. */}
          {!isOwner && viewer.signedIn && (
            <div className="flex-none! md:-ml-1">
              <SafetyMenu
                target={{ kind: "profile", id: profile.id }}
                person={{ id: profile.id, username: profile.username }}
                blocked={viewer.iBlocked}
                align="right"
                buttonClassName="grid size-9 place-items-center rounded-full border border-gray-200 text-lg leading-none text-gray-500 transition hover:bg-gray-100"
              />
            </div>
          )}
        </div>
        {viewer.iBlocked && (
          <p className="mt-3 text-sm text-gray-500 [grid-area:note]">
            You blocked @{profile.username}. You won&apos;t see each other&apos;s posts or comments, and they can&apos;t see
            your profile.
          </p>
        )}
      </section>

      {/* Badges load on their own so the header never waits on them. */}
      <Suspense fallback={null}>
        <ProfileBadges userId={profile.id} isOwner={isOwner} />
      </Suspense>

      {/* Your plate presets: private, so only on your own profile. */}
      {isOwner && (
        <Suspense fallback={null}>
          <ProfilePresets userId={profile.id} />
        </Suspense>
      )}

      {/* ---------- 2. Tabs: Activity (posts by date), Rankings (your list, best first), Want to Try ---------- */}
      <Suspense fallback={<TabsSkeleton />}>
        <ProfileTabs active={selection.tab} path={path}>
          <ProfileTabsSection tabs={tabs} isOwner={isOwner} viewerId={viewerId} username={profile.username} path={path} />
        </ProfileTabs>
      </Suspense>
    </div>
  );
}

async function ProfileTabsSection({
  tabs,
  isOwner,
  viewerId,
  username,
  path,
}: {
  tabs: ReturnType<typeof getProfileTab>;
  isOwner: boolean;
  viewerId: string | null;
  username: string;
  path: string;
}) {
  const result = await tabs;
  const endpoint = `/u/${encodeURIComponent(username)}/profile-list`;
  const scope = `${username}:${viewerId}`;
  if (result.tab === "rankings") {
    const nextOrder = result.order === "best" ? "worst" : "best";
    return <RankingsList key={`${scope}:${result.order}:${result.rankings.revision}`} initial={result.rankings}
      isOwner={isOwner} order={result.order} endpoint={`${endpoint}?order=${result.order}`}
      switchHref={`${path}?tab=rankings&order=${nextOrder}`} />;
  }
  if (result.tab === "want-to-try") {
    return <PaginatedBookmarks key={scope} dishes={result.dishes} plates={result.plates} isOwner={isOwner} endpoint={endpoint} />;
  }
  return (
    <>
      <Eatmap key={`${scope}:${result.eatmap.today}`} data={result.eatmap} endpoint={endpoint} />
      <ProfilePosts list={result.posts} isOwner={isOwner} viewerId={viewerId} username={username} />
    </>
  );
}

/** The tab bar and a few gray rows, while the tabs' data streams in. */
function TabsSkeleton() {
  return (
    <div className="animate-pulse" aria-label="Loading">
      <div className="-mx-4 mt-6 flex gap-2 border-b border-gray-200 px-4 py-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="mx-auto h-4 w-20 rounded bg-gray-100" />
        ))}
      </div>
      <div className="mt-4 h-28 rounded-2xl bg-gray-100" />
      <div className="mt-4 h-48 rounded-2xl bg-gray-100" />
    </div>
  );
}

// ---------- Small building blocks used above ----------

// One number in the header's stat row. With `href`, it's a link (like tapping
// "Followers" on Instagram).
function Stat({ value, label, href }: { value: number | string; label?: string; href?: string }) {
  const inner = (
    <>
      <span className="font-bold text-gray-900">{value}</span>
      {label && <span className="text-gray-500"> {label}</span>}
    </>
  );
  return href ? (
    <Link href={href} className="whitespace-nowrap transition hover:opacity-70">
      {inner}
    </Link>
  ) : (
    <span className="whitespace-nowrap">{inner}</span>
  );
}
