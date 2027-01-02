import { say } from "language";
import { parseJsonEventStream, uiMessageChunkSchema } from "ai";
import { RUN_HEADER } from "model-usage";
import { z } from "zod";
import { config } from "../config";
import type { Acting, AgentAdapter, GraphView, HubMessage, RunStep } from "../contract";
import { AgentProblem, askAgent, NothingSent, problemFrom, reach } from "../http";
import { INTERNAL_TOOLS } from "@/components/northdeskNames";

const NAME = "Northdesk";
/** The agent's own limit for one chat. */
const MAX_THREAD = 60;

const unfinished = (part: HubMessage["parts"][number], isLast: boolean) => "state" in part && (part.state === "input-streaming" || part.state === "input-available" || ((part.state === "approval-requested" || part.state === "approval-responded") && !isLast));

/** Tool and approval parts must reach the agent unchanged: it checks the approval against them. A stopped answer may leave a call without a result, which no model accepts, or an old approval, which must never run its tool later. */
export const forNorthdesk = (thread: HubMessage[]) =>
  thread.map(({ metadata: _, ...message }, i) => ({ ...message, parts: message.parts.filter((p) => !p.type.startsWith("data-") && !unfinished(p, i === thread.length - 1)) }))
    .filter((m) => m.parts.some((p) => p.type !== "step-start"));

const loop = (tool: string) => ["agentLoop", tool, "agentLoop"];

const batch = z.looseObject({
  id: z.string(), createdAt: z.string(), status: z.string(), runs: z.number(), passed: z.number(), isBaseline: z.boolean().optional(),
  meta: z.looseObject({ promptHash: z.string().optional(), toolsHash: z.string().optional(), model: z.string().optional() }),
});
const agreement = z.array(z.looseObject({ judge: z.looseObject({ model: z.string() }), ruleId: z.string(), compared: z.number(), agreed: z.number(), undecided: z.number() }));

const hop = z.object({ from: z.string(), to: z.string() });
const flowStep = z.looseObject({ title: z.string(), detail: z.string().optional(), tone: z.enum(["ok", "error", "denied"]).optional(), hops: z.array(hop), turn: z.number().optional(), input: z.unknown().optional(), output: z.unknown().optional(), error: z.string().optional() });
const flow = z.looseObject({
  width: z.number(), height: z.number(),
  groups: z.array(z.object({ id: z.string(), label: z.string(), x: z.number(), y: z.number(), width: z.number(), height: z.number() })),
  nodes: z.array(z.object({
    id: z.string(), label: z.string(), sub: z.string().optional(), kind: z.enum(["actor", "ui", "route", "agent", "model", "tool", "state", "storage"]), x: z.number(), y: z.number(),
    what: z.string(), code: z.array(z.string()), modelText: z.string().optional(), needsApproval: z.boolean().optional(),
  })),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string(), secondary: z.boolean().optional() })),
  presets: z.array(z.looseObject({ id: z.string(), label: z.string(), description: z.string(), steps: z.array(flowStep) })),
});
const recorded = z.looseObject({ items: z.array(z.looseObject({ id: z.string(), title: z.string(), startedAt: z.string() })) });
const replay = z.looseObject({ steps: z.array(flowStep), conversation: z.looseObject({ turns: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })) }) });
export const northdeskConversation = (hubConversationId: string) => `conversation:CH-${hubConversationId}`;

/** The agent draws its own graph and replays its own conversations; the hub only shows them. */
export async function northdeskGraph(wanted: string | null, { headers }: Acting): Promise<GraphView> {
  const base = `${config.northdesk()}/api`;
  const newest = async (source: string) => (await askAgent(`${base}/quality/conversations?source=${source}`, NAME, recorded, { headers })).items.map((c) => ({ value: `conversation:${c.id}`, label: c.title, at: c.startedAt }));
  const [found, chats, samples] = await Promise.all([askAgent(`${base}/flow`, NAME, flow, { headers }), newest("chat"), newest("sample")]);
  const graph = {
    width: found.width, height: found.height, groups: found.groups, nodes: found.nodes, edges: found.edges,
  };
  const sources = [
    { group: say("Rozmowy z agentem", "Conversations with the agent"), items: chats },
    { group: say("Rozmowy przykładowe", "Sample conversations"), items: samples },
    { group: say("Inne przepływy", "Other flows"), items: found.presets.map((p) => ({ value: `preset:${p.id}`, label: p.label })) },
  ].filter((s) => s.items.length);
  const source = wanted ?? sources[0]?.items[0]?.value ?? "";
  const preset = found.presets.find((p) => `preset:${p.id}` === source);
  if (preset) return { graph, sources, source, steps: preset.steps, note: preset.description };
  if (!source.startsWith("conversation:")) return { graph, sources, source: "", steps: [], note: say("Wybierz rozmowę, żeby odtworzyć jej kroki.", "Choose a conversation to replay its steps.") };
  try {
    const { steps, conversation } = await askAgent(`${base}/flow/conversations/${encodeURIComponent(source.slice("conversation:".length))}`, NAME, replay, { headers });
    const said = (turn?: number) => { const t = turn === undefined ? undefined : conversation.turns[turn]; return t?.type === "message" ? t.text : undefined; };
    return { graph, sources, source, steps: steps.map(({ turn, ...step }) => ({ ...step, detail: said(turn) ?? step.detail })) };
  } catch (error) {
    if (!(error instanceof AgentProblem)) throw error;
    return { graph, sources, source: "", steps: [], note: say("Northdesk nie ma zapisu tej rozmowy.", "Northdesk has no record of this conversation.") };
  }
}

export const northdesk: AgentAdapter = {
  id: "northdesk",
  url: config.northdesk,
  offers: {
    pl: "zamawia papier, tonery i artykuły biurowe, sprawdza cenę, stan i termin dostawy, dobiera toner do drukarki",
    en: "orders paper, toner and office supplies, checks price, stock and delivery date, finds the toner for a printer",
  },
  description: "Sales assistant of an office-supplies wholesaler: paper, toner and ink, folders, staples, printers and other office goods. Checks price, stock and delivery dates, finds the consumable that fits a device, shows past orders, sends and changes order requests.",
  examples: {
    pl: ["Potrzebuję 30 ryz papieru A4", "Jaki toner pasuje do Brother HL-L2350DW?", "Pokaż moje ostatnie zamówienia"],
    en: ["I need 30 reams of A4 paper", "Which toner fits a Brother HL-L2350DW?", "Show my recent orders"],
  },
  notFor: ["questions about invoices, costs or sales of a company, also of Northdesk itself", "choosing parts for a desktop computer", "plots of land, houses and gardens"],

  async status({ headers }) {
    const { chatAvailable, acceptsSkills } = await askAgent(`${config.northdesk()}/api/config`, NAME, z.looseObject({ chatAvailable: z.boolean(), acceptsSkills: z.boolean().optional() }), { headers, signal: AbortSignal.timeout(3000) });
    return { up: true, modelReady: chatAvailable, skills: acceptsSkills, message: chatAvailable ? undefined : say("Agent działa, ale nie ma ustawionego modelu.", "The agent is running, but it has no model set.") };
  },

  async run({ runId, conversationId, thread, skills, who, writer, step, signal }) {
    if (thread.length > MAX_THREAD) throw new AgentProblem(say("Ta rozmowa z Northdesk jest już za długa. Zacznij nową rozmowę.", "This conversation with Northdesk is too long now. Start a new one."));
    const response = await reach(`${config.northdesk()}/api/chat`, NAME, {
      method: "POST", headers: { ...who.headers, [RUN_HEADER]: runId, "Content-Type": "application/json" }, body: JSON.stringify({ id: conversationId, messages: forNorthdesk(thread), ...(skills.length && { skills }) }), signal,
    });
    if (!response.ok || !response.body) {
      const refused = await problemFrom(response, NAME);
      const confirmed = (thread.at(-1)?.parts ?? []).flatMap((p) => ("approval" in p && p.state === "approval-responded" && p.approval.approved ? [p.toolCallId] : []));
      if (response.status !== 409 || !confirmed.length) throw refused;
      for (const toolCallId of confirmed) writer.write({ type: "tool-output-error", toolCallId, errorText: JSON.stringify({ code: "card_expired", message: refused.message }) });
      throw new NothingSent(refused.message);
    }

    step({ title: say("Rozmowa trafia do agenta", "The conversation goes to the agent"), path: ["customer", "salesUi", "chatRoute", "agentLoop", "chatModel", "agentLoop"] });
    const tools = new Map<string, { name: string; at: number }>();
    for (const part of thread.at(-1)?.parts ?? []) if ("toolCallId" in part) tools.set(part.toolCallId, { name: part.type.replace(/^tool-/, ""), at: performance.now() });
    const done = (id: string, rest: Pick<RunStep, "tone" | "detail">) => {
      const tool = tools.get(id);
      if (tool && !INTERNAL_TOOLS.has(tool.name)) step({ title: tool.name, path: loop(tool.name), ms: rest.tone === "denied" ? null : Math.round(performance.now() - tool.at), ...rest });
    };
    const failed: string[] = [];
    const chunks = parseJsonEventStream({ stream: response.body, schema: uiMessageChunkSchema }) as unknown as AsyncIterable<{ success: true; value: z.infer<never> } | { success: false }>;
    for await (const parsed of chunks) {
      if (!parsed.success) throw new AgentProblem(say("Northdesk odpowiedział w nieznanym formacie.", "Northdesk answered in an unknown format."));
      const chunk = parsed.value as Parameters<typeof writer.write>[0];
      // The hub opens and closes the message itself, because it adds its own parts and metadata.
      if (chunk.type === "start" || chunk.type === "finish") continue;
      if (chunk.type === "tool-input-available") tools.set(chunk.toolCallId, { name: chunk.toolName, at: performance.now() });
      if (chunk.type === "tool-output-available") done(chunk.toolCallId, { tone: "ok" });
      if (chunk.type === "tool-output-error") done(chunk.toolCallId, { tone: "error", detail: say("Narzędzie odmówiło albo zgłosiło błąd.", "The tool refused or reported an error.") });
      if (chunk.type === "tool-output-denied") done(chunk.toolCallId, { tone: "denied", detail: say("Odrzucone na karcie.", "Refused on the card.") });
      if (chunk.type === "tool-approval-request" && !chunk.isAutomatic) done(chunk.toolCallId, { tone: undefined, detail: say("Czeka na potwierdzenie w czacie.", "Waits for confirmation in the chat.") });
      if (chunk.type === "error") failed.push(chunk.errorText);
      else writer.write(chunk);
    }
    if (failed.length) throw new AgentProblem(say("Northdesk nie dokończył odpowiedzi. Spróbuj ponownie za chwilę.", "Northdesk did not finish the answer. Try again in a moment."));
  },

  async evals({ headers }) {
    const [batches, rows] = await Promise.all([
      askAgent(`${config.northdesk()}/api/scenarios/batches`, NAME, z.array(batch), { headers }),
      askAgent(`${config.northdesk()}/api/quality/agreement`, NAME, agreement, { headers }),
    ]);
    const finished = batches.filter((b) => b.status === "finished").toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
    return [
      { source: "northdesk", title: say("Scenariusze", "Scenarios"), runs: true, ...(!finished.length && { missing: say("Nie ma jeszcze zakończonego uruchomienia scenariuszy.", "No run of the scenarios has finished yet.") }), meta: say("Każdy wiersz to jedno uruchomienie całego zestawu.", "Each row is one run of the whole set."),
        rows: finished.slice(0, 12).map((b) => ({ subject: `${b.id}${b.isBaseline ? say(" · punkt odniesienia", " · baseline") : ""}`, passed: b.passed, total: b.runs, note: [b.meta.model, `prompt ${b.meta.promptHash ?? "?"}`, say(`narzędzia ${b.meta.toolsHash ?? "?"}`, `tools ${b.meta.toolsHash ?? "?"}`)].join(" · ") })) },
      { source: "northdesk", title: say("Zgodność sędziego z oceną człowieka", "Agreement of the judge with a person"), ...(rows.length
        ? { rows: rows.map((r) => ({ subject: r.ruleId, passed: r.agreed, total: r.compared, note: say(`${r.judge.model} · bez werdyktu: ${r.undecided}`, `${r.judge.model} · without a verdict: ${r.undecided}`) })) }
        : { missing: say("Nie ma jeszcze rozmów, które ocenił i sędzia, i człowiek.", "There are no conversations yet that both the judge and a person have marked.") }) },
    ];
  },
};
