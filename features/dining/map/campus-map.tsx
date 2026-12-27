"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, use, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Avatar } from "@/features/auth-social/profile/avatar";
import type { HallSummary } from "@/features/dining/hall-summaries";
import { bandOf, formatScore } from "@slopkins/core/ranking/score";
import { halls, type HallSlug } from "@slopkins/core/halls";
import { camera, HALL_SHAPES, MAP_LABELS, prism, toCard, VIEWBOX, type Camera } from "./geometry";

const PRISMS = Object.fromEntries(halls.map((hall) => [hall.slug, prism(HALL_SHAPES[hall.slug])])) as Record<HallSlug, ReturnType<typeof prism>>;
// Before the card is measured (the server render): a phone-sized card.
const FALLBACK_SIZE = { width: 358, height: 340 };
/** How far, in pixels, the map drifts from the mouse at the card's edge. */
const DRIFT = 6;

/** The card's size and where the map sits in it; measured false until the browser has measured it. */
type View = { cam: Camera; width: number; height: number; measured: boolean };
const FALLBACK_VIEW: View = { cam: camera(FALLBACK_SIZE.width, FALLBACK_SIZE.height), ...FALLBACK_SIZE, measured: false };
const ViewContext = createContext<View>(FALLBACK_VIEW);

const noSubscribe = () => () => {};
/** False on the server and while hydrating, true after: so hydration sees exactly the server's HTML. */
function useHydrated() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/**
 * The top of /dining: the campus with every dining hall on it. The card and the
 * campus drawing (base) render at once; the halls (children, HallMarkers) can
 * stream in behind Suspense with their scores and friends. The drawing and
 * the buildings are SVG scaled by the browser (VIEWBOX), so they're in place
 * from the first paint; the pins and labels are HTML placed by measuring the
 * card, so they fade in once it's measured instead of jumping.
 */
export function CampusMap({ base, children }: { base: React.ReactNode; children: React.ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size ?? FALLBACK_SIZE;
  const cam = camera(width, height);

  // With a mouse, the map drifts a few pixels away from the cursor and settles
  // back when it leaves, so it feels alive without being draggable. Set on the
  // element directly, so moving the mouse never re-renders the halls.
  const layer = useRef<HTMLDivElement>(null);
  const drift = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = layer.current;
    if (!el || e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - box.left) / box.width - 0.5) * 2;
    const dy = ((e.clientY - box.top) / box.height - 0.5) * 2;
    el.style.transform = `translate(${(-dx * DRIFT).toFixed(1)}px, ${(-dy * DRIFT).toFixed(1)}px)`;
  };
  const settle = () => {
    if (layer.current) layer.current.style.transform = "";
  };

  return (
    <div className="winter-flush -mx-1 mt-5 md:mx-0 md:mt-0">
      <div
        ref={card}
        onPointerMove={drift}
        onPointerLeave={settle}
        className="campus-map relative h-[min(340px,42svh)] overflow-hidden rounded-2xl bg-[var(--map-ground)] md:h-[380px]"
      >
        <div ref={layer} className="absolute inset-0 transition-transform duration-700 ease-out">
          {base}
          <ViewContext value={{ cam, width, height, measured: size !== null }}>{children}</ViewContext>
        </div>
      </div>
    </div>
  );
}

/** Every hall on the map: its building lit in its score's color, and a pin with the score, its name and friends. */
export function HallMarkers({ summaries }: { summaries: HallSummary[] | null }) {
  // The halls stream in after the card has hydrated and measured itself. They
  // must hydrate with the server's view (the fallback), or React keeps the
  // server's positions in the page (it doesn't patch attributes while
  // hydrating); right after, they re-render with the measured view.
  const view = use(ViewContext);
  const { cam, width, height, measured } = useHydrated() ? view : FALLBACK_VIEW;
  // Pins and labels: hidden until the card is measured, then faded in.
  const appear = `transition-opacity duration-300 motion-reduce:transition-none ${measured ? "" : "opacity-0"}`;
  const router = useRouter();
  // The hall under the mouse (or keyboard focus): its pin grows a little and its
  // building brightens, whichever of the two you're pointing at. Not on touch.
  const [hovered, setHovered] = useState<HallSlug | null>(null);
  const hover = (hall: HallSlug) => ({
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && setHovered(hall),
    onPointerLeave: () => setHovered((h) => (h === hall ? null : h)),
  });
  const pins = Object.fromEntries(halls.map((hall) => [hall.slug, toCard(cam, PRISMS[hall.slug].anchor)])) as Record<HallSlug, { x: number; y: number }>;
  const covered = coveredLabels(pins, cam, width, height);
  const bySlug = new Map(summaries?.map((s) => [s.slug, s]));

  return (
    <>
      <svg viewBox={VIEWBOX} aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
          {halls.map((hall) => (
            <HallBuilding
              key={hall.slug}
              slug={hall.slug}
              summary={bySlug.get(hall.slug)}
              highlighted={hovered === hall.slug}
              // Tapping a hall's building does what its pin does (the pin is the keyboard and screen-reader way in).
              onOpen={() => router.push(`/dining/${hall.slug}`)}
              {...hover(hall.slug)}
            />
          ))}
      </svg>
      {measured && <span hidden data-hall-map-measured />}

      {MAP_LABELS.map((label) => {
        const at = toCard(cam, label.at);
        return (
          <span
            key={label.text}
            aria-hidden="true"
            className={`map-halo pointer-events-none absolute z-[2] whitespace-nowrap ${covered.has(label.text) ? "opacity-0" : appear} ${
              label.street
                ? "text-[8px] font-semibold uppercase tracking-[0.12em] text-[var(--map-street)] [transform:rotate(-1.4deg)]"
                : "-translate-x-1/2 -translate-y-1/2 text-[10.5px] font-medium text-[var(--map-quad)]"
            }`}
            style={{ left: at.x, top: at.y }}
          >
            {label.text}
          </span>
        );
      })}

      {halls.map((hall) => {
        const pin = pins[hall.slug];
        const summary = bySlug.get(hall.slug);
        return (
          <Link
            key={hall.slug}
            href={`/dining/${hall.slug}`}
            aria-label={pinLabel(hall.name, summary)}
            className={`group absolute block h-0 w-0 ${appear} ${hovered === hall.slug ? "z-[4]" : "z-[3]"}`}
            style={{ left: pin.x, top: pin.y }}
            {...hover(hall.slug)}
            onFocus={() => setHovered(hall.slug)}
            onBlur={() => setHovered((h) => (h === hall.slug ? null : h))}
          >
            {/* Grows from its middle, the point on the hall; dips while pressed, so a tap feels like a button. */}
            <span
              className={`absolute left-0 top-0 transition-[scale] duration-200 ease-out group-active:scale-90 group-active:duration-75 motion-reduce:transition-none ${
                hovered === hall.slug ? "scale-[1.12]" : ""
              }`}
            >
              <Pin name={hall.name} summary={summary} labelLeft={pin.x > width * 0.74} />
            </span>
          </Link>
        );
      })}
    </>
  );
}

type Box = { l: number; r: number; t: number; b: number };
const overlaps = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/**
 * Place names a pin or its name would sit on top of, or that the card's edge
 * would cut ("Freshman Quac"). They fade out instead of peeking from behind.
 * Streets may run off. Sizes are close estimates of the rendered text, in
 * card pixels.
 */
function coveredLabels(pins: Record<HallSlug, { x: number; y: number }>, cam: Camera, width: number, height: number) {
  const boxes: Box[] = halls.map((hall) => {
    const { x, y } = pins[hall.slug];
    const radius = 14;
    const name = hall.name.length * 7 + 6;
    const left = x > width * 0.74;
    return { l: left ? x - radius - name : x - radius, r: left ? x + radius : x + radius + name, t: y - radius, b: y + radius };
  });
  const hidden = new Set<string>();
  for (const label of MAP_LABELS) {
    const { x, y } = toCard(cam, label.at);
    const w = label.text.length * (label.street ? 6.4 : 5.6);
    const box = label.street ? { l: x, r: x + w, t: y - 2, b: y + 11 } : { l: x - w / 2, r: x + w / 2, t: y - 8, b: y + 8 };
    const cut = !label.street && (box.l < 4 || box.r > width - 4 || box.t < 4 || box.b > height - 4);
    if (cut || boxes.some((b) => overlaps(b, box))) hidden.add(label.text);
  }
  return hidden;
}

/** Scores on the map: "8.9", but a perfect score is "10", so it fits in a pin. */
function mapScore(score: number) {
  const shown = formatScore(score);
  return shown === "10.0" ? "10" : shown;
}

function pinLabel(name: string, summary: HallSummary | undefined) {
  if (!summary) return name;
  const score = summary.score === null ? "nothing top-rated yet" : `top-rated dish ${formatScore(summary.score)}`;
  return `${name}: ${summary.status}, ${score}${summary.isBest ? ", best right now" : ""}`;
}

/** A hall's own building, lit in its score's color (gray when it isn't serving). */
function HallBuilding({
  slug,
  summary,
  highlighted,
  onOpen,
  onPointerEnter,
  onPointerLeave,
}: {
  slug: HallSlug;
  summary: HallSummary | undefined;
  highlighted: boolean;
  onOpen: () => void;
  onPointerEnter: (e: React.PointerEvent) => void;
  onPointerLeave: () => void;
}) {
  const events = { onClick: onOpen, onPointerEnter, onPointerLeave };
  const band = summary?.open && summary.score !== null ? bandOf(summary.score) : "closed";
  // Brighter while its pin or building is pointed at; an open hall also glows
  // in its band's color (dark mode only: the glow is transparent in light).
  const filters = [highlighted && "brightness(1.15) saturate(1.1)", band !== "closed" && `drop-shadow(0 0 7px var(--map-${band}-glow))`];
  const light = { filter: filters.filter(Boolean).join(" ") || undefined };
  const shape = PRISMS[slug];
  // The whole building, plus a few units around it, so small ones (FFC) are easy to tap.
  const hit = (
    <path
      d={`${shape.roof} ${footprint(slug)} ${shape.front} ${shape.side} ${shape.back}`}
      fill="transparent"
      stroke="transparent"
      strokeWidth={10}
      strokeLinejoin="round"
      pointerEvents="all"
    />
  );
  return (
    // Dips a little while pressed (from its own middle), like its pin.
    <g
      {...events}
      className="cursor-pointer origin-center transition-[filter,scale] duration-200 ease-out [transform-box:fill-box] active:scale-[0.96] active:duration-75 motion-reduce:transition-none"
      style={light}
    >
      <path d={shape.shadow} className="m-sh" />
      <path d={shape.back} style={{ fill: `var(--map-${band}-side)` }} />
      <path d={shape.front} style={{ fill: `var(--map-${band}-front)` }} />
      <path d={shape.side} style={{ fill: `var(--map-${band}-side)` }} />
      <path d={shape.roof} style={{ fill: `var(--map-${band}-roof)` }} />
      {hit}
    </g>
  );
}

function footprint(slug: HallSlug) {
  return "M" + HALL_SHAPES[slug].poly.map(([x, y]) => `${x} ${y}`).join(" L ") + " Z";
}

const SCORE_TEXT = { liked: "text-liked", fine: "text-fine", disliked: "text-disliked" } as const;
const SCORE_BORDER = { liked: "border-liked", fine: "border-fine", disliked: "border-disliked" } as const;
const SCORE_BG = { liked: "bg-liked", fine: "bg-fine", disliked: "bg-disliked" } as const;

function markerColors(summary: HallSummary | undefined) {
  const band = summary?.score != null ? bandOf(summary.score) : null;
  if (!summary?.open) return { border: "border-dashed border-gray-400", text: "text-gray-500", bg: "bg-gray-400" };
  if (!band) return { border: "border-gray-300", text: "text-foreground", bg: "bg-gray-300" };
  return { border: SCORE_BORDER[band], text: SCORE_TEXT[band], bg: SCORE_BG[band] };
}

function ForkKnife({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M17 21V3a4 4 0 0 0-3 4v6a1 1 0 0 0 1 1h2" />
    </svg>
  );
}

/**
 * A score marker centered on the hall, its name beside it. The best hall right
 * now gets a pin filled with its score's color, the others a colored ring.
 */
function Pin({ name, summary, labelLeft }: { name: string; summary: HallSummary | undefined; labelLeft: boolean }) {
  const colors = markerColors(summary);
  const size = 28;
  const score = summary?.score != null ? mapScore(summary.score) : null;
  const friends = summary?.open ? summary.friends.slice(0, 3) : [];
  const filled = summary?.isBest && summary.open && score !== null;
  return (
    <>
      <span
        data-meal-guide-action="hall"
        className={`absolute box-border grid place-items-center rounded-full border-[1.5px] shadow-[0_3px_10px_rgb(0_0_0/0.22)] ${colors.border} ${filled ? colors.bg : "bg-background"}`}
        style={{ left: -size / 2, top: -size / 2, width: size, height: size }}
      >
        <span className={`flex text-[12.5px] tabular-nums tracking-tight ${filled ? "font-semibold text-white" : `font-medium ${colors.text}`}`}>
          {score ?? <ForkKnife className="size-[13px]" />}
        </span>
      </span>
      <span
        className={`absolute flex flex-col gap-[3px] whitespace-nowrap ${labelLeft ? "items-end" : "items-start"}`}
        style={{ top: -8, ...(labelLeft ? { right: size / 2 + 6 } : { left: size / 2 + 6 }) }}
      >
        <span className="flex items-center">
          <span className={`map-halo font-semibold leading-4 tracking-tight text-xs ${summary?.open === false ? "text-gray-500" : "text-foreground"}`}>
            {name}
          </span>
          {/* On touch there's no hover to show a hall opens: a chevron does. */}
          <span aria-hidden="true" className="map-halo ml-0.5 hidden text-xs leading-4 text-gray-400 pointer-coarse:inline">
            ›
          </span>
        </span>
        {summary && !summary.open && <span className="map-halo text-[10.5px] font-medium leading-3 text-gray-500">{summary.status}</span>}
        {friends.length > 0 && (
          <span className="flex">
            {friends.map((friend, i) => (
              <span key={friend.id} className={`rounded-full ring-[1.5px] ring-background ${i ? "-ml-[5px]" : ""}`}>
                <Avatar src={friend.avatar} name={friend.name} size={16} />
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  );
}
