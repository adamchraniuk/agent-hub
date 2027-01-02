import { type Box, dist, distanceToSides, type Point, pointInPolygon, type Ring, segments } from "../geo/polygon";

export interface Spot {
  at: Point;
  radius: number;
}

/** Circles along a line of text. The angle is counter-clockwise, in degrees. */
export function textSpots(text: string, at: Point, size: number, angle = 0): Spot[] {
  const width = text.length * size * 0.58;
  const t = (angle * Math.PI) / 180;
  const count = Math.max(2, Math.ceil(width / size));
  return Array.from({ length: count }, (_, i) => { const u = ((i + 0.5) / count - 0.5) * width; return { at: [at[0] + Math.cos(t) * u, at[1] + Math.sin(t) * u] as Point, radius: size * 0.6 }; });
}

export const covers = (a: Spot[], b: Spot[]) => a.some((p) => b.some((q) => dist(p.at, q.at) < p.radius + q.radius));

interface Around {
  /** What may never be covered, such as a sign of a broken rule. */
  signs: Spot[];
  /** What is better left free. */
  texts: Spot[];
  /** The element that is measured. */
  shape?: Ring;
  /** The part of the plot that is seen. */
  view?: Box;
}

const WAYS = 16;

/** The place closest to the middle of a measured line where its length can be read. */
export function placeDistance(text: string, [from, to]: [Point, Point], size: number, { signs, texts, shape, view }: Around): Point {
  const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const length = dist(from, to);
  const parts = Math.max(1, Math.ceil(length / size));
  const line = Array.from({ length: parts + 1 }, (_, i): Spot => ({ at: [from[0] + ((to[0] - from[0]) * i) / parts, from[1] + ((to[1] - from[1]) * i) / parts], radius: size * 0.3 }));
  const half = (text.length * size * 0.58) / 2;
  const sides = shape ? segments(shape) : [];
  const onShape = (s: Spot) => shape !== undefined && (pointInPolygon(s.at, [shape]) || distanceToSides(s.at, sides) < s.radius);
  let best = middle;
  let least = Infinity;
  for (const reach of [1.2, 1.7, 2.3, 3, 4, 5, 6.5])
    for (let i = 0; i < WAYS; i++) {
      const t = (i * 2 * Math.PI) / WAYS;
      const at: Point = [middle[0] + Math.cos(t) * reach * size, middle[1] + Math.sin(t) * reach * size];
      const spots = textSpots(text, at, size);
      const hidden = view && (at[0] - half < view.minX || at[0] + half > view.maxX || at[1] - size * 0.7 < view.minY || at[1] + size * 0.7 > view.maxY);
      const cost = reach + (hidden ? 100 : 0) + (covers(spots, signs) ? 100 : 0) + (covers(spots, line) ? 20 : 0) + (spots.some(onShape) ? 10 : 0) + (covers(spots, texts) ? 3 : 0);
      if (cost < least) [best, least] = [at, cost];
    }
  return best;
}
