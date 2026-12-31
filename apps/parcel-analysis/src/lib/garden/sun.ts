import { drawnPiece } from "./pieces/drawn";
import { chosenPiece } from "./pieces/known";
import type { PieceSet } from "./pieces/piece";
import { convexHull } from "../geo/measure";
import { bounds, type Point, pointInPolygon, pointInRing, type Polygon, type Ring, segments, segmentsCross } from "../geo/polygon";
import { project } from "../geo/projection";
import { shapeOf } from "../rules/check";
import type { LayoutElement, ParcelCard } from "../types";
import type { Light } from "./catalogue";
import { formOf, grownPart, lookOf, type Moment, plantedHeight } from "./growth";
import { plantsOf } from "./plants";

export interface Sun {
  /** Unit vector on the ground from a point towards the sun: x east, y north. */
  towards: Point;
  /** Degrees above the horizon. */
  altitude: number;
}

const RAD = Math.PI / 180;
export const DAY = 21;
/** On the 21st, summer time holds from April to October. */
export const utcHour = (month: number, hour: number) => hour - (month >= 4 && month <= 10 ? 2 : 1);

/** Position after the short formulas of the Astronomical Almanac, good to about 0.01 degree. */
export function sunAt([longitude, latitude]: Point, at: Date): Sun {
  const n = at.getTime() / 86_400_000 + 2440587.5 - 2451545;
  const g = (357.528 + 0.9856003 * n) * RAD;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = (23.439 - 0.0000004 * n) * RAD;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l));
  const declination = Math.asin(Math.sin(tilt) * Math.sin(l));
  const turn = ((18.697374558 + 24.06570982441908 * n) * 15 + longitude) * RAD - ascension;
  const lat = latitude * RAD;
  const up = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(turn);
  const east = -Math.cos(declination) * Math.sin(turn);
  const north = Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(turn);
  const flat = Math.hypot(east, north) || 1;
  return { towards: [east / flat, north / flat], altitude: Math.asin(up) / RAD };
}

export const placeOf = (card: Pick<ParcelCard, "origin" | "crs">): Point => project(card.origin, card.crs, "EPSG:4326");
export const sunOn = (card: Pick<ParcelCard, "origin" | "crs">, { month, hour }: Pick<Moment, "month" | "hour">, year = new Date().getFullYear()): Sun =>
  sunAt(placeOf(card), new Date(Date.UTC(year, month - 1, DAY) + utcHour(month, hour) * 3_600_000));

/** Something that throws a shadow: the shape on the ground, between two heights. */
export interface Solid {
  id: string;
  ring: Ring;
  from: number;
  to: number;
  /** Lets most of the light through, as a tree without leaves does. */
  thin: boolean;
}

const STOREY = 3;
/** Height is not in the register. Missing storeys count as one for a small building and two for others. */
export const registerHeight = (b: ParcelCard["buildings"][number]): number => {
  const box = bounds(b.polygon[0]!);
  const small = (box.maxX - box.minX) * (box.maxY - box.minY) < 60;
  return (b.storeys ?? (small ? 1 : 2)) * STOREY + (small ? 0 : 1.5);
};

const ROOFS = { carport: 2.6, gazebo: 2.8, shed: 2.4 } as const;
export const roofHeight = (e: LayoutElement) => e.height ?? chosenPiece(e)?.height ?? ROOFS[e.kind as keyof typeof ROOFS];
const circle = ([x, y]: Point, r: number): Ring => Array.from({ length: 10 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 5), y + r * Math.sin((i * Math.PI) / 5)]);
/** Plants lower than this hardly shade anything. */
const LOW = 0.6;
/** The rest is mostly air: frames, nets, legs. */
const CLOSED = new Set<PieceSet>(["compost", "grill", "planter", "rain-barrel"]);

const scaled = (e: LayoutElement, k: number): LayoutElement => ({ ...e, width: e.width * k, depth: e.depth * k });
export const treeAt = (e: LayoutElement, years: number): LayoutElement =>
  e.existing ? e : scaled(e, grownPart("tree", years));

export function solidsOf(card: ParcelCard, elements: LayoutElement[], { month, years }: Pick<Moment, "month" | "years">): Solid[] {
  const solids: Solid[] = card.buildings.map((b) => ({ id: b.id, ring: b.polygon[0]!, from: 0, to: registerHeight(b), thin: false }));
  for (const e of elements) {
    if (e.kind === "building") solids.push({ id: e.id, ring: shapeOf(e), from: 0, to: e.height ?? (e.storeys ?? 1) * STOREY + 1, thin: false });
    else if (e.kind === "furniture") {
      const drawn = drawnPiece(e);
      if (drawn && drawn.height > LOW) solids.push({ id: e.id, ring: shapeOf(e), from: 0, to: drawn.height, thin: !CLOSED.has(drawn.piece.set) });
    } else if (e.kind === "carport" || e.kind === "gazebo") solids.push({ id: e.id, ring: shapeOf(e), from: roofHeight(e) - 0.3, to: roofHeight(e), thin: false });
    else if (e.kind === "shed") solids.push({ id: e.id, ring: shapeOf(e), from: 0, to: roofHeight(e), thin: false });
    else if (e.kind === "tree") {
      const to = plantedHeight(e, years) || e.width;
      solids.push({ id: e.id, ring: shapeOf(treeAt(e, years)), from: to * 0.3, to, thin: lookOf(e.plants?.[0] ?? "", month, "tree").bare });
    } else if (e.kind === "hedge" && plantedHeight(e, years) > LOW) solids.push({ id: e.id, ring: shapeOf(e), from: 0, to: plantedHeight(e, years), thin: lookOf(e.plants?.[0] ?? "", month, "shrub").bare });
    else if (e.kind === "bed")
      for (const p of plantsOf(e)) {
        const plant = e.plants![p.plant]!;
        const form = formOf(plant);
        const part = e.existing ? 1 : grownPart(form, years);
        const look = lookOf(plant, month, form);
        if (plant.height * part > LOW && !look.gone) solids.push({ id: e.id, ring: circle(p.at, p.radius * part), from: 0, to: plant.height * part, thin: look.bare });
      }
  }
  return solids;
}

/** Below this the sun gives long, weak shadows, and hedges beyond the plot decide. */
export const LOWEST = 3;

/** The shadow on flat ground, as pieces that may overlap. */
export function shadowOf(s: Solid, sun: Sun): Ring[] {
  if (sun.altitude < LOWEST) return [];
  const reach = 1 / Math.tan(sun.altitude * RAD);
  const shift = (h: number) => s.ring.map(([x, y]): Point => [x - sun.towards[0] * h * reach, y - sun.towards[1] * h * reach]);
  const [low, high] = [shift(s.from), shift(s.to)];
  return [...low.map((p, i) => convexHull([p, low[(i + 1) % low.length]!, high[(i + 1) % high.length]!, high[i]!])), high, low];
}

type Ray = Solid & { box: ReturnType<typeof bounds>; sides: ReturnType<typeof segments> };
const ready = (solids: Solid[]): Ray[] => solids.filter((s) => !s.thin).map((s) => ({ ...s, box: bounds(s.ring), sides: segments(s.ring) }));

function shaded([x, y]: Point, solids: Ray[], sun: Sun, reach: number): boolean {
  return solids.some((s) => {
    const a: Point = [x + sun.towards[0] * s.from * reach, y + sun.towards[1] * s.from * reach];
    const b: Point = [x + sun.towards[0] * s.to * reach, y + sun.towards[1] * s.to * reach];
    if (Math.max(a[0], b[0]) < s.box.minX || Math.min(a[0], b[0]) > s.box.maxX || Math.max(a[1], b[1]) < s.box.minY || Math.min(a[1], b[1]) > s.box.maxY) return false;
    return pointInRing(a, s.ring) || pointInRing(b, s.ring) || s.sides.some((side) => segmentsCross([a, b], side));
  });
}

export interface SunCell {
  at: Point;
  hours: number;
}

/** Hours of direct sun on the 21st of the month at each place. */
export function sunHours(card: ParcelCard, solids: Solid[], month: number, places: Point[], step = 0.5): number[] {
  const rays = ready(solids);
  const hours = places.map(() => 0);
  for (let hour = 3; hour < 23; hour += step) {
    const sun = sunOn(card, { month, hour: hour + step / 2 });
    if (sun.altitude < LOWEST) continue;
    const reach = 1 / Math.tan(sun.altitude * RAD);
    places.forEach((p, i) => { if (!shaded(p, rays, sun, reach)) hours[i]! += step; });
  }
  return hours;
}

export function sunMap(card: ParcelCard, solids: Solid[], month: number, limit = 900): { size: number; cells: SunCell[] } {
  const b = bounds(card.polygon[0]!);
  const size = Math.max(0.5, Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / limit));
  const houses = card.buildings.filter((x) => x.onParcel).map((x): Polygon => x.polygon);
  const places: Point[] = [];
  for (let x = b.minX + size / 2; x < b.maxX; x += size)
    for (let y = b.minY + size / 2; y < b.maxY; y += size)
      if ([[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([i, j]) => pointInPolygon([x + (i! * size) / 2, y + (j! * size) / 2], card.polygon)) && !houses.some((h) => pointInPolygon([x, y], h))) places.push([x, y]);
  const hours = sunHours(card, solids, month, places, 1);
  return { size, cells: places.map((at, i) => ({ at, hours: hours[i]! })) };
}

/** Usual garden terms: full sun from 6 hours, half shade from 3. */
export const lightFor = (hours: number): Light => (hours >= 6 ? "sun" : hours >= 3 ? "half" : "shade");
