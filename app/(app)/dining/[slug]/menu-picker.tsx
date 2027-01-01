"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { dishCandidates, unambiguousDishes } from "@/features/plate-scan/candidates";
import { buildPlates, type BuiltPlate, type Preferences } from "@/features/plate-builder/build";
import { PlateBuilderSheet } from "@/features/plate-builder/plate-builder-sheet";
import { hideDish, loadHiddenDishes, unhideDish } from "@/features/plate-builder/hidden";
import { buildSections, mealStatus, SORTS, type SortKey } from "@slopkins/core/dining/sections";
import { useMealPhoto } from "@/features/ranking/components/use-meal-photo";
import { parseDraft, readDraftRaw, sendDraft, type MealDishSource } from "@/features/ranking/draft";
import { SENTIMENT_STYLES } from "@/features/ranking/components/styles";
import { SaveDishToggle } from "@/features/ranking/components/save-dish-toggle";
import { RawMeatReport } from "@/features/dining/raw-meat/report-button";
import type { DishScore } from "@slopkins/core/ranking/queries";
import { bandOf, formatScore, SCORE_RANGES } from "@slopkins/core/ranking/score";
import { addDays, formatDay, todayISO } from "@slopkins/core/dates";
import { beforeFirstMeal, lastStartedIndex, servingNowIndex } from "@slopkins/core/hours";
import { stationLabel, type HallSlug } from "@slopkins/core/halls";
import type { MenuDish, MenuTab, Nutrition } from "@slopkins/core/menu-types";
import { mealTotals, nutritionFor, type Basis } from "@slopkins/core/nutrition";
import { BuiltPlateCard, NothingFits, type Built } from "./built-plate";
import { DayMenu, type MenuDay } from "./day-switcher";
import { PickMark, Score } from "./dish-marks";
import { DishSheet } from "./dish-sheet";
import { PresetsSheet } from "@/features/presets/presets-sheet";
import type { PlatePreset } from "@slopkins/core/presets/presets";
import { MacrosMenu } from "./macros-menu";
import { NutritionFacts } from "./nutrition-facts";
import { PlateBar } from "./plate-bar";
import { ScanGuideButton, useCheckboxFlash } from "./scan-guide";
import { ROW_FADE, useCurrentInView } from "./scroll-row";
import { setShowMacros, useShowMacros } from "../use-macros";
import { useEntryPulse, useMealLogGuide } from "../../meal-log-guide";
import { ArrowRightIcon } from "@/lib/icons";
import { LogInLink } from "@/features/auth-social/log-in-link";

// The plate scanner's UI, loaded only once the camera button is tapped.
const ScanPlate = dynamic(() => import("@/features/plate-scan/scan-plate"), { ssr: false });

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
  date,
  savedFoodIds,
  favoriteFoodIds,
  scores,
  canScan = false,
  extendedScanTabs = [],
  captureScanFixtures = false,
  rawMeat = NO_RAW_MEAT,
  canBuildPlate = false,
  presets = null,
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
  /** Your plate presets; null when signed out. */
  presets?: PlatePreset[] | null;
}) {
  const router = useRouter();
  const [going, startGoing] = useTransition();
  const { active: guideActive, setActive: setGuideActive, picked, setPicked } = useMealLogGuide();
  const pulse = useEntryPulse();
  const dishGuideRef = useRef<HTMLDivElement>(null);
  const scanRevealRef = useRef<HTMLDivElement>(null);
  const photo = useMealPhoto();
  // The meal you picked, here or at the hall you came from. -1: none, or this hall has no food for it.
  const pickedTab = picked.meal === null ? -1 : tabs.findIndex((t) => t.meal === picked.meal && t.dishes.length > 0);
  const [tabIndex, setTabIndex] = useState(() => {
    if (pickedTab >= 0) return pickedTab;
    // Logging: the meal you just ate rather than the next one.
    const eaten = guideActive && isToday ? lastStartedIndex(hallSlug, tabs) : -1;
    return eaten >= 0 ? eaten : firstTab;
  });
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
  const [built, setBuilt] = useState<Built | null>(null);
  // Just hid a dish from built plates: "<dish> hidden from Build a plate · Undo",
  // with what to put back on Undo (the builder's state and your plate before).
  const [justHidden, setJustHidden] = useState<{ dish: MenuDish; built: Built; picks: MenuDish[] } | null>(null);
  useEffect(() => {
    if (!justHidden) return;
    const timer = setTimeout(() => setJustHidden(null), 8000);
    return () => clearTimeout(timer);
  }, [justHidden]);
  if (!guideActive && scanFile) {
    setScanFile(null);
    setScanBusy(false);
  }
  // Presets: the sheet, and after one is added, what was and wasn't on this menu.
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!presetNotice) return;
    const timer = setTimeout(() => setPresetNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [presetNotice]);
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
  // The photo that went with it: /rank may have removed or changed it since.
  const sentPhoto = useRef<string | null>(null);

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
    sentPhoto.current = null;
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
  /** Where a pick came from. Null when the dish is at two stations and we can't tell which one you meant. */
  function sourceOf(dish: MenuDish, stationKnown = false): MealDishSource | null {
    const unique = stationKnown || tab.dishes.filter((row) => row.id === dish.id).length === 1;
    return unique ? { tab: tab.menuTypeSlug, station: dish.station, name: dish.name } : null;
  }
  /** This plate isn't the work of a scan anymore. */
  function forgetScans() {
    confirmedScans.current.delete(plateKey);
    extendedScans.current.delete(plateKey);
  }
  function switchTab(index: number) {
    if (handoff.current) return;
    if (tabs[index].meal) setPicked({ meal: tabs[index].meal });
    showTab(index);
  }
  function showTab(index: number) {
    attributableScan.current = null;
    setTabIndex(index);
    endScan();
    setQuery("");
  }

  // This page stays mounted while you're elsewhere, so coming back would show
  // whatever tab you left on, even hours later. Each time it's shown, move to the
  // meal you picked at the hall you came from, or else the one being served now,
  // as a fresh visit would, unless you're mid-plate on this tab or a scan is open.
  function moveTo(index: number) {
    if (index < 0 || index === activeTab || plate.size > 0 || scanFile !== null || handoff.current) return;
    showTab(index);
  }
  useEffect(() => {
    // Syncing with the clock, once per showing: one extra render is fine.
    if (pickedTab >= 0) moveTo(pickedTab);
    else if (isToday && !guideActive) moveTo(servingNowIndex(hallSlug, tabs));
    // Runs only when the page is shown, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Logging a meal: go to the one you just ate (at 2:05 pm, lunch and not
  // dinner), unless you picked a meal yourself.
  useEffect(() => {
    if (guideActive && isToday && pickedTab < 0) moveTo(lastStartedIndex(hallSlug, tabs));
    // Runs when logging starts and when the page is shown, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideActive]);

  // Switching halls keeps this day, even past one without days (the BLC cafe).
  useEffect(() => {
    if (!fixedMenu) setPicked({ day: isToday ? null : date });
  }, [fixedMenu, isToday, date, setPicked]);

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
      if (plate.size === 1) forgetScans();
      plateSources().delete(dish.id);
    } else {
      plateSources().set(dish.id, sourceOf(dish, knownStation));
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
      if ([...plate.keys()].every((id) => ids.includes(id))) forgetScans();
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
    const draft: Parameters<typeof sendDraft>[0] = {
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
    sendDraft(draft, sentPhoto.current);
    sentPhoto.current = draft.photoPath;
    startGoing(() => router.push("/rank"));
  }

  /**
   * "I had this · rank it", offered only while your plate is empty: this dish
   * becomes the plate, straight to ranking. With picks, the sheet adds to the plate instead.
   */
  function rankOnly(dish: MenuDish) {
    if (handoff.current || going) return;
    sourcesByPlate.current.set(plateKey, new Map([[dish.id, sourceOf(dish, extendedScans.current.has(plateKey))]]));
    attributableScan.current = null;
    confirmedScans.current.delete(plateKey);
    endScan();
    setPlate(new Map([[dish.id, dish]]));
    setSheetDish(null);
    void next([dish]);
  }

  /** Makes these dishes this tab's plate, replacing what was there, ready to edit or rate. */
  function applyDishes(dishes: MenuDish[]) {
    if (handoff.current) return;
    sourcesByPlate.current.set(plateKey, new Map(dishes.map((dish) => [dish.id, sourceOf(dish)])));
    attributableScan.current = null;
    forgetScans();
    endScan();
    setPlate(new Map(dishes.map((dish) => [dish.id, dish])));
    // Picking happens in a Log Meal session: start one so the plate bar and checkmarks show.
    if (!guideActive) setGuideActive(true);
  }

  /**
   * Adds a preset's dishes that are on this menu to your plate, keeping what's
   * already on it, and says which of its dishes aren't here.
   */
  function addPreset(preset: PlatePreset, found: MenuDish[], missing: string[]) {
    if (handoff.current || found.length === 0) return;
    const sources = plateSources();
    for (const dish of found) if (!plate.has(dish.id)) sources.set(dish.id, sourceOf(dish));
    setPlate((prev) => {
      const next = new Map(prev);
      for (const dish of found) if (!next.has(dish.id)) next.set(dish.id, dish);
      return next;
    });
    setPresetsOpen(false);
    setPresetNotice(
      missing.length === 0
        ? `Added ${preset.name}.`
        : `Added ${preset.name}. Not on this menu: ${missing.join(", ")}.`,
    );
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
    if (result.plates[index]) applyDishes(dishesOf(result.plates[index]));
  }

  /**
   * Never build plates with this dish again (it stays on menus). Only it is
   * swapped: the plate keeps the rest of what's on it when some plate can.
   */
  function hideFromBuilder(dish: MenuDish) {
    if (!built || handoff.current) return;
    const rest = picks.filter((pick) => pick.id !== dish.id).map((pick) => pick.id);
    const keepsAll = (plate: BuiltPlate) => rest.every((id) => dishesOf(plate).some((d) => d.id === id));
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
    applyDishes(dishesOf(built.plates[index]));
  }

  const sections = useMemo(
    () => buildSections(tab, scores, query, activeSort, basis, fixedMenu ? null : dayWord, stationFilter),
    [tab, scores, query, activeSort, basis, fixedMenu, dayWord, stationFilter],
  );
  // Browsing the menu should open dish details. Only an explicit Log Meal
  // session turns dish taps into plate selections.
  const canSelectDishes = guideActive && canPick;
  useCheckboxFlash(dishGuideRef, scanRevealRef, canSelectDishes);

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
  const busy = going || scanBusy || photo.uploading || waitingForScan;
  // Logging after midnight or before breakfast: what you ate is on yesterday's menu.
  const ateYesterday = canSelectDishes && isToday && plate.size === 0 && beforeFirstMeal(hallSlug, tabs);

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

      {ateYesterday && (
        <p className="mt-1 text-sm text-gray-500">
          Ate last night?{" "}
          <Link
            href={`/dining/${hallSlug}?date=${addDays(date, -1)}`}
            onNavigate={() => setPicked({ meal: "dinner" })}
            className="inline-block py-2 text-foreground underline decoration-gray-300 underline-offset-4 hover:decoration-foreground"
          >
            Log yesterday&apos;s dinner
          </Link>
        </p>
      )}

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
              <ScanGuideButton onScan={openScan} disabled={scanBusy} revealRef={scanRevealRef} />
            </div>
          )}
        </div>
      )}

      {scanNotice && guideActive && <p role="status" className="mt-2 text-sm">{scanNotice}</p>}
      {presetNotice && guideActive && <p role="status" className="mt-2 text-sm">{presetNotice}</p>}
      {built?.plateKey === plateKey && (
        built.plates.length === 0 ? (
          <NothingFits mealLabel={tab.label} hidden={justHidden?.dish} onUndoHide={undoHide} />
        ) : guideActive && plate.size > 0 && (
          <BuiltPlateCard
            built={built}
            picks={picks}
            tab={tab}
            scores={scores}
            showMacros={showMacros}
            hidden={justHidden?.dish}
            locked={going || waitingForScan}
            busy={busy}
            onDismiss={() => setBuilt(null)}
            onHide={hideFromBuilder}
            onUndoHide={undoHide}
            onTryAnother={tryAnotherPlate}
            onRate={() => next()}
          />
        )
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
            forgetScans();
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
        date={date}
        hallName={hallName}
        mealLabel={tab.meal ? tab.label : null}
        busy={busy}
        busyLabel={scanBusy ? "Scanning your plate…" : photo.uploading ? "Uploading photo…" : null}
        onNext={() => next()}
        onRemove={toggle}
        onPresets={canPick && presets ? () => setPresetsOpen(true) : undefined}
        pulse={pulse}
      />

      {canPick && presets && (
        <PresetsSheet
          open={presetsOpen}
          presets={presets}
          menu={tab.dishes}
          picks={picks}
          hallSlug={hallSlug}
          onAdd={addPreset}
          onClose={() => setPresetsOpen(false)}
        />
      )}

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
        {/* Signed out, on a day that can be logged: what an account is for. */}
        {sheetDish && !signedIn && canLog && (
          <LogInLink className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85">
            Log in to rank this
          </LogInLink>
        )}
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
            disabled={busy}
            className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
          >
            I had this · rank it
            <ArrowRightIcon />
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
              <SaveDishToggle
                list="favorites"
                hallSlug={hallSlug}
                menuTypeSlug={tab.menuTypeSlug}
                date={date}
                foodId={sheetDish.id}
                name={sheetDish.name}
                on={favorites.has(sheetDish.id)}
                onChange={(on) => setFavorites(withId(favorites, sheetDish.id, on))}
              />
            </label>
            <label className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
              <span>
                Want to try
                <span className="block text-[13px] text-gray-500">Saved to your profile</span>
              </span>
              <SaveDishToggle
                list="want-to-try"
                hallSlug={hallSlug}
                menuTypeSlug={tab.menuTypeSlug}
                date={date}
                foodId={sheetDish.id}
                name={sheetDish.name}
                on={saved.has(sheetDish.id)}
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

/** A tab's plate before anything's picked. Shared and never changed (setPlate always copies). */
const NO_PICKS: Map<number, MenuDish> = new Map();

function withId(set: Set<number>, id: number, on: boolean) {
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

const dishesOf = (plate: BuiltPlate) => [plate.main, ...plate.sides];

/** How many of these stations' dishes are on your plate. */
function picksIn(groups: [string, MenuDish[]][], plate: Map<number, MenuDish>) {
  return groups.reduce((sum, [, dishes]) => sum + dishes.filter((dish) => plate.has(dish.id)).length, 0);
}
