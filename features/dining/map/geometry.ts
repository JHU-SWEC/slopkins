import type { HallSlug } from "@slopkins/core/halls";

/*
 * The campus map's geometry, in map units: the base map (base-map.ts) was drawn
 * for a 390-wide phone, so one unit is one pixel at scale 1. Buildings are
 * extruded toward the viewer with a slight lean away from the middle, like
 * Apple Maps at a low pitch.
 */

type Point = [number, number];

type HallShape = {
  /** Footprint, traced from Apple Maps and the JHU campus map. */
  poly: Point[];
  /** Height of the extrusion. */
  height: number;
  /** Where the pin stands, if not the footprint's middle. */
  pin?: Point;
};

export const HALL_SHAPES: Record<HallSlug, HallShape> = {
  // The JHU map's "D" between buildings 7 (AMR II) and 8 (AMR III A): a low
  // one-storey block inside that gap, clear of both.
  ffc: { poly: rect(347.2, 277.2, 14.8, 4.6), height: 4, pin: [354.6, 279.5] },
  // Charles Commons' building on 33rd St, north of the bookstore.
  nolans: {
    poly: [[92.8, 411.5], [96.2, 411.4], [96.2, 408.7], [105.5, 408.4], [105.5, 411.2], [110, 411.1], [110, 445.8], [93.1, 446.2]],
    height: 16,
    pin: [101, 424],
  },
  levering: {
    poly: [[67.3, 168.4], [117.5, 166.8], [117.5, 183.3], [102.3, 184.3], [102.3, 189.9], [71, 189.2], [67.3, 179.3]],
    height: 11,
  },
  // Brody Learning Commons; the café is in its north-east corner.
  blc: {
    poly: [[91.1, 297.7], [92.2, 296.7], [104.5, 292.4], [122.1, 291.7], [122.6, 307.5], [108.2, 309], [107.3, 310.1], [108.7, 312.8], [108.2, 314.4], [101.3, 317]],
    height: 11,
    pin: [117, 294.5],
  },
  // The Bloomberg Student Center, on the Mattin Center's old site between Brody
  // and Charles St.
  stuce: {
    poly: [
      [49.5, 313.5], [51.6, 314.5], [53.3, 314.4], [56.9, 311.6], [58.6, 311.6], [63.6, 316.3], [67.1, 316.1], [73.8, 321.4],
      [81.9, 327.6], [81.5, 329.3], [80.5, 330.2], [85.4, 336.1], [85.4, 337.5], [81.9, 340.5], [81.9, 342.2], [85, 344.3],
      [84.7, 346], [81.5, 348.4], [81.9, 351], [67.1, 362.1], [63.6, 361.2], [57.6, 366.2], [55.8, 366.1], [52.3, 363.6],
      [50.9, 363.7], [45.6, 366.2], [43.5, 363.6], [40.7, 363.9], [24.1, 351.3], [25.2, 350.1], [18.1, 343.4], [18.8, 342.2],
      [13.4, 337.5], [13.4, 336.4], [35.7, 317.9], [36.8, 318.2], [39.3, 319.7], [43.1, 319.4],
    ],
    height: 12,
    pin: [50, 339],
  },
};

/** Place names drawn on the map, at a fixed size whatever the zoom. */
export const MAP_LABELS: { text: string; at: Point; street?: boolean }[] = [
  { text: "The Beach", at: [165, 353] },
  { text: "Freshman Quad", at: [250, 302] },
  { text: "N Charles St", at: [250, 388.2], street: true },
];

function rect(x: number, y: number, w: number, d: number): Point[] {
  return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
}

const f1 = (n: number) => n.toFixed(1);
const path = (ps: Point[], dx = 0, dy = 0) => "M" + ps.map(([x, y]) => `${f1(x + dx)} ${f1(y + dy)}`).join(" L ") + " Z";

export type Camera = { k: number; tx: number; ty: number };

export type Prism = { shadow: string; back: string; front: string; side: string; roof: string; anchor: Point };

/** A footprint extruded up, its walls split into back, south-facing and side faces, plus the pin's anchor on top. */
export function prism({ poly, height: h, pin }: HallShape): Prism {
  const cx = poly.reduce((sum, p) => sum + p[0], 0) / poly.length;
  const cy = poly.reduce((sum, p) => sum + p[1], 0) / poly.length;
  const lean = ((cx - 195) / 195) * 0.35 * h;
  // Winding, so outward normals point out even on concave shapes.
  const winding = poly.reduce((sum, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0) > 0 ? 1 : -1;
  let back = "", front = "", side = "";
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const nx = (q[1] - p[1]) * winding;
    const ny = (p[0] - q[0]) * winding;
    const wall = path([p, q, [q[0] + lean, q[1] - h], [p[0] + lean, p[1] - h]]);
    if (nx * lean - ny * h >= 0) back += wall;
    // Within 60° of facing south: so a diagonal building's walls, traced a few
    // degrees either side of 45°, all get the same shade.
    else if (Math.abs(ny) > 0.5 * Math.hypot(nx, ny)) front += wall;
    else side += wall;
  });
  const [px, py] = pin ?? [cx, cy];
  return {
    shadow: h ? path(poly, -h * 0.5, 2) : "",
    back,
    front,
    side,
    roof: h ? path(poly, lean, -h) : "",
    anchor: [px + lean, py - h],
  };
}

/**
 * What the map fits: all four halls with room around them, from Levering's
 * roof (top left) down past Nolan's building on 33rd St.
 */
const OVERVIEW = { left: 8, top: 120, right: 420, bottom: 472 };
const CENTER: Point = [(OVERVIEW.left + OVERVIEW.right) / 2, (OVERVIEW.top + OVERVIEW.bottom) / 2];

/**
 * The map's SVGs show OVERVIEW with this viewBox and the default
 * preserveAspectRatio (xMidYMid meet), so the browser scales them to the card
 * with no JavaScript; the rest of the drawing spills past the viewBox
 * (overflow visible) and the card clips it.
 */
export const VIEWBOX = `${OVERVIEW.left} ${OVERVIEW.top} ${OVERVIEW.right - OVERVIEW.left} ${OVERVIEW.bottom - OVERVIEW.top}`;

/**
 * Where VIEWBOX puts the map on a card of this size, for the HTML on top of it
 * (pins, labels): the same fit and centering as xMidYMid meet.
 */
export function camera(width: number, height: number): Camera {
  const k = Math.min(width / (OVERVIEW.right - OVERVIEW.left), height / (OVERVIEW.bottom - OVERVIEW.top));
  return { k, tx: width / 2 - k * CENTER[0], ty: height / 2 - k * CENTER[1] };
}

/** Where a point on the map lands on the card. */
export function toCard(cam: Camera, [x, y]: Point): { x: number; y: number } {
  return { x: cam.k * x + cam.tx, y: cam.k * y + cam.ty };
}
