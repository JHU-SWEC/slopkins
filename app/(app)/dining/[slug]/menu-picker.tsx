"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { dishCandidates } from "@/features/plate-scan/candidates";
import { useMealPhoto } from "@/features/ranking/components/meal-photo-picker";
import { saveDraft, type MealDishSource } from "@/features/ranking/draft";
import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { FavoriteToggle } from "@/features/ranking/components/favorite-toggle";
import { WantToTryToggle } from "@/features/ranking/components/want-to-try-buttons";
import type { DishScore } from "@/features/ranking/queries";
import { RARITIES, rarityOf } from "@/features/ranking/rarity";
import { bandOf, formatScore } from "@/features/ranking/score";
import { currentMeal, formatDay } from "@/lib/dates";
import type { HallSlug } from "@/lib/halls";
import type { MenuDish, MenuTab, Nutrition } from "@/lib/menus";
import { mealTotals, nutritionFor, type Basis } from "@/lib/nutrition";
import { DayMenu, type MenuDay } from "./day-switcher";
import { NutritionFacts } from "./nutrition-facts";
import { useShowMacros } from "../use-macros";

// The plate scanner's UI, loaded only once the camera button is tapped.
const ScanPlate = dynamic(() => import("@/features/plate-scan/scan-plate"), { ssr: false });

type SortKey = "menu" | "calories" | "protein" | "carbs" | "fat" | "sugar" | "fiber" | "sodium";

// With macros on, the menu can be ranked by a nutrient instead (best first).
const SORTS: { key: SortKey; label: string; unit: string; desc: boolean }[] = [
  { key: "menu", label: "Best first", unit: "", desc: false },
  { key: "protein", label: "Most protein", unit: "g protein", desc: true },
  { key: "calories", label: "Fewest calories", unit: " cal", desc: false },
  { key: "carbs", label: "Fewest carbs", unit: "g carbs", desc: false },
  { key: "fat", label: "Least fat", unit: "g fat", desc: false },
  { key: "sugar", label: "Least sugar", unit: "g sugar", desc: false },
  { key: "fiber", label: "Most fiber", unit: "g fiber", desc: true },
  { key: "sodium", label: "Least sodium", unit: "mg sodium", desc: false },
];

/** How many picks the sentence names before "and 2 more". */
const SENTENCE_NAMES = 3;

/**
 * The Log page's menu. It reads as one list: the day's best mains up top (by
 * everyone's scores), the rest of the menu, then the stations that never
 * change ("Always here"). Signed in, tapping a dish puts it on your plate, and
 * the bar at the bottom says it back as a sentence ("I had …"); its arrow
 * goes to /rank. Nothing is saved until the plate is ranked there.
 * canLog is false for future days, which are browse-only: no picking, just
 * the menu, its scores and each dish's sheet.
 */
export function MenuPicker({
  days,
  hallSlug,
  hallName,
  signedIn,
  tabs,
  firstTab = 0,
  canLog,
  date,
  savedFoodIds,
  favoriteFoodIds,
  scores,
  canScan = false,
}: {
  /** Today and the coming week, for the day control. */
  days: MenuDay[];
  hallSlug: HallSlug;
  hallName: string;
  signedIn: boolean;
  tabs: MenuTab[];
  /** The tab to open on (today: the meal being served now). */
  firstTab?: number;
  canLog: boolean;
  /** The menu's day, YYYY-MM-DD. */
  date: string;
  /** Dishes on your Want to try list; null when signed out. */
  savedFoodIds: number[] | null;
  /** Your favorite dishes (notified when they're on the menu); null when signed out. */
  favoriteFoodIds: number[] | null;
  /** Community score per item (by food id), from everyone's ranked plates. */
  scores: Record<number, DishScore>;
  /** Show the camera (signed in, today, switch on). Meal tabs with dishes only. */
  canScan?: boolean;
}) {
  const router = useRouter();
  const [going, startGoing] = useTransition();
  const photo = useMealPhoto();
  const [tabIndex, setTabIndex] = useState(firstTab);
  // Your plate, in the order you picked.
  const [plate, setPlate] = useState<Map<number, MenuDish>>(new Map());
  // Which tab and station each pick came from, when we know it (for plate titles).
  const sources = useRef(new Map<number, MealDishSource | null>());
  // A scan started on an empty plate, and the scan whose suggestions built it.
  const attributableScan = useRef<string | null>(null);
  const confirmedScan = useRef<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [showStaples, setShowStaples] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("menu");
  const [basis, setBasis] = useState<Basis>("serving");
  const [sheetDish, setSheetDish] = useState<MenuDish | null>(null);
  const [labelDish, setLabelDish] = useState<MenuDish | null>(null);
  // Another day was picked and its menu is on the way.
  const [leaving, setLeaving] = useState(false);
  const [saved, setSaved] = useState(() => (savedFoodIds ? new Set(savedFoodIds) : null));
  const [favorites, setFavorites] = useState(() => (favoriteFoodIds ? new Set(favoriteFoodIds) : null));
  const searchBox = useRef<HTMLInputElement>(null);

  const showMacros = useShowMacros() && signedIn;
  // Only today's menu is a log; other days are for looking.
  const canPick = signedIn && canLog;
  // "today", or e.g. "Friday" for the labels.
  const dayWord = canLog ? "today" : formatDay(date, { weekday: "long", month: undefined, day: undefined });
  const activeSort: SortKey = showMacros ? sortKey : "menu";
  const tab = tabs[tabIndex];

  // A meal post has one meal, so switching meals starts a new plate. Levering
  // kitchens have no meal, so a plate can mix kitchens.
  const keepPlate = tabs.every((t) => t.meal === null);
  function switchTab(index: number) {
    attributableScan.current = null;
    confirmedScan.current = null;
    setTabIndex(index);
    setScanOpen(false);
    setQuery("");
    if (!keepPlate) setPlate(new Map());
  }

  function toggle(dish: MenuDish, knownStation = false) {
    if (plate.has(dish.id)) {
      if (plate.size === 1) confirmedScan.current = null;
      sources.current.delete(dish.id);
    } else {
      const unique = tab.dishes.filter((row) => row.id === dish.id).length === 1;
      sources.current.set(dish.id, knownStation || unique ? { tab: tab.menuTypeSlug, station: dish.station } : null);
    }
    setPlate((prev) => {
      const next = new Map(prev);
      if (next.has(dish.id)) next.delete(dish.id);
      else next.set(dish.id, dish);
      return next;
    });
  }

  // A scan suggestion may stand for several ids (one dish listed twice).
  function toggleChip(ids: number[], station?: string) {
    if (ids.some((id) => plate.has(id))) {
      if ([...plate.keys()].every((id) => ids.includes(id))) confirmedScan.current = null;
      ids.forEach((id) => sources.current.delete(id));
      setPlate((prev) => {
        const next = new Map(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      const dish = tab.dishes.find((d) => d.id === ids[0] && (station === undefined || d.station === station));
      if (dish) toggle(dish, station !== undefined);
    }
  }

  // The scanner needs dishes it can suggest; a tab of only build-your-own
  // stations (Nolan's weekend breakfast) has none.
  const scanMeal = canScan ? tab.meal : null;
  const scannable = useMemo(
    () => scanMeal !== null && dishCandidates(tab.dishes, scanMeal).length > 0,
    [scanMeal, tab.dishes],
  );

  const picks = [...plate.values()];
  const calories = showMacros && picks.length
    ? mealTotals(picks.map((dish) => ({ dish, servings: 1 }))).nutrition.calories
    : null;

  function next() {
    saveDraft({
      hallSlug,
      menuTypeSlug: tab.menuTypeSlug,
      meal: tab.meal,
      foodIds: picks.map((dish) => dish.id),
      dishSources: Object.fromEntries(picks.map((dish) => [dish.id, sources.current.get(dish.id) ?? null])),
      serviceDate: date,
      dishNames: picks.map((dish) => dish.name),
      photoPath: photo.path,
      scan: confirmedScan.current
        ? { id: confirmedScan.current, date, stations: Object.fromEntries(picks.map((dish) => [dish.id, dish.station])) }
        : undefined,
      caption: "",
      createdAt: new Date().toISOString(),
    });
    startGoing(() => router.push("/rank"));
  }

  const sections = useMemo(
    () => buildSections(tab, scores, query, activeSort, basis, dayWord),
    [tab, scores, query, activeSort, basis, dayWord],
  );
  const sort = SORTS.find((s) => s.key === activeSort)!;
  const staples = useMemo(() => new Set(tab.staples), [tab.staples]);

  function metaFor(dish: MenuDish, withStation: boolean) {
    const parts: string[] = [];
    if (withStation) parts.push(dish.station);
    if (staples.has(dish.id)) parts.push("every day");
    if (favorites?.has(dish.id)) parts.push("your favorite");
    const score = scores[dish.id];
    if (score) parts.push(score.plates === 1 ? "1 plate" : `${score.plates} plates`);
    if (showMacros) {
      const n = nutritionFor(dish, basis);
      if (activeSort === "menu") {
        if (n.calories !== null) parts.push(`${n.calories} cal`);
      } else {
        const value = n[activeSort as keyof Nutrition];
        parts.push(value !== null ? `${value}${sort.unit}` : "—");
      }
    }
    return parts.join(" · ");
  }

  // knownStation: the row sits under its station's name, so the pick's station is certain.
  function rowProps(dish: MenuDish, knownStation = false) {
    return canPick
      ? { onClick: () => toggle(dish, knownStation), "aria-pressed": plate.has(dish.id) }
      : { onClick: () => setSheetDish(dish) };
  }

  // The guided tour points at the first dish on the menu.
  const firstId = (sections.top.dishes[0] ?? sections.rest[0])?.id;
  function tourTarget(dish: MenuDish) {
    return dish.id === firstId ? { "data-tour": "menu-list" } : {};
  }
  function moreButton(dish: MenuDish, isFirst: boolean) {
    // Browsing, a tap on the row opens the sheet already.
    if (!canPick) return null;
    return (
      <button
        type="button"
        onClick={() => setSheetDish(dish)}
        aria-label={`More about ${dish.name}`}
        data-tour={isFirst ? "favorite-dish" : undefined}
        className="-mr-2 grid size-9 shrink-0 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-foreground"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-4">
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
    );
  }

  const status = canLog ? mealStatus(tab) : null;

  return (
    // Wide screens: the menu, with your plate in a column beside it.
    <div data-rail className="pb-40 xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-12 xl:pb-8">
      <div className="min-w-0">
      {/* Meals (or Levering's kitchens): big serif words, the current one in ink. */}
      <div className="mt-6 flex items-end gap-4">
        <div className="-mx-4 flex min-w-0 flex-1 gap-4 overflow-x-auto px-4 [scrollbar-width:none]">
          {tabs.map((t, index) => (
            <button
              key={t.label}
              type="button"
              onClick={() => switchTab(index)}
              aria-pressed={index === tabIndex}
              className={`shrink-0 whitespace-nowrap font-serif leading-none transition ${
                tabs.length > 3 ? "text-[1.75rem]" : "text-[2.2rem]"
              } ${index === tabIndex ? "text-foreground" : "text-gray-300 hover:text-gray-500"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex min-h-9 items-center gap-3 text-sm text-gray-500">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {status && (
            <>
              <span className="truncate">{status}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <DayMenu days={days} date={date} onLeave={() => setLeaving(true)} />
        </div>
        {showMacros && tab.dishes.length > 0 && (
          <select
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            aria-label="Order dishes by"
            className="cursor-pointer appearance-none bg-transparent pr-1 text-right text-sm text-gray-500 hover:text-foreground focus:outline-none"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        )}
        {tab.dishes.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSearching(true);
              requestAnimationFrame(() => searchBox.current?.focus());
            }}
            aria-label="Search this menu"
            className="-mr-2 grid size-9 place-items-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-foreground"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true" className="size-[18px]">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </button>
        )}
        {scanMeal !== null && scannable && (
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            aria-label="Scan your plate"
            aria-expanded={scanOpen}
            className="-mr-2 grid size-9 place-items-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-foreground"
          >
            <CameraIcon className="size-[19px]" />
          </button>
        )}
      </div>

      {(searching || query) && (
        <div className="relative mt-3">
          <input
            ref={searchBox}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onBlur={() => !query && setSearching(false)}
            placeholder={`Search ${tab.label.toLowerCase()}`}
            aria-label="Search dishes"
            className="w-full rounded-full border border-gray-300 bg-background px-4 py-2.5 pr-10 text-[15px] placeholder:text-gray-400 focus:border-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSearching(false);
              }}
              aria-label="Clear search"
              className="absolute inset-y-0 right-1 grid w-9 place-items-center text-gray-400 hover:text-foreground"
            >
              ×
            </button>
          )}
        </div>
      )}

      <div className={leaving ? "pointer-events-none opacity-40 transition-opacity" : undefined}>
      {scanOpen && scanMeal !== null && scannable && (
        <div className="mt-5">
          <ScanPlate
            key={tab.menuTypeSlug}
            hallSlug={hallSlug}
            meal={scanMeal}
            date={date}
            menuTypeSlug={tab.menuTypeSlug}
            onScanStart={(id) => {
              attributableScan.current = plate.size === 0 ? id : null;
              confirmedScan.current = null;
            }}
            onScanReady={(id) => {
              if (attributableScan.current === id) confirmedScan.current = id;
            }}
            dishes={tab.dishes}
            isPicked={(ids) => ids.some((id) => plate.has(id))}
            onChip={toggleChip}
            onShowStation={(station) => {
              setQuery(station);
              setSearching(true);
            }}
            onUsePhoto={photo.pick}
            onClose={() => setScanOpen(false)}
          />
        </div>
      )}

      {tab.dishes.length === 0 && (
        <p className="mt-10 font-serif text-2xl text-gray-400">
          Nothing posted for {tab.label.toLowerCase()} {canLog ? "today" : "yet"}.
        </p>
      )}
      {tab.dishes.length > 0 && sections.empty && (
        <p className="mt-10 font-serif text-2xl text-gray-400">No dishes match &ldquo;{query.trim()}&rdquo;.</p>
      )}

      {/* The headline list: big serif names with their scores. */}
      {sections.top.dishes.length > 0 && (
        <section className="mt-9">
          <h2 className="mb-1 text-[13px] text-gray-500">{sections.top.title}</h2>
          <ul>
            {sections.top.dishes.map((dish, index) => {
              const on = plate.has(dish.id);
              const isFirst = index === 0;
              return (
                <li key={dish.id} {...tourTarget(dish)} className="flex items-center gap-2 border-b border-gray-200/80 transition-colors hover:bg-gray-50 md:-mx-3 md:px-3 md:rounded-none">
                  <button type="button" {...rowProps(dish)} className="flex min-w-0 flex-1 items-center gap-3.5 py-3.5 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block font-serif text-[1.32rem] leading-[1.1]">{dish.name}</span>
                      <span className="mt-1 block truncate text-[13px] text-gray-500">{metaFor(dish, true)}</span>
                    </span>
                    {scores[dish.id] && <Score score={scores[dish.id]} />}
                    {canPick && <PickMark on={on} />}
                  </button>
                  {moreButton(dish, isFirst)}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Sides, desserts, drinks: quieter rows with the station beside the name. */}
      {sections.rest.length > 0 && (
        <section className="mt-9">
          <h2 className="mb-1 text-[13px] text-gray-500">Also on the menu</h2>
          <ul>
            {sections.rest.map((dish) => (
              <li key={dish.id} {...tourTarget(dish)} className="flex items-center gap-2 border-b border-gray-200/80 transition-colors hover:bg-gray-50 md:-mx-3 md:px-3 md:rounded-none">
                <button type="button" {...rowProps(dish)} className="flex min-w-0 flex-1 items-center gap-3.5 py-3 text-left">
                  <span className="min-w-0 flex-1 text-[17px] leading-snug">
                    {dish.name} <span className="text-sm text-gray-400">{metaFor(dish, true)}</span>
                  </span>
                  {scores[dish.id] && <Score score={scores[dish.id]} small />}
                  {canPick && <PickMark on={plate.has(dish.id)} />}
                </button>
                {moreButton(dish, false)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Served every day: folded away until asked for, then by station. */}
      {sections.staples.length > 0 && (
        <section className="mt-9">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-[13px] text-gray-500">Always here</h2>
            {!query && (
              <button
                type="button"
                onClick={() => setShowStaples(!showStaples)}
                aria-expanded={showStaples}
                className="py-2 text-sm text-foreground underline decoration-gray-300 underline-offset-4 hover:decoration-foreground"
              >
                {showStaples ? "Hide" : `Show all ${sections.staplesCount}`}
              </button>
            )}
          </div>
          {!showStaples && !query ? (
            <p className="mt-1 text-[15px] leading-relaxed text-gray-500">
              {sections.staples.map(([station]) => station).join(", ")}.
              {picksIn(sections.staples, plate) > 0 && (
                <span className="text-foreground"> {picksIn(sections.staples, plate)} on your plate.</span>
              )}
            </p>
          ) : (
            <div className="mt-2 space-y-5">
              {sections.staples.map(([station, dishes]) => (
                <div key={station}>
                  <h3 className="font-serif text-[1.14rem] leading-tight">{station}</h3>
                  <ul className="mt-1.5 flex flex-wrap gap-x-[18px]">
                    {dishes.map((dish) => {
                      const on = plate.has(dish.id);
                      return (
                        <li key={dish.id}>
                          <button
                            type="button"
                            {...rowProps(dish, true)}
                            className={`py-1.5 text-left text-[15px] transition ${
                              on ? "text-foreground underline decoration-foreground underline-offset-4" : "text-gray-500 hover:text-foreground"
                            }`}
                          >
                            {on && <span aria-hidden="true">✓ </span>}
                            {dish.name}
                            {scores[dish.id] && (
                              <span className={`ml-1.5 text-[13px] tabular-nums ${SENTIMENT_STYLES[bandOf(scores[dish.id].score)].number}`}>
                                {formatScore(scores[dish.id].score)}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {Object.keys(scores).length > 0 && tab.dishes.length > 0 && (
        <p className="mt-10 text-xs text-gray-400">
          Scores average every Slopkins plate the dish was on, out of 10.
        </p>
      )}
      </div>

      </div>

      <PlateBar
        hallSlug={hallSlug}
        signedIn={signedIn}
        picks={picks}
        calories={calories}
        canLog={canLog}
        date={date}
        hallName={hallName}
        mealLabel={tab.meal ? tab.label : null}
        busy={going || photo.uploading}
        busyLabel={photo.uploading ? "Uploading photo…" : null}
        onNext={next}
        onRemove={toggle}
        onScan={scanMeal !== null && scannable && !scanOpen ? () => setScanOpen(true) : null}
      />

      <DishSheet
        dish={sheetDish}
        score={sheetDish ? scores[sheetDish.id] : undefined}
        showMacros={showMacros}
        signedIn={signedIn}
        onClose={() => setSheetDish(null)}
        onNutrition={(dish) => {
          setSheetDish(null);
          setLabelDish(dish);
        }}
      >
        {sheetDish && favorites && saved && (
          <div className="mt-5 divide-y divide-gray-200 border-y border-gray-200">
            <label className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
              <span>
                Favorite
                <span className="block text-[13px] text-gray-500">Get a notification when it&apos;s on a menu</span>
              </span>
              <FavoriteToggle
                hallSlug={hallSlug}
                menuTypeSlug={tab.menuTypeSlug}
                date={date}
                foodId={sheetDish.id}
                name={sheetDish.name}
                favorite={favorites.has(sheetDish.id)}
                onChange={(on) => setFavorites(withId(favorites, sheetDish.id, on))}
              />
            </label>
            <label className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
              <span>
                Want to try
                <span className="block text-[13px] text-gray-500">Saved to your profile</span>
              </span>
              <WantToTryToggle
                hallSlug={hallSlug}
                menuTypeSlug={tab.menuTypeSlug}
                date={date}
                foodId={sheetDish.id}
                name={sheetDish.name}
                saved={saved.has(sheetDish.id)}
                onChange={(on) => setSaved(withId(saved, sheetDish.id, on))}
              />
            </label>
          </div>
        )}
      </DishSheet>

      <NutritionFacts
        dish={labelDish}
        hallSlug={hallSlug}
        date={date}
        basis={basis}
        onBasisChange={setBasis}
        onClose={() => setLabelDish(null)}
      />
    </div>
  );
}

function withId(set: Set<number>, id: number, on: boolean) {
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

function picksIn(groups: [string, MenuDish[]][], plate: Map<number, MenuDish>) {
  return groups.reduce((sum, [, dishes]) => sum + dishes.filter((dish) => plate.has(dish.id)).length, 0);
}

/** Today's line under the meals: "Serving now", "Later today", … */
function mealStatus(tab: MenuTab) {
  if (tab.meal === null) return "Open";
  const order = ["breakfast", "lunch", "dinner"];
  const now = order.indexOf(currentMeal());
  const here = order.indexOf(tab.meal);
  return here === now ? "Serving now" : here > now ? "Later today" : "Earlier today";
}

type Sections = {
  top: { title: string; dishes: MenuDish[] };
  rest: MenuDish[];
  /** Staples by station, in menu order. */
  staples: [string, MenuDish[]][];
  staplesCount: number;
  empty: boolean;
};

/**
 * Splits a tab into the three lists. Each dish shows once, at its first
 * station. Searching keeps the same lists, filtered. A nutrient sort ranks
 * everything that changes day to day in one list.
 */
function buildSections(
  tab: MenuTab,
  scores: Record<number, DishScore>,
  query: string,
  sortKey: SortKey,
  basis: Basis,
  /** "today", or the weekday being browsed. */
  dayWord: string,
): Sections {
  const search = query.trim().toLowerCase();
  const staples = new Set(tab.staples);
  const unique = [...new Map(tab.dishes.map((dish) => [dish.id, dish])).values()].filter(
    (dish) => !search || dish.name.toLowerCase().includes(search) || dish.station.toLowerCase().includes(search),
  );
  // An everyday main people have rated still belongs with the day's best.
  const headline = (dish: MenuDish) => !staples.has(dish.id) || (dish.isMain && scores[dish.id] !== undefined);
  const daily = unique.filter(headline);
  const always = unique.filter((dish) => !headline(dish));

  const stapleGroups = new Map<string, MenuDish[]>();
  for (const dish of always) stapleGroups.set(dish.station, [...(stapleGroups.get(dish.station) ?? []), dish]);

  let top: Sections["top"];
  let rest: MenuDish[];
  if (sortKey !== "menu") {
    const sort = SORTS.find((s) => s.key === sortKey)!;
    const key = sortKey as keyof Nutrition;
    const ranked = [...daily].sort((a, b) => {
      const x = nutritionFor(a, basis)[key];
      const y = nutritionFor(b, basis)[key];
      if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
      return (x - y) * (sort.desc ? -1 : 1);
    });
    top = { title: sort.label, dishes: ranked };
    rest = [];
  } else {
    // Mains, best-rated first; unrated ones keep menu order after them.
    const mains = daily.filter((dish) => dish.isMain);
    mains.sort((a, b) => (scores[b.id]?.score ?? -1) - (scores[a.id]?.score ?? -1));
    const rated = mains.some((dish) => scores[dish.id]);
    top = { title: rated ? (dayWord === "today" ? "Best today" : `Best on ${dayWord}`) : "Mains", dishes: mains };
    rest = daily.filter((dish) => !dish.isMain);
    // No mains at all (a dessert-only kitchen): the rest becomes the headline.
    if (mains.length === 0 && rest.length > 0) {
      top = { title: "On the menu", dishes: rest };
      rest = [];
    }
  }

  return {
    top,
    rest,
    staples: [...stapleGroups],
    staplesCount: always.length,
    empty: unique.length === 0,
  };
}

/** A dish's average score in its verdict color (or its rarity name, per settings). */
function Score({ score, small = false }: { score: DishScore; small?: boolean }) {
  const plates = score.plates === 1 ? "1 plate" : `${score.plates} plates`;
  const rarity = RARITIES[rarityOf(score.score)];
  return (
    <span
      title={`Average Slopkins score · ${plates}`}
      className={`shrink-0 tabular-nums ${small ? "text-sm" : "text-[15px]"} ${SENTIMENT_STYLES[bandOf(score.score)].number} ${rarity.number}`}
    >
      <span className="rarity:hidden">{formatScore(score.score)}</span>
      <span className="hidden rarity:inline">{rarity.name}</span>
      <span className="sr-only"> average score, from {plates}</span>
    </span>
  );
}

/** The round mark at the end of a row: an ink check when it's on your plate. */
function PickMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-5 shrink-0 place-items-center rounded-full transition ${
        on ? "bg-foreground text-background" : "border border-gray-300"
      }`}
    >
      {on && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-3">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  );
}

/** "I had Butter Chicken, Garlic Naan and 2 more." */
export function plateSentence(names: string[]) {
  const shown = names.length > SENTENCE_NAMES + 1 ? names.slice(0, SENTENCE_NAMES) : names;
  const more = names.length - shown.length;
  const list = more > 0 ? [...shown, `${more} more`] : shown;
  const text = list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
  return `I had ${text}.`;
}

/**
 * Your plate. Phones and small laptops: a bar pinned to the bottom with the
 * sentence and an arrow. Wide screens: the menu's right-hand column, with
 * each pick listed.
 */
function PlateBar({
  hallSlug,
  signedIn,
  picks,
  calories,
  canLog,
  date,
  hallName,
  mealLabel,
  busy,
  busyLabel,
  onNext,
  onRemove,
  onScan,
}: {
  hallSlug: HallSlug;
  signedIn: boolean;
  picks: MenuDish[];
  calories: number | null;
  canLog: boolean;
  date: string;
  hallName: string;
  mealLabel: string | null;
  busy: boolean;
  busyLabel: string | null;
  onNext: () => void;
  onRemove: (dish: MenuDish) => void;
  onScan: (() => void) | null;
}) {
  const empty = picks.length === 0;
  const note = busyLabel ? busyLabel : calories !== null && !empty ? `About ${calories} cal` : null;
  // Another day's menu: just a way back to today.
  const weekday = formatDay(date, { weekday: "long", month: undefined, day: undefined });
  const todayLink = (
    <Link
      href={`/dining/${hallSlug}`}
      className="flex h-12 shrink-0 items-center rounded-full border border-gray-300 px-5 text-[15px] transition hover:bg-gray-100"
    >
      Back to today
    </Link>
  );

  const arrow = (
    <button
      type="button"
      onClick={onNext}
      disabled={busy}
      aria-label="Next: rate this plate"
      className="grid size-[52px] shrink-0 place-items-center rounded-full bg-foreground text-background transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-[21px]">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </button>
  );
  const camera = onScan && (
    <button
      type="button"
      onClick={onScan}
      aria-label="Scan your plate"
      className="grid size-[52px] shrink-0 place-items-center rounded-full border border-gray-200 text-gray-500 transition hover:border-gray-400 hover:text-foreground"
    >
      <CameraIcon className="size-[21px]" />
    </button>
  );

  return (
    <>
      {/* Phones and narrower laptops. */}
      <div
        data-tour="review-meal"
        className="fixed inset-x-0 bottom-16 z-30 border-t border-gray-200 bg-background px-6 py-4 md:bottom-0 md:left-[72px] xl:hidden"
      >
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          {!canLog ? (
            <>
              <p className="flex-1 font-serif text-[1.19rem] leading-tight text-gray-500">{weekday}&apos;s menu.</p>
              {todayLink}
            </>
          ) : !signedIn ? (
            <>
              <p className="flex-1 font-serif text-[1.19rem] leading-tight text-gray-500">Log in to rank what you had.</p>
              <Link
                href="/login"
                className="flex h-12 shrink-0 items-center rounded-full bg-foreground px-6 text-[15px] text-background transition hover:opacity-85"
              >
                Log in
              </Link>
            </>
          ) : empty ? (
            <>
              <p className="flex-1 font-serif text-[1.19rem] leading-tight text-gray-400">Tap what you had.</p>
              {camera}
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[1.19rem] leading-[1.15] text-pretty">
                  {plateSentence(picks.map((dish) => dish.name))}
                </p>
                {note && <p className="mt-0.5 text-[13px] text-gray-500">{note}</p>}
              </div>
              {arrow}
            </>
          )}
        </div>
      </div>

      {/* Wide screens: the plate sits beside the menu. */}
      <aside
        aria-label="Your plate"
        className="sticky top-8 mt-5 hidden max-h-[calc(100vh-4rem)] flex-col self-start overflow-y-auto rounded-xl bg-gray-50 p-5 xl:flex"
      >
        <p className="text-[13px] text-gray-500">
          {canLog ? "Your plate" : weekday} · {hallName}
          {mealLabel ? ` · ${mealLabel}` : ""}
        </p>
        {!canLog ? (
          <>
            <p className="mt-3 font-serif text-[1.41rem] leading-tight text-gray-500">
              Just looking. Log it on {weekday}.
            </p>
            <div className="mt-6">{todayLink}</div>
          </>
        ) : !signedIn ? (
          <>
            <p className="mt-3 font-serif text-[1.41rem] leading-tight text-gray-500">Log in to rank what you had.</p>
            <Link
              href="/login"
              className="mt-6 flex h-12 items-center justify-center rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85"
            >
              Log in
            </Link>
          </>
        ) : empty ? (
          <>
            <p className="mt-3 font-serif text-[1.41rem] leading-tight text-gray-400">Tap what you had.</p>
            {onScan && (
              <button
                type="button"
                onClick={onScan}
                className="mt-6 flex items-center gap-2 self-start text-sm text-foreground underline decoration-gray-300 underline-offset-4 hover:decoration-foreground"
              >
                <CameraIcon className="size-4" /> Or scan your plate
              </button>
            )}
          </>
        ) : (
          <>
            <p className="mt-3 font-serif text-[1.41rem] leading-[1.12] text-pretty">I had</p>
            <ul className="mt-2">
              {picks.map((dish) => (
                <li key={dish.id} className="flex items-center gap-2 border-b border-gray-300/50 py-2">
                  <span className="min-w-0 flex-1 text-[15px]">{dish.name}</span>
                  <button
                    type="button"
                    onClick={() => onRemove(dish)}
                    aria-label={`Take ${dish.name} off your plate`}
                    className="-mr-2 grid size-8 place-items-center rounded-full text-gray-400 hover:text-foreground"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
            {note && <p className="mt-3 text-[13px] text-gray-500">{note}</p>}
            <button
              type="button"
              onClick={onNext}
              disabled={busy}
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
            >
              How was it?
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </>
        )}
      </aside>
    </>
  );
}

/**
 * A dish up close: where it's served, its score, and (signed in) favorite,
 * Want to try and its nutrition label. A sheet from the bottom on phones.
 */
function DishSheet({
  dish,
  score,
  showMacros,
  signedIn,
  onClose,
  onNutrition,
  children,
}: {
  dish: MenuDish | null;
  score: DishScore | undefined;
  showMacros: boolean;
  signedIn: boolean;
  onClose: () => void;
  onNutrition: (dish: MenuDish) => void;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (dish && !dialog.open) dialog.showModal();
    if (!dish && dialog.open) dialog.close();
  }, [dish]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      className="mx-auto mb-0 mt-auto w-full max-w-md rounded-t-[26px] bg-background p-0 text-foreground backdrop:bg-black/30 md:m-auto md:rounded-[26px]"
    >
      {dish && (
        <div className="p-6 pb-8">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-[1.76rem] leading-[1.05]">{dish.name}</h2>
              <p className="mt-1.5 text-sm text-gray-500">{dish.station}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 -mt-1 grid size-10 place-items-center text-gray-400 hover:text-foreground"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" className="size-4">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <p className="mt-4 text-[15px] text-gray-600">
            {score ? (
              <>
                <span className={`font-serif text-[1.41rem] tabular-nums ${SENTIMENT_STYLES[bandOf(score.score)].number}`}>
                  {formatScore(score.score)}
                </span>{" "}
                from {score.plates === 1 ? "1 plate" : `${score.plates} plates`}
              </>
            ) : (
              "No one has ranked a plate with this yet."
            )}
          </p>
          {dish.tags.length > 0 && <p className="mt-2 text-[13px] text-gray-500">{dish.tags.join(" · ")}</p>}
          {children}
          {signedIn && (
            <button
              type="button"
              onClick={() => onNutrition(dish)}
              className="mt-5 text-sm text-foreground underline decoration-gray-300 underline-offset-4 hover:decoration-foreground"
            >
              {showMacros && dish.calories !== null ? `Nutrition facts · ${dish.calories} cal` : "Nutrition facts"}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}

function CameraIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
