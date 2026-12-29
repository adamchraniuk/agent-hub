import { say } from "language";
import { area, bounds, dist, type Point, pointInPolygon, pointToSegment, segments } from "../geo/polygon";
import { shapeOf } from "../rules/check";
import { decimal } from "../names";
import type { LayoutElement } from "../types";

const n = (v: number, digits: number) => decimal(v.toFixed(digits));

/** Width by depth, or the area when the shape is not a rectangle and the box around it would mislead. */
export function sizeText(e: LayoutElement): string {
  if (e.kind === "tree") return say(`korona ${n(e.width, 1)} m`, `crown ${n(e.width, 1)} m`);
  if (e.outline) return `${n(area([shapeOf(e)]), 1)} m²`;
  if (e.round && Math.abs(e.width - e.depth) < 0.05) return `Ø ${n(e.width, 2)} m`;
  return `${n(e.width, 2)} × ${n(e.depth, 2)} m`;
}

const STEPS = 14;

/** A place for a number inside each element, away from its edges and from the numbers placed before. */
export function labelPoints(elements: LayoutElement[]): Map<string, Point> {
  const placed = new Map<string, Point>();
  const simple = (e: LayoutElement) => !e.outline && !["bed", "terrace", "path", "drive", "parking", "gazebo"].includes(e.kind);
  for (const e of elements.filter(simple)) placed.set(e.id, [e.x, e.y]);
  for (const e of elements.filter((x) => !simple(x))) {
    const ring = shapeOf(e);
    const sides = segments(ring);
    const b = bounds(ring);
    let best: Point = [e.x, e.y];
    let score = -Infinity;
    for (let i = 0; i < STEPS * STEPS; i++) {
      const p: Point = [b.minX + (((i % STEPS) + 0.5) / STEPS) * (b.maxX - b.minX), b.minY + ((Math.floor(i / STEPS) + 0.5) / STEPS) * (b.maxY - b.minY)];
      if (!pointInPolygon(p, [ring])) continue;
      const room = Math.min(...sides.map((s) => pointToSegment(p, s)), 0.5) + Math.min(...[...placed.values()].map((q) => dist(p, q)), 1.5) * 0.5;
      if (room > score) [best, score] = [p, room];
    }
    placed.set(e.id, best);
  }
  return placed;
}
