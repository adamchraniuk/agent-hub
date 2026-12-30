import { area, bounds, dist, distanceToSides, type Point, type Polygon, pointInPolygon, type Ring, type Segment, segments, signedArea } from "./polygon";

export interface Measurements {
  area: number;
  perimeter: number;
  sides: { from: number; to: number; length: number }[];
  /** Interior angle in degrees at each vertex. */
  angles: number[];
  narrowestWidth: number;
  largestRectangle: { x: number; y: number; width: number; depth: number; rotation: number };
}

export function interiorAngles(ring: Ring): number[] {
  const ccw = signedArea(ring) > 0;
  return ring.map((p, i) => {
    const before = ring[(i - 1 + ring.length) % ring.length]!;
    const after = ring[(i + 1) % ring.length]!;
    const a = Math.atan2(before[1] - p[1], before[0] - p[0]);
    const b = Math.atan2(after[1] - p[1], after[0] - p[0]);
    const angle = ((ccw ? a - b : b - a) * 180) / Math.PI;
    return (angle + 360) % 360;
  });
}

/** Smallest distance between two parallel lines that enclose the shape. */
export function narrowestWidth(ring: Ring): number {
  const hull = convexHull(ring);
  return Math.min(
    ...segments(hull).map(([a, b]) => {
      const length = dist(a, b);
      return Math.max(...hull.map((p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length));
    }),
  );
}

export function convexHull(points: Point[]): Ring {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2) {
        const [a, b] = [out.at(-2)!, out.at(-1)!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** More directions than this do not make a visibly better rectangle, but each one costs a whole search. Ordinary plots have fewer. */
const DIRECTIONS = 64;
const HALVINGS = 14;

/** The directions of the sides, from 0 to 90 degrees. Of too many, the ones with the most metres of sides, spread over all angles. */
function directions(sides: Segment[]): number[] {
  const lengths = new Map<number, number>();
  for (const [p, q] of sides) {
    const t = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    const angle = Math.round((((t % 90) + 90) % 90) * 10) / 10;
    lengths.set(angle, (lengths.get(angle) ?? 0) + dist(p, q));
  }
  if (lengths.size <= DIRECTIONS) return [...lengths.keys()];
  const longest = new Map<number, number>();
  for (const [angle, length] of lengths) {
    const part = Math.floor((angle / 90.1) * DIRECTIONS);
    if (length > (lengths.get(longest.get(part) ?? -1) ?? 0)) longest.set(part, angle);
  }
  return [...longest.values()];
}

/** How much the box with these half sides, around the origin, can grow before it meets the segment. */
function growth(ax: number, ay: number, bx: number, by: number): number {
  const at = (t: number) => Math.max(Math.abs(ax + (bx - ax) * t), Math.abs(ay + (by - ay) * t));
  let least = Math.min(at(0), at(1));
  const [dx, dy] = [bx - ax, by - ay];
  // Between the ends the smallest box touches the segment with a corner.
  const down = (ay - ax) / (dx - dy);
  if (down > 0 && down < 1) least = Math.min(least, at(down));
  const up = -(ax + ay) / (dx + dy);
  if (up > 0 && up < 1) least = Math.min(least, at(up));
  return least;
}

/** A narrow plot at an angle to the grid has fewer centres than this. */
const FEW_CENTRES = 64;

/** The middles of the plot along the lines of a grid. Unlike the points of the grid, they never miss a narrow strip. */
function middles(edges: Segment[], b: ReturnType<typeof bounds>, step: number): Point[] {
  const found: Point[] = [];
  for (const [across, from, to] of [[0, b.minX, b.maxX], [1, b.minY, b.maxY]] as const)
    for (let line = from + step / 2; line < to; line += step) {
      const cuts = edges.filter(([p, q]) => p[across] <= line !== q[across] <= line)
        .map(([p, q]) => p[1 - across]! + ((line - p[across]) / (q[across] - p[across])) * (q[1 - across]! - p[1 - across]!)).toSorted((m, n) => m - n);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const middle = (cuts[i]! + cuts[i + 1]!) / 2;
        found.push(across ? [middle, line] : [line, middle]);
      }
    }
  return found;
}

/** Search over the directions of the sides and a grid of centres. The result always fits; it can be slightly below the optimum. */
export function largestRectangle(polygon: Polygon): Measurements["largestRectangle"] {
  const outer = polygon[0]!;
  const b = bounds(outer);
  const sides = segments(outer);
  const long = sides.filter(([p, q]) => dist(p, q) > 3);
  const edges = polygon.flatMap(segments);
  const high = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.5;
  const grain = high / 2 ** HALVINGS;
  const turned = new Map<number, Float64Array>();
  /** The sides of the plot as they look when the rectangle stands straight. */
  const straight = (r: number) => {
    let flat = turned.get(r);
    if (flat) return flat;
    const [cos, sin] = [Math.cos((r * Math.PI) / 180), Math.sin((r * Math.PI) / 180)];
    flat = new Float64Array(edges.flatMap((e) => e.flatMap(([x, y]) => [x * cos + y * sin, y * cos - x * sin])));
    turned.set(r, flat);
    return flat;
  };
  let best = { x: 0, y: 0, width: 0, depth: 0, rotation: 0 };
  const consider = (x: number, y: number, r: number, ratio: number, clearance: number) => {
    const [w, d] = ratio >= 1 ? [1, 1 / ratio] : [ratio, 1];
    const needed = Math.sqrt((best.width * best.depth) / (w * d));
    // A rectangle holds a circle as wide as its shorter side.
    let size = Math.min(high, (2 * clearance) / Math.min(w, d));
    if (size * (1 + 1e-5) < needed) return;
    const [cos, sin] = [Math.cos((r * Math.PI) / 180), Math.sin((r * Math.PI) / 180)];
    const [u, v] = [x * cos + y * sin, y * cos - x * sin];
    const flat = straight(r);
    for (let i = 0; i < flat.length; i += 4) {
      size = Math.min(size, growth(((flat[i]! - u) * 2) / w, ((flat[i + 1]! - v) * 2) / d, ((flat[i + 2]! - u) * 2) / w, ((flat[i + 3]! - v) * 2) / d));
      if (size * (1 + 1e-5) < needed) return;
    }
    const low = Math.min(Math.floor((size * (1 + 1e-6)) / grain), 2 ** HALVINGS - 1) * grain;
    const [width, depth] = ratio >= 1 ? [low, low / ratio] : [low * ratio, low];
    if (width * depth > best.width * best.depth) best = { x, y, width, depth, rotation: r };
  };
  const clearanceAt = (p: Point) => (pointInPolygon(p, polygon) ? distanceToSides(p, edges) : 0);
  const step = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 16;
  const centres: { x: number; y: number; clearance: number }[] = [];
  for (let x = b.minX + step / 2; x < b.maxX; x += step)
    for (let y = b.minY + step / 2; y < b.maxY; y += step) {
      const clearance = clearanceAt([x, y]);
      if (clearance > 0) centres.push({ x, y, clearance });
    }
  const few = centres.length < FEW_CENTRES;
  if (few) centres.push(...middles(edges, b, step).map((p) => ({ x: p[0], y: p[1], clearance: clearanceAt(p) })).filter((c) => c.clearance > 0));
  const slim = few ? [9.6, 11.5, 13.8, 16.6, 19.9, 24, 28.7, 34.5, 41.4, 49.7, 60] : [];
  const ratios = [0.12, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.9, 4, 5.6, 8, ...slim, ...slim.map((k) => 1 / k)];
  for (const r of directions(long.length ? long : sides)) for (const { x, y, clearance } of centres) for (const ratio of ratios) consider(x, y, r, ratio, clearance);
  for (let move = step / 2, spread = 1.18; move > 0.02; move /= 1.6, spread = 1 + (spread - 1) / 1.4) {
    for (let again = true, guard = 0; again && guard < 20; guard++) {
      const from = best;
      const ratio = from.width / from.depth || 1;
      const [along, up] = [move * Math.cos((from.rotation * Math.PI) / 180), move * Math.sin((from.rotation * Math.PI) / 180)];
      const own: Point[] = few ? [[along, up], [-along, -up], [-up, along], [up, -along]] : [];
      for (const [dx, dy] of [[0, 0], [move, 0], [-move, 0], [0, move], [0, -move], ...own] as Point[]) {
        const clearance = clearanceAt([from.x + dx, from.y + dy]);
        for (const k of [1, spread, 1 / spread]) consider(from.x + dx, from.y + dy, from.rotation, ratio * k, clearance);
      }
      again = best.width * best.depth > from.width * from.depth * 1.0005;
    }
  }
  return best;
}

export function measure(polygon: Polygon): Measurements {
  const outer = polygon[0]!;
  const sides = segments(outer).map(([a, b], i) => ({ from: i, to: (i + 1) % outer.length, length: dist(a, b) }));
  return {
    area: area(polygon),
    perimeter: polygon.flatMap(segments).reduce((sum, [a, b]) => sum + dist(a, b), 0),
    sides,
    angles: interiorAngles(outer),
    narrowestWidth: narrowestWidth(outer),
    largestRectangle: largestRectangle(polygon),
  };
}
