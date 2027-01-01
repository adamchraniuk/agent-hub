import { say } from "language";
import { area, bounds, type Point, pointInPolygon } from "../geo/polygon";
import { shapeOf } from "../rules/check";
import { LARGEST } from "../rules/size";
import type { LayoutElement, ParcelCard, Plant } from "../types";
import type { Form, Species } from "./catalogue";
import { lowFirst } from "./order";
import { plantsOf } from "./plants";

/** Designers plant in groups of an odd number. */
const GROUP: Record<Form, number> = { tree: 1, shrub: 3, grass: 3, perennial: 7 };
/** The same limit that the agent gets: more plants do not fit at their grown width. */
const FULLEST = 0.7;
const MOST_KINDS = 10;

const taken = (p: Pick<Plant, "count" | "spread">) => 0.75 * p.spread * p.spread * p.count;
const total = (plants: Plant[]) => plants.reduce((sum, p) => sum + p.count, 0);

export type Planted = { elements: LayoutElement[]; id: string; count: number } | { problem: string };

/** Ids of what the agent made count as taken too, because a removed element can come back. */
export const newId = (elements: LayoutElement[], start: string) => {
  for (let i = 1; ; i++) if (!elements.some((e) => e.id === `${start}-${i}`)) return `${start}-${i}`;
};

const sameKind = (a: Pick<Plant, "name" | "spread">, b: Pick<Plant, "name" | "spread">) => a.name === b.name && a.spread === b.spread;
function withPlant(e: LayoutElement, plant: Plant): LayoutElement {
  const plants = e.plants ?? [];
  const same = plants.findIndex((p) => sameKind(p, plant));
  return { ...e, plants: same < 0 ? [...plants, plant] : plants.with(same, { ...plants[same]!, count: plants[same]!.count + plant.count }) };
}

/** Puts a group of one species at a place: into the bed there, or into a new one on the lawn. */
export function plantAt(card: ParcelCard, elements: LayoutElement[], species: Species, at: Point, base: LayoutElement[] = []): Planted {
  const name = say(species.name.pl, species.name.en);
  const { id: kind, spread, height } = species;
  if (!pointInPolygon(at, card.polygon)) return { problem: say("To miejsce leży poza działką.", "This place is outside the plot.") };
  if (card.buildings.some((b) => b.onParcel && pointInPolygon(at, b.polygon))) return { problem: say("Tu stoi dom.", "The house stands here.") };
  const crowded = elements.length >= LARGEST.elements && { problem: say(`Ogród ma już ${LARGEST.elements} elementów. Posadź roślinę w istniejącej rabacie.`, `The garden already has ${LARGEST.elements} elements. Plant it in a bed that is there.`) };
  const under = lowFirst(elements).reverse().find((e) => e.kind !== "tree" && pointInPolygon(at, [shapeOf(e)]));
  const round = (v: number) => Math.round(v * 100) / 100;
  if (species.form === "tree") {
    if (under && under.kind !== "bed") return { problem: say(`Tu jest: ${under.label}. Posadź drzewo na trawniku lub rabacie.`, `${under.label} is here. Plant the tree on the lawn or in a bed.`) };
    if (crowded) return crowded;
    const id = newId([...elements, ...base], "tree");
    return { id, count: 1, elements: [...elements, { id, kind: "tree", label: name, x: round(at[0]), y: round(at[1]), width: spread, depth: spread, rotation: 0, round: true, height, plants: [{ species: kind, name, count: 1, spread, height }] }] };
  }
  if (under && under.kind !== "bed" && under.kind !== "hedge") return { problem: say(`Tu jest: ${under.label}. Upuść roślinę na trawnik lub rabatę.`, `${under.label} is here. Drop the plant on the lawn or a bed.`) };
  if (under) {
    const plants = under.plants ?? [];
    if (plants.length >= MOST_KINDS && !plants.some((p) => sameKind(p, { name, spread }))) return { problem: say(`${under.label} ma już ${MOST_KINDS} gatunków. Usuń jeden z nich.`, `${under.label} already has ${MOST_KINDS} kinds of plants. Remove one of them.`) };
    const room = FULLEST * area([shapeOf(under)]) - plants.reduce((sum, p) => sum + taken(p), 0);
    for (let count = Math.min(GROUP[species.form], Math.floor(room / taken({ count: 1, spread }))); count > 0; count--) {
      const next = withPlant(under, { species: kind, name, count, spread, height });
      if (plantsOf(next).length >= total(next.plants!)) return { id: under.id, count, elements: elements.map((e) => (e.id === under.id ? next : e)) };
    }
    return { problem: say(`${under.label} jest pełna. Usuń część roślin albo upuść tę na trawnik.`, `${under.label} is full. Remove some plants or drop this one on the lawn.`) };
  }
  if (crowded) return crowded;
  const count = GROUP[species.form];
  const id = newId([...elements, ...base], "bed");
  const plant = { species: kind, name, count, spread, height };
  for (let size = Math.sqrt((4 * taken(plant)) / 0.62 / Math.PI); ; size *= 1.08) {
    const width = round(size);
    const bed: LayoutElement = { id, kind: "bed", label: name, x: round(at[0]), y: round(at[1]), width, depth: width, rotation: 0, round: true, plants: [plant] };
    if (plantsOf(bed).length >= count || size > spread * 12) return { id, count, elements: [...elements, bed] };
  }
}

/** Null when the bed has no room for more, because then plants would be counted but not drawn. */
export function changeCount(elements: LayoutElement[], id: string, plant: number, by: number): LayoutElement[] | null {
  let full = false;
  const next = elements.flatMap((e) => {
    if (e.id !== id || !e.plants?.[plant]) return [e];
    const count = e.plants[plant].count + by;
    const plants = count > 0 ? e.plants.with(plant, { ...e.plants[plant], count }) : e.plants.toSpliced(plant, 1);
    const changed = { ...e, plants };
    if (by > 0 && plantsOf(changed).length < total(plants)) full = true;
    return plants.length ? [changed] : [];
  });
  return full ? null : next;
}

/** The middle of a bed, for people who plant with the keyboard. */
export function insideOf(e: LayoutElement): Point {
  const ring = shapeOf(e);
  if (pointInPolygon([e.x, e.y], [ring])) return [e.x, e.y];
  const b = bounds(ring);
  for (let i = 1; i < 20; i++)
    for (let j = 1; j < 20; j++) {
      const p: Point = [b.minX + ((b.maxX - b.minX) * i) / 20, b.minY + ((b.maxY - b.minY) * j) / 20];
      if (pointInPolygon(p, [ring])) return p;
    }
  return [e.x, e.y];
}
