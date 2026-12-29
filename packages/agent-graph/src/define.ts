import { NODE } from "./geometry";
import type { AgentGraph, GraphHop } from "./types";

type EdgeRow = [from: string, to: string, label?: string, rare?: "rare" | "", via?: number];

/** A graph with its links written as short rows. */
export const define = ({ edges, ...graph }: Omit<AgentGraph, "edges"> & { edges: EdgeRow[] }): AgentGraph => ({
  ...graph,
  edges: edges.map(([from, to, label, rare, via]) => ({ from, to, label, secondary: !!rare, via })),
});

export const hops = (path: string[]): GraphHop[] => path.slice(1).flatMap((to, i) => (path[i] === to ? [] : [{ from: path[i]!, to }]));

export const linked = (graph: AgentGraph, { from, to }: GraphHop): boolean => graph.edges.some((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from));

/** What is wrong with a graph, for the tests of the app that describes it. */
export function problems({ nodes, edges, width, height }: AgentGraph): string[] {
  const ids = new Set(nodes.map((n) => n.id));
  const pairs = edges.map((e) => [e.from, e.to].toSorted().join(" - "));
  return [
    ...nodes.filter((n, i) => nodes.findIndex((other) => other.id === n.id) !== i).map((n) => `${n.id} is there twice`),
    ...nodes.filter((n) => n.x < NODE.width / 2 || n.x > width - NODE.width / 2 || n.y < NODE.height / 2 || n.y > height - NODE.height / 2).map((n) => `${n.id} is off the canvas`),
    ...nodes.flatMap((a, i) => nodes.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < NODE.width && Math.abs(a.y - b.y) < NODE.height).map((b) => `${a.id} overlaps ${b.id}`)),
    ...edges.filter((e) => !ids.has(e.from) || !ids.has(e.to)).map((e) => `${e.from} - ${e.to} joins a box that does not exist`),
    ...pairs.filter((pair, i) => pairs.indexOf(pair) !== i).map((pair) => `${pair} is linked twice`),
  ];
}
