import type { z } from "zod";
import { listQuery } from "../invoices/schema.ts";

export const startQuery = listQuery.pick({ company: true, month: true });
export type StartQuery = z.infer<typeof startQuery>;
