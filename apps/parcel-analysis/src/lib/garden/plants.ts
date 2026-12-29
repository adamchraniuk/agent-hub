import { bounds, dist, type Point, pointInPolygon, pointToSegment, type Ring, segments } from "../geo/polygon";
import type { LayoutElement, Plant } from "../types";
import { shapeOf } from "../rules/check";

export interface PlacedPlant {
  at: Point;
  radius: number;
  /** Position in the plant list of the element. */
  plant: number;
}

/** Neighbouring plants may grow into each other by this part of their width. */
const CLOSE = 0.85;

const GROUP = 5;

/** Puts plants at their grown width, in groups of one kind spread over the bed, the widest first. What does not fit is left out. */
export function placePlants(ring: Ring, plants: Plant[]): PlacedPlant[] {
  const smallest = Math.min(...plants.map((p) => p.spread));
  const b = bounds(ring);
  const step = Math.max(smallest / 3, Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / 6000), 0.05);
  const sides = segments(ring);
  const spots: { p: Point; edge: number }[] = [];
  for (let y = b.minY + step / 2, row = 0; y < b.maxY; y += step * 0.87, row++)
    for (let x = b.minX + step / 2 + (row % 2 ? step / 2 : 0); x < b.maxX; x += step) {
      const p: Point = [x, y];
      if (pointInPolygon(p, [ring])) spots.push({ p, edge: Math.min(...sides.map((s) => pointToSegment(p, s))) });
    }
  const placed: PlacedPlant[] = [];
  const order = plants.map((plant, index) => ({ plant, index })).toSorted((p, q) => q.plant.spread - p.plant.spread);
  for (const { plant, index } of order) {
    const radius = plant.spread / 2;
    const free = (s: { p: Point; edge: number }) => s.edge >= radius * 0.7 && placed.every((o) => dist(o.at, s.p) >= (o.radius + radius) * CLOSE);
    let open = spots.filter(free);
    let left = plant.count;
    while (left > 0 && open.length) {
      const room = (s: { p: Point }) => Math.min(Infinity, ...placed.map((o) => dist(o.at, s.p) - o.radius));
      const start = placed.length ? open.reduce((best, s) => (room(s) > room(best) ? s : best)).p : open[0]!.p;
      let group = Math.min(left, GROUP);
      for (const spot of open.toSorted((p, q) => dist(p.p, start) - dist(q.p, start))) {
        if (group === 0) break;
        if (!free(spot)) continue;
        placed.push({ at: spot.p, radius, plant: index });
        group--;
        left--;
      }
      open = open.filter(free);
    }
  }
  return placed;
}

const cache = new WeakMap<LayoutElement, PlacedPlant[]>();

export function plantsOf(e: LayoutElement): PlacedPlant[] {
  if (!e.plants?.length || e.kind === "tree") return [];
  let placed = cache.get(e);
  if (!placed) cache.set(e, (placed = placePlants(shapeOf(e), e.plants)));
  return placed;
}

export interface PlantTotal extends Plant {
  places: string[];
}

export function plantList(elements: LayoutElement[]): PlantTotal[] {
  const totals = new Map<string, PlantTotal>();
  for (const e of elements)
    for (const p of e.existing ? [] : (e.plants ?? [])) {
      const key = `${p.name.toLowerCase()}|${p.spread}`;
      const before = totals.get(key);
      if (before) {
        before.count += p.count;
        if (!before.places.includes(e.label)) before.places.push(e.label);
      } else totals.set(key, { ...p, places: [e.label] });
    }
  return [...totals.values()].toSorted((a, b) => b.height - a.height);
}
