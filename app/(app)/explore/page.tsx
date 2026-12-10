import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import SlopOfTheWeek from "@/features/dining/slop-of-the-week";
import { DishList, DishListSkeleton } from "@/features/dining/dish-list";
import { searchDishes } from "@/features/dining/queries";
import { PeopleList } from "@/features/auth-social/social/people-list";
import { LeaderboardList } from "@/features/auth-social/social/leaderboard";
import { getActiveProfiles, getLeaderboard, searchProfiles } from "@/features/auth-social/social/queries";
import { RankedTodayList } from "@/features/ranking/components/ranked-today";
import { getRankedToday } from "@/features/ranking/queries";
import { SearchBox } from "@/features/auth-social/social/search-box";
import { connection } from "next/server";
import { EmptyState, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Explore · Slopkins" };

type Group = "people" | "dishes";

/** Rows shown per section (and per result group) before "See all". */
const SHOWN = 5;

// /explore?q=...[&show=people|dishes] — find people and dishes. (/search redirects here.)
// Before you type: Slop of the Week, plates ranked today, the leaderboard, then people to follow.
export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const params = searchParams.then(({ q, show }) => ({
    q: typeof q === "string" ? q.trim() : "",
    show: show === "people" || show === "dishes" ? (show as Group) : null,
  }));
  return (
    <div>
      <h1 className={PAGE_TITLE}>Explore</h1>
      <div className="mt-6">
        <Suspense fallback={<SearchBox initialQuery="" />}>
          {params.then(({ q }) => (
            <SearchBox initialQuery={q} />
          ))}
        </Suspense>
      </div>
      <Suspense fallback={<Section title="Results"><DishListSkeleton /></Section>}>
        {params.then(({ q, show }) => (q ? <SearchResults query={q} show={show} /> : <Discover />))}
      </Suspense>
    </div>
  );
}

/** Before you type. Each section streams in on its own, so none waits for another. */
function Discover() {
  return (
    <>
      <Suspense>
        <SlopOfTheWeek />
      </Suspense>
      <Suspense>
        <RankedToday />
      </Suspense>
      <Suspense>
        <Leaderboard />
      </Suspense>
      <Suspense>
        <SuggestedPeople />
      </Suspense>
    </>
  );
}

/** The latest plates anyone ranked today. Left out until someone does. */
async function RankedToday() {
  // Reads today's date, which needs a real request.
  await connection();
  const plates = await getRankedToday(await createClient(), SHOWN);
  if (plates.length === 0) return null;
  return (
    <Section title="Ranked today">
      <RankedTodayList plates={plates} />
    </Section>
  );
}

/** Who ranked the most plates, all time. */
async function Leaderboard() {
  // Reads who's signed in, which needs a real request.
  await connection();
  const supabase = await createClient();
  const [entries, signedIn] = await Promise.all([getLeaderboard(supabase, SHOWN), getSignedInUser(supabase)]);
  const viewerId = signedIn.data.user?.id ?? null;
  // Couldn't load: leave the section out rather than break the page.
  if (!entries) return null;
  return (
    <Section title="Leaderboard">
      {entries.length > 0 ? (
        <LeaderboardList entries={entries} viewerId={viewerId} />
      ) : (
        <p className="border-y border-gray-200 px-4 py-3.5 text-sm text-gray-500">
          No plates ranked yet.
        </p>
      )}
    </Section>
  );
}

async function SuggestedPeople() {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  const viewerId = user?.id ?? null;
  // People who ranked the most plates this week. Nobody left to suggest (you
  // follow everyone): leave the section out.
  const people = await getActiveProfiles(supabase, viewerId, SHOWN);
  if (people.length === 0) return null;
  return (
    <Section title="Suggested for you">
      <PeopleList people={people} viewerId={viewerId} empty="" />
    </Section>
  );
}

async function SearchResults({ query, show }: { query: string; show: Group | null }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  const viewerId = user?.id ?? null;
  const [people, dishes] = await Promise.all([
    show === "dishes" ? [] : searchProfiles(supabase, query, viewerId),
    show === "people" ? [] : searchDishes(supabase, query),
  ]);

  if (people.length === 0 && dishes.length === 0) {
    return (
      <EmptyState className="mt-6">
        {show === "people" ? "No one" : show === "dishes" ? "No dishes" : "Nothing"} matches &ldquo;{query}&rdquo;.
      </EmptyState>
    );
  }

  const q = encodeURIComponent(query);
  // One group in full (?show=…), else a few of each with a link to the rest.
  const shown = (n: number) => (show ? n : SHOWN);
  const more = (group: Group, n: number) =>
    show ? { label: "All results", href: `/explore?q=${q}` } : n > SHOWN ? { label: "See all", href: `/explore?q=${q}&show=${group}` } : undefined;

  return (
    <div aria-live="polite">
      {people.length > 0 && (
        <Section title="People" more={more("people", people.length)}>
          <PeopleList people={people.slice(0, shown(people.length))} viewerId={viewerId} empty="" />
        </Section>
      )}
      {dishes.length > 0 && (
        <Section title="Dishes" more={more("dishes", dishes.length)}>
          <DishList dishes={dishes.slice(0, shown(dishes.length))} />
        </Section>
      )}
    </div>
  );
}

/** A section of the page: serif heading, an optional quiet link on the right, then its list. */
function Section({
  title,
  more,
  children,
}: {
  title: string;
  more?: { label: string; href: string };
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-[1.2rem] leading-none">{title}</h2>
        {more && (
          <Link href={more.href} className="text-sm text-gray-500 transition hover:text-foreground">
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
