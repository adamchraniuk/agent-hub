import type { AgentAbout } from "../agents/protocol";
import type { AgentGraph, AgentId, GraphSource, GraphStep, GraphView, RunRecord, RunStep } from "../contract";
import type { HubStore } from "../store/db";
import { hubGraph, hubSteps } from "./hub";

export const hops = (path: string[]) => path.slice(1).flatMap((to, i) => (path[i] === to ? [] : [{ from: path[i]!, to }]));
const linked = (graph: AgentGraph, from: string, to: string) => graph.edges.some((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from));
/** An agent can change after a run was saved, so steps that its graph no longer has are left out. */
const toGraphStep = (graph: AgentGraph, { title, detail, tone, path, ms }: RunStep): GraphStep => ({ title, detail, tone, ms, hops: hops(path).filter((h) => linked(graph, h.from, h.to)) });

const RUNS = 40;
const EXAMPLE = "example";

/** The replay for the hub itself, or for one agent, drawn on the graph that the agent sent. */
export function runGraph(store: HubStore, id: "hub" | Exclude<AgentId, "northdesk">, wanted: string | null, agent?: Pick<AgentAbout, "graph" | "example">): GraphView {
  const { graph, example } = agent ?? { graph: hubGraph, example: null };
  const titles = new Map(store.conversations().map((c) => [c.id, c.title]));
  const runs = store.runs({ agentId: id === "hub" ? undefined : id }).filter((r) => id === "hub" || r.steps.length);
  const listed = runs.slice(0, RUNS);
  const asked = runs.find((r) => `run:${r.id}` === wanted);
  if (asked && !listed.includes(asked)) listed.push(asked);
  const item = (r: RunRecord) => ({ value: `run:${r.id}`, label: titles.get(r.conversationId) ?? "Rozmowa", at: r.startedAt });
  const sources: GraphSource[] = [
    ...(listed.length ? [{ group: "Twoje przebiegi", items: listed.map(item) }] : []),
    ...(example ? [{ group: "Przykład", items: [{ value: EXAMPLE, label: "Prawdziwy przebieg z projektu", at: example.date }] }] : []),
  ];
  const run = asked ?? (example && wanted === EXAMPLE ? undefined : listed[0]);
  if (run) return { graph, sources, source: `run:${run.id}`, steps: (id === "hub" ? hubSteps(run) : run.steps).map((s) => toGraphStep(graph, s)) };
  if (example) return { graph, sources, source: EXAMPLE, steps: example.steps.map((s) => toGraphStep(graph, s)) };
  return { graph, sources, source: "", steps: [], note: "Nie ma jeszcze przebiegu. Napisz coś w czacie, a tu odtworzysz jego kroki." };
}
