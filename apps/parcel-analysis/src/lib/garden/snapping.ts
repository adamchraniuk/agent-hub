import { say } from "language";
import { closestOnSegment, dist, type Point, pointInPolygon, type Ring, type Segment, segments, signedArea } from "../geo/polygon";
import { lineOf, shapeOf } from "../rules/check";
import type { LayoutElement, ParcelCard } from "../types";
import { nearestLine } from "./handmade";
import { canReshape } from "./paving";

/** A line that a point may lie on. `along` is a unit vector. */
interface Guide {
  from: Point;
  along: Point;
  away: number;
  name: string;
  /** Guides of the drawn shape are shown, because nothing on the plan shows them. */
  own: boolean;
}

export interface Snapped {
  at: Point;
  /** What the point was pulled to. Empty when it stands free. */
  why: string;
  guides: Segment[];
}

interface Options {
  /** Metres within which a point is pulled. Null turns it off. */
  within: number | null;
  /** The width of a path, which lies along a wall with its edge. */
  width?: number;
  /** Corners next to the point, each with the one before it. */
  near?: { at: Point; from?: Point }[];
  /** The element that is being corrected. */
  id?: string;
}

const FREE_STEP = 0.05;
const SHORTEST_WALL = 0.5;
/** A soft line has too many corners to pull to. */
const MOST_CORNERS = 24;
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const add = (a: Point, b: Point, t = 1): Point => [a[0] + b[0] * t, a[1] + b[1] * t];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
const unit = (a: Point): Point => { const length = Math.hypot(...a) || 1; return [a[0] / length, a[1] / length]; };
const rounded = ([x, y]: Point, step: number): Point => [Math.round(x / step) * step, Math.round(y / step) * step];

const sidesOfPlot = (card: ParcelCard) => card.polygon.flatMap(segments);
const onPlot = (card: ParcelCard, p: Point) => pointInPolygon(p, card.polygon) || sidesOfPlot(card).some((s) => dist(p, closestOnSegment(p, s)) < 0.011);
/** The same point, or the closest one on the boundary when it lies outside. */
export function keptOnPlot(card: ParcelCard, p: Point): Point {
  if (onPlot(card, p)) return p;
  return sidesOfPlot(card).map((s) => closestOnSegment(p, s)).toSorted((a, b) => dist(a, p) - dist(b, p))[0]!;
}
export const allOnPlot = (card: ParcelCard, points: Point[]) => points.every((p) => onPlot(card, p));

/** Pulls a point to corners first, then to walls, boundaries, right angles and the direction of the house. */
export function snapTo(card: ParcelCard, elements: LayoutElement[], p: Point, { within, width = 0, near = [], id }: Options): Snapped {
  if (within === null) return { at: rounded(keptOnPlot(card, p), 0.01), why: "", guides: [] };
  const others = elements.filter((e) => e.id !== id && canReshape(e));
  const houses = card.buildings.filter((b) => b.onParcel).map((b) => b.polygon[0]!);
  const shapes = others.filter((e) => !e.line).map((e) => ({ ring: shapeOf(e), label: e.label })).filter(({ ring }) => ring.length <= MOST_CORNERS);

  const corners: { at: Point; name: string }[] = [
    ...houses.flatMap((ring) => ring.map((at) => ({ at, name: say("narożnik domu", "corner of the house") }))),
    ...card.polygon.flatMap((ring) => ring.map((at) => ({ at, name: say("narożnik działki", "corner of the plot") }))),
    ...shapes.flatMap(({ ring, label }) => ring.map((at) => ({ at, name: say(`narożnik: ${label}`, `corner: ${label}`) }))),
    ...others.flatMap((e) => (lineOf(e)?.points ?? []).map((at) => ({ at, name: say(`punkt: ${e.label}`, `point: ${e.label}`) }))),
  ];
  const corner = corners.filter((c) => dist(p, c.at) < within).toSorted((a, b) => dist(p, a.at) - dist(p, b.at))[0];
  if (corner) return { at: corner.at, why: corner.name, guides: [] };

  const guides: Guide[] = [];
  const wall = (ring: Ring, name: string, side: 1 | -1) => {
    for (const [a, b] of segments(ring)) {
      if (dist(a, b) < SHORTEST_WALL) continue;
      const along = unit(sub(b, a));
      const out: Point = [along[1] * Math.sign(signedArea(ring)) * side, -along[0] * Math.sign(signedArea(ring)) * side];
      for (const off of width ? [width / 2, 0] : [0]) {
        const from = add(a, out, off);
        const away = dist(p, closestOnSegment(p, [from, add(b, out, off)]));
        if (away < within) guides.push({ from, along, away, name, own: false });
      }
    }
  };
  for (const ring of houses) wall(ring, say("ściana domu", "wall of the house"), 1);
  for (const ring of card.polygon) wall(ring, say("granica działki", "boundary of the plot"), -1);
  for (const { ring, label } of shapes) wall(ring, say(`krawędź: ${label}`, `edge: ${label}`), 1);
  const lines: Guide[] = guides.toSorted((a, b) => a.away - b.away);

  const mine: Guide[] = near.flatMap(({ at, from }) => {
    if (dist(p, at) <= within) return [];
    const wall = nearestLine(card, at);
    const house = wall && { along: unit(sub(wall.segment[1], wall.segment[0])), name: wall.house ? say("równo z domem", "in line with the house") : say("równo z granicą", "in line with the boundary") };
    const before = from && dist(at, from) > 0 && unit(sub(at, from));
    const ways: { along: Point; name: string }[] = [
      ...(before ? [{ along: [-before[1], before[0]] as Point, name: say("kąt prosty", "right angle") }, { along: before, name: say("prosto dalej", "straight on") }] : []),
      ...(house ? [{ along: house.along, name: house.name }, { along: [-house.along[1], house.along[0]] as Point, name: house.name }] : []),
    ];
    return ways.map(({ along, name }) => ({ from: at, along, away: Math.abs(cross(along, sub(p, at))), name, own: true }));
  }).filter((g) => g.away < within);
  lines.push(...mine.toSorted((a, b) => a.away - b.away));

  let best: { at: Point; away: number; of: Guide[] } | null = null;
  lines.forEach((g, i) => {
    for (const h of lines.slice(i + 1)) {
      const turn = cross(g.along, h.along);
      if (Math.abs(turn) < 0.05) continue;
      const at = add(g.from, g.along, cross(sub(h.from, g.from), h.along) / turn);
      const away = dist(at, p);
      if (away < within * 1.5 && onPlot(card, at) && (!best || away < best.away - 1e-3)) best = { at, away, of: [g, h] };
    }
  });
  const pair = best as { at: Point; of: Guide[] } | null;
  const used = pair?.of ?? lines.slice(0, 1);
  const first = used[0];
  if (!first) return { at: keptOnPlot(card, rounded(p, FREE_STEP)), why: "", guides: [] };
  const at = keptOnPlot(card, pair?.at ?? add(first.from, first.along, dot(sub(p, first.from), first.along)));
  return { at, why: [...new Set(used.map((g) => g.name))].join(", "), guides: used.filter((g) => g.own).map((g): Segment => [g.from, at]) };
}
