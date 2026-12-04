"use client";

// "Scan your plate" on today's menu: take or choose a photo of your plate, and
// get up to 8 suggestions from this tab's menu. Nothing is selected without a
// tap. Anything the scan missed can be searched and added from the same menu
// right here. The menu page shows this in a sheet that can be minimized
// (see ScanSummary) so the menu stays usable alongside a scan. Loaded with next/dynamic, so the menu page doesn't carry this code
// (or the station vectors) until the button mounts; the model and worker load
// only after a photo is chosen.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { stationLabel } from "@/lib/halls";
import type { MenuDish } from "@/lib/menu-parse";
import { button } from "@/lib/ui";
import { registerActiveScan } from "./active-scan";
import { buildCandidates, dishCandidates, unambiguousDishes } from "./candidates";
import { createScanner, fetchEmbeddings, FIRST_DOWNLOAD_MB, isModelCached, rankStations, recordScan, requestPersist, setVectorConsent, type Scanner, type StationResults } from "./client";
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

type Status = "idle" | "choosing" | "loading" | "processing" | "suggestions" | "error";

/**
 * What the menu page needs to show a minimized scan. keep: there's a running
 * scan or suggestions worth coming back to, so dismissing minimizes instead
 * of ending the scan.
 */
export type ScanSummary = {
  keep: boolean;
  status: Status;
  thumb: string | null;
  count: number;
};
type Result = { chips: Chip[]; photo: File; thumb: string };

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
  onDismiss,
  onClose,
  onSummary,
}: {
  hallSlug: string;
  meal: Meal;
  date: string;
  menuTypeSlug: string;
  onScanStart: (id: string) => void;
  onScanReady: (id: string) => void;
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
  /** The × or minimize button: the menu page minimizes or ends the scan (see ScanSummary.keep). */
  onDismiss: () => void;
  /** Cancel or Clear scan: the scan is over and the menu page removes the scanner. */
  onClose: () => void;
  /** Called whenever the summary changes. */
  onSummary: (summary: ScanSummary) => void;
}) {
  // Starts on the reload message if the last scan was cut off (see RUNNING_KEY).
  const [failure, setFailure] = useState<Failure | null>(reloadedMidScan);
  const [status, setStatus] = useState<Status>(failure ? "error" : "idle");
  const [firstTime, setFirstTime] = useState(false);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  // Chips and photo live apart from status, so a second scan keeps them until
  // its photo is chosen.
  const [result, setResult] = useState<Result | null>(null);
  const [useAsMealPhoto, setUseAsMealPhoto] = useState(true);
  const [shareVectors, setShareVectors] = useState(false);
  const [vectorMessage, setVectorMessage] = useState("");
  const [stationResults, setStationResults] = useState<StationResults>({ status: "none", items: {} });
  const [openStation, setOpenStation] = useState<string | null>(null);
  const stationPanelId = useId();
  const stationPanel = useRef<HTMLElement>(null);
  const stationItems = openStation ? stationResults.items[openStation] ?? [] : [];
  const recording = useRef<ReturnType<typeof recordScan> | null>(null);
  const cancelStations = useRef<(() => void) | null>(null);
  const [usedPhoto, setUsedPhoto] = useState(false);
  const [again, setAgain] = useState(false);
  // Dishes added by hand from the menu, shown as chips after the suggestions.
  const [added, setAdded] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  // Whether the model is already downloaded, for the button's size note.
  const [cached, setCached] = useState<boolean | null>(null);

  const keep = status === "loading" || status === "processing" || status === "suggestions";
  const thumbUrl = result?.thumb ?? null;
  const count = result?.chips.length ?? 0;
  useEffect(() => {
    onSummary({ keep, status, thumb: thumbUrl, count });
  }, [keep, status, thumbUrl, count, onSummary]);

  useEffect(() => {
    isModelCached().then(setCached);
    // The reload message (if any) is already in state; don't show it twice.
    markRunning(false);
  }, []);

  // Refs, not state: reset() runs from a cleanup that only sees the first render.
  const generation = useRef(0);
  const scanner = useRef<Scanner | null>(null);
  const scanning = useRef(false);
  const thumb = useRef<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);

  const dropResult = useCallback(() => {
    cancelStations.current?.();
    cancelStations.current = null;
    recording.current = null;
    setOpenStation(null);
    setStationResults({ status: "none", items: {} });
    if (thumb.current) URL.revokeObjectURL(thumb.current);
    thumb.current = null;
    setResult(null);
    setUsedPhoto(false);
    setAdded([]);
    setQuery("");
  }, []);

  /** Back to the Scan plate button: stops any scan, frees the model and the thumbnail. */
  const reset = useCallback(() => {
    generation.current++;
    scanning.current = false;
    scanner.current?.dispose();
    scanner.current = null;
    markRunning(false);
    dropResult();
    setProgress(null);
    setAgain(false);
    setFailure(null);
    setStatus("idle");
  }, [dropResult]);

  /** Cancel or Clear scan: stops any scan and removes the scanner. */
  function close() {
    reset();
    onClose();
  }

  // Next keeps a page you leave mounted but hidden, running effect cleanups on
  // hide; resetting here means coming back never shows a dead scan. While
  // mounted, opening the cart cancels a running scan (see active-scan.ts).
  useLayoutEffect(() => {
    const unregister = registerActiveScan(() => {
      if (scanning.current) reset();
    });
    return () => {
      unregister();
      reset();
    };
  }, [reset]);

  function choose() {
    setStatus("choosing");
    isModelCached().then((cached) => setFirstTime(!cached));
  }

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // lets you pick the same photo again
    if (file) void scan(file);
  }

  async function scan(file: File) {
    const attempt = ++generation.current;
    scanning.current = true;
    const id = crypto.randomUUID();
    onScanStart(id);
    const consent = shareVectors ? setVectorConsent(true).catch(() => null) : Promise.resolve(null);
    dropResult();
    const current = () => attempt === generation.current;
    setAgain(false);
    setProgress(null);
    const cached = await isModelCached();
    if (!current()) return;
    setStatus(cached ? "processing" : "loading");
    if (!cached) requestPersist();
    markRunning(true);

    try {
      const missing = missingSupport();
      if (missing) {
        throw new ScanError(
          "This browser can't run the scanner. On an iPhone, update to iOS 16.4 or later; otherwise try the latest Safari or Chrome.",
          `Missing ${missing}`,
        );
      }
      const worker = createScanner((loaded, total) => {
        if (current()) setProgress({ loaded, total });
      });
      scanner.current = worker;
      const eligible = unambiguousDishes(dishes, ambiguousFoodIds);
      const ids = new Set(dishCandidates(eligible, meal).flatMap((candidate) => candidate.ids));
      const expected = new Map(eligible.filter((dish) => ids.has(dish.id)).map((dish) => [dish.id, dish.name]));
      const [embeddings, bitmap] = await Promise.all([
        step(STEPS.dishes, fetchEmbeddings(expected)),
        step(STEPS.photo, photoBitmap(file)),
        step(STEPS.model, worker.load()),
      ]);
      if (!current()) return bitmap.close();
      if (embeddings.size === 0) {
        bitmap.close();
        throw new ScanError(
          "Scanning isn't ready for this menu yet. Pick your dishes from the menu.",
          "No dish data stored for this menu yet",
        );
      }
      setStatus("processing");
      const groups = buildCandidates(eligible, meal, embeddings, STATIONS);
      const { chips, crops, timings } = await step(STEPS.analyze, worker.suggest(bitmap, groups, DEFAULT_PRIOR_MAIN));
      if (!current()) return;
      console.info("[plate-scan] timings (ms)", timings);

      // Free the model before any camera can open again.
      worker.dispose();
      scanner.current = null;
      dropResult();
      thumb.current = URL.createObjectURL(file);
      setResult({ chips, photo: file, thumb: thumb.current });
      markRunning(false);
      scanning.current = false;
      setStatus("suggestions");
      onScanReady(id);
      const log = recordScan(id, { hallSlug, meal, date, menuTypeSlug }, chips, crops, consent);
      recording.current = log;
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
        void rankStations(eligible, chips, crops, controller.signal).then((results) => {
          if (!controller.signal.aborted) finish(results);
        }).catch(() => {
          if (!controller.signal.aborted) finish({ status: "failed", items: {} });
        });
      } else {
        log.finalize({ status: "none", items: {} });
      }
      if (useAsMealPhoto) {
        onUsePhoto(file);
        setUsedPhoto(true);
      }
    } catch (caught) {
      if (!current()) return;
      scanning.current = false;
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
    }
  }

  // Every dish on this tab once (a dish can be listed at several stations).
  const menuDishes = [...new Map(dishes.map((dish) => [dish.id, dish])).values()];
  // Already a chip: suggested or added, so search doesn't offer it twice.
  const shown = new Set([...(result?.chips.flatMap((chip) => chip.ids) ?? []), ...added]);
  const search = query.trim().toLowerCase();
  const matches = search
    ? menuDishes.filter((dish) => !shown.has(dish.id) && dish.name.toLowerCase().includes(search)).slice(0, 6)
    : [];
  const addedDishes = added.flatMap((id) => menuDishes.filter((dish) => dish.id === id));

  function addFromMenu(id: number) {
    setAdded((prev) => [...prev, id]);
    if (!isPicked([id])) onChip([id]);
    setQuery("");
  }

  const photoButtons = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => camera.current?.click()}
        className="hidden min-h-10 items-center justify-center gap-2 rounded-full bg-slopkins-blue px-4 py-2 text-center text-sm font-medium text-on-slopkins-blue transition hover:bg-slopkins-blue/85 pointer-coarse:inline-flex"
      >
        <CameraIcon />
        Take photo
      </button>
      <button
        type="button"
        onClick={() => library.current?.click()}
        className={button("secondary", { size: "sm" })}
      >
        Choose photo
      </button>
    </div>
  );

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

  async function removeVectors() {
    setShareVectors(false);
    setVectorMessage("");
    try {
      await setVectorConsent(false);
      setVectorMessage("Saved scan data for model improvement was deleted.");
    } catch {
      setVectorMessage("Couldn’t delete saved scan data. Try again.");
    }
  }

  const mealPhotoOption = (
    <label className="mt-3 flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={useAsMealPhoto}
        onChange={(event) => setUseAsMealPhoto(event.target.checked)}
        className="accent-slopkins-blue"
      />
      Use as meal photo
    </label>
  );

  const dataOptions = (
    <div className="mt-3 space-y-1 text-xs text-gray-600">
      <p>Suggestions and taps may be linked to your logged meal.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" className="accent-brand" checked={shareVectors}
          onChange={(event) => setShareVectors(event.target.checked)} />
        Share photo-derived data for model improvement
      </label>
      <button type="button" className="font-semibold text-brand" onClick={() => void removeVectors()}>
        Delete my saved model-improvement data
      </button>
      {vectorMessage && <p role="status">{vectorMessage}</p>}
    </div>
  );

  return (
    <div>
      {/* Always mounted, so a tap on a button reaches them as a user gesture. */}
      <input ref={library} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={onFile} />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={onFile}
      />

      {/* The camera button opens straight to the photo choice. */}
      {(status === "idle" || status === "choosing") && (
        <Panel onClose={onDismiss}>
          <p className="font-serif text-[1.18rem] leading-tight">Scan your plate</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-gray-500">
            We&apos;ll suggest dishes from this menu. Nothing is added until you tap it.
            {(firstTime || cached === false) && ` First scan downloads about ${FIRST_DOWNLOAD_MB} MB once. Wi-Fi recommended.`}
          </p>
          {mealPhotoOption}
          {dataOptions}
          <div className="mt-3.5">{photoButtons}</div>
        </Panel>
      )}

      {(status === "loading" || status === "processing") && (
        <Panel onClose={onDismiss} minimize closeLabel="Minimize (the scan keeps going)">
          <div className="flex items-center gap-3">
            <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-foreground" />
            <div>
              <p className="text-[15px]">{status === "loading" ? "Downloading the scanner…" : "Looking at your plate…"}</p>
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
        <Panel onClose={onDismiss}>
          <p className="text-[15px] text-gray-700">{failure?.message ?? "Couldn't scan that photo. Try again or pick your dishes from the menu."}</p>
          {failure?.detail && (
            // The exact cause, for bug reports: selectable, small and quiet.
            <p className="mt-1 select-all break-words font-mono text-[11px] text-gray-400">{failure.detail}</p>
          )}
          <button type="button" onClick={choose} className={`${button("secondary", { size: "sm" })} mt-3`}>
            Try again
          </button>
        </Panel>
      )}

      {status === "suggestions" && result && (
        <Panel onClose={onDismiss} minimize closeLabel="Minimize suggestions">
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
                <li key={`dish:${chip.ids[0]}:${result.thumb}`}>
                  <details className="group border-t border-gray-300/60">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-slopkins-blue [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1 text-[17px]">{chip.label}</span>
                      <span className="shrink-0 text-sm font-medium text-slopkins-blue">
                        {chip.alternates.length + 1} options
                      </span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-4 shrink-0 group-open:rotate-180">
                        <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </summary>
                    <ul aria-label={`${chip.label} options`} className="mb-2 space-y-1 pl-3">
                      {[chip, ...chip.alternates.map((option): Chip => ({ ...option, kind: "dish", alternates: [] }))].map((option) => (
                        <li key={option.ids[0]}>
                          <button
                            type="button"
                            aria-pressed={isPicked(option.ids)}
                            onClick={() => toggleSuggestion(option)}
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
                    <li key={dish.id}>
                      <button
                        type="button"
                        onClick={() => addFromMenu(dish.id)}
                        className="rounded-full border border-gray-300 px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-background"
                      >
                        + {dish.name}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-[18px]">
            <button
              type="button"
              disabled={usedPhoto}
              onClick={() => {
                onUsePhoto(result.photo);
                setUsedPhoto(true);
              }}
              className={`${LINK} disabled:no-underline disabled:text-gray-500`}
            >
              {usedPhoto ? "See photo in Review meal" : "Use as meal photo"}
            </button>
            {!again && (
              <button type="button" onClick={() => setAgain(true)} className={LINK}>
                Scan again
              </button>
            )}
            <button type="button" onClick={close} className={LINK}>
              Clear scan
            </button>
          </div>
          {again && (
            <>
              {mealPhotoOption}
              {dataOptions}
              <div className="mt-3">{photoButtons}</div>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}

/**
 * One state of the scanner, with its top-right button: a chevron when
 * dismissing only minimizes (the scan is kept), an × when it ends it.
 */
function Panel({
  children,
  onClose,
  minimize = false,
  closeLabel = minimize ? "Minimize" : "Close",
}: {
  children: React.ReactNode;
  onClose: () => void;
  minimize?: boolean;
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
          {minimize ? <path d="m6 9 6 6 6-6" /> : <path d="M6 6l12 12M18 6 6 18" />}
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

function CameraIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
