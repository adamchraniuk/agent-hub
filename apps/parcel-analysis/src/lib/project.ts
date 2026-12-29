import { say } from "language";
import { z } from "zod";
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
  done: boolean;
  result: string;
}

export interface Decision {
  verdict: "continue" | "hold" | "reject";
  reason: string;
  person: string;
  at: string;
}

export interface Project {
  parcelId: string;
  brief: Brief;
  assumptions: Assumptions;
  zoning: Zoning | null;
  /** Read by the user from the drawing of the plan, where no service gives it. */
  zoneSymbol?: string;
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

const elementsSchema: z.ZodType<LayoutElement[]> = z.array(z.object({
    id: text(60).min(1), kind: z.enum(ELEMENT_KINDS), label: text(80),
    x: z.number().finite(), y: z.number().finite(), width: z.number().positive().max(500), depth: z.number().positive().max(500), rotation: z.number().finite(),
    storeys: z.number().int().positive().max(10).optional(), height: z.number().positive().max(100).optional(), dwellings: z.number().int().min(0).max(50).optional(),
    openings: z.array(wall).optional(), spaces: z.number().int().positive().max(500).optional(),
    round: z.boolean().optional(), outline: z.array(z.tuple([z.number().finite(), z.number().finite()])).min(3).max(400).optional(), existing: z.boolean().optional(),
    item: z.enum(FURNITURE).optional(),
    plants: z.array(z.object({ name: text(80), count: z.number().int().positive().max(500), spread: z.number().positive().max(20), height: z.number().positive().max(40) })).max(12).optional(),
  })).max(80);

export const layoutSchema: z.ZodType<Layout> = z.object({
  name: text(80), priority: text(400), rationale: text(1500), elements: elementsSchema,
});

const quote = { quote: text(3000), page: z.number().int().nullable(), verified: z.boolean() };
const zoningKey = z.enum(["maxCoverage", "maxFloorAreaRatio", "minGreen", "maxHeight", "parkingPerDwelling", "parkingPer1000"]);

/** What the browser may change. */
export const projectPatch = z.object({
  brief: z.object({ buildingType: text(200), minArea: z.number().positive().max(100_000).nullable(), wishes: text(1500) }),
  assumptions: z.object({ access: z.tuple([z.number().finite(), z.number().finite()]).nullable() }),
  zoning: z.object({
    origin: z.enum(["local-plan", "general-plan", "manual"]),
    quotes: z.array(z.object({ key: zoningKey, value: z.number().nullable(), ...quote })).max(12),
    conditions: z.array(z.object({ text: text(1000), ...quote })).max(12),
    allowedBuildings: z.array(text(200)).max(10),
    values: z.object({ maxCoverage: limit, maxFloorAreaRatio: limit, minGreen: limit, maxHeight: limit, parkingPerDwelling: limit, parkingPer1000: limit }),
    rateUse: text(200).optional(),
    confirmed: z.boolean(),
    acceptedBy: z.literal("agent").optional(),
    unread: text(300).optional(),
  }).nullable(),
  zoneSymbol: text(40),
  skillId: text(80).nullable(), skillReason: text(500),
  variants: z.array(z.object({ layout: layoutSchema, corrections: z.number().int().min(0), edited: z.boolean(), base: elementsSchema.optional() })).max(4),
  decision: z.object({ verdict: z.enum(["continue", "hold", "reject"]), reason: text(1500).trim().min(1, { error: () => say("Podaj powód decyzji.", "Give a reason for the decision.") }), person: text(100), at: text(40) }).nullable(),
  tasks: z.array(z.object({ id: text(60), title: text(300).trim().min(1, { error: () => say("Zadanie musi mieć treść.", "A task needs a text.") }), person: text(100), due: text(20), about: text(200), done: z.boolean(), result: text(1500) })
    .refine((t) => !t.done || t.result.trim(), { error: () => say("Zamknięcie zadania wymaga wpisania wyniku.", "A task closes only with a result.") })).max(100),
}).partial();

export type ProjectPatch = z.infer<typeof projectPatch>;
