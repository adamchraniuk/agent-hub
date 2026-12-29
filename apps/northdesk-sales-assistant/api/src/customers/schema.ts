import { z } from "zod";

export const listQuery = z.object({ q: z.string().trim().max(100).optional() });
export type ListQuery = z.infer<typeof listQuery>;
