import { type Both, say } from "language";
import { dist, overlapArea, type Point, pointInPolygon, pointToSegment, type Ring, type Segment, segments } from "../geo/polygon";
import { OWN_GARDEN } from "../names";
import type { Variant } from "../project";
import { shapeOf } from "../rules/check";
import { LARGEST } from "../rules/size";
import type { LayoutElement, ParcelCard } from "../types";
import { sameLayer } from "./order";
import { type Placed, refusedAt } from "./pieces/placing";
import { newId } from "./planting";

/** What a person draws by its corners, because it has no size of its own. */
export const SURFACE_NAMES = {
  terrace: { pl: "Taras", en: "Terrace" }, path: { pl: "Ścieżka", en: "Path" }, drive: { pl: "Podjazd", en: "Drive" },
  bed: { pl: "Rabata", en: "Bed" }, hedge: { pl: "Żywopłot", en: "Hedge" }, water: { pl: "Oczko wodne", en: "Pond" },
} satisfies Partial<Record<LayoutElement["kind"], Both>>;
export type Surface = keyof typeof SURFACE_NAMES;
export const SURFACES = Object.keys(SURFACE_NAMES) as Surface[];

/** Metres. A shorter side is a slip of the hand. */
export const SHORTEST_SIDE = 0.3;
const LEAST_WALL = 1;
const BESIDE = 0.3;
const cm = (v: number) => Math.round(v * 100) / 100;
const step = (v: number) => Math.round(v * 10) / 10;

const meeting = (a: Ring, b: Ring) => overlapArea([[a]], [[b]]);

export type Box = Pick<LayoutElement, "x" | "y" | "width" | "depth" | "rotation">;

/** The closest wall of a house or boundary. */
export function nearestLine(card: ParcelCard, at: Point): { segment: Segment; house: boolean } | null {
  const lines = [
    ...card.buildings.filter((b) => b.onParcel).flatMap((b) => segments(b.polygon[0]!).map((segment) => ({ segment, house: true }))),
    ...card.edges.map(({ segment }) => ({ segment, house: false })),
  ].filter(({ segment: [a, b] }) => dist(a, b) >= LEAST_WALL);
  return lines.toSorted((p, q) => pointToSegment(at, p.segment) - pointToSegment(at, q.segment))[0] ?? null;
}

/** Degrees between -45 and 45 that make a new surface parallel to the closest wall or boundary. */
export function directionAt(card: ParcelCard, at: Point): number {
  const nearest = nearestLine(card, at);
  if (!nearest) return 0;
  const [a, b] = nearest.segment;
  const angle = ((((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) % 90) + 90) % 90;
  return cm(angle > 45 ? angle - 90 : angle);
}

/** The rectangle with these opposite corners. The first one stays exactly, and the sides are rounded to 10 cm. */
export function between(from: Point, to: Point, rotation: number): Box {
  const t = (rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(t), Math.sin(t)];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const [along, across] = [step(dx * cos + dy * sin), step(dy * cos - dx * sin)];
  return { x: cm(from[0] + (along * cos - across * sin) / 2), y: cm(from[1] + (along * sin + across * cos) / 2), width: Math.abs(along), depth: Math.abs(across), rotation };
}
export const largeEnough = (box: Box) => Math.min(box.width, box.depth) >= SHORTEST_SIDE;

export type Corner = readonly [-1 | 1, -1 | 1];
export const CORNERS: Corner[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
export function cornerOf(e: Box, [u, v]: Corner): Point {
  const t = (e.rotation * Math.PI) / 180;
  const [a, b] = [(u * e.width) / 2, (v * e.depth) / 2];
  return [e.x + a * Math.cos(t) - b * Math.sin(t), e.y + a * Math.sin(t) + b * Math.cos(t)];
}
/** Things that are bought or grow have a size of their own, which the panel changes. A path drawn as a line has a width instead. */
export const hasCorners = (e: LayoutElement) => !e.piece && !e.line && !["tree", "furniture", "shed", "gazebo", "carport"].includes(e.kind);

export function drawSurface(card: ParcelCard, elements: LayoutElement[], kind: Surface, from: Point, to: Point, base: LayoutElement[] = []): Placed {
  const box = between(from, to, directionAt(card, from));
  if (!largeEnough(box)) return { problem: say("Za mały kształt. Przeciągnij od rogu do rogu.", "The shape is too small. Drag from corner to corner.") };
  const problem = refusedAt(card, elements, [box.x, box.y]);
  if (problem) return { problem };
  const id = newId([...elements, ...base], kind);
  return { id, elements: [...elements, { id, kind, label: say(SURFACE_NAMES[kind].pl, SURFACE_NAMES[kind].en), ...box }] };
}

/** A copy at the given place, or beside the first one where there is room. */
export function copyTo(card: ParcelCard, elements: LayoutElement[], source: LayoutElement, at?: Point, base: LayoutElement[] = []): Placed {
  const { existing, ...rest } = source;
  // A tree that grows there may have no species, and only an existing one is allowed to have none.
  const e: LayoutElement = existing && rest.kind === "tree" && !rest.plants?.length ? source : rest;
  const moved = (x: number, y: number): LayoutElement => ({ ...e, id: newId([...elements, ...base], e.id.replace(/-\d+$/, "").slice(0, 50) || e.kind), x: cm(x), y: cm(y) });
  const t = (e.rotation * Math.PI) / 180;
  const beside = ([[1, 0], [-1, 0], [0, -1], [0, 1]] as const).map(([u, v]) => {
    const [a, b] = [u * (e.width + BESIDE), v * (e.depth + BESIDE)];
    return moved(e.x + a * Math.cos(t) - b * Math.sin(t), e.y + a * Math.sin(t) + b * Math.cos(t));
  });
  const free = (c: LayoutElement) => shapeOf(c).every((p) => pointInPolygon(p, card.polygon)) && !card.buildings.some((b) => b.onParcel && overlapArea([[shapeOf(c)]], [b.polygon]) > 0.01) && !elements.some((o) => sameLayer(o, c) && meeting(shapeOf(o), shapeOf(c)) > 0.01);
  const copy = at ? moved(...at) : beside.find(free) ?? Array.from({ length: LARGEST.elements }, (_, i) => moved(e.x + 0.5 * (i + 1), e.y - 0.5 * (i + 1))).find((c) => !elements.some((o) => o.x === c.x && o.y === c.y))!;
  const problem = refusedAt(card, elements, [copy.x, copy.y]);
  return problem ? { problem } : { id: copy.id, elements: [...elements, copy] };
}

/** Elements of one layer that cover each other, the only ones whose order can be seen. */
export function coveredBy(elements: LayoutElement[], id: string): { above: boolean; below: boolean } {
  const at = elements.findIndex((e) => e.id === id);
  const e = elements[at];
  const meets = (o: LayoutElement) => sameLayer(o, e!) && meeting(shapeOf(o), shapeOf(e!)) > 0.01;
  return e ? { above: elements.slice(at + 1).some(meets), below: elements.slice(0, at).some(meets) } : { above: false, below: false };
}
export function restacked(elements: LayoutElement[], id: string, to: "front" | "back"): LayoutElement[] {
  const e = elements.find((x) => x.id === id);
  const rest = elements.filter((x) => x.id !== id);
  return e ? (to === "front" ? [...rest, e] : [e, ...rest]) : elements;
}

/** Everything in it is a change by hand, so the agent keeps it when it is asked for help later. */
export const emptyGarden = (): Variant => ({ corrections: 0, edited: false, base: [], layout: { name: OWN_GARDEN.pl, priority: "Ogród układany ręcznie przez użytkownika.", rationale: "", elements: [] } });
