import { z } from "zod";

/** The last run of `bun run eval`, as the quality page shows it. */
export const qualitySchema = z.strictObject({
  date: z.iso.date(),
  model: z.string(),
  cases: z.array(z.strictObject({
    text: z.string(), wrong: z.array(z.string()), budget: z.number().nullable(), prices: z.array(z.number()), good: z.number(), corrections: z.number(),
    cheapest: z.number().nullable(), seconds: z.number(),
  })),
});
export type Quality = z.infer<typeof qualitySchema>;
