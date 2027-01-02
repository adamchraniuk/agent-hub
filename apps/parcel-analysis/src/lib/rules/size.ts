import { bounds, dist, gap, type Point, pointToSegment, type Ring, type Segment, segments } from "../geo/polygon";
import type { LayoutElement } from "../types";
import { shapeOf } from "./check";

/** Metres from the corner of the plot. */
export const FARTHEST = 10_000;
/** The longest side and the greatest height of an element, in metres. */
export const LONGEST = 500;
export const TALLEST = 100;
/** Of one outline, and of the line that a path is drawn with. */
export const MOST_CORNERS = 400;
export const MOST_LINE_POINTS = 40;

/** Together they keep one check of a layout under about a second. The agent returns at most 70 elements, and its gardens have a few hundred corners. */
export const LARGEST = { elements: 70, corners: 4000, crossings: 6000, plants: 12_000 };

export const cornersOf = (elements: LayoutElement[]) => elements.reduce((sum, e) => sum + (e.outline?.length ?? (e.round ? 32 : 4)), 0);
export const plantsIn = (elements: LayoutElement[]) => elements.reduce((sum, e) => sum + (e.plants ?? []).reduce((n, p) => n + p.count, 0), 0);

const side = ([a, b]: Segment, p: Point) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
const touch = (s: Segment, t: Segment) => side(s, t[0]) * side(s, t[1]) <= 0 && side(t, s[0]) * side(t, s[1]) <= 0;
const joined = (s: Segment, t: Segment) => s.some((p) => t.some((q) => dist(p, q) < 1e-6));

/** Pairs of sides that cross, because the time of cutting shapes grows with them and not with the corners alone. Stops counting above `most`. */
export function crossingsIn(rings: Ring[], most = Infinity): number {
  const sides = rings.flatMap(segments).map((s) => ({ s, box: bounds(s) })).sort((a, b) => a.box.minX - b.box.minX);
  let found = 0;
  for (let i = 0; i < sides.length; i++) {
    const one = sides[i]!;
    for (let j = i + 1; j < sides.length && sides[j]!.box.minX <= one.box.maxX; j++) {
      const other = sides[j]!;
      if (gap(one.box, other.box) > 0 || !touch(one.s, other.s) || joined(one.s, other.s)) continue;
      if (++found > most) return found;
    }
  }
  return found;
}

export const crossingsOf = (elements: LayoutElement[], most?: number) => crossingsIn(elements.map(shapeOf), most);
export const layoutSize = (elements: LayoutElement[]) => ({ elements: elements.length, corners: cornersOf(elements), crossings: crossingsOf(elements), plants: plantsIn(elements) });

/** The ring without the points that lie closer than `most` metres to the line between the ones that stay. */
function withoutSmall(points: Point[], at: Point[], most: number): Point[] {
  const keep = new Set([0, Math.floor(points.length / 2), points.length - 1]);
  const look = (from: number, to: number) => {
    let [far, where] = [most, -1];
    for (let i = from + 1; i < to; i++) {
      const away = pointToSegment(at[i]!, [at[from]!, at[to]!]);
      if (away > far) [far, where] = [away, i];
    }
    if (where < 0) return;
    keep.add(where);
    look(from, where);
    look(where, to);
  };
  const middle = Math.floor(points.length / 2);
  look(0, middle);
  look(middle, points.length - 1);
  return points.filter((_, i) => keep.has(i));
}

/** Leaves out points of outlines that nobody can see at this accuracy, in metres. */
export const lighter = (elements: LayoutElement[], most: number): LayoutElement[] =>
  elements.map((e) => (e.outline ? { ...e, outline: withoutSmall(e.outline, e.outline.map(([u, v]) => [u * e.width, v * e.depth]), most) } : e));
