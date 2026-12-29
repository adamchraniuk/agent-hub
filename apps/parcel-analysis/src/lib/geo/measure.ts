import { area, bounds, dist, type Point, type Polygon, pointInPolygon, rectangle, type Ring, segments, segmentsCross, signedArea } from "./polygon";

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

function ringInside(ring: Ring, polygon: Polygon): boolean {
  const center: Point = [(ring[0]![0] + ring[2]![0]) / 2, (ring[0]![1] + ring[2]![1]) / 2];
  const inward = (p: Point): Point => [p[0] + (center[0] - p[0]) * 1e-6, p[1] + (center[1] - p[1]) * 1e-6];
  const shrunk = ring.map(inward);
  if (!shrunk.every((p) => pointInPolygon(p, polygon))) return false;
  const edges = polygon.flatMap(segments);
  if (polygon.some((r) => r.some((p) => pointInPolygon(p, [shrunk])))) return false;
  return !segments(shrunk).some((s) => edges.some((e) => segmentsCross(s, e)));
}

/** Search over the directions of the sides and a grid of centres. The result always fits; it can be slightly below the optimum. */
export function largestRectangle(polygon: Polygon): Measurements["largestRectangle"] {
  const outer = polygon[0]!;
  const b = bounds(outer);
  const angles = [...new Set(segments(outer).filter(([p, q]) => dist(p, q) > 3).map(([p, q]) => {
    const t = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    return Math.round((((t % 90) + 90) % 90) * 10) / 10;
  }))];
  let best = { x: 0, y: 0, width: 0, depth: 0, rotation: 0 };
  const fits = (x: number, y: number, w: number, d: number, r: number) => ringInside(rectangle(x, y, w, d, r), polygon);
  const grow = (x: number, y: number, r: number, ratio: number) => {
    let low = 0;
    let high = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.5;
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2;
      const [w, d] = ratio >= 1 ? [mid, mid / ratio] : [mid * ratio, mid];
      if (fits(x, y, w, d, r)) low = mid;
      else high = mid;
    }
    return ratio >= 1 ? ([low, low / ratio] as const) : ([low * ratio, low] as const);
  };
  const consider = (x: number, y: number, r: number, ratio: number) => {
    const [width, depth] = grow(x, y, r, ratio);
    if (width * depth > best.width * best.depth) best = { x, y, width, depth, rotation: r };
  };
  const ratios = [0.12, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.9, 4, 5.6, 8];
  const step = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 16;
  for (const r of angles)
    for (let x = b.minX + step / 2; x < b.maxX; x += step)
      for (let y = b.minY + step / 2; y < b.maxY; y += step)
        if (pointInPolygon([x, y], polygon)) for (const ratio of ratios) consider(x, y, r, ratio);
  for (let move = step / 2, spread = 1.18; move > 0.02; move /= 1.6, spread = 1 + (spread - 1) / 1.4) {
    for (let again = true, guard = 0; again && guard < 20; guard++) {
      const from = best;
      const ratio = from.width / from.depth || 1;
      for (const [dx, dy] of [[0, 0], [move, 0], [-move, 0], [0, move], [0, -move]] as const)
        for (const k of [1, spread, 1 / spread]) consider(from.x + dx, from.y + dy, from.rotation, ratio * k);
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
