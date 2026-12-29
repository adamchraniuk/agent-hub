import type { AgentGraph } from "../contract";

type EdgeRow = [from: string, to: string, label?: string, rare?: "rare" | "", via?: number];
export const define = ({ edges, ...graph }: Omit<AgentGraph, "edges"> & { edges: EdgeRow[] }): AgentGraph => ({
  ...graph,
  edges: edges.map(([from, to, label, rare, via]) => ({ from, to, label, secondary: !!rare, via })),
});
