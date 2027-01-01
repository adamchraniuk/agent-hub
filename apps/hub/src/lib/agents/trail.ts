import { say } from "language";
import { z } from "zod";
import { config } from "../config";
import { type Acting, agentNames, type TrailAgent, type TrailInvoice, type TrailOrder } from "../contract";
import { AgentProblem, answerOf, reach } from "../http";
import { inTime, invoicesView, saidFindings } from "./protocol";

const ANSWER_MS = 8000;
const text = z.string();
const grosze = z.number().int().nullable();
const day = z.iso.date().nullable();
const state = z.enum(["to_check", "approved", "rejected"]);

const order = z.object({
  id: text, status: z.enum(["open", "accepted", "rejected", "cancelled"]), createdAt: z.iso.datetime(), amendedAt: z.iso.datetime().optional(), decidedAt: z.iso.datetime().optional(), receipt: z.literal(true).optional(),
  company: text, total: z.number(), totalGross: z.number(),
  lines: z.array(z.object({ name: text, namePl: text, unitPl: text, quantity: z.number(), unitPrice: z.number() })),
}) satisfies z.ZodType<TrailOrder>;
const followed = z.object({
  order: text.nullable(),
  invoices: z.array(z.object({
    id: text, company: text, direction: z.enum(["sales", "cost"]), state, number: text, seller: text, buyer: text, issuedOn: day, dueOn: day, paidOn: day, currency: text.regex(/^[A-Z]{3}$/), net: grosze, vat: grosze, gross: grosze,
    lines: z.array(z.object({ name: text, quantity: z.number(), unit: text, unitPrice: z.number(), net: z.number() })),
    decisions: z.array(z.object({ before: state, after: state, by: text.nullable(), at: z.iso.datetime() })),
    findings: saidFindings, ifPaid: saidFindings, view: invoicesView,
  }) satisfies z.ZodType<TrailInvoice>),
});

/** Null: the agent has nothing for this person, and does not say whether it is somebody else's. */
type Told<T> = T | null | "silent";

async function ask<T>(agent: TrailAgent, path: string, schema: z.ZodType<T>, { headers }: Acting): Promise<Told<T>> {
  const name = agentNames(say)[agent];
  try {
    return await inTime(name, ANSWER_MS, async (signal) => {
      const response = await reach(`${config[agent]()}/api/agent/${path}`, name, { headers, signal });
      return response.status === 404 ? null : answerOf(response, name, schema);
    });
  } catch (error) {
    if (!(error instanceof AgentProblem)) throw error;
    console.error(`No part of a trail from ${agent}:`, error.message);
    return "silent";
  }
}

export const orderNow = (id: string, who: Acting): Promise<Told<TrailOrder>> => ask("northdesk", `order?${new URLSearchParams({ id })}`, order, who);
export const invoicesNow = (asked: { order: string } | { invoice: string }, who: Acting) => ask("invoices", `trail?${new URLSearchParams(asked)}`, followed, who);
