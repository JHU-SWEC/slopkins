import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getHall, halls } from "@/lib/halls";
import { formatDay, menuDays, pickMenuDate, todayISO } from "@/lib/dates";
import { getMenus, listMenus, servingNowIndex, type MenuTab } from "@/lib/menus";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { getDishScoresByFoodId, getFavoriteFoodIds, getWantToTryFoodIds } from "@/features/ranking/queries";
import { DaySwitcher, type MenuDay } from "./day-switcher";
import { MenuPicker } from "./menu-picker";
import { plateScanEnabled } from "@/features/plate-scan/flag";
import { PAGE_TITLE } from "@/lib/ui";

// Cache Components needs at least one param to prerender.
export function generateStaticParams() {
  return halls.map((hall) => ({ slug: hall.slug }));
}

// A day's menu for this hall (today unless ?date= picks a day in the coming
// week), from Nutrislice through the weekly cache in lib/menus.ts.
export default function HallMenuPage({ params, searchParams }: PageProps<"/dining/[slug]">) {
  return (
    <div className="text-heritage-blue dark:text-white">
      <Link href="/dining" className="text-sm text-gray-500 hover:text-gray-700">
        ‹ Dining halls
      </Link>
      {/* params is URL data, so it streams in behind Suspense for instant navigation. */}
      <Suspense fallback={<MenuFallback />}>
        <HallMenu params={params} searchParams={searchParams} />
      </Suspense>
    </div>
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

  // Anyone can read the menu. Signed-in people can also log and rank, see
  // macros, bookmark Want to try and favorite dishes (both already filled in
  // for their dishes).
  const supabase = await createClient();
  const user = await getSignedInUser(supabase)
    .then(({ data }) => data.user)
    .catch(() => null);
  const savedFoodIds = user ? getWantToTryFoodIds(supabase, user.id).catch(() => null) : null;
  const favoriteFoodIds = user ? getFavoriteFoodIds(supabase, user.id).catch(() => null) : null;

  let tabs;
  try {
    tabs = await getMenus(hall, date);
  } catch (error) {
    console.warn("[dining]", (error as Error).message);
    return (
      <>
        <h1 className={`mt-2 ${PAGE_TITLE}`}>{hall.name}</h1>
        <DaySwitcher days={dayLinks(hall.slug, today)} date={date}>
          <p className="mt-6 text-gray-500">
            Couldn&apos;t load {isToday ? "today's" : `${formatDay(date)}'s`} menu. Try again in a bit.
          </p>
        </DaySwitcher>
      </>
    );
  }

  // Each item's score from everyone's ranked plates. Missing scores just don't show.
  const scores = await getDishScoresByFoodId(
    supabase,
    tabs.flatMap((t) => t.dishes.map((dish) => dish.id)),
  ).catch(() => ({}));

  // Today opens on the meal being served now (or the next one that has food);
  // other days start on the first tab. Halls without meals (Levering) start on
  // their first kitchen.
  const firstTab = isToday ? Math.max(servingNowIndex(tabs), 0) : 0;

  return (
    <>
      <h1 className={`mt-2 ${PAGE_TITLE}`}>{hall.name}</h1>
      <p className="mt-1 text-gray-500">
        {!user
          ? "Log in to see macros and to log and rank what you ate."
          : isToday
          ? "Select everything you ate."
          : `Plan ahead for ${formatDay(date, { weekday: "long" })}. You can log it that day.`}
      </p>
      <DaySwitcher days={dayLinks(hall.slug, today)} date={date}>
        {/* Keyed by date so picking another day starts a fresh meal. */}
        <MenuPicker
          key={date}
          hallSlug={hall.slug}
          tabs={user ? listMenus(tabs) : withoutMacros(listMenus(tabs))}
          firstTab={firstTab}
          signedIn={!!user}
          canLog={isToday}
          date={date}
          savedFoodIds={await savedFoodIds}
          favoriteFoodIds={await favoriteFoodIds}
          scores={scores}
          canScan={plateScanEnabled && isToday && !!user}
        />
      </DaySwitcher>
    </>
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

// Today and the next few days. Future days can be browsed and planned, not logged.
function dayLinks(slug: string, today: string): MenuDay[] {
  return menuDays(today).map((day, i) => ({
    date: day,
    href: day === today ? `/dining/${slug}` : `/dining/${slug}?date=${day}`,
    top: i === 0 ? "Today" : formatDay(day, { month: undefined, day: undefined }),
    number: formatDay(day, { weekday: undefined, month: undefined }),
  }));
}

function MenuFallback() {
  return (
    <div className="mt-2 animate-pulse">
      <div className="h-8 w-32 rounded bg-gray-200" />
      <div className="mt-6 h-9 w-full rounded-full bg-gray-100" />
      <div className="mt-6 h-40 w-full rounded-2xl bg-gray-100" />
    </div>
  );
}
