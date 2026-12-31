import { area, areaOf, bounds, dist, distanceToSides, gap, overlapArea, type Point, pointToSegment, type Polygon, polygonDistance, type Ring, type Segment, segments, union } from "./polygon";

/** Corners of two plots this close are one corner. The registers differ by less, also where two counties meet. */
export const SAME_CORNER = 0.05;
/** Plots that share less than this only touch. */
export const LEAST_SHARED = 1;
/** Square metres. A smaller hole or overlap comes from the registers, not from the ground. */
const SLIVER = 1;
const STEP = 0.25;

export interface Part {
  id: string;
  polygon: Polygon;
}

export interface Joined {
  polygon: Polygon;
  /** The boundaries between the plots. */
  lines: Segment[];
  /** Square metres of slivers between the plots that were closed. */
  closed: number;
  /** Square metres that belong to two plots at once. */
  overlap: number;
}

/** `distance` is from the rest of the plots. */
export type NotJoined = { apart: string; rest: string[]; distance: number };

const key = ([a, b]: Segment) => [a, b].map((p) => p.join(" ")).toSorted().join(" ");
const same = (a: Point, b: Point) => dist(a, b) < 1e-6;
const withoutRepeats = (ring: Ring) => ring.filter((p, i) => !same(p, ring[(i + 1) % ring.length]!));

/** Adds the corners that lie on a side of the ring, so that two rings that touch have the same sides there. */
function withCorners(ring: Ring, corners: Point[], reach: number): Ring {
  const box = bounds(ring);
  const near = corners.filter((p) => gap(bounds([p]), box) <= reach);
  return withoutRepeats(segments(ring).flatMap(([a, b]) => [
    a, ...near.filter((p) => !same(p, a) && !same(p, b) && dist(p, a) < dist(a, b) && dist(p, b) < dist(a, b) && pointToSegment(p, [a, b]) <= reach).toSorted((p, q) => dist(a, p) - dist(a, q)),
  ]));
}

/** The same plots with corners and sides that meet exactly. The first plot does not move. */
function fitted(parts: Part[]): Part[] {
  const fixed: { at: Point; part: number }[] = [];
  const moved = parts.map(({ id, polygon }, part) => ({
    id,
    polygon: polygon.map((ring) => withoutRepeats(ring.map((p) => {
      const known = fixed.filter((f) => f.part !== part && dist(f.at, p) <= SAME_CORNER).toSorted((f, g) => dist(f.at, p) - dist(g.at, p))[0];
      if (!known) fixed.push({ at: p, part });
      return known?.at ?? p;
    }))).filter((ring) => ring.length >= 3),
  }));
  return moved.map(({ id, polygon }, part) => {
    const others = moved.flatMap((other, i) => (i === part ? [] : other.polygon.flat()));
    return { id, polygon: polygon.map((ring) => withCorners(ring, others, SAME_CORNER)) };
  });
}

/** One outline of plots that share boundaries. Coordinates should be small, because the clipping loses digits of large ones. */
export function join(plots: Part[]): Joined | NotJoined {
  const parts = fitted(plots);
  const sides = new Map(parts.map((p) => [p, new Map(p.polygon.flatMap(segments).map((s) => [key(s), dist(...s)]))]));
  const joined = [parts[0]!];
  const left = parts.slice(1);
  while (left.length) {
    const known = new Set(joined.flatMap((p) => [...sides.get(p)!.keys()]));
    const next = left.findIndex((p) =>
      [...sides.get(p)!].reduce((sum, [side, length]) => sum + (known.has(side) ? length : 0), 0) >= LEAST_SHARED || overlapArea([p.polygon], joined.map((j) => j.polygon)) > SLIVER);
    if (next < 0) return { apart: left[0]!.id, rest: joined.map((p) => p.id), distance: Math.min(...joined.map((p) => polygonDistance(p.polygon, left[0]!.polygon))) };
    joined.push(...left.splice(next, 1));
  }
  const pieces = union(parts.map((p) => p.polygon));
  if (pieces.length !== 1) return { apart: parts.at(-1)!.id, rest: parts.slice(0, -1).map((p) => p.id), distance: 0 };
  const [outer, ...holes] = pieces[0]!;
  const slivers = holes.filter((h) => area([h]) < SLIVER);
  const corners = parts.flatMap((p) => p.polygon.flat());
  const polygon = [outer!, ...holes.filter((h) => !slivers.includes(h))].map((ring) => withCorners(ring, corners, 2e-4));
  const rim = polygon.flatMap(segments);
  const inner = new Map(parts.flatMap((p) => p.polygon.flatMap(segments)).map((s) => [key(s), s]));
  return {
    polygon,
    lines: [...inner.values()].filter(([a, b]) => distanceToSides([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rim) > 1e-3),
    closed: slivers.reduce((sum, h) => sum + area([h]), 0),
    overlap: Math.max(0, areaOf(parts.map((p) => p.polygon)) - areaOf(pieces)),
  };
}

/** About how many metres of the boundary of `b` run along `a`. */
export function sharedLength(a: Polygon, b: Polygon): number {
  const sides = a.flatMap(segments);
  const box = bounds(a[0]!);
  return b.flatMap(segments).reduce((sum, [p, q]) => {
    if (gap(bounds([p, q]), box) > SAME_CORNER) return sum;
    const length = dist(p, q);
    const n = Math.max(1, Math.ceil(length / STEP));
    const along = Array.from({ length: n }, (_, i): Point => [p[0] + ((q[0] - p[0]) * (i + 0.5)) / n, p[1] + ((q[1] - p[1]) * (i + 0.5)) / n]);
    return sum + (length * along.filter((at) => distanceToSides(at, sides) <= SAME_CORNER).length) / n;
  }, 0);
}
