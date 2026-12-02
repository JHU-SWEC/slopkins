import type { Metadata } from "next";
import { Suspense } from "react";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import SlopOfTheWeek from "@/features/dining/slop-of-the-week";
import { PeopleList } from "@/features/auth-social/social/people-list";
import { getActiveProfiles, searchProfiles } from "@/features/auth-social/social/queries";
import { SearchBox } from "@/features/auth-social/social/search-box";
import { connection } from "next/server";
import { PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Explore · Slopkins" };

// /explore?q=... — find people by name or username. (/search redirects here.)
export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const query = searchParams.then(({ q }) => (typeof q === "string" ? q : ""));
  return (
    <div className="text-heritage-blue dark:text-white">
      <h1 className={PAGE_TITLE}>Explore</h1>

      {/* Section 1: Find friends (search, then suggested people). Section 2: Slop of
          the Week, before you type. */}
      <h2 className="mb-3 mt-6 text-lg font-bold tracking-tight">Find friends</h2>
      <Suspense fallback={<SearchBox initialQuery="" />}>
        {query.then((q) => (
          <SearchBox initialQuery={q} />
        ))}
      </Suspense>
      <Suspense fallback={<div className="mt-6 h-64 animate-pulse rounded-2xl bg-gray-100 dark:bg-white/10" />}>
        {query.then((q) => (
          <Results query={q} />
        ))}
      </Suspense>
      {/* This week's best dish, slop and top hall; hides while searching and
          until enough plates are ranked. A sibling of Results, not inside it,
          so it loads alongside the people list instead of after it. */}
      <Suspense>{query.then((q) => (q.trim() ? null : <SlopOfTheWeek />))}</Suspense>
    </div>
  );
}

const PEOPLE_SHOWN = 5;

async function Results({ query }: { query: string }) {
  // Wait for the real request: the sign-in check reads the clock, which Next.js
  // doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await getSignedInUser(supabase);
  const viewerId = user?.id ?? null;

  // Before you type: people who ranked the most plates this week, so there's someone worth following
  // (kept short so Slop of the Week stays in view), then Slop of the Week.
  if (!query.trim()) {
    const active = await getActiveProfiles(supabase, viewerId, PEOPLE_SHOWN);
    // Nobody left to suggest (you follow everyone): leave the section out
    // rather than show an empty box.
    if (active.length === 0) return null;
    return (
      <section className="mt-5">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-gray-400">Suggested for you</h3>
        <div className="mt-1">
          <PeopleList people={active} viewerId={viewerId} empty="" />
        </div>
      </section>
    );
  }

  const people = await searchProfiles(supabase, query, viewerId);
  return (
    <section className="mt-6" aria-live="polite">
      <h2 className="sr-only">Results</h2>
      <PeopleList people={people} viewerId={viewerId} empty={`No one matches "${query.trim()}".`} />
    </section>
  );
}
