import { say } from "language";
import { z } from "zod";
import { config } from "../config";
import { type Acting, agentNames, MAX_REASON, PLOT_ID, WAITING_AGENTS, WAITING_FROM, WAITING_KINDS, type WaitingAgent, type WaitingAnswer, type WaitingKind } from "../contract";
import { askAgent } from "../http";
import { NotFound } from "../respond";
import { inTime, invoicesView } from "./protocol";

const ANSWER_MS = 3000;
const SETTLE_MS = 10_000;
/** Ready reasons are buttons in a row of the desk. */
const MAX_REASONS = 5;
const MAX_LABEL = 100;
const text = z.string();
/** A day, as the agents and the desk write it. */
export const day = z.iso.date();
const row = z.object({
  id: text, title: text, company: text, detail: text, amount: text, action: text, many: z.number().int().positive(), since: z.union([day, z.iso.datetime()]).nullable(),
  fine: z.object({ reasons: z.array(text.trim().min(1).max(MAX_LABEL)).max(MAX_REASONS) }).optional(), answer: z.object({ asked: z.iso.datetime(), until: day }).optional(),
  matters: z.array(text.min(1).max(200)).optional(),
});
const alike = z.object({ key: text.min(1).max(200), name: text, title: text, detail: text });

const opening = z.union([
  row.extend({ invoice: text.optional(), view: invoicesView, alike: alike.extend({ view: invoicesView }).optional() })
    .transform(({ view, alike, ...thing }) => ({ ...thing, ...(alike && { alike: { key: alike.key, name: alike.name, title: alike.title, detail: alike.detail, opens: { view: alike.view } } }), opens: { view } })),
  row.extend({ plot: text.regex(PLOT_ID), variant: z.number().int().nonnegative().optional() }).transform(({ plot, variant, ...thing }) => ({ ...thing, opens: { plot, variant } })),
]);
export const answerWith = (kinds: readonly WaitingKind[]) => z.object({ things: z.array(z.object({ kind: z.enum(WAITING_KINDS).refine((kind) => kinds.includes(kind)) }).and(opening)), matters: z.number().int().nonnegative().optional(), counting: z.boolean().optional() });

/** What waits for this person at one agent. A silent one is an error, so the page keeps what it had. */
export async function waitingAt(agent: WaitingAgent, { headers }: Acting): Promise<WaitingAnswer> {
  const name = agentNames(say)[agent];
  return inTime(name, ANSWER_MS, (signal) => askAgent(`${config[agent]()}/api/agent/waiting`, name, answerWith(WAITING_FROM[agent]), { headers, signal }));
}

export const settling = z.strictObject({ fine: text.trim().min(1).max(MAX_REASON, { error: () => say(`Powód może mieć najwyżej ${MAX_REASON} znaków.`, `A reason may have at most ${MAX_REASON} characters.`) }).nullable() });

/** Closes a thing as fine, or opens it again with null. Only what the agent itself named as such for this person can be closed, and the agent checks again whose it is. */
export async function settleAt(agent: WaitingAgent, id: string, { fine }: z.infer<typeof settling>, who: Acting): Promise<void> {
  const name = agentNames(say)[agent];
  if (fine !== null && !(await waitingAt(agent, who)).things.some((thing) => thing.id === id && thing.fine)) throw new NotFound(say("Tej rzeczy już tu nie ma albo nie można jej zamknąć na biurku.", "This thing is not here any more, or it cannot be closed on the desk."));
  await inTime(name, SETTLE_MS, (signal) => askAgent(`${config[agent]()}/api/agent/waiting/${encodeURIComponent(id)}`, name, z.object({}), { headers: who.headers, body: { fine }, signal }));
}

export function mustWait(agentId: string): WaitingAgent {
  const agent = WAITING_AGENTS.find((one) => one === agentId);
  if (!agent) throw new NotFound(say("Tego agenta nie pytamy o to, co czeka.", "This agent is not asked what waits."));
  return agent;
}
