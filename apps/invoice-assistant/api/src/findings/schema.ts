import { z } from "zod";
import { listQuery } from "../invoices/schema.ts";

export const findingsQuery = listQuery.pick({ company: true, month: true });
export type FindingsQuery = z.infer<typeof findingsQuery>;
