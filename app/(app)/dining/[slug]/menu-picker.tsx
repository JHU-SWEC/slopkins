"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type RefObject } from "react";
import { dishCandidates, unambiguousDishes } from "@/features/plate-scan/candidates";
import { buildPlates, fits, type BuiltPlate, type Diet, type Preferences } from "@/features/plate-builder/build";
import { PlateBuilderSheet } from "@/features/plate-builder/plate-builder-sheet";
import { hideDish, loadHiddenDishes, unhideDish } from "@/features/plate-builder/hidden";
import { dishMacros, PlateMacros } from "@/features/plate-builder/plate-macros";
import { sauceSuggestions } from "@/features/plate-builder/sauces";
import { useMealPhoto } from "@/features/ranking/components/meal-photo-picker";
import { parseDraft, readDraftRaw, saveDraft, type MealDishSource } from "@/features/ranking/draft";
import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { FavoriteToggle } from "@/features/ranking/components/favorite-toggle";
import { RawMeatReport } from "@/features/dining/raw-meat/report-button";
import { WantToTryToggle } from "@/features/ranking/components/want-to-try-buttons";
import { SideColumn } from "@/lib/ui";
import type { DishScore } from "@/features/ranking/queries";
import { RARITIES, rarityOf } from "@/features/ranking/rarity";
import { bandOf, formatScore, SCORE_RANGES } from "@/features/ranking/score";
import { formatDay, todayISO } from "@/lib/dates";
import { formatTime, mealTiming, openTiming, servingNowIndex } from "@/lib/hours";
import { stationLabel, type HallSlug } from "@/lib/halls";
import type { MenuDish, MenuTab, Nutrition } from "@/lib/menus";
import { mealTotals, nutritionFor, type Basis } from "@/lib/nutrition";
import { DayMenu, type MenuDay } from "./day-switcher";
import { MacrosMenu } from "./macros-menu";
import { NutritionFacts } from "./nutrition-facts";
import { ROW_FADE, useCurrentInView } from "./scroll-row";
import { setShowMacros, useShowMacros } from "../use-macros";
import { CloseMealLogGuide, StartMealLogButton, useEntryPulse, useMealLogGuide } from "../../meal-log-guide";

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
// "Best today": at most this many of the day's mains, all scored in the liked band.
const BEST_COUNT = 5;

/**
 * The Log page's menu. It reads as one list: "Best today" (up to five of the
 * day's mains people liked, by everyone's scores), the other mains, the rest
 * of the menu, then the stations that never change ("Always here"). Signed in, tapping a dish puts it on your plate, and
 * the bar at the bottom lists them back ("Butter Chicken & Naan"); its arrow
 * goes to /rank. Nothing is saved until the plate is ranked there.
 * canLog is true for today and the earlier days on the menu (a late or forgotten
 * meal). Future days are browse-only: no picking, just the menu, its scores and each dish's sheet.
 */
export function MenuPicker({
  days,
  hallSlug,
  hallName,
  fixedMenu = false,
  signedIn,
  tabs,
  firstTab = 0,
  canLog,
  isToday,
  future,
  date,
  savedFoodIds,
  favoriteFoodIds,
  scores,
  canScan = false,
  extendedScanTabs = [],
  captureScanFixtures = false,
  rawMeat = NO_RAW_MEAT,
  canBuildPlate = false,
}: {
  /** Today and the coming week, for the day control. */
  days: MenuDay[];
  hallSlug: HallSlug;
  hallName: string;
  /** The same menu every day (the BLC cafe), so the best of it isn't "today's". */
  fixedMenu?: boolean;
  signedIn: boolean;
  tabs: MenuTab[];
  /** The tab to open on (today: the meal being served now). */
  firstTab?: number;
  /** Today or an earlier day on the menu: picking a plate logs it for this day. */
  canLog: boolean;
  /** The menu is today's: what's being served now applies. */
  isToday: boolean;
  /** A day still to come. */
  future: boolean;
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
  extendedScanTabs?: string[];
  captureScanFixtures?: boolean;
  /** Raw meat reports on this menu's day: everyone's count per food id, and the ones you made. */
  rawMeat?: RawMeatState;
  /** Offer "Build me a plate" (its switch is on). Shown only where you can pick a plate. */
  canBuildPlate?: boolean;
}) {
  const router = useRouter();
  const [going, startGoing] = useTransition();
  const { active: guideActive, setActive: setGuideActive, scanPulsePendingRef, checkboxFlashPendingRef } = useMealLogGuide();
  const pulse = useEntryPulse();
  const dishGuideRef = useRef<HTMLDivElement>(null);
  const scanRevealRef = useRef<HTMLDivElement>(null);
  const photo = useMealPhoto();
  const [tabIndex, setTabIndex] = useState(firstTab);
  // Your plates: one per meal tab, so looking at dinner doesn't lose your lunch
  // picks (Levering's kitchens share one; see plateKey). Each in the order you picked.
  const [plates, setPlates] = useState<Record<string, Map<number, MenuDish>>>({});
  // Per plate: which tab and station each pick came from, when we know it (for plate titles).
  const sourcesByPlate = useRef(new Map<string, Map<number, MealDishSource | null>>());
  // A scan started on an empty plate, and per plate, the scan whose suggestions built it.
  const attributableScan = useRef<string | null>(null);
  const confirmedScans = useRef(new Map<string, string>());
  const extendedScans = useRef(new Map<string, { id: string; menu: MenuTab; completion: Promise<boolean> }>());
  const handoff = useRef(false);
  const [waitingForScan, setWaitingForScan] = useState(false);
  const [pinnedScanTab, setPinnedScanTab] = useState<MenuTab | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const scanInput = useRef<HTMLInputElement>(null);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [photoPlateKey, setPhotoPlateKey] = useState<string | null>(null);
  // "Build me a plate": its questions, then the plates it built for one meal tab's plate.
  const [builderOpen, setBuilderOpen] = useState(false);
  const [built, setBuilt] = useState<{
    plateKey: string;
    prefs: Preferences;
    plates: BuiltPlate[];
    index: number;
    note: string | null;
  } | null>(null);
  // Just hid a dish from built plates: "<dish> hidden from Build a plate · Undo",
  // with what to put back on Undo (the builder's state and your plate before).
  const [justHidden, setJustHidden] = useState<{ dish: MenuDish; built: NonNullable<typeof built>; picks: MenuDish[] } | null>(null);
  useEffect(() => {
    if (!justHidden) return;
    const timer = setTimeout(() => setJustHidden(null), 8000);
    return () => clearTimeout(timer);
  }, [justHidden]);
  if (!guideActive && scanFile) {
    setScanFile(null);
    setScanBusy(false);
  }
  const [showStaples, setShowStaples] = useState(false);
  const [query, setSearchQuery] = useState("");
  const [stationFilter, setStationFilter] = useState<string | null>(null);
  const menuResults = useRef<HTMLDivElement>(null);

  function setQuery(value: string) {
    setStationFilter(null);
    setSearchQuery(value);
  }
  const [sortKey, setSortKey] = useState<SortKey>("menu");
  const [basis, setBasis] = useState<Basis>("serving");
  const [sheetDish, setSheetDish] = useState<MenuDish | null>(null);
  const [labelDish, setLabelDish] = useState<MenuDish | null>(null);
  // Another day was picked and its menu is on the way.
  const [leaving, setLeaving] = useState(false);
  const [saved, setSaved] = useState(() => (savedFoodIds ? new Set(savedFoodIds) : null));
  const [favorites, setFavorites] = useState(() => (favoriteFoodIds ? new Set(favoriteFoodIds) : null));
  // Both start from the server and change here at once on a tap. When the
  // server sends new lists (a refresh, or a change made elsewhere), they win.
  const [listsFromServer, setListsFromServer] = useState({ savedFoodIds, favoriteFoodIds });
  if (listsFromServer.savedFoodIds !== savedFoodIds || listsFromServer.favoriteFoodIds !== favoriteFoodIds) {
    setListsFromServer({ savedFoodIds, favoriteFoodIds });
    setSaved(savedFoodIds ? new Set(savedFoodIds) : null);
    setFavorites(favoriteFoodIds ? new Set(favoriteFoodIds) : null);
  }
  // The draft this plate went to /rank as (its createdAt), until it's ranked.
  const sentDraft = useRef<string | null>(null);

  // This page stays mounted, hidden, while you rank (cacheComponents keeps
  // recent routes in <Activity>), and effects run again when it's shown. Back
  // from /rank, keep the plate if its draft is still waiting to be ranked; once
  // it's ranked (the draft is cleared) or another menu sent a newer one, start
  // an empty plate so the same meal isn't logged twice.
  useEffect(() => {
    // A hidden menu's scan worker was disposed. Clear its inline UI on return.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setScanFile(null);
    setScanBusy(false);
    if (sentDraft.current === null) return;
    if (parseDraft(readDraftRaw())?.createdAt === sentDraft.current) return;
    sentDraft.current = null;
    sourcesByPlate.current.clear();
    attributableScan.current = null;
    confirmedScans.current.clear();
    extendedScans.current.clear();
    // The photo is on the saved meal now: let go of it, don't delete it.
    photo.forget();
    setPhotoPlateKey(null);
    setPlates({});
    // Runs only when the page is shown, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showMacros = useShowMacros() && signedIn;
  // Today's and earlier days' menus are a log; future days are for looking.
  const canPick = signedIn && canLog;
  // "today", or e.g. "Friday" for the labels.
  const dayWord = isToday ? "today" : formatDay(date, { weekday: "long", month: undefined, day: undefined });
  // Clamped: a refresh can bring fewer tabs than the one you were on.
  const activeTab = Math.min(tabIndex, tabs.length - 1);
  const tabRow = useCurrentInView<HTMLDivElement>(activeTab);
  const tab = tabs[activeTab];
  // The BLC cafe posts no nutrition, so it gets no Macros button or nutrient sorts.
  const hasNutrition = tab.dishes.some((dish) => dish.calories !== null);
  const activeSort: SortKey = showMacros && hasNutrition ? sortKey : "menu";

  // A meal post has one meal, so each meal tab has its own plate. Levering
  // kitchens have no meal, so one plate can mix kitchens.
  const plateKey = tabs.every((t) => t.meal === null) ? "all" : tab.menuTypeSlug;
  const plate = plates[plateKey] ?? NO_PICKS;
  function setPlate(next: Map<number, MenuDish> | ((prev: Map<number, MenuDish>) => Map<number, MenuDish>)) {
    setPlates((all) => ({ ...all, [plateKey]: typeof next === "function" ? next(all[plateKey] ?? NO_PICKS) : next }));
  }
  function plateSources() {
    let sources = sourcesByPlate.current.get(plateKey);
    if (!sources) sourcesByPlate.current.set(plateKey, (sources = new Map()));
    return sources;
  }
  function switchTab(index: number) {
    if (handoff.current) return;
    attributableScan.current = null;
    setTabIndex(index);
    endScan();
    setQuery("");
  }

  // This page stays mounted while you're elsewhere, so coming back would show
  // whatever tab you left on, even hours later. Each time it's shown, move to the
  // meal being served now, as a fresh visit would, unless you're mid-plate on
  // this tab or a scan is open.
  useEffect(() => {
    if (!isToday) return;
    const now = servingNowIndex(hallSlug, tabs);
    if (now < 0 || now === activeTab || plate.size > 0 || scanFile !== null) return;
    // Syncing with the clock, once per showing: one extra render is fine.
    switchTab(now);
    // Runs only when the page is shown, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openScan() {
    if (handoff.current) return;
    scanInput.current?.click();
  }

  function endScan() {
    setScanFile(null);
    setScanBusy(false);
    setPinnedScanTab(null);
  }

  function toggle(dish: MenuDish, knownStation = false) {
    if (handoff.current) return;
    if (plate.has(dish.id)) {
      if (plate.size === 1) {
        confirmedScans.current.delete(plateKey);
        extendedScans.current.delete(plateKey);
      }
      plateSources().delete(dish.id);
    } else {
      const unique = tab.dishes.filter((row) => row.id === dish.id).length === 1;
      plateSources().set(dish.id, knownStation || unique ? { tab: tab.menuTypeSlug, station: dish.station, name: dish.name } : null);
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
    if (handoff.current) return;
    if (ids.some((id) => plate.has(id))) {
      if ([...plate.keys()].every((id) => ids.includes(id))) {
        confirmedScans.current.delete(plateKey);
        extendedScans.current.delete(plateKey);
      }
      ids.forEach((id) => plateSources().delete(id));
      setPlate((prev) => {
        const next = new Map(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      const dish = (pinnedScanTab ?? tab).dishes.find((d) => d.id === ids[0] && (station === undefined || d.station === station));
      if (dish) toggle(dish, station !== undefined);
    }
  }

  // The scanner needs dishes it can suggest; a tab of only build-your-own
  // stations (Nolan's weekend breakfast) has none.
  const scanMeal = canScan ? tab.meal : null;
  const extendedScan = extendedScanTabs.includes(tab.menuTypeSlug);
  const freshScanTab = (menu: MenuTab, asOf: number) => hallSlug !== "levering" ||
    (menu.ambiguityScope === "hall-date" && menu.fetchedAt !== undefined && asOf - menu.fetchedAt < 86_400_000);
  const scannable = useMemo(
    () => (scanMeal !== null || extendedScan) && tab.ambiguousFoodIds !== undefined &&
      dishCandidates(unambiguousDishes(tab.dishes, tab.ambiguousFoodIds), scanMeal).length > 0,
    [scanMeal, extendedScan, tab.dishes, tab.ambiguousFoodIds],
  );

  const picks = [...plate.values()];
  const calories = showMacros && picks.length
    ? mealTotals(picks.map((dish) => ({ dish, servings: 1 }))).nutrition.calories
    : null;

  async function next(dishes: MenuDish[] = picks) {
    if (handoff.current || going) return;
    const createdAt = new Date().toISOString();
    const extended = extendedScans.current.get(plateKey);
    const legacyId = confirmedScans.current.get(plateKey);
    const draft: Parameters<typeof saveDraft>[0] = {
      hallSlug,
      menuTypeSlug: tab.menuTypeSlug,
      meal: tab.meal,
      foodIds: dishes.map((dish) => dish.id),
      dishSources: Object.fromEntries(dishes.map((dish) => [dish.id, plateSources().get(dish.id) ?? null])),
      serviceDate: date,
      dishNames: dishes.map((dish) => dish.name),
      photoPath: photoPlateKey === plateKey ? photo.path : null,
      scan: legacyId
        ? { id: legacyId, date, stations: Object.fromEntries(dishes.map((dish) => [dish.id, dish.station])) }
        : undefined,
      caption: "",
      createdAt,
    };
    if (extended) {
      handoff.current = true;
      setWaitingForScan(true);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const ready = await Promise.race([
        extended.completion,
        new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), 1000); }),
      ]);
      clearTimeout(timer);
      if (ready) {
        const items = Object.fromEntries(dishes.flatMap((dish) => {
          const source = draft.dishSources?.[dish.id];
          const match = source?.tab === extended.menu.menuTypeSlug &&
            extended.menu.dishes.find((row) => row.id === dish.id && row.name === dish.name && row.station === source.station);
          return match && !extended.menu.ambiguousFoodIds?.includes(dish.id)
            ? [[dish.id, { name: match.name, station: match.station }]] : [];
        }));
        draft.scan = { id: extended.id, date, stations: {}, scope: { hall: hallSlug, tab: extended.menu.menuTypeSlug, items } };
      }
      handoff.current = false;
      setWaitingForScan(false);
    }
    sentDraft.current = createdAt;
    saveDraft(draft);
    startGoing(() => router.push("/rank"));
  }

  /**
   * "I had this · rank it", offered only while your plate is empty: this dish
   * becomes the plate, straight to ranking. With picks, the sheet adds to the plate instead.
   */
  function rankOnly(dish: MenuDish) {
    if (handoff.current || going) return;
    const unique = tab.dishes.filter((row) => row.id === dish.id).length === 1;
    sourcesByPlate.current.set(plateKey, new Map([[dish.id, unique || extendedScans.current.has(plateKey)
      ? { tab: tab.menuTypeSlug, station: dish.station, name: dish.name } : null]]));
    attributableScan.current = null;
    confirmedScans.current.delete(plateKey);
    endScan();
    setPlate(new Map([[dish.id, dish]]));
    setSheetDish(null);
    void next([dish]);
  }

  /** Puts a built plate on this tab's plate, replacing what was there, ready to edit or rate. */
  function applyBuiltPlate(builtPlate: BuiltPlate) {
    applyDishes([builtPlate.main, ...builtPlate.sides]);
  }

  /** Makes these dishes this tab's plate, replacing what was there, ready to edit or rate. */
  function applyDishes(dishes: MenuDish[]) {
    if (handoff.current) return;
    sourcesByPlate.current.set(plateKey, new Map(dishes.map((dish) => {
      const unique = tab.dishes.filter((row) => row.id === dish.id).length === 1;
      return [dish.id, unique ? { tab: tab.menuTypeSlug, station: dish.station, name: dish.name } : null];
    })));
    attributableScan.current = null;
    confirmedScans.current.delete(plateKey);
    extendedScans.current.delete(plateKey);
    endScan();
    setPlate(new Map(dishes.map((dish) => [dish.id, dish])));
    // Picking happens in a Log Meal session: start one so the plate bar and checkmarks show.
    if (!guideActive) setGuideActive(true);
  }

  /** Builds plates and puts one on your plate: the best, or the first that keeps what `keep` says. */
  function buildPlate(prefs: Preferences, hidden = loadHiddenDishes(), keep?: (plate: BuiltPlate) => boolean) {
    setBuilderOpen(false);
    setJustHidden(null);
    const result = buildPlates(tab.dishes, tab.meal, prefs, scores, hidden);
    const index = Math.max(0, keep ? result.plates.findIndex(keep) : 0);
    setBuilt({ plateKey, prefs, plates: result.plates, index, note: result.note });
    if (result.plates[index]) applyBuiltPlate(result.plates[index]);
  }

  /**
   * Never build plates with this dish again (it stays on menus). Only it is
   * swapped: the plate keeps the rest of what's on it when some plate can.
   */
  function hideFromBuilder(dish: MenuDish) {
    if (!built || handoff.current) return;
    const rest = picks.filter((pick) => pick.id !== dish.id).map((pick) => pick.id);
    const ids = (plate: BuiltPlate) => [plate.main, ...plate.sides].map((d) => d.id);
    const keepsAll = (plate: BuiltPlate) => rest.every((id) => ids(plate).includes(id));
    const hidden = hideDish(dish);
    const result = buildPlates(tab.dishes, tab.meal, built.prefs, scores, hidden);
    const keep = result.plates.some(keepsAll)
      ? keepsAll
      : (plate: BuiltPlate) => rest.includes(plate.main.id);
    buildPlate(built.prefs, hidden, keep);
    setJustHidden({ dish, built, picks });
  }

  /** Undo a hide: the dish can be built with again, and the plate is what it was. */
  function undoHide() {
    if (!justHidden || handoff.current) return;
    unhideDish(justHidden.dish.id);
    setBuilt(justHidden.built);
    applyDishes(justHidden.picks);
    setJustHidden(null);
  }

  function tryAnotherPlate() {
    if (!built || built.plates.length < 2) return;
    const index = (built.index + 1) % built.plates.length;
    setBuilt({ ...built, index });
    applyBuiltPlate(built.plates[index]);
  }

  const sections = useMemo(
    () => buildSections(tab, scores, query, activeSort, basis, fixedMenu ? null : dayWord, stationFilter),
    [tab, scores, query, activeSort, basis, fixedMenu, dayWord, stationFilter],
  );
  const showDishGuide = guideActive && canPick;
  // Browsing the menu should open dish details. Only an explicit Log Meal
  // session turns dish taps into plate selections.
  const canSelectDishes = showDishGuide;

  useEffect(() => {
    const menu = dishGuideRef.current;
    if (!menu || !showDishGuide || !checkboxFlashPendingRef.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame: number | undefined;
    let visibility: IntersectionObserver | undefined;
    let rows: MutationObserver | undefined;
    const flash = () => {
      if (!checkboxFlashPendingRef.current) return;
      checkboxFlashPendingRef.current = false;
      visibility?.disconnect();
      rows?.disconnect();
      const start = performance.now();
      const flashDuration = 650;
      const draw = (now: number) => {
        const elapsed = now - start;
        if (elapsed >= 3 * flashDuration) {
          menu.style.removeProperty("--meal-guide-checkbox-opacity");
          return;
        }
        const progress = (elapsed % flashDuration) / flashDuration;
        const opacity = (1 - Math.cos(2 * Math.PI * progress)) / 2;
        menu.style.setProperty("--meal-guide-checkbox-opacity", String(opacity));
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    };
    const stopWaiting = afterScanReveal(scanRevealRef.current, () => {
      if (typeof IntersectionObserver === "undefined") {
        flash();
        return;
      }
      const plateBar = menu.querySelector('[data-tour="review-meal"]')?.getBoundingClientRect();
      const bottom = plateBar?.height ? Math.max(0, window.innerHeight - plateBar.top) : 0;
      visibility = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= 0.5)) flash();
      }, { rootMargin: `0px 0px -${bottom}px 0px`, threshold: 0.5 });
      const observeCheckboxes = () => {
        visibility?.disconnect();
        for (const checkbox of menu.querySelectorAll("[data-meal-guide-checkbox]")) {
          visibility?.observe(checkbox);
        }
      };
      rows = new MutationObserver(observeCheckboxes);
      rows.observe(menu, { childList: true, subtree: true });
      observeCheckboxes();
    });
    return () => {
      stopWaiting();
      visibility?.disconnect();
      rows?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      menu.style.removeProperty("--meal-guide-checkbox-opacity");
    };
  }, [checkboxFlashPendingRef, showDishGuide]);
  const sort = SORTS.find((s) => s.key === activeSort)!;
  const staples = useMemo(() => new Set(tab.staples), [tab.staples]);
  // The best-liked everyday main (7+), for the folded "Always here" line. Mains
  // only, as in "Best today": toppings ride along on good plates (Chopped Garlic 10.0).
  const bestStaple = sections.staples
    .flatMap(([, dishes]) => dishes)
    .filter((dish) => dish.isMain && (scores[dish.id]?.score ?? -1) >= SCORE_RANGES.liked.min)
    .sort((a, b) => scores[b.id].score - scores[a.id].score)[0];
  // Every dish from one station (the BLC cafe's Food): naming it on each row says nothing.
  const oneStation = useMemo(() => new Set(tab.dishes.map((dish) => dish.station)).size === 1, [tab.dishes]);

  function metaFor(dish: MenuDish, withStation: boolean) {
    const parts: string[] = [];
    if (withStation) parts.push(stationLabel(dish.station, tab.meal));
    if (dish.price) parts.push(dish.price);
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
    return canSelectDishes
      ? { onClick: () => toggle(dish, knownStation), "aria-pressed": plate.has(dish.id) }
      : { onClick: () => setSheetDish(dish) };
  }

  /** Stations with their dishes flowing in a line: "Also on the menu" and "Always here". */
  function stationList(groups: [string, MenuDish[]][]) {
    return (
      <div className="mt-2 space-y-5">
        {groups.map(([station, dishes]) => (
          <div key={station}>
            <h3 className="font-serif text-[1.05rem] leading-tight">{stationLabel(station, tab.meal)}</h3>
            <ul className="mt-1.5 flex flex-wrap gap-x-[18px]">
              {dishes.map((dish) => {
                const on = plate.has(dish.id);
                return (
                  <li key={dish.id} {...tourTarget(dish)}>
                    <button
                      type="button"
                      {...rowProps(dish, true)}
                      className={`py-1.5 text-left text-[15px] transition ${
                        on ? "text-slopkins-blue underline underline-offset-4" : "text-gray-500 hover:text-foreground"
                      }`}
                    >
                      {on && <span aria-hidden="true">✓ </span>}
                      {dish.name}
                      {scores[dish.id] && (
                        <span className={`ml-1.5 text-[12.5px] font-medium tabular-nums ${SENTIMENT_STYLES[bandOf(scores[dish.id].score)].number}`}>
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
    );
  }

  // The guided tour points at the first dish on the menu.
  const firstId = (sections.headline[0]?.dishes[0] ?? sections.rest[0]?.[1][0])?.id;
  function tourTarget(dish: MenuDish) {
    return dish.id === firstId ? { "data-tour": "menu-list" } : {};
  }
  function moreButton(dish: MenuDish, isFirst: boolean) {
    // Browsing, a tap on the row opens the sheet already.
    if (!canSelectDishes) return null;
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

  const status = isToday ? mealStatus(hallSlug, tab) : null;

  return (
    // Wide screens: the menu, with your plate in a column beside it. Not
    // relative there, so the column lines up with the page's top (dining layout).
    <div ref={dishGuideRef}
      className="relative pb-40 xl:static xl:pb-32">
      <div className="min-w-0">
      {/* Meals (or Levering's kitchens): plain words under the hall, the current one in ink. */}
      <div ref={tabRow} className={`-mx-4 mt-3 flex gap-5 overflow-x-auto px-4 [scrollbar-width:none] ${ROW_FADE}`}>
        {tabs.map((t, index) => (
          <button
            key={t.label}
            type="button"
            onClick={() => switchTab(index)}
            disabled={waitingForScan}
            aria-pressed={index === activeTab}
            data-current={index === activeTab || undefined}
            className={`shrink-0 whitespace-nowrap py-1.5 text-[15px] transition ${
              index === activeTab
                ? "text-foreground underline decoration-[1.5px] underline-offset-[7px]"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* The status and day, then the tools. On a phone with every tool showing
          (signed in, Macros on), the tools wrap to a line of their own instead
          of cutting the status off: the status never shrinks below its text. */}
      {/* relative: on phones the day picker's calendar lines up with this row's left edge. */}
      <div className="relative mt-1 flex min-h-9 flex-wrap items-center gap-x-3 text-sm text-gray-500">
        <div className="flex min-h-9 min-w-0 flex-[1_0_auto] items-center gap-1.5">
          {status && <span className="truncate">{status}</span>}
          {/* No days to pick for a menu that never changes (the BLC cafe). */}
          {days.length > 0 && (
            <>
              {status && <span aria-hidden="true">·</span>}
              <DayMenu days={days} date={date} onLeave={() => setLeaving(true)} />
            </>
          )}
        </div>
        <div className="ml-auto flex min-h-9 items-center gap-3">
        {/* Macros: on, calories on each dish and a menu to order by a nutrient or hide them. */}
        {signedIn && hasNutrition && (
          <MacrosMenu on={showMacros} onToggle={setShowMacros} options={SORTS} value={sortKey} onChange={setSortKey} />
        )}
        </div>
      </div>

      {guideActive && scannable && (
        <input
          ref={scanInput}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file || handoff.current) return;
            if (extendedScan && (date !== todayISO() || !freshScanTab(tab, Date.now()))) {
              setScanNotice("Refresh the menu before scanning a plate.");
              return;
            }
            setScanNotice(null);
            setPinnedScanTab(extendedScan ? tab : null);
            setScanBusy(true);
            setScanFile(file);
          }}
        />
      )}
      {tab.dishes.length > 0 && (
        <div className="mt-3 flex min-w-0 items-center gap-4">
          <div className="relative min-w-0 flex-1">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                setQuery("");
                event.currentTarget.blur();
              }}
              placeholder={`Search ${tab.label.toLowerCase()}`}
              aria-label="Search dishes"
              className="w-full rounded-full border border-gray-300 bg-background px-4 py-2.5 pr-10 text-[15px] placeholder:text-gray-400 focus:border-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute inset-y-0 right-1 grid w-9 place-items-center text-gray-400 hover:text-foreground"
              >
                ×
              </button>
            )}
          </div>
          {canBuildPlate && canPick && (
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              disabled={going || scanBusy || waitingForScan}
              className="flex h-[42px] shrink-0 items-center gap-1.5 rounded-full border border-gray-300 px-4 text-[14px] transition hover:bg-gray-100 disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
              </svg>
              Build a plate
            </button>
          )}
          {guideActive && scannable && (
            <div ref={scanRevealRef} className="meal-guide-scan-expand">
              <ScanGuideButton onScan={openScan} disabled={scanBusy} pulsePending={scanPulsePendingRef} revealRef={scanRevealRef} />
            </div>
          )}
        </div>
      )}

      {scanNotice && guideActive && <p role="status" className="mt-2 text-sm">{scanNotice}</p>}
      {built && built.plateKey === plateKey && built.plates.length === 0 && (
        <p role="status" className="mt-2 text-sm text-gray-500">
          Nothing on {tab.label.toLowerCase()} fits those answers. Try fewer dietary needs.
          {justHidden && (
            <>
              {" "}
              <button type="button" onClick={undoHide} className="font-medium text-foreground hover:underline">
                Undo hiding {justHidden.dish.name}
              </button>
            </>
          )}
        </p>
      )}
      {/* The plate the builder made, right under the button: what's on your plate now, so edits show here too. */}
      {built && built.plateKey === plateKey && built.plates.length > 0 && guideActive && plate.size > 0 && (
        <section role="status" aria-label="Your built plate" className="mt-4 rounded-xl bg-gray-50 p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[13px] text-gray-500">Built for you</h2>
            <button type="button" onClick={() => setBuilt(null)} className="text-[13px] text-gray-400 hover:text-foreground">
              Hide
            </button>
          </div>
          {built.note && <p className="mt-1 text-sm text-gray-500">{built.note}</p>}
          {justHidden && (
            <p role="status" className="mt-2 flex items-baseline gap-3 rounded-lg bg-gray-100 px-3 py-2 text-[13px] text-gray-600">
              <span className="min-w-0 flex-1">{justHidden.dish.name} hidden from Build a plate</span>
              <button type="button" onClick={undoHide} className="shrink-0 font-medium text-foreground hover:underline">
                Undo
              </button>
            </p>
          )}
          <ul className="mt-2">
            {picks.map((dish) => (
              <li key={dish.id} className="flex items-baseline gap-3 border-b border-gray-300/50 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 font-serif text-[1.05rem] leading-tight">{dish.name}</span>
                    {SHOW_BUILT_PLATE_SCORES && scores[dish.id] && <Score score={scores[dish.id]} />}
                  </span>
                  <span className="block text-[13px] text-gray-500">{stationLabel(dish.station, tab.meal)}</span>
                  {/* Said macros matter: each dish's, one serving. */}
                  {built.prefs.macros && (
                    <span className="block text-[13px] tabular-nums text-gray-500">{dishMacros(dish)}</span>
                  )}
                  <SauceLine dish={dish} menu={tab.dishes} meal={tab.meal} diets={built.prefs.diets} />
                </span>
                {!built.prefs.macros && showMacros && dish.calories !== null && (
                  <span className="shrink-0 text-[13px] tabular-nums text-gray-500">{dish.calories} cal</span>
                )}
                <button
                  type="button"
                  onClick={() => hideFromBuilder(dish)}
                  disabled={going || waitingForScan}
                  aria-label={`Don't build plates with ${dish.name}`}
                  title="Don't use in built plates"
                  className="-my-1 -mr-1 grid size-8 shrink-0 place-items-center self-center text-gray-400 transition hover:text-foreground disabled:opacity-40"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                    <path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7 1.9 0 3.6-.6 5-1.5M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          {built.prefs.macros && (
            <PlateMacros
              dishes={picks}
              goal={built.prefs.macros}
              // Only while the plate is still the one built (not after you swap dishes).
              extraForCalories={built.plates[built.index]?.extraForCalories &&
                picks.length === 4 && [built.plates[built.index].main, ...built.plates[built.index].sides].every((dish) => plate.has(dish.id))}
            />
          )}
          {!built.prefs.macros && showMacros && (() => {
            const totals = mealTotals(picks.map((dish) => ({ dish, servings: 1 }))).nutrition;
            return totals.calories !== null && (
              <p className="mt-1 text-[13px] text-gray-500">
                About {totals.calories} cal · {totals.protein ?? 0}g protein
              </p>
            );
          })()}
          <p className="mt-2 text-[13px] text-gray-500">Tap dishes on the menu to swap anything.</p>
          <div className="mt-3 flex gap-2">
            {built.plates.length > 1 && (
              <button
                type="button"
                onClick={tryAnotherPlate}
                disabled={going || waitingForScan}
                className="flex h-11 flex-1 items-center justify-center rounded-full border border-gray-300 text-[15px] transition hover:bg-gray-100 disabled:opacity-40"
              >
                Try another
              </button>
            )}
            <button
              type="button"
              onClick={() => next()}
              disabled={going || scanBusy || photo.uploading || waitingForScan}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85 disabled:opacity-40"
            >
              Rate it
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </section>
      )}
      {guideActive && scanFile && (scannable || pinnedScanTab) && (
        <ScanPlate
          key={tab.menuTypeSlug}
          hallSlug={hallSlug}
          meal={scanMeal}
          date={date}
          menuTypeSlug={tab.menuTypeSlug}
          onScanStart={(id) => {
            attributableScan.current = plate.size === 0 ? id : null;
            confirmedScans.current.delete(plateKey);
            extendedScans.current.delete(plateKey);
          }}
          onScanReady={(id, completion) => {
            if (attributableScan.current !== id) return;
            if (pinnedScanTab) extendedScans.current.set(plateKey, { id, menu: pinnedScanTab, completion });
            else confirmedScans.current.set(plateKey, id);
          }}
          dishes={(pinnedScanTab ?? tab).dishes}
          ambiguousFoodIds={(pinnedScanTab ?? tab).ambiguousFoodIds ?? []}
          fetchedAt={pinnedScanTab?.fetchedAt}
          captureFixture={captureScanFixtures}
          isPicked={(ids) => ids.some((id) => plate.has(id))}
          onChip={toggleChip}
          onShowStation={(station) => {
            setStationFilter(station);
            setSearchQuery(stationLabel(station, tab.meal));
            requestAnimationFrame(() => menuResults.current?.scrollIntoView({ block: "start" }));
          }}
          file={scanFile}
          onChoosePhoto={openScan}
          onBusy={setScanBusy}
          onUsePhoto={(file) => {
            setPhotoPlateKey(plateKey);
            photo.pick(file);
          }}
          onClose={endScan}
        />
      )}
      {guideActive && photoPlateKey === plateKey && (
        photo.error ? (
          <p role="alert" className="mt-2 text-sm text-disliked">{photo.error}</p>
        ) : photo.path ? (
          <p role="status" className="mt-2 text-sm text-gray-500">Photo attached to your meal.</p>
        ) : null
      )}

      <div className={leaving ? "pointer-events-none opacity-40 transition-opacity" : undefined}>
      <div ref={menuResults} className="scroll-mt-24" />
      {tab.dishes.length === 0 && (
        <p className="mt-10 font-serif text-xl text-gray-400">
          Nothing posted for {tab.label.toLowerCase()} {isToday ? "today" : `on ${dayWord}`}.
        </p>
      )}
      {tab.dishes.length > 0 && sections.empty && (
        <p className="mt-10 font-serif text-xl text-gray-400">No dishes match &ldquo;{query.trim()}&rdquo;.</p>
      )}

      {/* The headline lists ("Best today", then the other mains): big serif names with their scores. */}
      {sections.headline.map((section, sectionIndex) => (
        <section key={section.title} className="mt-9">
          {section.title && <h2 className="mb-1 text-[13px] text-gray-500">{section.title}</h2>}
          <ul>
            {section.dishes.map((dish, index) => {
              const on = plate.has(dish.id);
              const isFirst = sectionIndex === 0 && index === 0;
              return (
                <li key={dish.id} {...tourTarget(dish)}
                  className="flex items-center gap-2 border-b border-gray-200/80 transition-colors hover:bg-gray-50 md:-mx-3 md:px-3 md:rounded-none">
                  <button type="button" {...rowProps(dish)} className="flex min-w-0 flex-1 items-center gap-3.5 py-3.5 text-left">
                    <span className="min-w-0 flex-1">
                      <span className={`block font-serif text-[1.12rem] leading-[1.1] ${on ? "text-slopkins-blue" : ""}`}>{dish.name}</span>
                      <span className="mt-1 block text-[13px] text-gray-500">{metaFor(dish, !section.byStation && !oneStation)}</span>
                    </span>
                    {scores[dish.id] && <Score score={scores[dish.id]} />}
                    {canPick && guideActive && <PickMark on={on} />}
                  </button>
                  {moreButton(dish, isFirst)}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {/* Sides, desserts, drinks: grouped by station, the way you walk the hall. */}
      {sections.rest.length > 0 && (
        <section className="mt-9">
          <h2 className="text-[13px] text-gray-500">Also on the menu</h2>
          {stationList(sections.rest)}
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
              {sections.staples.map(([station]) => stationLabel(station, tab.meal)).join(", ")}.
              {/* Everyday dishes stay out of "Best today" (it's what's new), so a
                  well-liked one is named here instead of hiding behind "Show all". */}
              {bestStaple && (
                <>
                  {" "}Top-rated: <span className="text-foreground">{bestStaple.name}</span>{" "}
                  <span className={`text-[12.5px] font-medium tabular-nums ${SENTIMENT_STYLES[bandOf(scores[bestStaple.id].score)].number}`}>
                    {formatScore(scores[bestStaple.id].score)}
                  </span>
                </>
              )}
              {picksIn(sections.staples, plate) > 0 && (
                <span className="text-foreground"> {picksIn(sections.staples, plate)} on your plate.</span>
              )}
            </p>
          ) : (
            stationList(sections.staples)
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
        isToday={isToday}
        future={future}
        date={date}
        hallName={hallName}
        mealLabel={tab.meal ? tab.label : null}
        busy={going || scanBusy || photo.uploading || waitingForScan}
        busyLabel={scanBusy ? "Scanning your plate…" : photo.uploading ? "Uploading photo…" : null}
        onNext={() => next()}
        onRemove={toggle}
        pulse={pulse}
      />

      {canBuildPlate && canPick && (
        <PlateBuilderSheet
          open={builderOpen}
          hasNutrition={hasNutrition}
          onClose={() => setBuilderOpen(false)}
          onBuild={buildPlate}
        />
      )}

      <DishSheet
        dish={sheetDish}
        station={sheetDish ? stationLabel(sheetDish.station, tab.meal) : ""}
        score={sheetDish ? scores[sheetDish.id] : undefined}
        showMacros={showMacros}
        signedIn={signedIn}
        onClose={() => setSheetDish(null)}
        onNutrition={(dish) => {
          setSheetDish(null);
          setLabelDish(dish);
        }}
      >
        {/* Browsing: start logging a meal with this dish on the plate, so the
            rest of the plate can be picked from the menu. */}
        {sheetDish && canPick && !guideActive && (
          <button
            type="button"
            onClick={() => {
              if (!plate.has(sheetDish.id)) toggle(sheetDish);
              setGuideActive(true);
              setSheetDish(null);
            }}
            className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85"
          >
            Log this
          </button>
        )}
        {/* Logging, an empty plate: rank just this dish. With picks: add it to (or take it off) the plate, never replace it. */}
        {sheetDish && canSelectDishes && plate.size === 0 && (
          <button
            type="button"
            onClick={() => rankOnly(sheetDish)}
            disabled={going || scanBusy || photo.uploading || waitingForScan}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
          >
            I had this · rank it
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        )}
        {sheetDish && canSelectDishes && plate.size > 0 && (
          <button
            type="button"
            onClick={() => {
              toggle(sheetDish);
              setSheetDish(null);
            }}
            className={`mt-5 flex h-12 w-full items-center justify-center rounded-full text-[15px] transition ${
              plate.has(sheetDish.id)
                ? "border border-gray-300 hover:bg-gray-100"
                : "bg-foreground text-background hover:opacity-85"
            }`}
          >
            {plate.has(sheetDish.id) ? "Take off your plate" : "Add to your plate"}
          </button>
        )}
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
        {/* Keyed by dish so each sheet starts from that dish's own count. */}
        {sheetDish && (
          <RawMeatReport
            key={sheetDish.id}
            hallSlug={hallSlug}
            menuTypeSlug={tab.menuTypeSlug}
            foodId={sheetDish.id}
            count={rawMeat.counts[sheetDish.id] ?? 0}
            reported={rawMeat.mine.includes(sheetDish.id)}
            canReport={signedIn && isToday}
            showLogIn={!signedIn && isToday}
          />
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

export type RawMeatState = { counts: Record<number, number>; mine: number[] };
const NO_RAW_MEAT: RawMeatState = { counts: {}, mine: [] };

/**
 * Built plates: "Try with Buffalo Sauce (Passport) or Ranch Dressing", from
 * sauces on this menu; the station shows when it's not the dish's own.
 */
function SauceLine({ dish, menu, meal, diets }: { dish: MenuDish; menu: MenuDish[]; meal: MenuTab["meal"]; diets: Diet[] }) {
  const sauces = sauceSuggestions(dish, menu, (sauce) => diets.every((diet) => fits(sauce, diet)));
  if (sauces.length === 0) return null;
  return (
    <span className="block text-[13px] text-gray-500">
      Try with{" "}
      {sauces.map((sauce, index) => (
        <span key={sauce.id}>
          {index > 0 && " or "}
          <span className="text-gray-600">{sauce.name}</span>
          {sauce.station !== dish.station && <span className="text-gray-400"> ({stationLabel(sauce.station, meal)})</span>}
        </span>
      ))}
    </span>
  );
}

/**
 * Built plates show each dish's community score next to its name, like the menu
 * rows. On trial: set false to hide them (a low score stands out on a suggestion).
 */
const SHOW_BUILT_PLATE_SCORES = true;

/** A tab's plate before anything's picked. Shared and never changed (setPlate always copies). */
const NO_PICKS: Map<number, MenuDish> = new Map();

function withId(set: Set<number>, id: number, on: boolean) {
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** Dishes grouped by station, stations in the order they first appear. */
function byStation(dishes: MenuDish[]): [string, MenuDish[]][] {
  const groups = new Map<string, MenuDish[]>();
  for (const dish of dishes) groups.set(dish.station, [...(groups.get(dish.station) ?? []), dish]);
  return [...groups];
}

function picksIn(groups: [string, MenuDish[]][], plate: Map<number, MenuDish>) {
  return groups.reduce((sum, [, dishes]) => sum + dishes.filter((dish) => plate.has(dish.id)).length, 0);
}

/**
 * Today's line under the meals, from the hall's hours: "Serving until 2 pm",
 * "Starts at 5 pm", "Ended". The day picker beside it already says "Today", so
 * these don't repeat it. Kitchens and the cafe go by the hall's opening hours,
 * the student center's stalls by their own.
 */
function mealStatus(hall: HallSlug, tab: MenuTab) {
  const timing = tab.meal === null ? openTiming(hall, tab.menuTypeSlug) : mealTiming(hall, tab.meal);
  switch (timing.state) {
    case "unknown":
      return "Open";
    case "now":
      return tab.meal === null ? `Open until ${formatTime(timing.end)}` : `Serving until ${formatTime(timing.end)}`;
    case "later":
      return tab.meal === null ? `Opens at ${formatTime(timing.start)}` : `Starts at ${formatTime(timing.start)}`;
    case "ended":
      return tab.meal === null ? "Closed for today" : "Ended";
    case "none":
      return tab.meal === null ? "Closed today" : "Not served today";
  }
}

type Sections = {
  /**
   * The big lists up top: "Best today" (when anything earns it), then the other
   * mains. `byStation`: the list is one station's (its title, or the tab's only
   * station), so its rows don't repeat the station name. No title: no heading.
   */
  headline: { title: string; dishes: MenuDish[]; byStation?: boolean }[];
  /** Sides, desserts and drinks by station, in menu order. */
  rest: [string, MenuDish[]][];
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
  /** "today", or the weekday being browsed; null for a menu that never changes. */
  dayWord: string | null,
  stationFilter: string | null,
): Sections {
  const search = query.trim().toLowerCase();
  const staples = new Set(tab.staples);
  const candidates = stationFilter ? tab.dishes.filter((dish) => dish.station === stationFilter) : tab.dishes;
  const unique = [...new Map(candidates.map((dish) => [dish.id, dish])).values()].filter(
    (dish) =>
      stationFilter !== null ||
      !search ||
      dish.name.toLowerCase().includes(search) ||
      dish.station.toLowerCase().includes(search) ||
      stationLabel(dish.station, tab.meal).toLowerCase().includes(search),
  );
  // Everyday stations stay under "Always here", even rated ones, so the lists
  // up top only hold what's new today.
  const daily = unique.filter((dish) => !staples.has(dish.id));
  const always = unique.filter((dish) => staples.has(dish.id));


  let headline: Sections["headline"];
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
    headline = [{ title: sort.label, dishes: ranked }];
    rest = [];
  } else {
    // "Best today": the day's top-scored mains, only ones people liked (7+).
    // The other mains follow in menu order.
    const mains = daily.filter((dish) => dish.isMain);
    const best = mains
      .filter((dish) => (scores[dish.id]?.score ?? -1) >= SCORE_RANGES.liked.min)
      .sort((a, b) => scores[b.id].score - scores[a.id].score)
      .slice(0, BEST_COUNT);
    const others = mains.filter((dish) => !best.includes(dish));
    // Every dish a main (the BLC cafe): "Mains" would be the whole menu in one
    // list, so the mains go by station instead. A tab with one station needs
    // no heading for it, except to set the rest apart from "Top rated".
    const stations = byStation(others);
    const mainSections: Sections["headline"] = mains.length < daily.length
      ? [{ title: "Mains", dishes: others }]
      : stations.length === 1
        ? [{ title: best.length > 0 ? "On the menu" : "", dishes: others, byStation: true }]
        : stations.map(([station, dishes]) => ({ title: stationLabel(station, tab.meal), dishes, byStation: true }));
    headline = [
      { title: dayWord === null ? "Top rated" : dayWord === "today" ? "Best today" : `Best on ${dayWord}`, dishes: best },
      ...mainSections,
    ].filter((section) => section.dishes.length > 0);
    rest = daily.filter((dish) => !dish.isMain);
    // No mains at all (a dessert-only kitchen): the rest becomes the headline.
    if (mains.length === 0 && rest.length > 0) {
      headline = [{ title: "On the menu", dishes: rest }];
      rest = [];
    }
  }

  return {
    headline,
    rest: byStation(rest),
    staples: byStation(always),
    staplesCount: always.length,
    empty: unique.length === 0,
  };
}

/** A dish's average score in its verdict color (or its rarity name, per settings). */
function Score({ score }: { score: DishScore }) {
  const plates = score.plates === 1 ? "1 plate" : `${score.plates} plates`;
  const rarity = RARITIES[rarityOf(score.score)];
  return (
    <span
      title={`Average Slopkins score · ${plates}`}
      className={`shrink-0 font-medium tabular-nums text-[14.5px] ${SENTIMENT_STYLES[bandOf(score.score)].number} ${rarity.number}`}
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
      data-meal-guide-checkbox
      className={`relative grid size-5 shrink-0 place-items-center rounded-full transition ${
        on ? "bg-slopkins-blue text-on-slopkins-blue" : "border border-gray-300"
      }`}
    >
      <span
        className="pointer-events-none absolute inset-0.5 rounded-full bg-slopkins-blue"
        style={{ opacity: "var(--meal-guide-checkbox-opacity, 0)" }}
      />
      {on && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="relative size-3">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  );
}

/** "Butter Chicken, Garlic Naan & 2 more" */
export function plateSentence(names: string[]) {
  const shown = names.length > SENTENCE_NAMES + 1 ? names.slice(0, SENTENCE_NAMES) : names;
  const more = names.length - shown.length;
  const list = more > 0 ? [...shown, `${more} more`] : shown;
  return list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} & ${list.at(-1)}`;
}

function afterScanReveal(reveal: HTMLDivElement | null, run: () => void) {
  let canceled = false;
  const animations = reveal?.getAnimations() ?? [];
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (!canceled) run();
  });
  return () => { canceled = true; };
}

function ScanGuideButton({ onScan, disabled, pulsePending, revealRef }: {
  onScan: () => void;
  disabled: boolean;
  pulsePending: RefObject<boolean>;
  revealRef: RefObject<HTMLDivElement | null>;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rippleRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const wrapper = revealRef.current;
    const button = buttonRef.current;
    if (!wrapper || !button) return;

    const width = button.getBoundingClientRect().width;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      wrapper.style.width = `${width}px`;
      wrapper.style.opacity = "1";
      return;
    }

    const duration = 760;
    const easing = "cubic-bezier(0.12, 0.9, 0.22, 1)";
    const expansion = wrapper.animate(
      [
        { width: "0px", opacity: 0 },
        { width: `${width}px`, opacity: 1 },
      ],
      { duration, easing, fill: "forwards" },
    );
    const buttonExpansion = button.animate(
      [
        { width: "0px", paddingLeft: "0px", paddingRight: "0px" },
        { width: `${width}px`, paddingLeft: "16px", paddingRight: "16px" },
      ],
      { duration, easing },
    );
    return () => {
      expansion.cancel();
      buttonExpansion.cancel();
    };
  }, [revealRef]);

  useEffect(() => {
    const button = buttonRef.current;
    const ripples = rippleRef.current?.children;
    if (!button || !ripples || !pulsePending.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animations: Animation[] = [];
    let frame: number | undefined;
    const play = () => {
      if (!pulsePending.current) return;
      pulsePending.current = false;
      for (const [index, ripple] of Array.from(ripples).entries()) {
        const strength = index === 0 ? 30 : 22;
        const color = `color-mix(in srgb, var(--color-slopkins-blue) ${strength}%, transparent)`;
        animations.push(ripple.animate(
          [
            { boxShadow: `0 0 0 0 ${color}`, opacity: 1 },
            { boxShadow: `0 0 0 32px ${color}`, opacity: 0, offset: 0.75 },
            { boxShadow: `0 0 0 32px ${color}`, opacity: 0 },
          ],
          { delay: index * 650, duration: 2400, easing: "ease-out" },
        ));
      }
    };

    // Wait for the expanded button to be on screen before consuming the cue.
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      if (!entry || entry.intersectionRatio < 0.75) return;
      observer?.disconnect();
      play();
    }, { threshold: 0.75 });
    const stopWaiting = afterScanReveal(revealRef.current, () => {
      if (observer) observer.observe(button);
      else frame = requestAnimationFrame(play);
    });
    return () => {
      stopWaiting();
      observer?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      animations.forEach((animation) => animation.cancel());
    };
  }, [pulsePending, revealRef]);

  return (
    <>
      {/* Keep the rings outside the button's clipped reveal content. */}
      <span ref={rippleRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute inset-0 rounded-full opacity-0" />
        <span className="absolute inset-0 rounded-full opacity-0" />
      </span>
      <button
        ref={buttonRef}
        type="button"
        onClick={onScan}
        disabled={disabled}
        className="absolute right-0 top-0 flex min-h-11 w-max shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-full bg-slopkins-blue px-4 text-sm font-medium text-on-slopkins-blue transition hover:opacity-85 focus-visible:outline-none focus-visible:brightness-90 motion-safe:active:scale-95"
      >
        <CameraIcon className="size-5" />
        Scan your plate
      </button>
    </>
  );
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
  isToday,
  future,
  date,
  hallName,
  mealLabel,
  busy,
  busyLabel,
  onNext,
  onRemove,
  pulse,
}: {
  hallSlug: HallSlug;
  signedIn: boolean;
  picks: MenuDish[];
  calories: number | null;
  canLog: boolean;
  isToday: boolean;
  future: boolean;
  date: string;
  hallName: string;
  mealLabel: string | null;
  busy: boolean;
  busyLabel: string | null;
  onNext: () => void;
  onRemove: (dish: MenuDish) => void;
  pulse: ReturnType<typeof useEntryPulse>;
}) {
  const { active } = useMealLogGuide();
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

  const arrow = <NextButton onNext={onNext} busy={busy} />;

  if (empty && !active) return <StartMealLogButton {...pulse} />;

  const instructions = !canLog ? (
    <>
      <p className="flex-1 font-serif text-[1.09rem] leading-tight text-gray-500">{weekday}&apos;s menu.</p>
      {todayLink}
    </>
  ) : !signedIn ? (
    <>
      <p className="flex-1 font-serif text-[1.09rem] leading-tight text-gray-500">Log in to rank what you had.</p>
      <Link
        href="/login"
        className="flex h-12 shrink-0 items-center rounded-full bg-foreground px-6 text-[15px] text-background transition hover:opacity-85"
      >
        Log in
      </Link>
    </>
  ) : (
    <div className="min-w-0 flex-1" role="status">
      <p className="font-serif text-lg font-bold leading-tight">What did you eat?</p>
      <p className="mt-1 text-sm">Tap dishes on the menu to add them to your plate.</p>
    </div>
  );

  return (
    <>
      {/* Phones and narrower laptops. */}
      <div
        data-tour="review-meal"
        className={`fixed inset-x-0 bottom-16 z-30 border-t px-4 py-3 md:bottom-0 md:left-[72px] lg:left-52 xl:hidden ${empty && active ? "border-slopkins-blue/20 bg-[color-mix(in_srgb,var(--color-slopkins-blue)_12%,var(--background))]" : "border-gray-200 bg-background"}`}
      >
        <div className="mx-auto flex max-w-[37.5rem] items-center gap-4">
          {empty ? instructions : (
            <>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[1.09rem] leading-[1.15] text-pretty">
                  {plateSentence(picks.map((dish) => dish.name))}
                </p>
                {note && <p className="mt-0.5 text-[13px] text-gray-500">{note}</p>}
              </div>
              {arrow}
            </>
          )}
          {empty && active && <CloseMealLogGuide stopPulse={pulse.stopPulse} />}
        </div>
      </div>

      {/* Wide screens: the guide and plate sit beside the menu. */}
      {empty && active ? (
        <SideColumn>
          <aside className="sticky top-8 rounded-xl border border-slopkins-blue/20 bg-[color-mix(in_srgb,var(--color-slopkins-blue)_12%,var(--background))] p-4">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{instructions}</div>
              {active && <CloseMealLogGuide stopPulse={pulse.stopPulse} />}
            </div>
          </aside>
        </SideColumn>
      ) : (
        <SideColumn>
          <aside
            aria-label="Your plate"
            className="sticky top-8 flex max-h-[calc(100vh-4rem)] flex-col overflow-y-auto rounded-xl bg-gray-50 p-5"
          >
            <p className="text-[13px] text-gray-500">
              {isToday ? "Your plate" : canLog ? `Your plate · ${weekday}` : weekday} · {hallName}
              {mealLabel ? ` · ${mealLabel}` : ""}
            </p>
            {!canLog ? (
              <>
                <p className="mt-3 font-serif text-[1.2rem] leading-tight text-gray-500">
                  {future ? `Just looking. Log it on ${weekday}.` : "Just looking."}
                </p>
                <div className="mt-6">{todayLink}</div>
              </>
            ) : !signedIn ? (
              <>
                <p className="mt-3 font-serif text-[1.2rem] leading-tight text-gray-500">Log in to rank what you had.</p>
                <Link href="/login" className="mt-6 flex h-12 items-center justify-center rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85">Log in</Link>
              </>
            ) : empty ? (
              <>
                <p className="mt-3 font-serif text-[1.2rem] leading-tight text-gray-400">{isToday ? "Tap what you had." : `Tap what you had on ${weekday}.`}</p>
              </>
            ) : (
              <>
            <ul className="mt-3">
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
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-full bg-slopkins-blue text-[15px] text-on-slopkins-blue transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
            >
              Rate
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
              </>
            )}
          </aside>
        </SideColumn>
      )}
    </>
  );
}

/**
 * "Rate →" to /rank on the plate bar. Words, not a bare
 * arrow, make the next step clear; the meal is saved after it is rated.
 */
function NextButton({ onNext, busy }: { onNext: () => void; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onNext}
      disabled={busy}
      aria-label="Rate this plate"
      className="flex h-[52px] shrink-0 items-center gap-2 rounded-full bg-slopkins-blue pl-5 pr-4 text-[15px] text-on-slopkins-blue transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
    >
      Rate
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-[18px]">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </button>
  );
}

/**
 * A dish up close: where it's served, its score, and (signed in) favorite,
 * Want to try and its nutrition label. A sheet from the bottom on phones.
 */
function DishSheet({
  dish,
  station,
  score,
  showMacros,
  signedIn,
  onClose,
  onNutrition,
  children,
}: {
  dish: MenuDish | null;
  /** The dish's station as shown (see stationLabel). */
  station: string;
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
  // A page Next hides stays mounted: never leave a modal open behind it.
  // Closing fires onClose, so the sheet's dish is cleared too.
  useEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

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
              <h2 className="font-serif text-[1.5rem] leading-[1.05]">{dish.name}</h2>
              <p className="mt-1.5 text-sm text-gray-500">{station}</p>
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
                <span className={`font-serif text-[1.14rem] font-medium tabular-nums ${SENTIMENT_STYLES[bandOf(score.score)].number}`}>
                  {formatScore(score.score)}
                </span>{" "}
                from {score.plates === 1 ? "1 plate" : `${score.plates} plates`}
              </>
            ) : (
              "No scores yet. Be the first to try it."
            )}
          </p>
          {dish.tags.length > 0 && <p className="mt-2 text-[13px] text-gray-500">{dish.tags.join(" · ")}</p>}
          {children}
          {/* No label to show for items without nutrition (the BLC cafe's). */}
          {signedIn && Object.values(dish.nutrition).some((value) => value !== null) && (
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
