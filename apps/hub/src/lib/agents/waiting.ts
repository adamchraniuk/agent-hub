import { say } from "language";
import { z } from "zod";
import { config } from "../config";
import { type Acting, agentNames, PLOT_ID, WAITING_FROM, WAITING_KINDS, type WaitingAgent, type WaitingKind, type WaitingThing } from "../contract";
import { askAgent } from "../http";
import { inTime, invoicesView } from "./protocol";

const ANSWER_MS = 3000;
const text = z.string();
const row = z.object({
  id: text, title: text, company: text, detail: text, amount: text, action: text, many: z.number().int().positive(), since: z.union([z.iso.date(), z.iso.datetime()]).nullable(),
});

const opening = z.union([
  row.extend({ invoice: text.optional(), view: invoicesView }).transform(({ view, ...thing }) => ({ ...thing, opens: { view } })),
  row.extend({ plot: text.regex(PLOT_ID), variant: z.number().int().nonnegative().optional() }).transform(({ plot, variant, ...thing }) => ({ ...thing, opens: { plot, variant } })),
]);
export const answerWith = (kinds: readonly WaitingKind[]) => z.object({ things: z.array(z.object({ kind: z.enum(WAITING_KINDS).refine((kind) => kinds.includes(kind)) }).and(opening)) });

/** What waits for this person at one agent. A silent one is an error, so the page keeps what it had. */
export async function waitingAt(agent: WaitingAgent, { headers }: Acting): Promise<WaitingThing[]> {
  const name = agentNames(say)[agent];
  const { things } = await inTime(name, ANSWER_MS, (signal) => askAgent(`${config[agent]()}/api/agent/waiting`, name, answerWith(WAITING_FROM[agent]), { headers, signal }));
  return things;
}
