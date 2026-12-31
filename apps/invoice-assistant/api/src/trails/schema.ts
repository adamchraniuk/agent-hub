import { z } from "zod";

export const trailQuery = z.union([z.strictObject({ order: z.string().regex(/^OR-[A-Z2-7]{6}$/) }), z.strictObject({ invoice: z.uuid() })]);
export type TrailQuery = z.infer<typeof trailQuery>;
