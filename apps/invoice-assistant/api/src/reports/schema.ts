import { z } from "zod";

export const reportQuery = z.object({ company: z.uuid(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });
export type ReportQuery = z.infer<typeof reportQuery>;
