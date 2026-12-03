"use client";

// "Scan plate" on today's menu: take or choose a photo of your plate, and get
// up to 8 suggestion chips from this tab's menu. Nothing is selected without
// a tap. Anything the scan missed can be searched and added from the same
// menu right in the panel. Loaded with next/dynamic, so the menu page doesn't carry this code
// (or the station vectors) until the button mounts; the model and worker load
// only after a photo is chosen.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MenuDish } from "@/lib/menu-parse";
import { button } from "@/lib/ui";
import { registerActiveScan } from "./active-scan";
import { buildCandidates, dishCandidates } from "./candidates";
import { createScanner, fetchEmbeddings, FIRST_DOWNLOAD_MB, isModelCached, rankStations, recordScan, requestPersist, setVectorConsent, type Scanner, type StationResults } from "./client";
import { scaledSize } from "./crops";
import type { Meal } from "./names";
import { DEFAULT_PRIOR_MAIN, type Chip } from "./score";
import stationsFile from "./stations.json";

const STATIONS = Object.fromEntries(
  Object.entries(stationsFile.stations).map(([name, vector]) => [name, Float32Array.from(vector)]),
);

type Status = "idle" | "choosing" | "loading" | "processing" | "suggestions" | "error";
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
  return "Couldn't scan that photo. Try again or pick your dishes below.";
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
  isPicked,
  onChip,
  onShowStation,
  onUsePhoto,
}: {
  hallSlug: string;
  meal: Meal;
  date: string;
  menuTypeSlug: string;
  onScanStart: (id: string) => void;
  onScanReady: (id: string) => void;
  dishes: MenuDish[];
  /** Whether any of these dishes is in the cart. */
  isPicked: (ids: number[]) => boolean;
  /** A dish chip was tapped: remove its dishes if picked, otherwise add the first. */
  onChip: (ids: number[], station?: string) => void;
  /** A build-your-own station chip was tapped: filter the menu to it. */
  onShowStation: (station: string) => void;
  /** Use the scanned photo as the meal photo (uploads it). */
  onUsePhoto: (file: File) => void;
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
  const recording = useRef<ReturnType<typeof recordScan> | null>(null);
  const cancelStations = useRef<(() => void) | null>(null);
  const [usedPhoto, setUsedPhoto] = useState(false);
  const [again, setAgain] = useState(false);
  // Dishes added by hand from the menu, shown as chips after the suggestions.
  const [added, setAdded] = useState<number[]>([]);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  // Whether the model is already downloaded, for the button's size note.
  const [cached, setCached] = useState<boolean | null>(null);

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
    setAdding(false);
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
      const ids = dishCandidates(dishes, meal).flatMap((candidate) => candidate.ids);
      const [embeddings, bitmap] = await Promise.all([
        step(STEPS.dishes, fetchEmbeddings(ids)),
        step(STEPS.photo, photoBitmap(file)),
        step(STEPS.model, worker.load()),
      ]);
      if (!current()) return bitmap.close();
      if (embeddings.size === 0) {
        bitmap.close();
        throw new ScanError(
          "Scanning isn't ready for this menu yet. Pick your dishes below.",
          "No dish data stored for this menu yet",
        );
      }
      setStatus("processing");
      const groups = buildCandidates(dishes, meal, embeddings, STATIONS);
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
        void rankStations(dishes, chips, crops, embeddings, controller.signal).then((results) => {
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
        className={`${button("primary", { size: "sm" })} hidden pointer-coarse:inline-flex`}
      >
        <CameraIcon />
        Take photo
      </button>
      <button
        type="button"
        onClick={() => library.current?.click()}
        className={`${button("secondary", { size: "sm" })} pointer-coarse:bg-white`}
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
    recording.current?.event("open", chip);
    if (stationResults.status === "loading" || stationResults.items[chip.station]?.length) {
      setOpenStation(chip.station);
    } else {
      onShowStation(chip.station);
    }
  }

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
        className="accent-brand"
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
    <div className="mt-4">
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

      {status === "idle" && (
        <button
          type="button"
          onClick={choose}
          className="group flex w-full items-center gap-4 rounded-2xl border border-brand/25 bg-linear-to-br from-[#EAF3FC] to-white p-4 text-left shadow-sm transition hover:border-brand/50 hover:shadow-md active:scale-[0.99]"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand shadow-sm transition group-hover:scale-105">
            <CameraIcon className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-heritage-blue dark:text-white">Scan your plate</span>
            <span className="block text-sm text-gray-600">Snap a photo and we&apos;ll suggest dishes from this menu.</span>
            {cached === false && (
              <span className="mt-1 block text-xs text-gray-500">
                First scan downloads about {FIRST_DOWNLOAD_MB} MB once. Wi-Fi recommended.
              </span>
            )}
          </span>
          <span aria-hidden className="text-xl text-brand transition group-hover:translate-x-0.5">
            ›
          </span>
        </button>
      )}

      {status === "choosing" && (
        <Panel onClose={reset}>
          <p className="text-sm font-medium">Photo of your plate</p>
          <p className="mt-0.5 text-xs text-gray-500">
            We&apos;ll suggest dishes from this menu. Dishes are added when you tap them.
            {firstTime && ` First scan downloads about ${FIRST_DOWNLOAD_MB} MB once. Wi-Fi recommended.`}
          </p>
          {mealPhotoOption}
          {dataOptions}
          <div className="mt-3">{photoButtons}</div>
        </Panel>
      )}

      {(status === "loading" || status === "processing") && (
        <Panel onClose={reset} closeLabel="Cancel scan">
          <div className="flex items-center gap-3">
            <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-gray-200 border-t-brand" />
            <div className="text-sm">
              <p className="font-medium">{status === "loading" ? "Downloading the scanner…" : "Processing…"}</p>
              {status === "loading" && (
                <p className="text-xs text-gray-500">
                  {progress && progress.total > 0
                    ? `${Math.round(progress.loaded / 1e6)} of ${Math.round(progress.total / 1e6)} MB, one time only`
                    : `About ${FIRST_DOWNLOAD_MB} MB, one time only`}
                </p>
              )}
            </div>
          </div>
          <button type="button" onClick={reset} className={`${button("ghost", { size: "sm" })} mt-2`}>
            Cancel
          </button>
        </Panel>
      )}

      {status === "error" && (
        <Panel onClose={reset}>
          <p className="text-sm text-gray-700">{failure?.message ?? "Couldn't scan that photo. Try again or pick your dishes below."}</p>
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
        <Panel onClose={reset} closeLabel="Close suggestions">
          <div className="flex items-start gap-3">
            {/* A local blob: URL, so a plain img rather than next/image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result.thumb} alt="Your plate" className="size-12 shrink-0 rounded-lg object-cover" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Suggested from your photo</p>
              <p className="text-xs text-gray-500">
                {result.chips.length
                  ? "Tap what's on your plate. Missing something? Add it from the menu."
                  : "No suggestions. Add your dishes from the menu."}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {result.chips.map((chip) =>
              chip.kind === "station" ? (
                <button
                  key={`station:${chip.station}`}
                  type="button"
                  aria-expanded={openStation === chip.station}
                  onClick={() => showStation(chip)}
                  className="rounded-full border border-dashed border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  {chip.label} ›
                </button>
              ) : (
                <button
                  key={`dish:${chip.ids[0]}`}
                  type="button"
                  aria-pressed={isPicked(chip.ids)}
                  onClick={() => toggleSuggestion(chip)}
                  className={`rounded-full px-3 py-1.5 text-left text-sm font-medium transition ${
                    isPicked(chip.ids)
                      ? "bg-brand text-on-brand"
                      : "border border-gray-200 text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {isPicked(chip.ids) ? "✓ " : ""}
                  {chip.label}
                  {chip.alternates.length > 0 && (
                    <span className="block text-xs font-normal opacity-70">or {chip.alternates.join(", ")}</span>
                  )}
                </button>
              ),
            )}
            {/* Added by hand: same chips, tap again to take it off your plate. */}
            {addedDishes.map((dish) => (
              <button
                key={`added:${dish.id}`}
                type="button"
                aria-pressed={isPicked([dish.id])}
                onClick={() => onChip([dish.id])}
                className={`rounded-full px-3 py-1.5 text-left text-sm font-medium transition ${
                  isPicked([dish.id])
                    ? "bg-brand text-on-brand"
                    : "border border-gray-200 text-gray-700 hover:bg-gray-50"
                }`}
              >
                {isPicked([dish.id]) ? "✓ " : ""}
                {dish.name}
              </button>
            ))}
          </div>

          {openStation && (
            <div className="mt-3 flex flex-wrap gap-2" aria-label={openStation}>
              {stationResults.status === "loading" && <p role="status" className="text-sm">Finding likely items…</p>}
              {stationResults.items[openStation]?.map((item) => (
                <button
                  key={item.ids[0]}
                  type="button"
                  aria-pressed={isPicked(item.ids)}
                  className={button(isPicked(item.ids) ? "primary" : "secondary", { size: "sm" })}
                  onClick={() => toggleSuggestion(item, openStation)}
                >
                  {item.label}
                </button>
              ))}
              <button type="button" className="text-sm font-semibold text-brand" onClick={() => onShowStation(openStation)}>
                All {openStation} items
              </button>
            </div>
          )}

          {(adding || result.chips.length === 0) && (
            <div className="mt-3">
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search this menu"
                aria-label="Search this menu for a dish to add"
                autoFocus={adding}
                className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:border-brand focus:outline-none"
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
                          className="rounded-full border border-dashed border-gray-300 px-3 py-1.5 text-left text-sm font-medium text-gray-700 hover:bg-gray-50"
                        >
                          + {dish.name}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {!adding && result.chips.length > 0 && (
              <button type="button" onClick={() => setAdding(true)} className="font-semibold text-brand">
                Add from menu
              </button>
            )}
            <button
              type="button"
              disabled={usedPhoto}
              onClick={() => {
                onUsePhoto(result.photo);
                setUsedPhoto(true);
              }}
              className="font-semibold text-brand disabled:text-gray-500"
            >
              {usedPhoto ? "See photo in Review meal" : "Use as meal photo"}
            </button>
            {!again && (
              <button type="button" onClick={() => setAgain(true)} className="font-semibold text-brand">
                Scan again
              </button>
            )}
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
    <div className="relative rounded-2xl border border-gray-200 p-3 pr-10">
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="absolute right-1 top-1 px-3 py-2 text-lg leading-none text-gray-400 hover:text-gray-600"
      >
        ×
      </button>
      {children}
    </div>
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
