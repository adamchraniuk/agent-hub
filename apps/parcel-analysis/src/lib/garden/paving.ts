import { say } from "language";
import { PAVING } from "../edits";
import { area, dist, type Point, pointToSegment, segmentDistance, segments, type Segment } from "../geo/polygon";
import { type Line, ribbon } from "../geo/ribbon";
import { lineOf, shapeOf } from "../rules/check";
import { frame } from "../rules/garden";
import { LARGEST, MOST_CORNERS, MOST_LINE_POINTS } from "../rules/size";
import type { LayoutElement } from "../types";
import { SURFACE_NAMES } from "./handmade";
import type { Placed } from "./pieces/placing";
import { newId } from "./planting";

export type PavingKind = "drive" | "terrace" | "path";
/** Metres, as the person can choose them. */
export const PATH_WIDTH = { least: 0.6, most: 4 };
const LEAST_AREA = 0.5;
const TOUCH = 0.01;

/** The corners of a surface, or the points that a path goes through when it has a width. */
export interface Drawn {
  points: Point[];
  line: Omit<Line, "points"> | null;
}

/** A round terrace has no corners to pull, only a size. */
export const canReshape = (e: LayoutElement) => PAVING.includes(e.kind) && !e.piece && !(e.round && !e.outline);

export function drawnOf(e: LayoutElement): Drawn {
  const line = lineOf(e);
  return line ? { points: line.points, line: { width: line.width, round: line.round } } : { points: shapeOf(e), line: null };
}

export const sidesOfDrawn = ({ points, line }: Drawn): Segment[] => (line ? segments(points).slice(0, -1) : segments(points));
export const leastPoints = (line: unknown) => (line ? 2 : 3);

/** Sides that cross, touch or turn back on themselves. */
export function tangled(points: Point[], open = false): boolean {
  const sides = open ? segments(points).slice(0, -1) : segments(points);
  return sides.some((s, i) => sides.some((t, j) => {
    if (j <= i) return false;
    if (j === i + 1) return pointToSegment(t[1], s) < TOUCH || pointToSegment(s[0], t) < TOUCH;
    if (!open && i === 0 && j === sides.length - 1) return pointToSegment(t[0], s) < TOUCH || pointToSegment(s[1], t) < TOUCH;
    return segmentDistance(s, t) < TOUCH;
  }));
}

type Body = Pick<LayoutElement, "x" | "y" | "width" | "depth" | "rotation" | "outline" | "line">;

/** The element that these points make, or what is wrong with them. */
export function bodyOf({ points, line }: Drawn): { body: Body } | { problem: string } {
  if (points.length < leastPoints(line)) return { problem: line ? say("Ścieżka potrzebuje co najmniej 2 punktów.", "A path needs at least 2 points.") : say("Powierzchnia potrzebuje co najmniej 3 narożników.", "A surface needs at least 3 corners.") };
  if (points.length > (line ? MOST_LINE_POINTS : MOST_CORNERS)) return { problem: say(`Najwięcej punktów w jednym kształcie: ${line ? MOST_LINE_POINTS : MOST_CORNERS}.`, `One shape takes at most ${line ? MOST_LINE_POINTS : MOST_CORNERS} points.`) };
  if (!line) {
    if (tangled(points)) return { problem: say("Boki nie mogą się przecinać.", "The sides must not cross.") };
    if (area([points]) < LEAST_AREA) return { problem: say("Ten kształt jest za mały.", "This shape is too small.") };
    return { body: frame(points) };
  }
  const ring = ribbon({ points, ...line });
  if (!ring) return { problem: say("Ścieżka nie może otoczyć trawnika. Narysuj ją jako dwie ścieżki.", "A path must not go around a piece of lawn. Draw it as two paths.") };
  if (ring.length > MOST_CORNERS) return { problem: say("Ta ścieżka ma za dużo zakrętów. Usuń któryś punkt.", "This path has too many bends. Remove a point.") };
  const body = frame(ring);
  return { body: { ...body, line: { points: points.map(([x, y]) => [(x - body.x) / body.width, (y - body.y) / body.depth]), width: line.width, ...(line.round && { round: true }) } } };
}

/** The same element with other corners, or with another width or kind of bends. */
export function reshaped(e: LayoutElement, drawn: Drawn): { element: LayoutElement } | { problem: string } {
  const made = bodyOf(drawn);
  if ("problem" in made) return made;
  const { line: _, round: __, outline: ___, ...rest } = e;
  return { element: { ...rest, ...made.body } };
}

/** The element with other values. A path keeps its width when its box grows, so its outline is made again from the longer line, and the box follows it. */
export function resized(e: LayoutElement, change: Partial<LayoutElement>): LayoutElement {
  const next = { ...e, ...change };
  if (!e.line || (next.width === e.width && next.depth === e.depth)) return next;
  const { points, ...line } = e.line;
  const made = bodyOf({ points: points.map(([u, v]) => [u * next.width, v * next.depth]), line });
  if ("problem" in made) return { ...next, width: e.width, depth: e.depth };
  const t = (next.rotation * Math.PI) / 180;
  const { x, y, ...body } = made.body;
  return { ...next, ...body, x: next.x + x * Math.cos(t) - y * Math.sin(t), y: next.y + x * Math.sin(t) + y * Math.cos(t), rotation: next.rotation };
}

export function pave(elements: LayoutElement[], kind: PavingKind, drawn: Drawn, base: LayoutElement[] = []): Placed {
  if (elements.length >= LARGEST.elements) return { problem: say(`Ogród ma już ${LARGEST.elements} elementów. Usuń któryś, żeby dodać nowy.`, `The garden already has ${LARGEST.elements} elements. Remove one to add another.`) };
  const made = bodyOf(drawn);
  if ("problem" in made) return made;
  const name = say(SURFACE_NAMES[kind].pl, SURFACE_NAMES[kind].en);
  const taken = new Set(elements.map((e) => e.label));
  let [label, n] = [name as string, 1];
  while (taken.has(label)) label = `${name} ${++n}`;
  const id = newId([...elements, ...base], kind);
  return { id, elements: [...elements, { id, kind, label, ...made.body }] };
}

/** Where a new corner goes on a side. */
export const split = (points: Point[], side: number, at: Point) => points.toSpliced(side + 1, 0, at);
export const middleOf = ([a, b]: Segment): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const lengthOfSide = ([a, b]: Segment) => dist(a, b);
