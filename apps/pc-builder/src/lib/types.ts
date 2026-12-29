import { type Both, inSpoken } from "language";
import { z } from "zod";

export const KINDS = ["cpu", "motherboard", "ram", "gpu", "storage", "psu", "case", "cooler"] as const;
export type Kind = (typeof KINDS)[number];
const KIND_NAMES: Record<Kind, Both> = {
  cpu: { pl: "Procesor", en: "Processor" }, motherboard: { pl: "Płyta główna", en: "Motherboard" }, ram: { pl: "Pamięć", en: "Memory" }, gpu: { pl: "Karta graficzna", en: "Graphics card" },
  storage: { pl: "Dysk", en: "Disk" }, psu: { pl: "Zasilacz", en: "Power supply" }, case: { pl: "Obudowa", en: "Case" }, cooler: { pl: "Chłodzenie", en: "Cooler" },
};
export const kindName = (kind: Kind) => inSpoken(KIND_NAMES[kind]);

export const USES = ["gaming", "creator", "office"] as const;
export type Use = (typeof USES)[number];
const USE_NAMES: Record<Use, Both> = { gaming: { pl: "gry", en: "games" }, creator: { pl: "grafika i wideo", en: "graphics and video" }, office: { pl: "praca biurowa", en: "office work" } };
export const useName = (use: Use) => inSpoken(USE_NAMES[use]);
export const RESOLUTIONS = ["1080p", "1440p", "4k"] as const;

const count = z.number().int().nonnegative().nullable();
const size = z.number().positive().nullable();
const flag = z.boolean().nullable();
const names = z.array(z.string()).min(1).nullable();
const grade = z.number().int().min(1).max(5);
const grades = z.object({ gaming: grade, creator: grade, office: grade }).nullable();

const base = { id: z.string().regex(/^[a-z0-9-]{1,60}$/), name: z.string().min(1).max(120), price: z.number().positive().nullable(), source: z.url({ protocol: /^https$/ }).optional(), partNumber: z.string().max(60).optional() };

/** Null in any field means that the value is not known. It never means "none" or zero. */
export const partSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("cpu"), socket: z.string().nullable(), cores: count, maxPower: size, graphics: flag, ramTypes: names, coolerIncluded: flag, grades }),
  z.strictObject({ ...base, kind: z.literal("motherboard"), socket: z.string().nullable(), format: z.string().nullable(), ramType: z.string().nullable(), ramSlots: count, ramMax: size, m2: count, sata: count, wifi: flag, cpuPlugs: count }),
  z.strictObject({ ...base, kind: z.literal("ram"), ramType: z.string().nullable(), modules: count, capacity: size, speed: size }),
  z.strictObject({ ...base, kind: z.literal("gpu"), memory: size, length: size, power: size, plugs8: count, plugs16: count, quiet: flag, grades }),
  z.strictObject({ ...base, kind: z.literal("storage"), slot: z.enum(["M.2", "SATA"]).nullable(), capacity: size }),
  z.strictObject({ ...base, kind: z.literal("psu"), power: size, format: z.string().nullable(), cpuPlugs: count, plugs8: count, plugs16: count, quiet: flag }),
  z.strictObject({ ...base, kind: z.literal("case"), boards: names, psus: names, gpuLength: size, coolerHeight: size, small: flag }),
  z.strictObject({ ...base, kind: z.literal("cooler"), sockets: names, height: size, maxHeat: size, quiet: flag }),
]);
export type Part = z.infer<typeof partSchema>;
export type PartOf<K extends Kind> = Extract<Part, { kind: K }>;
export type Parts = { [K in Kind]?: PartOf<K> };

/** Where the prices come from. They are an estimate, so the screen always shows this. */
/** `sample` marks the rounded prices that come with the repository. `bun run prices` replaces them. */
export const priceInfoSchema = z.strictObject({ sample: z.literal(true).optional(), from: z.iso.date(), to: z.iso.date(), usdPln: z.number().positive(), rateDate: z.iso.date(), vat: z.number() });
export type PriceInfo = z.infer<typeof priceInfoSchema>;

/** Prices that the user found in Polish shops, by part id. They live in the user's browser and come with each request. */
export const myPricesSchema = z.record(z.string().regex(/^[a-z0-9-]{1,60}$/), z.number().positive().max(100_000)).refine((p) => Object.keys(p).length <= 200);
export type MyPrices = z.infer<typeof myPricesSchema>;

/** `unlisted` is a part that the user has and the catalogue does not. */
export const slotSchema = z.union([
  z.strictObject({ id: base.id, owned: z.boolean() }),
  z.strictObject({ unlisted: z.string().trim().min(1).max(80) }),
]);
export type Slot = z.infer<typeof slotSchema>;
export const buildSchema = z.partialRecord(z.enum(KINDS), slotSchema);
export type Build = z.infer<typeof buildSchema>;

/** Slots that the agent must not change. Null means that the user removed the part. */
export const fixedSchema = z.partialRecord(z.enum(KINDS), slotSchema.nullable());
export type Fixed = z.infer<typeof fixedSchema>;

export const BUDGET = { min: 500, max: 100_000 } as const;

export const needsSchema = z.strictObject({
  use: z.enum(USES),
  budget: z.number().int().min(BUDGET.min).max(BUDGET.max).nullable(),
  resolution: z.enum(RESOLUTIONS).nullable(),
  quiet: z.boolean(),
  small: z.boolean(),
  wifi: z.boolean(),
  ramGb: z.number().int().min(8).max(256).nullable(),
  storageGb: z.number().int().min(250).max(16_000).nullable(),
  wishes: z.string().max(600),
});
export type Needs = z.infer<typeof needsSchema>;
