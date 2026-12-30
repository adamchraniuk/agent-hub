import { z } from "zod";
import { SOURCES, STATES } from "../../../shared/types.ts";

/** The screen's "all" sends an empty text. */
const optional = <Schema extends z.ZodType>(schema: Schema) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

export const listQuery = z.object({
  company: optional(z.uuid()),
  month: optional(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)),
  state: optional(z.enum(STATES)),
  source: optional(z.enum(SOURCES)),
});
export type ListQuery = z.infer<typeof listQuery>;
