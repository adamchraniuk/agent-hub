import { LANGUAGES, say } from "language";
import { generateId, parseJsonEventStream, type UIMessageChunk, uiMessageChunkSchema } from "ai";
import { RUN_HEADER } from "model-usage";
import { z } from "zod";
import type { AgentGraph } from "agent-graph";
import type { Acting, AgentAdapter, AgentId, HubWriter, RunStep, TurnContext } from "../contract";
import { agentNames, ARTIFACT_KINDS } from "../contract";
import { AgentProblem, answerOf, askAgent, problemFrom, reach } from "../http";
import { lastCard } from "../stream/thread";
import { writeStatus } from "../stream/write";

const STATUS_MS = 3000;
const RESULT_MS = 15_000;
const UPLOAD_MS = 60_000;
const text = z.string();
const step = z.object({ title: text, detail: text.optional(), path: z.array(text), ms: z.number().nullish(), tone: z.enum(["ok", "error", "denied"]).optional() });

const both = <T extends z.ZodType>(value: T) => z.object({ pl: value, en: value });
const direction = z.enum(["sales", "cost"]);
const grosze = z.number().int();
const sums = { net: grosze, vat: grosze, gross: grosze };
export const invoicesView = z.object({ company: text.optional(), month: text.optional(), state: text.optional(), invoice: text.optional(), message: text.optional(), import: text.optional(), finding: text.optional(), tab: z.enum(["queue", "add"]).optional() });
export const saidFindings = z.array(z.object({ said: both(z.object({ title: text, tag: text, detail: text, amount: text })), invoice: text.optional() }));

export const pcLine = z.object({ kind: text, name: text, reason: text, price: text, part: text.optional(), size: z.number().nullish(), shape: text.nullish() });

/** What each kind of card must hold. The rest of a card's data is the agent's own and goes back to it unread. */
const CARDS = {
  pcBuilds: z.looseObject({
    summary: text,
    cards: z.array(z.object({ name: text, total: text, budget: text, lines: z.array(pcLine), ok: z.boolean(), verdict: text, checks: z.array(z.object({ title: text, detail: text })) })),
  }),
  parcel: z.looseObject({ parcelId: text, plots: z.array(text).optional(), area: z.number(), zone: text.nullable(), variants: z.number(), zoningRead: z.boolean(), zoningConfirmed: z.boolean() }),
  map: z.object({ label: text, at: z.tuple([z.number(), z.number()]).nullable(), zoom: z.number() }),
  text: z.looseObject({ title: text, result: text, changes: z.array(z.object({ before: text, after: text, reason: text, blocked: text, left: z.boolean().optional() })), source: z.object({ id: text, text, at: z.array(z.number().int().nonnegative()) }).optional(), notes: text, warnings: z.array(text) }),
  invoices: z.looseObject({
    title: text, label: text, attention: z.boolean(), more: text,
    rows: z.array(z.object({ title: text, detail: text, amount: text, tag: text.optional(), invoice: text.optional(), import: text.optional() })),
    basis: z.array(z.object({ invoice: text, number: text, partner: text, amount: text })),
    view: invoicesView,
  }),
  monthReport: z.looseObject({
    company: text, month: text.regex(/^\d{4}-(0[1-9]|1[0-2])$/), waiting: z.number(), undated: z.number(), uncounted: z.number(), view: invoicesView,
    totals: z.array(z.object({ direction, invoices: z.number(), ...sums })),
    categories: z.array(z.object({ name: both(text), invoices: z.number(), ...sums })),
    rates: z.array(z.object({ direction, name: both(text), ...sums })),
    findings: saidFindings,
    invoices: z.array(z.object({ id: text, number: text, partner: text, direction, issuedOn: z.iso.date().nullable(), gross: grosze.nullable(), currency: text.regex(/^[A-Z]{3}$/), counted: z.boolean(), about: both(text) })),
  }),
  companyMessage: z.looseObject({ company: text, to: text, language: z.enum(LANGUAGES), subject: text, body: text, about: saidFindings, edited: z.boolean(), sentAt: z.iso.datetime().nullable(), view: invoicesView }),
  choices: z.array(z.object({ label: text, send: text })),
};
type Card = keyof typeof CARDS;
const takenFiles = z.object({ kinds: z.array(z.object({ extensions: z.array(text.regex(/^\.[a-z0-9]+$/)).min(1), maxBytes: z.number().int().positive() })).min(1), atOnce: z.number().int().min(1) });
const artifactTitle = text.trim().min(1).max(200);
const artifact = z.object({ kind: z.enum(ARTIFACT_KINDS), key: text.min(1).max(200).optional(), name: artifactTitle });

const graph = z.object({
  width: z.number(), height: z.number(),
  groups: z.array(z.object({ id: text, label: text, x: z.number(), y: z.number(), width: z.number(), height: z.number() })),
  nodes: z.array(z.object({ id: text, label: text, sub: text.optional(), kind: z.enum(["actor", "ui", "route", "agent", "model", "tool", "state", "storage", "outside"]), x: z.number(), y: z.number(), what: text.optional(), code: z.array(text).optional() })),
  edges: z.array(z.object({ from: text, to: text, label: text.optional(), secondary: z.boolean().optional(), via: z.number().optional() })),
}) satisfies z.ZodType<AgentGraph>;
const about = z.object({
  protocol: z.literal(1),
  model: z.object({ ready: z.boolean(), name: text, message: text }),
  skills: z.boolean().optional(),
  acts: z.boolean().optional(),
  files: takenFiles.optional(),
  graph,
  example: z.object({ date: text, steps: z.array(step) }).nullable(),
});
export type AgentAbout = z.infer<typeof about>;
export const aboutAgent = (agent: AgentAdapter, who: Acting, signal?: AbortSignal): Promise<AgentAbout> => askAgent(`${agent.url()}/api/agent`, agentNames(say)[agent.id], about, { signal, headers: who.headers });

/** Passes on the agent's answer as it comes. Returns the errors that the agent reported in it. */
async function passOn(body: ReadableStream<Uint8Array>, name: string, writer: HubWriter, note: (step: RunStep) => void): Promise<string[]> {
  const failed: string[] = [];
  let status = "";
  const shown = new Set<string>();
  const chunks = parseJsonEventStream({ stream: body, schema: uiMessageChunkSchema }) as unknown as AsyncIterable<{ success: true; value: UIMessageChunk } | { success: false }>;
  const unknown = () => new AgentProblem(say(`Agent „${name}” odpowiedział w nieznanym formacie. Mógł się zmienić od czasu, gdy powstał hub.`, `The agent “${name}” answered in an unknown format. It may have changed since the hub was made.`));
  for await (const parsed of chunks) {
    if (!parsed.success) throw unknown();
    const chunk = parsed.value;
    if (chunk.type === "error") failed.push(chunk.errorText);
    else if (chunk.type === "text-start" || chunk.type === "text-delta" || chunk.type === "text-end") writer.write(chunk);
    else if (chunk.type === "data-status") {
      status = z.object({ text }).parse(chunk.data).text;
      writeStatus(writer, status);
    } else if (chunk.type === "data-step") {
      const done = step.safeParse(chunk.data);
      if (!done.success) throw unknown();
      note(done.data);
      if (status) writeStatus(writer, say(`${status} Ostatni krok: ${done.data.title}.`, `${status} Last step: ${done.data.title}.`));
    } else if (chunk.type === "data-usage") {
      // Agents from before the shared table of model calls still send it.
    } else if (chunk.type === "data-artifact") {
      const made = artifact.safeParse(chunk.data);
      if (!made.success || !shown.has(made.data.kind)) throw unknown();
      writer.write({ type: "data-artifact", data: { ...made.data, key: made.data.key ?? generateId() } });
    } else if (chunk.type.startsWith("data-")) {
      const { type, id, data } = chunk as { type: `data-${Card}`; id?: string; data: unknown };
      const kind = type.slice("data-".length) as Card;
      const card = CARDS[kind]?.safeParse(data);
      if (!card?.success) throw unknown();
      shown.add(kind);
      writer.write({ type, id, data: card.data } as Parameters<HubWriter["write"]>[0]);
    }
  }
  return failed;
}

interface Local extends Omit<AgentAdapter, "status" | "run" | "result" | "takeFile"> {
  id: Exclude<AgentId, "northdesk">;
  selected?: (context: TurnContext) => string | number | undefined;
  /** What the page beside the conversation shows. */
  open?: (context: TurnContext) => string | undefined;
}

/** Says by name that the agent does not answer when its time is up. Work that somebody else stopped ends as it was stopped. */
export async function inTime<Found>(agent: string, ms: number, work: (signal: AbortSignal) => Promise<Found>, stop?: AbortSignal): Promise<Found> {
  const limit = AbortSignal.timeout(ms);
  return work(stop ? AbortSignal.any([stop, limit]) : limit).catch((cause: unknown) => {
    throw limit.aborted && !stop?.aborted ? new AgentProblem(say(`Agent „${agent}” nie odpowiada. Spróbuj ponownie.`, `The agent “${agent}” does not answer. Try again.`), { cause }) : cause;
  });
}

/** An agent that speaks the common protocol: `GET /api/agent`, `POST /api/agent/chat` and, when it needs them, `GET /api/agent/artifact` and `POST /api/agent/files`. */
export function localAgent({ selected, open, ...own }: Local): AgentAdapter {
  const agent: AgentAdapter = {
    ...own,
    async status(who) {
      const { model, skills, acts, files } = await aboutAgent(agent, who, AbortSignal.timeout(STATUS_MS));
      return { up: true, modelReady: model.ready, skills, acts, files, model: model.name, message: model.message || undefined };
    },
    async result(kind, key, who) {
      const name = agentNames(say)[own.id];
      return inTime(name, RESULT_MS, (signal) => askAgent(`${own.url()}/api/agent/artifact?${new URLSearchParams({ kind, key })}`, name, z.object({ name: artifactTitle, content: CARDS[kind] }), { headers: who.headers, signal }));
    },
    async takeFile(name, content, who, stop) {
      const agentName = agentNames(say)[own.id];
      return inTime(agentName, UPLOAD_MS, async (signal) => {
        const response = await reach(`${own.url()}/api/agent/files?${new URLSearchParams({ name })}`, agentName, { method: "POST", headers: { ...who.headers, "Content-Type": "application/octet-stream" }, body: content, duplex: "half", signal } as RequestInit);
        return (await answerOf(response, agentName, z.object({ id: text.min(1).max(200) }))).id;
      }, stop);
    },
    async run({ runId, thread, text, files, act, context, skills, who, writer, step, signal }) {
      const name = agentNames(say)[own.id];
      const last = lastCard(thread, own.id);
      const response = await reach(`${own.url()}/api/agent/chat`, name, {
        method: "POST", headers: { ...who.headers, [RUN_HEADER]: runId, "Content-Type": "application/json" }, body: JSON.stringify({ text, last: last?.data ?? null, selected: selected?.(context), open: open?.(context), artifact: last?.artifact?.key, ...(skills.length && { skills }), ...(files.length && { files: files.map(({ id, name }) => ({ id, name })) }), act }), signal,
      });
      if (response.status === 404) throw new AgentProblem(say(`Agent „${name}” działa w starej wersji, bez czatu dla huba. Zaktualizuj go i uruchom ponownie.`, `The agent “${name}” runs in an old version, without a chat for the hub. Update it and start it again.`));
      if (!response.ok || !response.body) throw await problemFrom(response, name);
      const failed = await passOn(response.body, name, writer, step).catch((error) => {
        if (signal.aborted || error instanceof AgentProblem) throw error;
        throw new AgentProblem(say(`Agent „${name}” przerwał odpowiedź w połowie. Spróbuj ponownie.`, `The agent “${name}” broke off in the middle of the answer. Try again.`), { cause: error });
      });
      if (failed.length) throw new AgentProblem(failed.join(" "));
    },
  };
  return agent;
}
