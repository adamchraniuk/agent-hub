import { say } from "language";
import { area, type Point, type Ring, type Segment, dist, pointInPolygon, segments } from "../geo/polygon";
import { lengthOf } from "../geo/ribbon";
import { decimal } from "../names";
import { lineOf, shapeOf } from "../rules/check";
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
  const line = lineOf(e);
  if (line) return line.round && line.points.length > 2 ? null : line.points.slice(1).map((b, i): Segment => [line.points[i]!, b]).filter(([a, b]) => dist(a, b) >= SHORTEST);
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
  return Number.isFinite(best[0]) ? best : [0, 0];
}

/** A roof without a given height is drawn at the usual one, and the text says so. */
export function heightText(e: LayoutElement): string | null {
  if (e.kind === "bed" || e.kind === "hedge") {
    const plants = e.plants?.length ? Math.max(...e.plants.map((p) => p.height)) : null;
    return plants === null ? null : say(`rośliny do ${n(plants, 1)} m`, `plants up to ${n(plants, 1)} m`);
  }
  const roof = e.kind === "carport" || e.kind === "gazebo" || e.kind === "shed";
  if (roof && e.height === undefined) return say(`wys. ${n(roofHeight(e), 1)} m (przyjęta)`, `height ${n(roofHeight(e), 1)} m (assumed)`);
  const height = e.height ?? e.plants?.[0]?.height;
  return height === undefined ? null : say(`wys. ${n(height, 1)} m`, `height ${n(height, 1)} m`);
}

/** Everything needed to mark an element out on the ground. */
export function dimensionText(e: LayoutElement): string {
  const parts = [sizeText(e)];
  const line = lineOf(e);
  if (line) parts.push(say(`szerokość ${n(line.width)} m`, `${n(line.width)} m wide`), say(`długość ${n(lengthOf(line))} m`, `${n(lengthOf(line))} m long`));
  else if (e.outline) {
    const [length, width] = extent(shapeOf(e));
    const sides = sidesOf(e);
    const rectangular = sides?.length === 4 && area([shapeOf(e)]) > length * width * 0.97;
    if (rectangular) parts.unshift(`${n(length)} × ${n(width)} m`);
    else parts.push(say(`w obrysie ${n(length)} × ${n(width)} m`, `within ${n(length)} × ${n(width)} m`));
    if (sides && !rectangular) parts.push(say(`boki ${sides.map(([a, b]) => n(dist(a, b))).join(" / ")} m`, `sides ${sides.map(([a, b]) => n(dist(a, b))).join(" / ")} m`));
  }
  const height = heightText(e);
  if (height !== null) parts.push(height);
  return parts.join(", ");
}

/** Real sizes of things as sold or built, in metres. */
const REAL: Partial<Record<string, { least: [short: number, long: number]; most: [short: number, long: number]; height?: [number, number] }>> = {
  dining: { least: [0.6, 1], most: [5, 7] }, lounge: { least: [0.7, 0.7], most: [5, 7] }, lounger: { least: [0.5, 1.6], most: [2.5, 4] }, bench: { least: [0.3, 0.9], most: [1.5, 4] },
  hammock: { least: [0.7, 1], most: [2.5, 5] }, grill: { least: [0.35, 0.4], most: [2, 4] }, firepit: { least: [0.4, 0.4], most: [5, 5] }, trampoline: { least: [1, 1], most: [5, 6] },
  sandbox: { least: [0.8, 0.8], most: [4, 5] }, swing: { least: [0.8, 1.2], most: [5, 7] }, planter: { least: [0.2, 0.2], most: [2, 5] }, compost: { least: [0.5, 0.5], most: [2, 4] },
  "rain-barrel": { least: [0.35, 0.35], most: [1.5, 2] }, other: { least: [0.1, 0.1], most: [10, 15] },
  carport: { least: [2.5, 5], most: [8, 14], height: [2, 5] }, parking: { least: [2.3, 5], most: [12, 30] }, gazebo: { least: [1.8, 1.8], most: [8, 10], height: [2, 5] },
  shed: { least: [0.6, 0.8], most: [6, 8], height: [1, 5] }, terrace: { least: [0.8, 0.8], most: [30, 60] }, path: { least: [0.4, 0.4], most: [200, 200] },
};

export function unrealSize(e: LayoutElement): string | null {
  const real = REAL[e.kind === "furniture" ? e.item ?? "other" : e.kind];
  if (!real || e.existing) return null;
  const line = lineOf(e);
  const [long, short] = line ? [Math.max(lengthOf(line), line.width), Math.min(lengthOf(line), line.width)] : e.outline ? extent(shapeOf(e)) : [Math.max(e.width, e.depth), Math.min(e.width, e.depth)];
  const size = ([s, l]: [number, number]) => `${n(l)} × ${n(s)} m`;
  const slack = 0.01;
  if (short < real.least[0] - slack || long < real.least[1] - slack) return say(`${e.label}: ${size([short, long])}, a najmniejszy prawdziwy rozmiar to ${size(real.least)}`, `${e.label}: ${size([short, long])}, but the smallest real size is ${size(real.least)}`);
  if (short > real.most[0] + slack || long > real.most[1] + slack) return say(`${e.label}: ${size([short, long])}, a największy prawdziwy rozmiar to ${size(real.most)}`, `${e.label}: ${size([short, long])}, but the largest real size is ${size(real.most)}`);
  if (real.height && e.height !== undefined && (e.height < real.height[0] || e.height > real.height[1]))
    return say(`${e.label}: wysokość ${n(e.height)} m, a powinna mieć od ${n(real.height[0], 1)} do ${n(real.height[1], 1)} m`, `${e.label}: height ${n(e.height)} m, but it should be from ${n(real.height[0], 1)} to ${n(real.height[1], 1)} m`);
  return null;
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
