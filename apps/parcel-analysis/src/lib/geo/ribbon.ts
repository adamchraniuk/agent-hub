import { area, dist, type Point, type Polygon, type Ring, union } from "./polygon";

/** The middle of a path, in metres. */
export interface Line {
  points: Point[];
  width: number;
  round?: boolean;
}

/** A bend of a path that people walk starts at most this far from its corner. */
const LONGEST_BEND = 4;
/** Above this many widths a sharp corner is cut, so it does not reach far over the lawn. */
const SHARPEST = 1.5;
const MOST_STEPS = 8;
/** Corners that both sides of all bends may have together. */
const BEND_CORNERS = 340;
/** Metres. */
const GRID = 1e-4;
/** Radians. The library that joins the pieces returns torn shapes for some of them, and the same pieces turned a little come out whole. */
const TURNS = [0, 0.37, 0.81, 1.23, 1.94];
/** Square metres. A smaller gap between the pieces comes from rounding. */
const CRACK = 0.01;

const toward = (a: Point, b: Point, metres: number): Point => {
  const t = metres / (dist(a, b) || 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};

/** The line as it is walked, with its round bends. */
export function walked({ points, round }: Pick<Line, "points" | "round">): Point[] {
  if (!round || points.length < 3) return points;
  const steps = Math.max(2, Math.min(MOST_STEPS, Math.floor(BEND_CORNERS / (2 * (points.length - 2))) - 1));
  return [
    points[0]!,
    ...points.slice(1, -1).flatMap((b, i) => {
      const [a, c] = [points[i]!, points[i + 2]!];
      const r = Math.min(dist(a, b) / 2, dist(b, c) / 2, LONGEST_BEND);
      const [p, q] = [toward(b, a, r), toward(b, c, r)];
      return Array.from({ length: steps + 1 }, (_, j): Point => {
        const t = j / steps;
        return [(1 - t) ** 2 * p[0] + 2 * t * (1 - t) * b[0] + t ** 2 * q[0], (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * b[1] + t ** 2 * q[1]];
      });
    }),
    points.at(-1)!,
  ];
}

export const lengthOf = (line: Pick<Line, "points" | "round">) => walked(line).reduce((sum, p, i, all) => sum + (i ? dist(all[i - 1]!, p) : 0), 0);

/** The ground that a path covers. Null when it goes around a piece of land, because one ring cannot have a hole. */
export function ribbon(line: Line): Ring | null {
  const points = walked(line).filter((p, i, all) => !i || dist(p, all[i - 1]!) > 1e-6);
  if (points.length < 2) return null;
  const half = line.width / 2;
  const sides = points.slice(1).map((b, i) => {
    const a = points[i]!;
    const length = dist(a, b);
    const [x, y] = [(-(b[1] - a[1]) / length) * half, ((b[0] - a[0]) / length) * half];
    return { x, y, length, ring: [[a[0] + x, a[1] + y], [a[0] - x, a[1] - y], [b[0] - x, b[1] - y], [b[0] + x, b[1] + y]] as Ring };
  });
  const corners = sides.slice(1).flatMap((next, i): Polygon[] => {
    const [before, p] = [sides[i]!, points[i + 1]!];
    const turn = before.x * next.y - before.y * next.x;
    if (Math.abs(turn) < 1e-9) return [];
    const out = turn > 0 ? -1 : 1;
    const [from, to]: Point[] = [[before.x * out, before.y * out], [next.x * out, next.y * out]];
    const middle: Point = [from![0] + to![0], from![1] + to![1]];
    const length = Math.hypot(...middle);
    const reach = length > 1e-9 ? (2 * half * half) / length : Infinity;
    const at = ([x, y]: Point): Point => [p[0] + x, p[1] + y];
    // The tip lies inside both sides. With the tip in the middle of the path, rounding leaves cracks along the edges that should meet there.
    const inside = 0.5 * Math.min(half, Math.min(before.length, next.length) / Math.sqrt(Math.max(1e-6, 1 - (length / (2 * half)) ** 2)));
    const tip = length > 1e-9 ? at([(-middle[0] / length) * inside, (-middle[1] / length) * inside]) : p;
    return [[[tip, at(from!), ...(reach <= 2 * half * SHARPEST ? [at([(middle[0] / length) * reach, (middle[1] / length) * reach])] : []), at(to!)]]];
  });
  const pieces = [...sides.map((s): Polygon => [s.ring]), ...corners];
  for (const turn of TURNS) {
    const shapes = joined(pieces, turn);
    const [outer, ...holes] = shapes[0] ?? [];
    if (outer && shapes.length === 1 && !holes.some((hole) => area([hole]) > CRACK)) return outer;
  }
  return null;
}

/** In whole steps of the grid, so pieces that share a corner have exactly the same numbers there. */
function joined(pieces: Polygon[], turn: number): Polygon[] {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const each = (polygons: Polygon[], to: (p: Point) => Point) => polygons.map((p) => p.map((ring) => ring.map(to)));
  const turned = each(pieces, ([x, y]) => [Math.round((x * cos - y * sin) / GRID), Math.round((x * sin + y * cos) / GRID)]);
  try {
    return each(union(turned), ([x, y]) => [(x * cos + y * sin) * GRID, (y * cos - x * sin) * GRID]).filter((p) => area(p) > CRACK);
  } catch {
    return [];
  }
}
