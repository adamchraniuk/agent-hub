import { say } from "language";
import type { AgentAbout } from "../agents/protocol";
import { type AgentGraph, hops, linked } from "agent-graph";
import type { AgentId, GraphSource, GraphStep, GraphView, RunRecord, RunStep } from "../contract";
import type { HubStore } from "../store/db";
import { hubGraph, hubSteps } from "./hub";

/** An agent can change after a run was saved, so steps that its graph no longer has are left out. */
const toGraphStep = (graph: AgentGraph, { title, detail, tone, path, ms }: RunStep): GraphStep => ({ title, detail, tone, ms, hops: hops(path).filter((h) => linked(graph, h)) });

const RUNS = 40;
const EXAMPLE = "example";

/** The replay for the hub itself, or for one agent, drawn on the graph that the agent sent. */
export async function runGraph(store: HubStore, id: "hub" | Exclude<AgentId, "northdesk">, wanted: string | null, agent?: Pick<AgentAbout, "graph" | "example">): Promise<GraphView> {
  const { graph, example } = agent ?? { graph: hubGraph, example: null };
  const runs = (await store.runs({ agentId: id === "hub" ? undefined : id })).filter((r) => id === "hub" || r.steps.length);
  const listed = runs.slice(0, RUNS);
  const asked = runs.find((r) => `run:${r.id}` === wanted);
  if (asked && !listed.includes(asked)) listed.push(asked);
  const titles = await store.titles(listed.map((r) => r.conversationId));
  const item = (r: RunRecord) => ({ value: `run:${r.id}`, label: titles.get(r.conversationId) ?? say("Rozmowa", "Conversation"), at: r.startedAt });
  const sources: GraphSource[] = [
    ...(listed.length ? [{ group: say("Twoje przebiegi", "Your runs"), items: listed.map(item) }] : []),
    ...(example ? [{ group: say("Przykład", "Example"), items: [{ value: EXAMPLE, label: say("Prawdziwy przebieg z projektu", "A real run from the project"), at: example.date }] }] : []),
  ];
  const run = asked ?? (example && wanted === EXAMPLE ? undefined : listed[0]);
  if (run) return { graph, sources, source: `run:${run.id}`, steps: (id === "hub" ? hubSteps(run) : run.steps).map((s) => toGraphStep(graph, s)) };
  if (example) return { graph, sources, source: EXAMPLE, steps: example.steps.map((s) => toGraphStep(graph, s)) };
  return { graph, sources, source: "", steps: [], note: say("Nie ma jeszcze przebiegu. Napisz coś w czacie, a tu odtworzysz jego kroki.", "There is no run yet. Write something in the chat, and you can replay its steps here.") };
}
