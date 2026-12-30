import { say } from "language";
import { area, type Point, type Ring, type Segment, dist, pointInPolygon, segments } from "../geo/polygon";
import { decimal } from "../names";
import { shapeOf } from "../rules/check";
import type { LayoutElement, ParcelCard } from "../types";
import { sizeText } from "./labels";
import { roofHeight } from "./sun";

const n = (v: number, digits = 2) => decimal(v.toFixed(digits));
const SHORTEST = 0.1;
const MOST_SIDES = 12;

const turn = (a: Point, b: Point, c: Point) => {
  const d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs((Math.atan2(Math.sin(d), Math.cos(d)) * 180) / Math.PI);
};

function corners(ring: Ring): Ring {
  const apart = ring.filter((p, i) => dist(p, ring[(i + ring.length - 1) % ring.length]!) > 0.02);
  return apart.filter((p, i) => turn(apart[(i + apart.length - 1) % apart.length]!, p, apart[(i + 1) % apart.length]!) > 3);
}

/** Sides that a person can measure with a tape. A rectangle gives its width and depth. Null for a circle and for a soft line, which has no sides. */
export function sidesOf(e: LayoutElement): Segment[] | null {
  if (e.kind === "tree" || (e.round && !e.outline)) return null;
  if (!e.outline) return segments(shapeOf(e)).slice(0, 2);
  const ring = corners(shapeOf(e));
  const soft = ring.filter((p, i) => turn(ring[(i + ring.length - 1) % ring.length]!, p, ring[(i + 1) % ring.length]!) < 35).length;
  if (ring.length < 3 || ring.length > MOST_SIDES || soft > ring.length / 2) return null;
  return segments(ring).filter(([a, b]) => dist(a, b) >= SHORTEST);
}

/** Where to write the length of a side: inside the shape, along the side, never upside down. The angle is counter-clockwise. */
export function besideSide([a, b]: Segment, ring: Ring, away: number): { at: Point; angle: number } {
  const length = dist(a, b) || 1;
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const normal: Point = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  const inside = pointInPolygon([middle[0] + normal[0] * 0.03, middle[1] + normal[1] * 0.03], [ring]) ? 1 : -1;
  const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return { at: [middle[0] + normal[0] * inside * away, middle[1] + normal[1] * inside * away], angle: angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle };
}

/** Length and width of the smallest rectangle around a shape, in any direction. */
export function extent(ring: Ring): [number, number] {
  let best: [number, number] = [Infinity, Infinity];
  for (const [a, b] of segments(ring)) {
    const length = dist(a, b);
    if (length < 1e-6) continue;
    const [u, v] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const along = ring.map(([x, y]) => x * u + y * v);
    const across = ring.map(([x, y]) => y * u - x * v);
    const size = [Math.max(...along) - Math.min(...along), Math.max(...across) - Math.min(...across)].toSorted((p, q) => q - p) as [number, number];
    if (size[0] * size[1] < best[0] * best[1]) best = size;
  }
  return best;
}

export function heightOf(e: LayoutElement): number | null {
  if (e.kind === "carport" || e.kind === "gazebo" || e.kind === "shed") return roofHeight(e);
  return e.height ?? (e.plants?.length ? Math.max(...e.plants.map((p) => p.height)) : null);
}

/** Everything needed to mark an element out on the ground. */
export function dimensionText(e: LayoutElement): string {
  const parts = [sizeText(e)];
  if (e.outline) {
    const [length, width] = extent(shapeOf(e));
    const sides = sidesOf(e);
    const rectangular = sides?.length === 4 && area([shapeOf(e)]) > length * width * 0.97;
    if (rectangular) parts.unshift(`${n(length)} × ${n(width)} m`);
    else parts.push(say(`w obrysie ${n(length)} × ${n(width)} m`, `within ${n(length)} × ${n(width)} m`));
    if (sides && !rectangular) parts.push(say(`boki ${sides.map(([a, b]) => n(dist(a, b))).join(" / ")} m`, `sides ${sides.map(([a, b]) => n(dist(a, b))).join(" / ")} m`));
  }
  const height = heightOf(e);
  if (height !== null) parts.push(say(`wys. ${n(height, 1)} m`, `height ${n(height, 1)} m`));
  return parts.join(", ");
}

/** Real sizes of things as sold or built, in metres: the least short side, the least long side, the greatest long side. */
const REAL: Partial<Record<string, [number, number, number]>> = {
  dining: [1.2, 1.2, 7], lounge: [1.2, 1.5, 7], lounger: [0.5, 1.6, 4], bench: [0.3, 0.9, 4], hammock: [0.7, 2, 5], grill: [0.35, 0.4, 4], firepit: [0.4, 0.4, 6],
  trampoline: [1, 1, 6], sandbox: [0.8, 0.8, 5], swing: [0.8, 1.2, 7], planter: [0.2, 0.2, 5], compost: [0.5, 0.5, 4], "rain-barrel": [0.35, 0.35, 2],
  carport: [2.5, 5, 14], parking: [2.3, 5, 30], gazebo: [1.8, 1.8, 10], shed: [0.8, 1, 8], path: [0.4, 0.4, 200],
};

export function unrealSize(e: LayoutElement): string | null {
  const limits = REAL[e.kind === "furniture" ? e.item ?? "other" : e.kind];
  if (!limits || e.existing) return null;
  const [long, short] = e.outline ? extent(shapeOf(e)) : [Math.max(e.width, e.depth), Math.min(e.width, e.depth)];
  const [leastShort, leastLong, greatest] = limits;
  const slack = 0.01;
  if (short >= leastShort - slack && long >= leastLong - slack && long <= greatest + slack) return null;
  return say(`${e.label}: ${n(long)} × ${n(short)} m, a powinno być co najmniej ${n(leastLong)} × ${n(leastShort)} m i najwyżej ${n(greatest)} m długości`, `${e.label}: ${n(long)} × ${n(short)} m, but it should be at least ${n(leastLong)} × ${n(leastShort)} m and at most ${n(greatest)} m long`);
}

export interface Side { id: string; segment: Segment; ring: Ring }
export interface SideLabel { id: string; text: string; at: Point; angle: number }

/** Sides of houses on the plot have an empty id. */
export function allSides(card: Pick<ParcelCard, "buildings">, elements: LayoutElement[]): Side[] {
  return [
    ...card.buildings.filter((b) => b.onParcel).flatMap((b) => segments(corners(b.polygon[0]!)).map((segment) => ({ id: "", segment, ring: b.polygon[0]! }))),
    ...elements.flatMap((e) => (sidesOf(e) ?? []).map((segment) => ({ id: e.id, segment, ring: shapeOf(e) }))),
  ];
}

/** Lengths that can be written in letters of this size without covering each other or the numbers of elements. The chosen element goes first, then the longest sides. */
export function placeSides(sides: Side[], size: number, taken: { at: Point; radius: number }[], chosen: string | null = null): SideLabel[] {
  const used = taken.map(({ at, radius }) => ({ at, radius }));
  const labels: SideLabel[] = [];
  for (const { id, segment, ring } of sides.toSorted((p, q) => Number(q.id === chosen) - Number(p.id === chosen) || dist(...q.segment) - dist(...p.segment))) {
    const text = n(dist(...segment));
    const width = text.length * size * 0.62;
    if (id !== chosen && dist(...segment) < width) continue;
    for (const away of [size * 0.7, -size * 0.7]) {
      const { at, angle } = besideSide(segment, ring, away);
      const t = (angle * Math.PI) / 180;
      const count = Math.max(2, Math.ceil(width / size));
      const spots = Array.from({ length: count }, (_, i) => { const u = ((i + 0.5) / count - 0.5) * width; return { at: [at[0] + Math.cos(t) * u, at[1] + Math.sin(t) * u] as Point, radius: size * 0.6 }; });
      if (spots.some((s) => used.some((u) => dist(s.at, u.at) < s.radius + u.radius))) continue;
      used.push(...spots);
      labels.push({ id, text, at, angle });
      break;
    }
  }
  return labels;
}
