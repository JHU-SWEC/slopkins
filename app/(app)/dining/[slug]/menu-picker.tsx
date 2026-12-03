"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { cancelActiveScan } from "@/features/plate-scan/active-scan";
import { dishCandidates } from "@/features/plate-scan/candidates";
import { useMealPhoto } from "@/features/ranking/components/meal-photo-picker";
import { saveDraft } from "@/features/ranking/draft";
import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { FavoriteToggle } from "@/features/ranking/components/favorite-toggle";
import { WantToTryToggle } from "@/features/ranking/components/want-to-try-buttons";
import type { DishScore } from "@/features/ranking/queries";
import { RARITIES, rarityOf } from "@/features/ranking/rarity";
import { bandOf, formatScore } from "@/features/ranking/score";
import type { HallSlug } from "@/lib/halls";
import type { MenuDish, MenuTab, Nutrition } from "@/lib/menus";
import { mealTotals, nutritionFor, type Basis } from "@/lib/nutrition";
import { BasisToggle } from "./basis-toggle";
import { MealCart, servingsOf, type CartItem } from "./meal-cart";
import { NutritionFacts } from "./nutrition-facts";
import { useShowMacros } from "../use-macros";
import { button } from "@/lib/ui";

// The plate scanner's UI, loaded only where Scan plate shows.
const ScanPlate = dynamic(() => import("@/features/plate-scan/scan-plate"), { ssr: false });

type SortKey = "menu" | "calories" | "protein" | "carbs" | "fat" | "sugar" | "fiber" | "sodium";
type SortDirection = "asc" | "desc";

const SORTS: {
  key: SortKey;
  label: string;
  unit: string;
  // Direction picked when you choose this sort, e.g. most protein first.
  defaultDirection: SortDirection;
}[] = [
  { key: "menu", label: "Menu order", unit: "", defaultDirection: "asc" },
  { key: "calories", label: "Calories", unit: " cal", defaultDirection: "asc" },
  { key: "protein", label: "Protein", unit: "g protein", defaultDirection: "desc" },
  { key: "carbs", label: "Carbs", unit: "g carbs", defaultDirection: "asc" },
  { key: "fat", label: "Fat", unit: "g fat", defaultDirection: "asc" },
  { key: "sugar", label: "Sugar", unit: "g sugar", defaultDirection: "asc" },
  { key: "fiber", label: "Fiber", unit: "g fiber", defaultDirection: "desc" },
  { key: "sodium", label: "Sodium", unit: "mg sodium", defaultDirection: "asc" },
];

type Section = {
  title: string;
  dishes: MenuDish[];
  showStation: boolean; // true when the list mixes stations
  highlight?: boolean;
};

// canLog is false for future days: you can plan a meal but not log it yet.
// Signed out, it's a read-only menu: no checklist, macros or bookmarks.
export function MenuPicker({
  hallSlug,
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
  hallSlug: HallSlug;
  signedIn: boolean;
  tabs: MenuTab[];
  /** The tab to open on (today: the meal being served now). */
  firstTab?: number;
  canLog: boolean;
  /** The menu's day, YYYY-MM-DD. */
  date: string;
  /** Dishes on your Want to try list; null when signed out (no bookmarks). */
  savedFoodIds: number[] | null;
  /** Your favorite dishes (notified when they're on the menu); null when signed out. */
  favoriteFoodIds: number[] | null;
  /** Community score per item (by food id), from everyone's ranked plates. */
  scores: Record<number, DishScore>;
  /** Show Scan plate (signed in, today, switch on). Meal tabs with dishes only. */
  canScan?: boolean;
}) {
  const [logging, startLogging] = useTransition();
  const [logError, setLogError] = useState<string | null>(null);
  const photo = useMealPhoto();
  const [caption, setCaption] = useState("");
  const [tabIndex, setTabIndex] = useState(firstTab);
  // Selected dishes and how much of each, in the order they were picked.
  const [cart, setCart] = useState<Map<number, CartItem>>(new Map());
  const attributableScan = useRef<string | null>(null);
  const confirmedScan = useRef<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("menu");
  const [direction, setDirection] = useState<SortDirection>("asc");
  const [basis, setBasis] = useState<Basis>("serving");
  const [detailDish, setDetailDish] = useState<MenuDish | null>(null);
  const [query, setQuery] = useState("");
  // Want to try bookmarks, by Nutrislice food id. Null when signed out.
  const [saved, setSaved] = useState(() => (savedFoodIds ? new Set(savedFoodIds) : null));
  // Favorites, by Nutrislice food id. Null when signed out.
  const [favorites, setFavorites] = useState(() => (favoriteFoodIds ? new Set(favoriteFoodIds) : null));
  function setDishFavorite(foodId: number, isFavorite: boolean) {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (isFavorite) next.add(foodId);
      else next.delete(foodId);
      return next;
    });
  }
  function setDishSaved(foodId: number, isSaved: boolean) {
    setSaved((prev) => {
      const next = new Set(prev);
      if (isSaved) next.add(foodId);
      else next.delete(foodId);
      return next;
    });
  }
  const showMacros = useShowMacros() && signedIn;
  // With macros hidden, nutrient sorts don't apply; the saved pick returns when they're back.
  const activeSort: SortKey = showMacros ? sortKey : "menu";

  // A meal post has one meal, so switching meals clears the selection.
  // Levering kitchens have no meal, so selections carry across tabs.
  const keepSelection = tabs.every((tab) => tab.meal === null);
  const tab = tabs[tabIndex];
  const sort = SORTS.find((s) => s.key === activeSort)!;

  function switchTab(index: number) {
    attributableScan.current = null;
    confirmedScan.current = null;
    setTabIndex(index);
    if (!keepSelection) setCart(new Map());
  }

  function changeSort(key: SortKey) {
    setSortKey(key);
    setDirection(SORTS.find((s) => s.key === key)!.defaultDirection);
  }

  function toggle(dish: MenuDish, knownStation = false) {
    const unique = tab.dishes.filter((row) => row.id === dish.id).length === 1;
    const source = knownStation || unique ? { tab: tab.menuTypeSlug, station: dish.station } : undefined;
    if (cart.size === 1 && cart.has(dish.id)) confirmedScan.current = null;
    setCart((prev) => {
      const next = new Map(prev);
      if (next.has(dish.id)) next.delete(dish.id);
      else next.set(dish.id, { dish, source, amount: "1", unit: "serving" });
      return next;
    });
  }

  // A scan chip may stand for several ids (the same dish listed more than once).
  function toggleChip(ids: number[], station?: string) {
    if (ids.some((id) => cart.has(id))) {
      if ([...cart.keys()].every((id) => ids.includes(id))) confirmedScan.current = null;
      ids.forEach(removeItem);
    } else {
      const dish = tab.dishes.find((d) => d.id === ids[0] && (station === undefined || d.station === station));
      if (dish) toggle(dish, station !== undefined);
    }
  }

  // Scan plate needs dishes it can suggest; a tab of only build-your-own
  // stations (Nolan's weekend breakfast) has none.
  const scanMeal = canScan ? tab.meal : null;
  const scannable = useMemo(
    () => scanMeal !== null && dishCandidates(tab.dishes, scanMeal).length > 0,
    [scanMeal, tab.dishes],
  );

  function updateItem(item: CartItem) {
    setCart((prev) => new Map(prev).set(item.dish.id, item));
  }

  function removeItem(dishId: number) {
    if (cart.size === 1 && cart.has(dishId)) confirmedScan.current = null;
    setCart((prev) => {
      const next = new Map(prev);
      next.delete(dishId);
      return next;
    });
  }

  const cartItems = [...cart.values()];
  const cartCalories = showMacros && cartItems.length
    ? mealTotals(cartItems.map((item) => ({ dish: item.dish, servings: servingsOf(item) }))).nutrition.calories
    : null;

  // Rank the plate before anything is saved: the meal is handed to /rank as a
  // draft and saved together with its ranking there, so it's never posted
  // unranked. (Signed-out people are sent to log in by /rank.)
  const router = useRouter();
  function log() {
    setLogError(null);
    saveDraft({
      hallSlug,
      menuTypeSlug: tab.menuTypeSlug,
      meal: tab.meal,
      foodIds: cartItems.map(({ dish }) => dish.id),
      dishSources: Object.fromEntries(cartItems.map(({ dish, source }) => [dish.id, source ?? null])),
      serviceDate: date,
      dishNames: cartItems.map(({ dish }) => dish.name),
      photoPath: photo.path,
      scan: confirmedScan.current ? {
        id: confirmedScan.current, date,
        stations: Object.fromEntries(cartItems.map(({ dish }) => [dish.id, dish.station])),
      } : undefined,
      caption,
      createdAt: new Date().toISOString(),
    });
    startLogging(() => router.push("/rank"));
  }

  // Search matches dish or station names, case-insensitively.
  const search = query.trim().toLowerCase();
  const matching = search
    ? tab.dishes.filter(
        (dish) => dish.name.toLowerCase().includes(search) || dish.station.toLowerCase().includes(search),
      )
    : tab.dishes;

  // Some dishes are served at several stations; list each one once outside stations.
  const unique = [...new Map(matching.map((dish) => [dish.id, dish])).values()];
  if (activeSort !== "menu") {
    // Ranked by the chosen nutrient, dishes missing that value last.
    const key = activeSort as keyof Nutrition;
    const sign = direction === "asc" ? 1 : -1;
    unique.sort((a, b) => {
      const x = nutritionFor(a, basis)[key];
      const y = nutritionFor(b, basis)[key];
      if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
      return (x - y) * sign;
    });
  }

  // Mains first (in the current order), then the full menu: by station in
  // menu order, or one ranked list otherwise.
  const sections: Section[] = [];
  const mains = unique.filter((dish) => dish.isMain);
  // In menu order, the best-rated mains come first; unrated keep their order.
  if (activeSort === "menu") {
    mains.sort((a, b) => (scores[b.id]?.score ?? -1) - (scores[a.id]?.score ?? -1));
  }
  if (mains.length) sections.push({ title: "Mains", dishes: mains, showStation: true, highlight: true });
  if (activeSort === "menu") {
    const stations = new Map<string, MenuDish[]>();
    for (const dish of matching) {
      stations.set(dish.station, [...(stations.get(dish.station) ?? []), dish]);
    }
    for (const [station, dishes] of stations) sections.push({ title: station, dishes, showStation: false });
  } else if (unique.length) {
    sections.push({ title: "Everything", dishes: unique, showStation: true });
  }

  function sortValue(dish: MenuDish) {
    if (!showMacros) return null;
    const nutrition = nutritionFor(dish, basis);
    if (activeSort === "menu") return nutrition.calories !== null ? `${nutrition.calories} cal` : null;
    const value = nutrition[activeSort as keyof Nutrition];
    return value !== null ? `${value}${sort.unit}` : "—";
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap gap-2">
        {tabs.map((t, index) => (
          <button
            key={t.label}
            type="button"
            onClick={() => switchTab(index)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
              index === tabIndex
                ? "bg-brand text-on-brand"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {scanMeal !== null && scannable && (
        <ScanPlate
          key={tab.menuTypeSlug}
          hallSlug={hallSlug}
          meal={scanMeal}
          date={date}
          menuTypeSlug={tab.menuTypeSlug}
          onScanStart={(id) => {
            attributableScan.current = cart.size === 0 ? id : null;
            confirmedScan.current = null;
          }}
          onScanReady={(id) => {
            if (attributableScan.current === id) confirmedScan.current = id;
          }}
          dishes={tab.dishes}
          isPicked={(ids) => ids.some((id) => cart.has(id))}
          onChip={toggleChip}
          onShowStation={setQuery}
          onUsePhoto={photo.pick}
        />
      )}

      {tab.dishes.length > 0 && (
        <div className="relative mt-4">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${tab.label.toLowerCase()}`}
            aria-label="Search dishes"
            className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 pr-9 text-sm placeholder:text-gray-400 focus:border-brand focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 px-3 text-gray-400 hover:text-gray-600"
            >
              ×
            </button>
          )}
        </div>
      )}

      {showMacros && tab.dishes.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="sort" className="text-sm text-gray-500">
            Sort by
          </label>
          <select
            id="sort"
            value={sortKey}
            onChange={(event) => changeSort(event.target.value as SortKey)}
            className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-sm font-medium"
          >
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          {sortKey !== "menu" && (
            <button
              type="button"
              onClick={() => setDirection(direction === "asc" ? "desc" : "asc")}
              className="rounded-md border border-gray-200 px-2.5 py-1.5 text-sm font-medium text-gray-600 transition hover:bg-gray-50 dark:bg-gray-100"
            >
              {direction === "asc" ? "↑ Low to high" : "↓ High to low"}
            </button>
          )}
          <BasisToggle basis={basis} onChange={setBasis} />
        </div>
      )}

      <div className="mt-6 space-y-6 pb-20">
        {/* Says once what the score bubbles mean, when this meal has any. */}
        {tab.dishes.some((dish) => scores[dish.id]) && (
          <p className="text-xs text-gray-500">
            Scores are the average Slopkins rating of every plate that included the item.
          </p>
        )}
        {tab.dishes.length === 0 && (
          <p className="text-gray-500">Nothing posted for {tab.label.toLowerCase()} {canLog ? "today" : "yet"}.</p>
        )}
        {tab.dishes.length > 0 && sections.length === 0 && (
          <p className="text-gray-500">No dishes match &ldquo;{query.trim()}&rdquo;.</p>
        )}
        {sections.map(({ title, dishes, showStation, highlight }, sectionIndex) => (
          <section key={highlight ? "mains" : `station:${title}`}>
            <h2
              className={`text-sm font-semibold uppercase tracking-wide ${
                highlight ? "text-brand" : "text-gray-400"
              }`}
            >
              {title}
            </h2>
            <ul className="mt-2 divide-y divide-gray-100 rounded-2xl border border-gray-200">
              {dishes.map((dish, dishIndex) => (
                <li
                  key={`${dish.station}:${dish.id}`}
                  // The guided tour points at the first dish on the menu.
                  data-tour={sectionIndex === 0 && dishIndex === 0 ? "menu-list" : undefined}
                  className="flex items-center hover:bg-gray-50"
                >
                  <DishRow signedIn={signedIn}>
                    {signedIn && (
                      <input
                        type="checkbox"
                        checked={cart.has(dish.id)}
                        onChange={() => toggle(dish, !showStation)}
                        className="h-5 w-5 accent-brand"
                      />
                    )}
                    <span className="flex-1">
                      <span className="block font-medium">{dish.name}</span>
                      {/* Mixed-station lists show where to find each dish. */}
                      {showStation && <span className="block text-xs text-gray-400">{dish.station}</span>}
                    </span>
                    {sortValue(dish) && (
                      <span className="text-sm text-gray-400">{sortValue(dish)}</span>
                    )}
                    {scores[dish.id] && <ScoreBubble score={scores[dish.id]} />}
                  </DishRow>
                  {favorites && (
                    <FavoriteToggle
                      hallSlug={hallSlug}
                      menuTypeSlug={tab.menuTypeSlug}
                      date={date}
                      foodId={dish.id}
                      name={dish.name}
                      favorite={favorites.has(dish.id)}
                      onChange={(isFavorite) => setDishFavorite(dish.id, isFavorite)}
                      tourTarget={sectionIndex === 0 && dishIndex === 0 ? "favorite-dish" : undefined}
                    />
                  )}
                  {saved && (
                    <WantToTryToggle
                      hallSlug={hallSlug}
                      menuTypeSlug={tab.menuTypeSlug}
                      date={date}
                      foodId={dish.id}
                      name={dish.name}
                      saved={saved.has(dish.id)}
                      onChange={(isSaved) => setDishSaved(dish.id, isSaved)}
                    />
                  )}
                  {showMacros && (
                    <button
                      type="button"
                      onClick={() => setDetailDish(dish)}
                      aria-label={`Nutrition facts for ${dish.name}`}
                      className="mx-2 rounded-full px-2.5 py-1 text-xs font-semibold text-brand transition hover:bg-brand/10"
                    >
                      Nutrition
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <NutritionFacts
        dish={detailDish}
        hallSlug={hallSlug}
        date={date}
        basis={basis}
        onBasisChange={setBasis}
        onClose={() => setDetailDish(null)}
      />

      {signedIn && (
        <MealCart
          items={cartItems}
          open={cartOpen}
          onClose={() => setCartOpen(false)}
          onChange={updateItem}
          onRemove={removeItem}
          caption={caption}
          onCaptionChange={setCaption}
          canLog={canLog}
          showMacros={showMacros}
          onLog={log}
          logging={logging}
          logError={logError}
          photo={photo}
        />
      )}

      <div data-tour="review-meal" className="fixed inset-x-0 bottom-16 border-t md:bottom-0 md:left-[72px] border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          {!signedIn ? (
            <>
              <p className="flex-1 text-sm text-gray-500">Log in to log and rank your meals</p>
              <Link href="/login" className={button()}>
                Log in
              </Link>
            </>
          ) : (
            <>
              <p className="flex-1 text-sm text-gray-500">
                {cartItems.length === 0 ? (
                  "Check off what you ate"
                ) : (
                  <>
                    <span className="font-semibold text-heritage-blue dark:text-white">
                      {cartItems.length} {cartItems.length === 1 ? "item" : "items"}
                    </span>
                    {cartCalories !== null && ` · ${cartCalories} cal`}
                  </>
                )}
              </p>
              <button
                type="button"
                disabled={cartItems.length === 0}
                onClick={() => {
                  cancelActiveScan();
                  setCartOpen(true);
                }}
                className={button()}
              >
                Review meal
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** A dish's row: a checkbox label you tap to pick it, or plain text when signed out. */
function DishRow({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) {
  return signedIn ? (
    <label className="flex flex-1 cursor-pointer items-center gap-3 py-3 pl-4">{children}</label>
  ) : (
    <div className="flex flex-1 items-center gap-3 py-3 pl-4 pr-4">{children}</div>
  );
}

/** An item's average Slopkins rating, e.g. "8.2" (or its rarity tier's name, per settings), with the plate count on hover. */
function ScoreBubble({ score }: { score: DishScore }) {
  const plates = score.plates === 1 ? "1 plate" : `${score.plates} plates`;
  const rarity = RARITIES[rarityOf(score.score)];
  return (
    <span
      title={`Avg Slopkins rating · ${plates}`}
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
        SENTIMENT_STYLES[bandOf(score.score)].score
      } ${rarity.score}`}
    >
      <span className="rarity:hidden">{formatScore(score.score)}</span>
      <span className="hidden rarity:inline">{rarity.name}</span>
      <span className="sr-only"> average rating, from {plates}</span>
    </span>
  );
}
