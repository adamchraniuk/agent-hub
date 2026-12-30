import { z } from "zod";
import { bareTaxId } from "../../../shared/taxId.ts";
import { type Correction, OUT_OF_SCOPE, SOURCES, STATES, VAT_RATES } from "../../../shared/types.ts";

/** The screen's "all" sends an empty text. */
const optional = <Schema extends z.ZodType>(schema: Schema) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

export const listQuery = z.object({
  company: optional(z.uuid()),
  month: optional(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)),
  state: optional(z.enum(STATES)),
  source: optional(z.enum(SOURCES)),
});
export type ListQuery = z.infer<typeof listQuery>;

export const csvQuery = listQuery.omit({ state: true });
export type CsvQuery = z.infer<typeof csvQuery>;

export const deciding = z.object({ ids: z.array(z.uuid()).min(1).max(500), state: z.enum(["approved", "rejected"]) });
export type Deciding = z.infer<typeof deciding>;

export const undoing = deciding.pick({ ids: true });
export type Undoing = z.infer<typeof undoing>;

const grosze = z.int().min(-1e13).max(1e13);
const written = (max = 512) => z.string().trim().max(max);
const party = z.object({ name: written().min(1), taxId: written(50).transform(bareTaxId), address: written() });
export const correcting = z.object({
  number: written().min(1),
  issuedOn: z.iso.date(),
  soldOn: z.iso.date().nullable(),
  dueOn: z.iso.date().nullable(),
  seller: party,
  buyer: party,
  currency: z.string().regex(/^[A-Z]{3}$/),
  outOfScope: z.array(z.enum(OUT_OF_SCOPE).exclude(["currency"])).max(OUT_OF_SCOPE.length),
  net: grosze, vat: grosze, gross: grosze,
  lines: z.array(z.object({ name: written().min(1), quantity: z.number().min(-1e12).max(1e12), unit: written(50), unitPrice: z.number().min(-1e13).max(1e13), vatRate: z.enum(VAT_RATES), net: grosze, vat: grosze })).max(500),
}).refine(({ outOfScope, currency, lines }) => lines.length > 0 || outOfScope.length > 0 || currency !== "PLN") satisfies z.ZodType<Correction>;

export const paying = z.object({ paid: z.boolean() });
export type Paying = z.infer<typeof paying>;
