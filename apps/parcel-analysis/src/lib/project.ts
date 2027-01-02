import { STEP_IDS, type Step } from "./asked";
import { say } from "language";
import { z } from "zod";
import { cornersOf, crossingsOf, FARTHEST, LARGEST, lighter, LONGEST, MOST_CORNERS, MOST_LINE_POINTS, plantsIn, TALLEST } from "./rules/size";
import { type Assumptions, type Brief, ELEMENT_KINDS, FURNITURE, type Layout, type LayoutElement, type Zoning } from "./types";

export interface Variant {
  layout: Layout;
  corrections: number;
  /** The elements as the agent returned them, kept while the user has changes of their own. */
  base?: LayoutElement[];
  edited: boolean;
}

export interface Task {
  id: string;
  title: string;
  person: string;
  due: string;
  /** Card field, rule or assumption that the task is about. */
  about: string;
  /** Where in the editor it was added. */
  step?: Step;
  done: boolean;
  result: string;
}

export interface Decision {
  verdict: "continue" | "hold" | "reject";
  reason: string;
  person: string;
  at: string;
  /** The name of the variant that was shown with it. */
  variant?: string;
  /** The plots that it was made for, when there were several. */
  plots?: string[];
}

export interface Project {
  parcelId: string;
  /** What the person calls it. Without it the project goes by its plots. */
  name?: string;
  /** The plots of the site, the main one first. Missing for a site of one plot. Only the server changes it, after it has joined them. */
  plots?: string[];
  brief: Brief;
  assumptions: Assumptions;
  zoning: Zoning | null;
  /** Read by the user from the drawing of the plan, where no service gives it. */
  /** New at every save. */
  version?: string;
  zoneSymbol?: string;
  /** The same for single plots of a site. The main plot has `zoneSymbol`. */
  zoneSymbols?: Record<string, string>;
  /** The person rejected the building lines that the model read. */
  withoutReadLines?: boolean;
  skillId: string | null;
  skillReason: string;
  variants: Variant[];
  decision: Decision | null;
  tasks: Task[];
}

/** Kept in tasks and decisions as they stand here. The screen translates them. */
export const TEAM = ["Anna, projektantka", "Marek, prawnik", "Ewa, przygotowanie inwestycji"] as const;

export const emptyProject = (parcelId: string, skillId: string | null): Project => ({
  parcelId, brief: { buildingType: "", minArea: null, wishes: "" }, assumptions: { access: null }, zoning: null,
  skillId, skillReason: "", variants: [], decision: null, tasks: [],
});

const text = (max: number) => z.string().max(max);
const limit = z.number().finite().min(0).max(100_000).nullable();
const wall = z.enum(["front", "right", "back", "left"]);

export const MAX_NOTES = 4000;
const place = z.number().min(-FARTHEST).max(FARTHEST);
const part = z.number().min(-1).max(1);
/** The corner that a round bend cuts may lie outside the box of the path. */
const linePart = z.number().min(-2).max(2);
const tooLarge = { error: () => say("Układ jest zbyt złożony: ma za dużo elementów, narożników, przecięć albo roślin.", "The layout is too complex: it has too many elements, corners, crossings or plants.") };

export const elementsSchema: z.ZodType<LayoutElement[]> = z.array(z.object({
    id: text(60).min(1), kind: z.enum(ELEMENT_KINDS), label: text(80),
    x: place, y: place, width: z.number().positive().max(LONGEST), depth: z.number().positive().max(LONGEST), rotation: z.number().finite(),
    storeys: z.number().int().positive().max(10).optional(), height: z.number().positive().max(TALLEST).optional(), dwellings: z.number().int().min(0).max(50).optional(),
    openings: z.array(wall).max(8).optional(), spaces: z.number().int().positive().max(500).optional(),
    round: z.boolean().optional(), outline: z.array(z.tuple([part, part])).min(3).max(MOST_CORNERS).optional(),
    line: z.object({ points: z.array(z.tuple([linePart, linePart])).min(2).max(MOST_LINE_POINTS), width: z.number().positive().max(LONGEST), round: z.boolean().optional() }).optional(), existing: z.boolean().optional(),
    item: z.enum(FURNITURE).optional(), piece: text(60).optional(),
    plants: z.array(z.object({ species: text(80).min(1).optional(), name: text(80), count: z.number().int().positive().max(500), spread: z.number().positive().max(20), height: z.number().positive().max(40) })).max(12).optional(),
  })).max(LARGEST.elements, tooLarge).refine((all) => cornersOf(all) <= LARGEST.corners && plantsIn(all) <= LARGEST.plants, tooLarge);

export const layoutSchema: z.ZodType<Layout> = z.object({
  name: text(80), priority: text(400), rationale: text(1500),
  about: z.object({ language: z.enum(["pl", "en"]), safeFor: z.array(z.enum(["children", "pets"])).max(2), notes: text(MAX_NOTES) }).optional(),
  elements: elementsSchema.refine((all) => crossingsOf(all, LARGEST.crossings) <= LARGEST.crossings, tooLarge),
});

/** The layout as it may be saved, with fewer points in its outlines when it has too many. Null when that is not enough. */
export function savable(layout: Layout): Layout | null {
  for (const most of [0, 0.001, 0.002, 0.005, 0.01, 0.02]) {
    const next = most ? { ...layout, elements: lighter(layout.elements, most) } : layout;
    if (layoutSchema.safeParse(next).success) return next;
  }
  return null;
}

const quote = { quote: text(3000), page: z.number().int().nullable(), verified: z.boolean() };
const zoningKey = z.enum(["maxCoverage", "maxFloorAreaRatio", "minGreen", "maxHeight", "parkingPerDwelling", "parkingPer1000"]);

const zoning = z.object({
  origin: z.enum(["local-plan", "general-plan", "manual"]),
  quotes: z.array(z.object({ key: zoningKey, value: z.number().nullable(), ...quote })).max(12),
  conditions: z.array(z.object({ text: text(1000), ...quote })).max(12),
  allowedBuildings: z.array(text(200)).max(10),
  values: z.object({ maxCoverage: limit, maxFloorAreaRatio: limit, minGreen: limit, maxHeight: limit, parkingPerDwelling: limit, parkingPer1000: limit }),
  area: text(200).optional(),
  rateUse: text(200).optional(),
  confirmed: z.boolean(),
  acceptedBy: z.literal("agent").optional(),
  unread: text(300).optional(),
});

/** What the browser may change. */
export const projectPatch = z.object({
  name: text(80).trim(),
  brief: z.object({ buildingType: text(200), minArea: z.number().positive().max(100_000).nullable(), wishes: text(1500) }),
  assumptions: z.object({ access: z.tuple([place, place]).nullable() }),
  zoning: zoning.extend({ others: z.array(z.object({ area: text(200), zoning })).max(5).optional(), toRead: z.literal(true).optional() }).nullable(),
  zoneSymbol: text(40), zoneSymbols: z.record(text(60), text(40)).refine((all) => Object.keys(all).length <= 6), withoutReadLines: z.boolean(),
  skillId: text(80).nullable(), skillReason: text(500),
  variants: z.array(z.object({ layout: layoutSchema, corrections: z.number().int().min(0), edited: z.boolean(), base: elementsSchema.optional() })).max(4),
  decision: z.object({ verdict: z.enum(["continue", "hold", "reject"]), reason: text(1500).trim().min(1, { error: () => say("Podaj powód decyzji.", "Give a reason for the decision.") }), person: text(100), at: text(40), variant: text(80).optional(), plots: z.array(text(60)).max(6).optional() }).nullable(),
  tasks: z.array(z.object({ id: text(60), title: text(300).trim().min(1, { error: () => say("Zadanie musi mieć treść.", "A task needs a text.") }), person: text(100), due: text(20), about: text(200), step: z.enum(STEP_IDS).optional(), done: z.boolean(), result: text(1500) })
    .refine((t) => !t.done || t.result.trim(), { error: () => say("Zamknięcie zadania wymaga wpisania wyniku.", "A task closes only with a result.") })).max(100),
}).partial();

export type ProjectPatch = z.infer<typeof projectPatch>;
