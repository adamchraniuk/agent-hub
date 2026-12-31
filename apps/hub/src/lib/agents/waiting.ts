import { say } from "language";
import { z } from "zod";
import { config } from "../config";
import { type Acting, agentNames, type WaitingAgent, type WaitingThing } from "../contract";
import { askAgent } from "../http";
import { inTime, invoicesView } from "./protocol";

const ANSWER_MS = 3000;
const text = z.string();
const row = z.object({
  id: text, title: text, company: text, detail: text, amount: text, action: text, many: z.number().int().positive(), since: z.union([z.iso.date(), z.iso.datetime()]).nullable(),
});

/** What each agent may say, and where its things open. */
const ANSWERS: Record<WaitingAgent, z.ZodType<WaitingThing>> = {
  invoices: row.extend({ kind: z.enum(["blocking", "message", "import", "finding", "invoices"]), invoice: text.optional(), view: invoicesView })
    .transform(({ view, ...thing }) => ({ ...thing, opens: { agentId: "invoices" as const, view } })),
};

/** What waits for this person at one agent. A silent one is an error, so the page keeps what it had. */
export async function waitingAt(agent: WaitingAgent, { headers }: Acting): Promise<WaitingThing[]> {
  const name = agentNames(say)[agent];
  const { things } = await inTime(name, ANSWER_MS, (signal) => askAgent(`${config[agent]()}/api/agent/waiting`, name, z.object({ things: z.array(ANSWERS[agent]) }), { headers, signal }));
  return things;
}
