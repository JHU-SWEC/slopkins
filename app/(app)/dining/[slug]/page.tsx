import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getHall, halls, type Hall } from "@/lib/halls";
import { addDays, canLogOn, formatDay, menuDays, pickMenuDate, todayISO } from "@/lib/dates";
import { servingNowIndex } from "@/lib/hours";
import { freshLeveringMenu, getMenus, listMenus, type MenuTab } from "@/lib/menus";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { PendingMealsList } from "@/features/ranking/components/PendingMeals";
import {
  getDishScoresByFoodId,
  getFavoriteFoodIds,
  getMealsWithPendingDishes,
  getWantToTryFoodIds,
} from "@/features/ranking/queries";
import { DayMenu, type MenuDay } from "./day-switcher";
import { HallFriends, HallHeading } from "./hall-heading";
import { MenuPicker } from "./menu-picker";
import { extendedScanTabEnabled, plateScanEnabled } from "@/features/plate-scan/flag";
import { plateBuilderEnabled } from "@/features/plate-builder/flag";
import { getFriendsByHall } from "@/features/dining/hall-summaries";
import { RawMeatAlerts, RawMeatHint } from "@/features/dining/raw-meat/alert-list";
import { getMyRawMeatReports, getRawMeatAlerts } from "@/features/dining/raw-meat/queries";

// Cache Components needs at least one param to prerender.
export function generateStaticParams() {
  return halls.map((hall) => ({ slug: hall.slug }));
}

// The Log page: one hall's menu for a day (today unless ?date= picks a day from
// last week through next week), from Nutrislice through the weekly cache in lib/menus.ts.
// The campus map is on /dining ("All halls").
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
  // from the shared menu cache, so this stays fast.
  await connection();
  const today = todayISO();
  // The BLC cafe's and the student center's menus are the same every day, so
  // they have no other days: always today (even arriving from another hall's
  // Friday), with no day picker.
  const fixedMenu = hall.source !== "nutrislice";
  const date = fixedMenu ? today : pickMenuDate((await searchParams).date, today);
  const days = fixedMenu ? [] : dayLinks(hall.slug, today);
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

  const [menus, scores, savedFoodIds, favoriteFoodIds, pending, rawMeatAlerts, myRawMeat] = await Promise.all([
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
    // Raw meat reports at this hall on this day (public), and which ones are yours.
    date <= today
      ? getRawMeatAlerts(supabase, date)
          .then((alerts) => alerts.filter((a) => a.hallSlug === hall.slug))
          .catch(() => [])
      : [],
    user && isToday ? getMyRawMeatReports(supabase, user.id, hall.slug, date).catch(() => []) : [],
  ]);
  const rawMeatCounts: Record<number, number> = {};
  for (const alert of rawMeatAlerts) rawMeatCounts[alert.foodId] = (rawMeatCounts[alert.foodId] ?? 0) + alert.reportCount;

  // The halls show at once; today's friends stream in without holding up the menu.
  const header = (
    <>
      <HallHeading date={isToday ? null : date} />
      {isToday && (
        <Suspense>
          <FriendsHere hall={hall} />
        </Suspense>
      )}
    </>
  );

  if (!menus.tabs) {
    console.warn("[dining]", menus.error?.message);
    return (
      <>
        {header}
        {days.length > 0 && (
          <div className="mt-6">
            <DayMenu days={days} date={date} />
          </div>
        )}
        <p className="mt-10 font-serif text-xl text-gray-500">
          Couldn&apos;t load {isToday ? "today's" : `${formatDay(date)}'s`} menu. Try again in a bit.
        </p>
      </>
    );
  }
  const tabs = menus.tabs;

  // Today opens on the meal being served now (or the next one that has food);
  // other days start on the first tab. Levering starts on its first kitchen;
  // the student center on the first stall open now (or opening next).
  const firstTab = isToday ? Math.max(servingNowIndex(hall.slug, tabs), 0) : 0;

  return (
    <>
      {header}
      <PendingMealsList meals={pending} />
      <RawMeatAlerts
        alerts={rawMeatAlerts}
        title={isToday ? "Raw meat reported today" : `Raw meat reported ${formatDay(date)}`}
      />
      {isToday && <RawMeatHint />}
      {/* Keyed by date so picking another day starts fresh. */}
      <MenuPicker
        key={date}
        days={days}
        hallSlug={hall.slug}
        hallName={hall.name}
        fixedMenu={fixedMenu}
        tabs={user ? listMenus(tabs) : withoutMacros(listMenus(tabs))}
        firstTab={firstTab}
        signedIn={!!user}
        canLog={canLogOn(date, today)}
        isToday={isToday}
        future={date > today}
        date={date}
        savedFoodIds={savedFoodIds}
        favoriteFoodIds={favoriteFoodIds}
        scores={scores}
        canScan={plateScanEnabled && isToday && !!user}
        extendedScanTabs={plateScanEnabled && isToday && user && (hall.slug !== "levering" || freshLeveringMenu(tabs)) ? tabs.filter((tab) =>
          extendedScanTabEnabled(hall.slug, tab.menuTypeSlug)).map((tab) => tab.menuTypeSlug) : []}
        canBuildPlate={plateBuilderEnabled}
        captureScanFixtures={process.env.VERCEL_ENV !== "production" && process.env.PLATE_SCAN_CAPTURE_FIXTURES === "1"}
        rawMeat={{ counts: rawMeatCounts, mine: myRawMeat }}
      />
    </>
  );
}

async function FriendsHere({ hall }: { hall: Hall }) {
  // Outside the catch: connection() defers this to request time by throwing during prerendering.
  await connection();
  const byHall = await getFriendsByHall().catch(() => null);
  return <HallFriends friends={byHall?.get(hall.slug) ?? []} />;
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

// Last week, this week and next week. Every day up to today can be logged;
// later days are for looking.
function dayLinks(slug: string, today: string): MenuDay[] {
  const relative: Record<string, string> = { [addDays(today, -1)]: "Yesterday", [today]: "Today", [addDays(today, 1)]: "Tomorrow" };
  return menuDays(today).map((day) => ({
    date: day,
    href: day === today ? `/dining/${slug}` : `/dining/${slug}?date=${day}`,
    label: relative[day] ?? formatDay(day, { weekday: "long" }),
    isToday: day === today,
  }));
}

function MenuFallback() {
  return (
    <>
      {/* Outside the pulse, so the hall names hold still while the menu loads. */}
      <HallHeading date={null} />
      <div className="animate-pulse">
        <div className="mt-6 h-9 w-72 rounded-full bg-gray-100" />
        <div className="mt-3 h-4 w-40 rounded-full bg-gray-100" />
        <div className="mt-12 space-y-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-4/5 rounded-full bg-gray-100" />
          ))}
        </div>
      </div>
    </>
  );
}
