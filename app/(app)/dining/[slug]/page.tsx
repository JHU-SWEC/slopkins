import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getHall, halls, type Hall } from "@/lib/halls";
import { formatDay, menuDays, pickMenuDate, todayISO } from "@/lib/dates";
import { getMenus, listMenus, servingNowIndex, type MenuTab } from "@/lib/menus";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { PendingMealsList } from "@/features/ranking/components/PendingMeals";
import {
  getDishScoresByFoodId,
  getFavoriteFoodIds,
  getMealsWithPendingDishes,
  getWantToTryFoodIds,
} from "@/features/ranking/queries";
import { DayMenu, type MenuDay } from "./day-switcher";
import { MenuPicker } from "./menu-picker";
import { RememberHall } from "./remember-hall";
import { plateScanEnabled } from "@/features/plate-scan/flag";

// Cache Components needs at least one param to prerender.
export function generateStaticParams() {
  return halls.map((hall) => ({ slug: hall.slug }));
}

// The Log page: one hall's menu for a day (today unless ?date= picks a day in
// the coming week), from Nutrislice through the weekly cache in lib/menus.ts.
// /dining sends you here, to the hall you last opened (see proxy.ts).
export default function HallMenuPage({ params, searchParams }: PageProps<"/dining/[slug]">) {
  return (
    // params is URL data, so it streams in behind Suspense for instant navigation.
    <Suspense fallback={<MenuFallback />}>
      <HallMenu params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function HallMenu({
  params,
  searchParams,
}: {
  params: PageProps<"/dining/[slug]">["params"];
  searchParams: PageProps<"/dining/[slug]">["searchParams"];
}) {
  const { slug } = await params;
  const hall = getHall(slug);
  if (!hall) notFound();

  // Render per request so "today" is always current. The menu itself comes
  // from the weekly cache, so this stays fast.
  await connection();
  const today = todayISO();
  const date = pickMenuDate((await searchParams).date, today);
  const isToday = date === today;

  // Everything here runs at once: the menu (cached) and the sign-in check
  // (local, no network) start together; the user's own reads start the moment
  // the user is known, and the scores the moment the menu is.
  const menusPromise = getMenus(hall, date).then(
    (tabs) => ({ tabs, error: null }),
    (error: Error) => ({ tabs: null, error }),
  );
  const supabase = await createClient();
  const user = await getSignedInUser(supabase)
    .then(({ data }) => data.user)
    .catch(() => null);

  const [menus, scores, savedFoodIds, favoriteFoodIds, pending] = await Promise.all([
    menusPromise,
    // Every item's score from everyone's ranked plates; missing ones just don't show.
    menusPromise.then(({ tabs }) =>
      tabs
        ? getDishScoresByFoodId(supabase, tabs.flatMap((t) => t.dishes.map((dish) => dish.id))).catch(() => ({}))
        : {},
    ),
    user ? getWantToTryFoodIds(supabase, user.id).catch(() => null) : null,
    user ? getFavoriteFoodIds(supabase, user.id).catch(() => null) : null,
    // Plates saved before ranking was required, still waiting (usually none).
    user && isToday ? getMealsWithPendingDishes(supabase, user.id).catch(() => []) : [],
  ]);

  const header = (
    <>
      <RememberHall slug={hall.slug} />
      <HallTabs current={hall} date={isToday ? null : date} />
    </>
  );

  if (!menus.tabs) {
    console.warn("[dining]", menus.error?.message);
    return (
      <>
        {header}
        <div className="mt-6">
          <DayMenu days={dayLinks(hall.slug, today)} date={date} />
        </div>
        <p className="mt-10 font-serif text-2xl text-gray-500">
          Couldn&apos;t load {isToday ? "today's" : `${formatDay(date)}'s`} menu. Try again in a bit.
        </p>
      </>
    );
  }
  const tabs = menus.tabs;

  // Today opens on the meal being served now (or the next one that has food);
  // other days start on the first tab. Levering starts on its first kitchen.
  const firstTab = isToday ? Math.max(servingNowIndex(tabs), 0) : 0;

  return (
    <>
      {header}
      <PendingMealsList meals={pending} />
      {/* Keyed by date so picking another day starts fresh. */}
      <MenuPicker
        key={date}
        days={dayLinks(hall.slug, today)}
        hallSlug={hall.slug}
        hallName={hall.name}
        tabs={user ? listMenus(tabs) : withoutMacros(listMenus(tabs))}
        firstTab={firstTab}
        signedIn={!!user}
        canLog={isToday}
        date={date}
        savedFoodIds={savedFoodIds}
        favoriteFoodIds={favoriteFoodIds}
        scores={scores}
        canScan={plateScanEnabled && isToday && !!user}
      />
    </>
  );
}

/** The three halls as plain words; the current one in ink. Keeps the picked day. */
function HallTabs({ current, date }: { current?: Hall; date: string | null }) {
  return (
    <nav aria-label="Dining hall" className="flex items-center gap-5 pr-24 md:pr-0">
      {halls.map((hall) => (
        <Link
          key={hall.slug}
          href={date ? `/dining/${hall.slug}?date=${date}` : `/dining/${hall.slug}`}
          aria-current={hall.slug === current?.slug ? "page" : undefined}
          className={`py-2.5 text-[15px] transition ${
            hall.slug === current?.slug ? "text-foreground" : "text-gray-400 hover:text-gray-600"
          }`}
        >
          {hall.name}
        </Link>
      ))}
    </nav>
  );
}

// Signed-out visitors get names, stations and tags only; the macros never
// reach their browser.
function withoutMacros(tabs: MenuTab[]): MenuTab[] {
  return tabs.map((tab) => ({
    ...tab,
    dishes: tab.dishes.map((dish) => ({
      ...dish,
      calories: null,
      nutrition: Object.fromEntries(Object.keys(dish.nutrition).map((key) => [key, null])) as MenuTab["dishes"][number]["nutrition"],
      servingSize: null,
      servingGrams: null,
    })),
  }));
}

// Today and the coming week. Future days can be browsed, not logged.
function dayLinks(slug: string, today: string): MenuDay[] {
  return menuDays(today).map((day, i) => ({
    date: day,
    href: day === today ? `/dining/${slug}` : `/dining/${slug}?date=${day}`,
    label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : formatDay(day, { weekday: "long" }),
  }));
}

function MenuFallback() {
  return (
    <div className="animate-pulse">
      <HallTabs date={null} />
      <div className="mt-6 h-9 w-72 rounded-full bg-gray-100" />
      <div className="mt-3 h-4 w-40 rounded-full bg-gray-100" />
      <div className="mt-12 space-y-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-8 w-4/5 rounded-full bg-gray-100" />
        ))}
      </div>
    </div>
  );
}
