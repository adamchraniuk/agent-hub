import { z } from "zod";
import { listQuery } from "../invoices/schema.ts";

export const findingsQuery = listQuery.pick({ company: true, month: true });
export type FindingsQuery = z.infer<typeof findingsQuery>;

export const closing = z.object({ reason: z.string().trim().min(1).max(500) });
export type Closing = z.infer<typeof closing>;
