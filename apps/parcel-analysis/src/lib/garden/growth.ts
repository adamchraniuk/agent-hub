import type { LayoutElement, Plant } from "../types";
import { type Form, type Named, speciesOf } from "./catalogue";

/** What the garden is shown at. Month 1 to 12, hour in Polish time, years since planting. */
export interface Moment {
  month: number;
  hour: number;
  years: number;
}

export const GROWN = 20;
const FULL: Record<Form, number> = { perennial: 3, grass: 3, shrub: 8, tree: GROWN };
const START: Record<Form, number> = { perennial: 0.4, grass: 0.35, shrub: 0.3, tree: 0.3 };

export const formOf = (p: Pick<Plant, "name" | "species" | "height">, tree = false): Form => {
  if (tree) return "tree";
  const known = speciesOf(p)?.form;
  return known === "tree" ? "shrub" : known ?? (p.height > 1 ? "shrub" : "perennial");
};

/** Part of its grown size that a plant has after some years. An estimate for good soil and common nursery sizes. */
export function grownPart(form: Form, years: number): number {
  const t = Math.min(1, Math.max(0, years) / FULL[form]);
  return START[form] + (1 - START[form]) * (1 - (1 - t) ** 1.6);
}

export interface Look {
  fill: string;
  /** Without leaves the plant lets light through. */
  bare: boolean;
  blooming: boolean;
  /** Nothing stands above the ground. */
  gone: boolean;
}

export const NEUTRAL = "#6f9a50";
const BARE = "#8d7a66";

/** Trees and shrubs carry leaves from May to October. Perennials come up in April. */
export function lookOf(plant: Named, month: number, form: Form): Look {
  const s = speciesOf(plant);
  const [from, to, colour] = s?.bloom ?? [0, 0, ""];
  const blooming = month >= from && month <= to;
  const winter = month <= 3 || month >= 11;
  const leafless = !s?.evergreen && (form === "tree" || form === "shrub") && (month <= 4 || month >= 11);
  const gone = !s?.evergreen && form === "perennial" && winter;
  const dry = !s?.evergreen && form === "grass" && winter;
  const fill = blooming ? colour : gone || leafless ? BARE : dry ? "#cdb383" : s?.autumn && (month >= 10 || (s.evergreen && winter)) ? s.autumn : (s?.leaf ?? NEUTRAL);
  return { fill, bare: leafless && !blooming, blooming, gone };
}

/** The tallest part of an element after some years, in metres. */
export function plantedHeight(e: LayoutElement, years: number): number {
  const tree = e.kind === "tree";
  if (e.existing) return e.height ?? Math.max(0, ...(e.plants ?? []).map((p) => p.height)) ?? 0;
  if (tree && !e.plants?.length) return (e.height ?? e.width) * grownPart("tree", years);
  return Math.max(0, ...(e.plants ?? []).map((p) => p.height * grownPart(formOf(p, tree), years)));
}

/** The size of a tree for its Look. One that already stands on the plot has its present size, whatever the age of the garden. */
export function standingTree(e: LayoutElement, years: number): { spread: number; height: number; years: number } {
  if (e.existing) return { spread: e.width, height: plantedHeight(e, years) || e.width, years: GROWN };
  return { spread: e.width, height: e.plants?.[0]?.height ?? e.height ?? e.width, years };
}
