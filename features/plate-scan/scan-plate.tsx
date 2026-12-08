"use client";

// "Scan your plate" on today's menu: take or choose a photo of your plate, and
// get up to 8 suggestions from this tab's menu. Nothing is selected without a
// tap. Anything the scan missed can be searched and added from the same menu
// right here alongside the menu. Loaded with next/dynamic so the menu page
// does not carry this code
// (or the station vectors) until the button mounts; the model and worker load
// only after a photo is chosen.
import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { stationLabel } from "@/lib/halls";
import type { MenuDish } from "@/lib/menu-parse";
import { button } from "@/lib/ui";
import { buildCandidates, dishCandidates, isNatureBarItem, unambiguousDishes } from "./candidates";
import { createScanner, fetchEmbeddings, FIRST_DOWNLOAD_MB, isModelCached, rankStations, recordScan, requestPersist, type Embeddings, type Scanner, type StationResults } from "./client";
import { requestScanVectorToken } from "./privacy";
import { scaledSize } from "./crops";
import { MODEL, TEXT_DTYPE, TEXT_VECTOR_CODEC } from "./model";
import { PROMPT_VERSION } from "./prompts";
import type { Meal } from "./names";
import { DEFAULT_PRIOR_MAIN, type Chip } from "./score";
import stationsFile from "./stations.json";

const STATIONS = stationsFile.model === MODEL && stationsFile.promptVersion === PROMPT_VERSION &&
  stationsFile.textDtype === TEXT_DTYPE && stationsFile.vectorCodec === TEXT_VECTOR_CODEC
  ? Object.fromEntries(Object.entries(stationsFile.stations).map(([name, vector]) => [name, Float32Array.from(vector)]))
  : {};

type Status = "checking" | "loading" | "processing" | "suggestions" | "error";

type Result = { chips: Chip[]; thumb: string };

// A failed scan: what to tell the user, plus the exact cause (which step,
// and the browser's own message) shown small underneath.
type Failure = { message: string; detail?: string };
class ScanError extends Error {
  constructor(message: string, readonly detail?: string) {
    super(message);
  }
}

// Set while a scan runs. If it's still there when the scanner mounts, the page
// reloaded mid-scan: on iPhones that's Safari running out of memory.
const RUNNING_KEY = "plate-scan:running";

function reloadedMidScan(): Failure | null {
  try {
    if (!sessionStorage.getItem(RUNNING_KEY)) return null;
  } catch {
    return null;
  }
  return {
    message:
      "The last scan stopped because the page reloaded. Your phone probably ran out of memory. Close other tabs and apps, then try again.",
    detail: "Page reloaded during a scan",
  };
}

function markRunning(running: boolean) {
  try {
    if (running) sessionStorage.setItem(RUNNING_KEY, String(Date.now()));
    else sessionStorage.removeItem(RUNNING_KEY);
  } catch {
    // Private mode or storage off: just no reload detection.
  }
}

// What this browser is missing to run the scanner, if anything.
function missingSupport() {
  if (typeof WebAssembly === "undefined") return "WebAssembly";
  if (typeof Worker === "undefined") return "Web Workers";
  if (typeof OffscreenCanvas === "undefined") return "OffscreenCanvas";
  if (typeof createImageBitmap === "undefined") return "createImageBitmap";
  return null;
}

// Runs one step of a scan, labeling any error with the step it came from.
async function step<T>(label: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (caught) {
    if (caught instanceof ScanError) throw caught;
    const raw = caught instanceof Error ? `${caught.name}: ${caught.message}` : String(caught);
    throw new ScanError(explain(label, raw), `${label} failed. ${raw}`);
  }
}

// The user-facing message for a failed step.
function explain(label: string, raw: string) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You're offline. Connect to the internet and try again.";
  if (/out of memory|Aborted\(|RangeError|allocation/i.test(raw)) {
    return "Your phone ran out of memory while scanning. Close other tabs and apps, then try again.";
  }
  if (/quota/i.test(raw)) return "Your phone doesn't have enough free storage to save the scanner. Free up some space and try again.";
  if (label === STEPS.photo) return "Couldn't open that photo. Try another photo, or a JPEG or PNG.";
  if (label === STEPS.dishes) return "Couldn't load this menu's dish data. Check your connection and try again.";
  if (label === STEPS.model) return "Couldn't load the scanner. Check your connection (it's a big download the first time) and try again.";
  return "Couldn't scan that photo. Try again or pick your dishes from the menu.";
}

const STEPS = {
  photo: "Reading the photo",
  dishes: "Loading this menu's dishes",
  model: "Loading the scanner",
  analyze: "Analyzing the photo",
} as const;

export default function ScanPlate({
  hallSlug,
  meal,
  date,
  menuTypeSlug,
  onScanStart,
  onScanReady,
  dishes,
  ambiguousFoodIds,
  isPicked,
  onChip,
  onShowStation,
  onUsePhoto,
  onClose,
  file,
  onChoosePhoto,
  onBusy,
  captureFixture,
  fetchedAt,
}: {
  hallSlug: string;
  meal: Meal | null;
  date: string;
  menuTypeSlug: string;
  onScanStart: (id: string) => void;
  onScanReady: (id: string, completion: Promise<boolean>) => void;
  dishes: MenuDish[];
  ambiguousFoodIds: number[];
  /** Whether any of these dishes is in the cart. */
  isPicked: (ids: number[]) => boolean;
  /** A dish chip was tapped: remove its dishes if picked, otherwise add the first. */
  onChip: (ids: number[], station?: string) => void;
  /** "Browse all … items" was tapped: show the station in the menu. */
  onShowStation: (station: string) => void;
  /** Use the scanned photo as the meal photo (uploads it). */
  onUsePhoto: (file: File) => void;
  onClose: () => void;
  file: File;
  onChoosePhoto: () => void;
  onBusy: (busy: boolean) => void;
  captureFixture?: boolean;
  fetchedAt?: number;
}) {
  const [failure, setFailure] = useState<Failure | null>(reloadedMidScan);
  const [status, setStatus] = useState<Status>(meal === null ? "checking" : "loading");
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [fixture, setFixture] = useState<{ id: string; json: string } | null>(null);
  const [stationResults, setStationResults] = useState<StationResults>({ status: "none", items: {} });
  const [openStation, setOpenStation] = useState<string | null>(null);
  const stationPanelId = useId();
  const stationPanel = useRef<HTMLElement>(null);
  const stationItems = openStation ? stationResults.items[openStation] ?? [] : [];
  const recording = useRef<ReturnType<typeof recordScan> | null>(null);
  const cancelStations = useRef<(() => void) | null>(null);
  // Dishes added by hand from the menu, shown as chips after the suggestions.
  const [added, setAdded] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  // Refs, not state: reset() runs from a cleanup that only sees the first render.
  const generation = useRef(0);
  const scanner = useRef<Scanner | null>(null);
  const checking = useRef<AbortController | null>(null);
  const thumb = useRef<string | null>(null);

  const dropResult = useCallback(() => {
    cancelStations.current?.();
    cancelStations.current = null;
    recording.current = null;
    setOpenStation(null);
    setStationResults({ status: "none", items: {} });
    if (thumb.current) URL.revokeObjectURL(thumb.current);
    thumb.current = null;
    setResult(null);
    setAdded([]);
    setQuery("");
  }, []);

  /** Back to the Scan plate button: stops any scan, frees the model and the thumbnail. */
  const reset = useCallback(() => {
    generation.current++;
    checking.current?.abort();
    scanner.current?.dispose();
    scanner.current = null;
    markRunning(false);
    dropResult();
    setProgress(null);
    setStatus(meal === null ? "checking" : "loading");
  }, [dropResult, meal]);

  /** Cancel or Clear scan: stops any scan and removes the scanner. */
  function close() {
    reset();
    onClose();
  }

  // Next keeps recently visited menus mounted but runs cleanups when hidden.
  useLayoutEffect(() => reset, [reset]);

  async function scan(file: File) {
    const attempt = ++generation.current;
    const id = crypto.randomUUID();
    onScanStart(id);
    setFixture(null);
    const consent = requestScanVectorToken().catch(() => null);
    setStatus(meal === null ? "checking" : "loading");
    setFailure(null);
    dropResult();
    const current = () => attempt === generation.current;
    setProgress(null);
    const cached = await isModelCached();
    if (!current()) return;
    if (meal !== null) {
      setStatus(cached ? "processing" : "loading");
      if (!cached) requestPersist();
    }
    markRunning(true);

    try {
      const missing = missingSupport();
      if (missing) {
        throw new ScanError(
          "This browser can't run the scanner. On an iPhone, update to iOS 16.4 or later; otherwise try the latest Safari or Chrome.",
          `Missing ${missing}`,
        );
      }
      const eligible = unambiguousDishes(dishes, ambiguousFoodIds);
      const ids = new Set(dishCandidates(eligible, meal).flatMap((candidate) => candidate.ids));
      const expected = new Map(eligible
        .filter((dish) => ids.has(dish.id) || (meal !== null && isNatureBarItem(dish)))
        .map((dish) => [dish.id, dish.name]));
      let preflight: Embeddings | undefined;
      if (meal === null) {
        const lookup = new AbortController();
        checking.current?.abort();
        checking.current = lookup;
        const capture = (availability: [number, string][] | null) => {
          if (!current() || !captureFixture) return;
          setFixture({ id, json: JSON.stringify({
            id, hall: hallSlug, menuTypeSlug, date, fetchedAt, model: MODEL, promptVersion: PROMPT_VERSION,
            dishes: dishes.map(({ id: foodId, name, station, isMain }) => ({ id: foodId, name, station, isMain })),
            ambiguousFoodIds, availability,
          }) });
        };
        try {
          const available = await step(STEPS.dishes, fetchEmbeddings(expected, { signal: lookup.signal, batchSize: 80 }));
          preflight = available;
          capture([...expected].filter(([foodId]) => available.vectors.has(foodId)));
        } catch (error) {
          capture(null);
          throw error;
        } finally {
          if (checking.current === lookup) checking.current = null;
        }
        if (!current()) return;
        if (!preflight.vectors.size) throw new ScanError("Scanning isn't ready for this menu yet. Pick your dishes from the menu.");
        setStatus(cached ? "processing" : "loading");
        if (!cached) requestPersist();
      }
      const worker = createScanner((loaded, total) => {
        if (current()) setProgress({ loaded, total });
      });
      scanner.current = worker;
      const [embeddings, bitmap] = await Promise.all([
        preflight ?? step(STEPS.dishes, fetchEmbeddings(expected, { batchSize: 80 })),
        step(STEPS.photo, photoBitmap(file)),
        step(STEPS.model, worker.load()),
      ]);
      if (!current()) return bitmap.close();
      if (embeddings.vectors.size === 0) {
        bitmap.close();
        throw new ScanError(
          "Scanning isn't ready for this menu yet. Pick your dishes from the menu.",
          "No dish data stored for this menu yet",
        );
      }
      setStatus("processing");
      const groups = buildCandidates(eligible, meal, embeddings.vectors, STATIONS);
      const { chips, crops, timings } = await step(STEPS.analyze, worker.suggest(bitmap, groups, DEFAULT_PRIOR_MAIN));
      if (!current()) return;
      console.info(`[plate-scan] ${crops.length} images, timings (ms)`, timings);

      // Free the model before any camera can open again.
      worker.dispose();
      scanner.current = null;
      dropResult();
      thumb.current = URL.createObjectURL(file);
      setResult({ chips, thumb: thumb.current });
      markRunning(false);
      setStatus("suggestions");
      const log = recordScan(id, { hallSlug, meal, date, menuTypeSlug, model: embeddings.model }, chips, crops, consent);
      recording.current = log;
      onScanReady(id, log.completion);
      const controller = new AbortController();
      if (chips.some((chip) => chip.station)) {
        setStationResults({ status: "loading", items: {} });
        const finish = (results: StationResults) => {
          window.clearTimeout(timeout);
          cancelStations.current = null;
          log.finalize(results);
          if (current() && !controller.signal.aborted) setStationResults(results);
          controller.abort();
        };
        const timeout = window.setTimeout(() => finish({ status: "timeout", items: {} }), 5000);
        cancelStations.current = () => finish({ status: "cancelled", items: {} });
        void rankStations(eligible, chips, crops, controller.signal, embeddings.model).then((results) => {
          if (!controller.signal.aborted) finish(results);
        }).catch(() => {
          if (!controller.signal.aborted) finish({ status: "failed", items: {} });
        });
      } else {
        log.finalize({ status: "none", items: {} });
      }
      onUsePhoto(file);
      onBusy(false);
    } catch (caught) {
      if (!current()) return;
      markRunning(false);
      scanner.current?.dispose();
      scanner.current = null;
      dropResult();
      const failed =
        caught instanceof ScanError
          ? { message: caught.message, detail: caught.detail }
          : { message: explain("", String(caught)), detail: caught instanceof Error ? `${caught.name}: ${caught.message}` : String(caught) };
      console.warn("[plate-scan]", failed.detail ?? failed.message, caught);
      setFailure(failed);
      setStatus("error");
      onBusy(false);
    }
  }

  const lastFile = useRef<File | null>(null);
  const startScan = useEffectEvent((image: File) => {
    const firstFile = lastFile.current === null;
    lastFile.current = image;
    if (firstFile && failure) {
      markRunning(false);
      setStatus("error");
      onBusy(false);
      return;
    }
    void scan(image);
  });

  useEffect(() => {
    let canceled = false;
    queueMicrotask(() => {
      if (canceled || lastFile.current === file) return;
      startScan(file);
    });
    return () => { canceled = true; };
  }, [file]);

  // Every dish on this tab once (a dish can be listed at several stations).
  const searchDishes = meal === null ? unambiguousDishes(dishes, ambiguousFoodIds) : dishes;
  const menuDishes = [...new Map(searchDishes.map((dish) => [meal === null ? JSON.stringify([dish.id, dish.station]) : dish.id, dish])).values()];
  // Already a chip: suggested or added, so search doesn't offer it twice.
  const shown = new Set([...(result?.chips.flatMap((chip) => meal === null
    ? [...chip.ids, ...chip.alternates.flatMap((option) => option.ids)] : chip.ids) ?? []), ...added]);
  const search = query.trim().toLowerCase();
  const matches = search
    ? menuDishes.filter((dish) => !shown.has(dish.id) && dish.name.toLowerCase().includes(search)).slice(0, 6)
    : [];
  const addedDishes = added.flatMap((id) => menuDishes.find((dish) => dish.id === id) ?? []);

  function addFromMenu(id: number, station: string) {
    setAdded((prev) => [...prev, id]);
    if (!isPicked([id])) onChip([id], meal === null ? station : undefined);
    setQuery("");
  }

  function toggleSuggestion(chip: Chip, station?: string) {
    recording.current?.event(isPicked(chip.ids) ? "remove" : "add", chip, station);
    onChip(chip.ids, station);
  }

  function showStation(chip: Chip) {
    if (!chip.station) return;
    const opening = chip.station !== openStation;
    if (opening) recording.current?.event("open", chip);
    setOpenStation(opening ? chip.station : null);
  }

  useEffect(() => {
    if (openStation) stationPanel.current?.scrollIntoView({ block: "nearest" });
  }, [openStation]);

  return (
    <section aria-label="Plate scan" className="mt-4 rounded-2xl border border-gray-200 bg-background p-4">
      {(status === "checking" || status === "loading" || status === "processing") && (
        <Panel onClose={close} closeLabel="Cancel scan">
          <div className="flex items-center gap-3">
            <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-foreground" />
            <div>
              <p className="text-[15px]">{status === "checking" ? "Checking the menu…" : status === "loading" ? "Downloading the scanner…" : "Looking at your plate…"}</p>
              {status === "loading" && (
                <p className="mt-0.5 text-[13px] text-gray-500">
                  {progress && progress.total > 0
                    ? `${Math.round(progress.loaded / 1e6)} of ${Math.round(progress.total / 1e6)} MB, one time only`
                    : `About ${FIRST_DOWNLOAD_MB} MB, one time only`}
                </p>
              )}
            </div>
          </div>
          <button type="button" onClick={close} className={`${LINK} mt-2`}>
            Cancel
          </button>
        </Panel>
      )}

      {status === "error" && (
        <Panel onClose={close}>
          <p className="text-[15px] text-gray-700">{failure?.message ?? "Couldn't scan that photo. Try again or pick your dishes from the menu."}</p>
          {failure?.detail && (
            // The exact cause, for bug reports: selectable, small and quiet.
            <p className="mt-1 select-all break-words font-mono text-[11px] text-gray-400">{failure.detail}</p>
          )}
          <button type="button" onClick={onChoosePhoto} className={`${button("secondary", { size: "sm" })} mt-3`}>
            Try again
          </button>
        </Panel>
      )}

      {status === "suggestions" && result && (
        <Panel onClose={close} closeLabel="Clear scan">
          <div className="flex items-center gap-3">
            {/* A local blob: URL, so a plain img rather than next/image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result.thumb} alt="Your plate" className="size-12 shrink-0 rounded-xl object-cover" />
            <div className="min-w-0 flex-1">
              <p className="font-serif text-[1.09rem] leading-tight">From your photo</p>
              <p className="mt-0.5 text-[13px] text-gray-500">
                {result.chips.length ? "Tap a dish to add it. Open options or a bar to choose its items." : "No suggestions. Pick your dishes from the menu."}
              </p>
            </div>
          </div>

          <ul className="mt-3">
            {result.chips.map((chip) =>
              chip.kind === "station" ? (
                <li key={`station:${chip.station}`}>
                  <button
                    type="button"
                    aria-expanded={openStation === chip.station}
                    aria-controls={openStation === chip.station ? stationPanelId : undefined}
                    onClick={() => showStation(chip)}
                    className={`${STATION_ROW} justify-between rounded-lg px-3 transition-colors ${openStation === chip.station ? "bg-brand/10 text-brand" : "text-gray-500 hover:bg-brand/5"}`}
                  >
                    <span className="min-w-0 flex-1 text-slopkins-blue">Something from {stationLabel(chip.label, meal)}</span>
                    <span aria-hidden="true" className="hidden shrink-0 text-sm font-medium md:inline">
                      {openStation === chip.station ? "Hide items" : "Show items"}
                    </span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      className={`size-4 shrink-0 motion-safe:transition-transform ${openStation === chip.station ? "rotate-180" : ""}`}
                    >
                      <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {openStation && openStation === chip.station && (
                    <section ref={stationPanel} id={stationPanelId} aria-labelledby={`${stationPanelId}-heading`} className="mt-3 rounded-xl border border-brand/25 bg-brand/5 p-3">
                      <h3 id={`${stationPanelId}-heading`} className="text-sm font-semibold">{stationLabel(openStation, meal)}</h3>
                      <p role="status" className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                        {stationResults.status === "loading" ? "Finding items from your photo…" : stationItems.length ? "Tap an item to add or remove it." : "No suggestions for this station. Browse all its items instead."}
                      </p>
                      {stationItems.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {stationItems.map((item) => {
                            const picked = isPicked(item.ids);
                            return (
                              <button key={item.ids[0]} type="button" aria-pressed={picked} className={`${button(picked ? "primary" : "secondary", { size: "sm" })} min-h-10`} onClick={() => toggleSuggestion(item, openStation)}>
                                <span aria-hidden="true">{picked ? "✓ " : "+ "}</span>{item.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <button type="button" className="mt-2 min-h-10 text-left text-sm font-semibold text-brand underline underline-offset-2" onClick={() => onShowStation(openStation)}>
                        Browse all {stationLabel(openStation, meal)} items
                      </button>
                    </section>
                  )}
                </li>
              ) : chip.alternates.length > 0 ? (
                <OptionsRow key={`dish:${chip.ids[0]}:${result.thumb}`} chip={chip} isPicked={isPicked} onToggle={toggleSuggestion} />
              ) : (
                <li key={`dish:${chip.ids[0]}`}>
                  <button type="button" aria-pressed={isPicked(chip.ids)} onClick={() => toggleSuggestion(chip)} className={ROW}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px]">{chip.label}</span>
                    </span>
                    <PickMark on={isPicked(chip.ids)} />
                  </button>
                </li>
              ),
            )}
            {/* Added by hand: same rows, tap again to take it off your plate. */}
            {addedDishes.map((dish) => (
              <li key={`added:${dish.id}`}>
                <button type="button" aria-pressed={isPicked([dish.id])} onClick={() => onChip([dish.id])} className={ROW}>
                  <span className="min-w-0 flex-1 text-[17px]">{dish.name}</span>
                  <PickMark on={isPicked([dish.id])} />
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-3">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Missing something?"
              aria-label="Search this menu for a dish to add"
              className="w-full rounded-full border border-gray-300 bg-background px-4 py-2 text-[15px] placeholder:text-gray-400 focus:border-foreground focus:outline-none"
            />
            {search && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {matches.length === 0 ? (
                  <li className="text-xs text-gray-500">No dishes on this menu match &ldquo;{query.trim()}&rdquo;.</li>
                ) : (
                  matches.map((dish) => (
                    <li key={JSON.stringify([dish.id, dish.station])}>
                      <button
                        type="button"
                        onClick={() => addFromMenu(dish.id, dish.station)}
                        className="rounded-full border border-gray-300 px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-background"
                      >
                        + {dish.name}
                        {meal === null && menuDishes.some((row) => row.id === dish.id && row.station !== dish.station)
                          ? ` · ${stationLabel(dish.station, meal)}` : ""}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-[18px]">
            <button type="button" onClick={onChoosePhoto} className={LINK}>
              Scan again
            </button>
            <button type="button" onClick={close} className={LINK}>
              Clear scan
            </button>
          </div>
        </Panel>
      )}
      {fixture && (
        <button type="button" className={button("secondary", { size: "sm" })} onClick={() => {
          const url = URL.createObjectURL(new Blob([fixture.json], { type: "application/json" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = `${fixture.id}.json`;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Export scan fixture</button>
      )}
    </section>
  );
}

/** One state of the scanner with a close button. */
function Panel({
  children,
  onClose,
  closeLabel = "Close",
}: {
  children: React.ReactNode;
  onClose: () => void;
  closeLabel?: string;
}) {
  return (
    <div className="relative pr-10">
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="absolute -right-2 -top-2 grid size-10 place-items-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-foreground"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-4">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      {children}
    </div>
  );
}

// A quiet underlined text button, the panel's secondary actions.
const LINK =
  "py-2 text-sm text-foreground underline decoration-gray-300 underline-offset-4 transition hover:decoration-foreground";
// One suggestion: a full-width row split by hairlines, like the menu.
const ROW = "flex w-full items-center gap-3 border-t border-gray-300/60 py-2.5 text-left";
// A station row highlights when open, so it gets side padding, pulled out so
// its text still lines up with the dish rows.
const STATION_ROW = "-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-3 border-t border-gray-300/60 px-3 py-2.5 text-left";

/**
 * A suggestion with lookalike or same-family options ("3 chicken options"),
 * as a dropdown. Closed, it names what you picked (else the best guess) and
 * shows the same mark as a plain row, so a pick never hides inside it.
 */
function OptionsRow({ chip, isPicked, onToggle }: { chip: Chip; isPicked: (ids: number[]) => boolean; onToggle: (chip: Chip) => void }) {
  const options = [chip, ...chip.alternates.map((option): Chip => ({ ...option, kind: "dish", alternates: [] }))];
  const picked = options.filter((option) => isPicked(option.ids));
  return (
    <li>
      <details className="group border-t border-gray-300/60">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-slopkins-blue [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 text-[17px]">
            {picked.length ? picked.map((option) => option.label).join(", ") : chip.label}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-slopkins-blue">
            {options.length} {chip.family ? `${chip.family} ` : ""}options
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-4 group-open:rotate-180">
              <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <PickMark on={picked.length > 0} />
        </summary>
        {/* -mr-2 offsets the buttons' padding so their marks line up with every other row's. */}
        <ul aria-label={`${chip.label} options`} className="-mr-2 mb-2 space-y-1 pl-3">
          {options.map((option) => (
            <li key={option.ids[0]}>
              <button
                type="button"
                aria-pressed={isPicked(option.ids)}
                onClick={() => onToggle(option)}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1 text-left hover:bg-gray-100"
              >
                <span className="min-w-0 flex-1">{option.label}</span>
                <PickMark on={isPicked(option.ids)} />
              </button>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** The round mark on a suggestion row: an ink check when it's on your plate. */
function PickMark({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-5 shrink-0 place-items-center rounded-full ${on ? "bg-foreground text-background" : "border border-gray-300"}`}
    >
      {on && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-3">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
    </span>
  );
}

// EXIF-rotated and scaled to the long side the crops expect.
async function photoBitmap(file: File) {
  const full = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = scaledSize(full.width, full.height);
  if (width === full.width && height === full.height) return full;
  const scaled = await createImageBitmap(full, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" });
  full.close();
  return scaled;
}
