import { bounds, dist, distanceToSides, type Point, pointInPolygon, type Ring, ROUNDING, segments } from "../geo/polygon";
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

interface Spot {
  p: Point;
  edge: number;
  near: number[];
}

/** Puts plants at their grown width, in groups of one kind spread over the bed, the widest first. What does not fit is left out. */
export function placePlants(ring: Ring, plants: Plant[]): PlacedPlant[] {
  const smallest = Math.min(...plants.map((p) => p.spread));
  const b = bounds(ring);
  const step = Math.max(smallest / 3, Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / 6000), 0.05);
  const sides = segments(ring);
  const spots: Spot[] = [];
  for (let y = b.minY + step / 2, row = 0; y < b.maxY; y += step * 0.87, row++)
    for (let x = b.minX + step / 2 + (row % 2 ? step / 2 : 0); x < b.maxX; x += step) {
      const p: Point = [x, y];
      if (pointInPolygon(p, [ring])) spots.push({ p, edge: distanceToSides(p, sides), near: [] });
    }
  const placed: PlacedPlant[] = [];
  /** The different radii of the plants placed so far. A spot keeps its distance to the nearest plant of each. */
  const radii: number[] = [];
  const put = (at: Point, radius: number, plant: number) => {
    placed.push({ at, radius, plant });
    if (!radii.includes(radius)) radii.push(radius);
    const k = radii.indexOf(radius);
    for (const s of spots) {
      const before = s.near[k] ?? Infinity;
      const [dx, dy] = [at[0] - s.p[0], at[1] - s.p[1]];
      if (dx * dx + dy * dy <= before * before * ROUNDING) s.near[k] = Math.min(before, dist(at, s.p));
    }
  };
  const room = (s: Spot) => {
    let least = Infinity;
    for (let k = 0; k < radii.length; k++) least = Math.min(least, (s.near[k] ?? Infinity) - radii[k]!);
    return least;
  };
  const order = plants.map((plant, index) => ({ plant, index })).toSorted((p, q) => q.plant.spread - p.plant.spread);
  for (const { plant, index } of order) {
    const radius = plant.spread / 2;
    const free = (s: Spot) => {
      if (s.edge < radius * 0.7) return false;
      for (let k = 0; k < radii.length; k++) if ((s.near[k] ?? Infinity) < (radii[k]! + radius) * CLOSE) return false;
      return true;
    };
    let open = spots.filter(free);
    let left = plant.count;
    while (left > 0 && open.length) {
      let start = open[0]!;
      if (placed.length) for (let i = 1, best = room(start); i < open.length; i++) {
        const here = room(open[i]!);
        if (here > best) [start, best] = [open[i]!, here];
      }
      const away = open.map((s) => dist(s.p, start.p));
      for (let group = Math.min(left, GROUP); group > 0; group--) {
        let next = -1;
        for (let i = 0; i < open.length; i++) if ((next < 0 || away[i]! < away[next]!) && free(open[i]!)) next = i;
        if (next < 0) break;
        put(open[next]!.p, radius, index);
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
