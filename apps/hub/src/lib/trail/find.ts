import { say } from "language";
import { z } from "zod";
import { actingFor, person } from "../access";
import { invoicesNow, orderNow } from "../agents/trail";
import type { ChatOrderRequest } from "../agents/vendor/northdesk/types";
import { type Acting, type HubMessage, type Trail, TRAIL_AGENTS, type TrailAgent, type TrailOfInvoices, type TrailOfOrder, type TrailOrder } from "../contract";
import { BadRequest, NotFound } from "../respond";
import { store } from "../store/db";
import { canStart, type TrailKind, type TrailStart } from "./address";

const agentsAsked = z.array(z.enum(TRAIL_AGENTS)).min(1);
const noTrail = () => new NotFound(say("Nie ma takiej nici.", "There is no such trail."));

/** What an answer of a conversation shows of the order. */
function shownIn(message: HubMessage, id: string) {
  const found = message.parts.flatMap((part) => {
    const output = "output" in part ? (part.output as { request?: ChatOrderRequest; alreadyOpen?: true } | undefined) : undefined;
    return output?.request?.id === id ? [{ sent: part.type === "tool-requestOrder" && !output.alreadyOpen, card: output.request }] : [];
  });
  return { sent: found.some(({ sent }) => sent), card: found.at(-1)?.card };
}
const fromCard = ({ id, status, createdAt, amendedAt, decidedAt, receipt, customer, total, totalGross, lines }: ChatOrderRequest): TrailOrder => ({
  id, status, createdAt, amendedAt, decidedAt, receipt, company: customer.company, total, totalGross,
  lines: lines.map(({ name, namePl, unitPl, quantity, unitPrice }) => ({ name, namePl, unitPl, quantity, unitPrice })),
});

async function ofOrder(id: string, who: Acting): Promise<TrailOfOrder & { silent: TrailAgent[] }> {
  const [now, own] = await Promise.all([orderNow(id, who), store().ofOrder(id, who.id)]);
  const answers = own.map(({ message, ...request }) => ({ request, ...shownIn(message, id) }));
  const card = answers.findLast((answer) => answer.card)?.card;
  return {
    silent: now === "silent" ? ["northdesk"] : [],
    request: answers.find(({ sent }) => sent)?.request ?? null,
    placed: now && now !== "silent" ? { from: "agent", now } : card ? { from: "chat", now: fromCard(card) } : null,
  };
}

async function ofInvoices({ kind, id }: TrailStart, who: Acting): Promise<TrailOfInvoices & { order: string | null; silent: TrailAgent[] }> {
  const found = await invoicesNow(kind === "order" ? { order: id } : { invoice: id }, who);
  const { order, invoices } = found && found !== "silent" ? found : { order: null, invoices: [] };
  const ids = invoices.length ? invoices.map((one) => one.id) : kind === "invoice" ? [id] : [];
  return { silent: found === "silent" ? ["invoices"] : [], order, invoices, artifacts: ids.length ? await store().artifacts.withInvoices(ids, who.id) : [] };
}

/** `only`: the agents that were silent before. Then what they do not know is no error, because the page has the rest. */
async function findTrail(start: TrailStart, only: TrailAgent[] | null, who: Acting): Promise<Trail> {
  const asks = (agent: TrailAgent) => !only || only.includes(agent);
  if (start.kind === "order") {
    const [placed, billed] = await Promise.all([asks("northdesk") ? ofOrder(start.id, who) : null, asks("invoices") ? ofInvoices(start, who) : null]);
    return { ...placed, ...billed, order: start.id, silent: [...(placed?.silent ?? []), ...(billed?.silent ?? [])] };
  }
  const billed = await ofInvoices(start, who);
  const placed = billed.order ? await ofOrder(billed.order, who) : null;
  return { ...billed, ...placed, silent: [...billed.silent, ...(placed?.silent ?? [])] };
}

export async function answerTrail(request: Request, kind: TrailKind, id: string): Promise<Trail> {
  const { id: owner } = await person(request, "guest");
  if (!canStart({ kind, id })) throw noTrail();
  const wanted = new URL(request.url).searchParams.get("ask");
  const only = wanted === null ? null : agentsAsked.safeParse(wanted.split(","));
  if (only && !only.success) throw new BadRequest(say("Nieprawidłowe dane.", "Invalid data."));
  const trail = await findTrail({ kind, id }, only?.data ?? null, await actingFor(owner));
  if (!only && !trail.silent.length && !trail.request && !trail.placed && !trail.invoices?.length && !trail.artifacts?.length) throw noTrail();
  return trail;
}
