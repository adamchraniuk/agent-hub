import { bounds, closestOnSegment, dist, gap, type Point, pointInPolygon, type Ring, segments } from "../geo/polygon";
import type { Edge, LayoutElement, ParcelCard } from "../types";
import { type CheckResult, type RuleResult, shapeOf } from "./check";
import { boundaryLimit, firesTooClose, toBoundary } from "./garden";
import type { SkillRules } from "./skillRules";

const cm = (v: number) => Math.round(v * 100) / 100;
export const movedTo = (elements: LayoutElement[], id: string, [x, y]: Point) => elements.map((e) => (e.id === id ? { ...e, x, y } : e));

/** One broken rule at one element, or at one pair of elements that overlap. */
export interface Broken {
  key: string;
  rule: RuleResult;
  elements: string[];
}

export const brokenIn = (check: CheckResult): Broken[] =>
  check.results.filter((r) => r.status === "fail").flatMap((rule) => {
    const groups = rule.id === "overlap" ? rule.elements.flatMap((id, i) => (i % 2 ? [] : [[id, rule.elements[i + 1]!]])) : rule.elements.length ? rule.elements.map((id) => [id]) : [[]];
    return groups.map((elements) => ({ key: [rule.id, ...elements].join(":"), rule, elements }));
  });

/** What these rules find among some of the elements, they also find among all of them. */
const TOUCHING = new Set(["inside", "existing", "overlap", "gazebo-full", "fire"]);
/** Rules that another place can mend. The size of a thing stays wrong wherever it stands. */
const aboutPlace = (id: string, skill: SkillRules) => TOUCHING.has(id) || id === "access" || /distance$/.test(skill.rules[Number(/^company-(\d+)$/.exec(id)?.[1])]?.type ?? "");

/** What stops the element from standing where it is tried: rules that were not broken before, and those about its own place that still are. */
export function stoppedBy(before: CheckResult, tried: CheckResult, elements: LayoutElement[], id: string, skill: SkillRules): Broken[] {
  const known = new Set(brokenIn(before).map((b) => b.key));
  const moved = elements.find((e) => e.id === id);
  /** The rule names only the fire, which may have been broken before for another reason. */
  const fires = new Set(moved ? firesTooClose(elements, moved).map((f) => f.id) : []);
  return brokenIn(tried).map((b) => (b.rule.id === "fire" && fires.has(b.elements[0]!) ? { ...b, elements: [b.elements[0]!, id] } : b)).filter((b) => !known.has(b.key) || (aboutPlace(b.rule.id, skill) && b.elements.includes(id)));
}

const MOST_POINTS = 40_000;
const FINE_M = 0.05;

/** Distance in metres between the places that are tried. */
export function searchStep(card: ParcelCard): number {
  const b = bounds(card.polygon[0]!);
  return Math.max(0.25, Math.ceil(Math.sqrt(((b.maxX - b.minX) * (b.maxY - b.minY)) / MOST_POINTS) * 20) / 20);
}

interface Search {
  card: ParcelCard;
  skill: SkillRules;
  /** As they stand now. */
  elements: LayoutElement[];
  id: string;
  from: Point;
  checkOf: (elements: LayoutElement[]) => CheckResult;
}

/** The nearest place to `from` where nothing stops the element, without turning it. It pauses after each place, so that the caller can share the time. */
export function* nearestPlace({ card, skill, elements, id, from, checkOf }: Search): Generator<void, Point | null> {
  const moved = elements.find((e) => e.id === id);
  if (!moved) return null;
  const before = checkOf(elements);
  const others = elements.filter((e) => e.id !== id).map((e) => ({ e, box: bounds(shapeOf(e)) }));
  const centred = !moved.outline && !moved.existing;
  const fits = (p: Point) => {
    if (centred && !pointInPolygon(p, card.polygon)) return false;
    const all = movedTo(elements, id, p);
    const box = bounds(shapeOf({ ...moved, x: p[0], y: p[1] }));
    const near = new Set([id, ...others.filter((o) => gap(o.box, box) <= 0).map((o) => o.e.id)]);
    const some = all.filter((e) => near.has(e.id));
    if (stoppedBy(before, checkOf(some), some, id, skill).some((b) => TOUCHING.has(b.rule.id))) return false;
    return !stoppedBy(before, checkOf(all), all, id, skill).length;
  };
  const around = (center: Point, step: number, box: ReturnType<typeof bounds>) => {
    const points: { p: Point; d: number }[] = [];
    for (let i = Math.ceil((box.minX - center[0]) / step); center[0] + i * step <= box.maxX; i++)
      for (let j = Math.ceil((box.minY - center[1]) / step); center[1] + j * step <= box.maxY; j++) {
        const p: Point = [cm(center[0] + i * step), cm(center[1] + j * step)];
        points.push({ p, d: dist(from, p) });
      }
    return points.sort((a, b) => a.d - b.d);
  };

  const step = searchStep(card);
  let found: Point | null = null;
  for (const { p } of around(from, step, bounds(card.polygon[0]!))) {
    yield;
    if (fits(p)) { found = p; break; }
  }
  if (!found) return null;
  const [x, y] = found;
  for (const { p, d } of around(found, FINE_M, { minX: x - step, maxX: x + step, minY: y - step, maxY: y + step })) {
    if (d >= dist(from, found)) break;
    yield;
    if (fits(p)) { found = p; break; }
  }
  const limit = boundaryLimit(moved)?.metres ?? 0;
  /** The rule forgives a centimetre, but a proposal should show the whole limit. */
  const short = (p: Point) => { const d = toBoundary(card, { ...moved, x: p[0], y: p[1] }); return d < limit && d >= limit - 0.01; };
  const start = found;
  let [good, bad] = [0, 1];
  while ((bad - good) * dist(start, from) > 0.005) {
    const t = (good + bad) / 2;
    const p: Point = [cm(start[0] + (from[0] - start[0]) * t), cm(start[1] + (from[1] - start[1]) * t)];
    yield;
    if (fits(p) && !short(p)) [good, found] = [t, p];
    else bad = t;
  }
  return found;
}

/** The shortest way from an element to the boundary with another plot. */
export function wayToBoundary(card: ParcelCard, e: LayoutElement): { edge: Edge; from: Point; to: Point; distance: number } | null {
  let best: { edge: Edge; from: Point; to: Point; distance: number } | null = null;
  const sides = segments(shapeOf(e));
  for (const edge of card.edges) {
    if (edge.road) continue;
    for (const side of sides)
      for (const [from, to] of [...side.map((p) => [p, closestOnSegment(p, edge.segment)]), ...edge.segment.map((p) => [closestOnSegment(p, side), p])] as [Point, Point][]) {
        const distance = dist(from, to);
        if (!best || distance < best.distance - 1e-6) best = { edge, from, to, distance };
      }
  }
  return best;
}

/** How deep inside the line of an edge the nearest and the farthest corner of a shape lie. Negative is outside. */
function depthFrom(edge: Edge, ring: Ring): [number, number] {
  const [a] = edge.segment;
  const depths = ring.map((p) => (a[0] - p[0]) * edge.normal[0] + (a[1] - p[1]) * edge.normal[1]);
  return [Math.min(...depths), Math.max(...depths)];
}
export const distanceFrom = (edge: Edge, e: LayoutElement) => depthFrom(edge, shapeOf(e))[0];
/** The distance at which the element reaches the other end of the plot. */
export function farthestFrom(edge: Edge, card: ParcelCard, e: LayoutElement): number {
  const [near, far] = depthFrom(edge, shapeOf(e));
  return Math.max(0, depthFrom(edge, card.polygon[0]!)[1] - (far - near));
}
export function atDistance(edge: Edge, e: LayoutElement, distance: number): Point {
  const by = distanceFrom(edge, e) - distance;
  return [cm(e.x + edge.normal[0] * by), cm(e.y + edge.normal[1] * by)];
}
