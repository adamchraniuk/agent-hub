import polygonClipping, { type MultiPolygon } from "polygon-clipping";

export type Point = [number, number];
export type Ring = Point[];
/** Outer ring first, then holes. Rings are open: the first point is not repeated. */
export type Polygon = Ring[];

const EPS = 1e-9;

export function openRing(ring: Point[]): Ring {
  const first = ring[0];
  const last = ring.at(-1);
  if (first && last && ring.length > 1 && dist(first, last) < 1e-6) return ring.slice(0, -1);
  return ring;
}

export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function signedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

export function area(polygon: Polygon): number {
  return polygon.reduce((sum, ring, i) => sum + (i === 0 ? 1 : -1) * Math.abs(signedArea(ring)), 0);
}

export const areaOf = (polygons: Polygon[]) => polygons.reduce((sum, p) => sum + area(p), 0);

export type Segment = [Point, Point];

export const segments = (ring: Ring): Segment[] => ring.map((p, i) => [p, ring[(i + 1) % ring.length]!]);

const boxes = new WeakMap<Ring, Box>();
/** Kept for long rings only, because a road or a boundary is asked about thousands of points. Rings are never changed in place. */
function boxOf(ring: Ring): Box {
  let box = boxes.get(ring);
  if (!box) boxes.set(ring, (box = bounds(ring)));
  return box;
}

export function pointInRing(p: Point, ring: Ring): boolean {
  if (ring.length > 16) {
    const box = boxOf(ring);
    if (p[0] < box.minX || p[0] > box.maxX || p[1] < box.minY || p[1] > box.maxY) return false;
  }
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export const pointInPolygon = (p: Point, polygon: Polygon) =>
  pointInRing(p, polygon[0]!) && !polygon.slice(1).some((hole) => pointInRing(p, hole));

export function closestOnSegment(p: Point, [a, b]: Segment): Point {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  const t = length2 < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2));
  return [a[0] + t * dx, a[1] + t * dy];
}

export const pointToSegment = (p: Point, s: Segment) => dist(p, closestOnSegment(p, s));

/** Squares are quick to compare, but they round differently, so whatever is this close gets the exact distance. */
export const ROUNDING = 1 + 1e-9;

export function distanceToSides(p: Point, sides: Segment[]): number {
  let best = Infinity;
  let limit = Infinity;
  for (const [a, b] of sides) {
    const x = Math.max(a[0] < b[0] ? a[0] - p[0] : b[0] - p[0], a[0] < b[0] ? p[0] - b[0] : p[0] - a[0], 0);
    const y = Math.max(a[1] < b[1] ? a[1] - p[1] : b[1] - p[1], a[1] < b[1] ? p[1] - b[1] : p[1] - a[1], 0);
    if (x * x + y * y > limit) continue;
    best = Math.min(best, pointToSegment(p, [a, b]));
    limit = best * best * ROUNDING;
  }
  return best;
}

function cross(o: Point, a: Point, b: Point) {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

export function segmentsCross([a, b]: Segment, [c, d]: Segment): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < -EPS && d3 * d4 < -EPS;
}

export function segmentDistance(s: Segment, t: Segment): number {
  if (segmentsCross(s, t)) return 0;
  return Math.min(pointToSegment(s[0], t), pointToSegment(s[1], t), pointToSegment(t[0], s), pointToSegment(t[1], s));
}

export function polygonDistance(a: Polygon, b: Polygon): number {
  if (pointInPolygon(a[0]![0]!, b) || pointInPolygon(b[0]![0]!, a)) return 0;
  const boxed = (polygon: Polygon) => polygon.flatMap(segments).map((s) => ({ s, box: bounds(s) }));
  const others = boxed(b);
  let best = Infinity;
  for (const one of boxed(a))
    for (const other of others) {
      if (gap(one.box, other.box) > best * ROUNDING) continue;
      best = Math.min(best, segmentDistance(one.s, other.s));
      if (best === 0) return 0;
    }
  return best;
}

/** The distance between two boxes is never more than between what is in them. */
export const gap = (a: Box, b: Box) => Math.max(a.minX - b.maxX, b.minX - a.maxX, a.minY - b.maxY, b.minY - a.maxY, 0);

const toMulti = (polygons: Polygon[]): MultiPolygon => polygons as MultiPolygon;
const fromMulti = (multi: MultiPolygon): Polygon[] =>
  multi.map((p) => p.map((r) => openRing(r as Point[])).filter((r) => r.length >= 3)).filter((p) => p.length > 0);

const GRIDS = [1e-6, 1e-5, 1e-4];
const snap = (polygons: MultiPolygon, grid: number): MultiPolygon =>
  polygons.map((p) => p.map((r) => r.map(([x, y]): Point => [Math.round(x / grid) * grid, Math.round(y / grid) * grid])));

/** polygon-clipping throws on some shapes whose edges almost coincide. Moving the corners by at most 0.1 mm helps it. */
function clip(run: (...shapes: MultiPolygon[]) => MultiPolygon, ...shapes: MultiPolygon[]): MultiPolygon {
  try {
    return run(...shapes);
  } catch (error) {
    for (const grid of GRIDS) {
      try {
        return run(...shapes.map((s) => snap(s, grid)));
      } catch {}
    }
    throw error;
  }
}

export const intersect = (a: Polygon[], b: Polygon[]): Polygon[] =>
  a.length && b.length ? fromMulti(clip(polygonClipping.intersection, toMulti(a), toMulti(b))) : [];

export const subtract = (a: Polygon[], b: Polygon[]): Polygon[] =>
  !a.length || !b.length ? a : fromMulti(clip(polygonClipping.difference, toMulti(a), toMulti(b)));

export function union(polygons: Polygon[]): Polygon[] {
  const [first, ...rest] = polygons;
  return first ? fromMulti(clip(polygonClipping.union, toMulti([first]), ...rest.map((p) => toMulti([p])))) : [];
}

export const overlapArea = (a: Polygon[], b: Polygon[]) => areaOf(intersect(a, b));

/** The area within `radius` of a segment. The round ends are drawn around the true circle, so the result is never too small. */
export function capsule([a, b]: Segment, radius: number): Polygon {
  const steps = 8;
  const step = Math.PI / steps;
  const r = radius / Math.cos(step / 2);
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const end = ([x, y]: Point, start: number): Ring =>
    Array.from({ length: steps }, (_, i) => [x + r * Math.cos(start + (i + 0.5) * step), y + r * Math.sin(start + (i + 0.5) * step)] as Point);
  return [[...end(b, angle - Math.PI / 2), ...end(a, angle + Math.PI / 2)]];
}

export type Box = ReturnType<typeof bounds>;
export function bounds(points: Point[]) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

export function rectangle(x: number, y: number, width: number, depth: number, rotation: number): Ring {
  const t = (rotation * Math.PI) / 180;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const corner = (dx: number, dy: number): Point => [x + dx * cos - dy * sin, y + dx * sin + dy * cos];
  return [corner(-width / 2, -depth / 2), corner(width / 2, -depth / 2), corner(width / 2, depth / 2), corner(-width / 2, depth / 2)];
}
