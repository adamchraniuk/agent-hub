import { z } from "zod";
import { after } from "../core/page.ts";

export const stockRequestBody = z.object({
  sku: z.string().trim().min(1).max(40),
  reason: z.string().trim().min(1).max(300),
});
export const countBody = z.object({ countedOnHand: z.number().int().min(0) });
export const decisionBody = z.object({ decision: z.enum(["accepted", "rejected"]), version: z.number().int().min(0) });
export const orderQuery = z.object({ id: z.string().regex(/^OR-[A-Z2-7]{6}$/) });
export const pageOnly = z.object({ after });

export type OrderQuery = z.infer<typeof orderQuery>;
export type PageOnly = z.infer<typeof pageOnly>;
export type StockRequestBody = z.infer<typeof stockRequestBody>;
export type CountBody = z.infer<typeof countBody>;
export type DecisionBody = z.infer<typeof decisionBody>;
