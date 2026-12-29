import { edgeKey, linkShape, type Shape, sidePorts } from "./geometry";
import type { AgentGraph, GraphEdge, GraphHop, GraphNode } from "./types";

const names = (...all: (string | false | undefined)[]) => all.filter(Boolean).join(" ");

export interface Link extends GraphEdge {
  key: string;
  d: string;
}
export interface Drawing {
  links: Link[];
  /** The way from one box to another, in the direction of the walk. */
  way(link: GraphEdge, hop: GraphHop): Shape | null;
}

export function draw(graph: AgentGraph): Drawing {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const ports = sidePorts(graph.nodes, graph.edges);
  const way = (link: GraphEdge, { from, to }: GraphHop) => {
    const [a, b] = [byId.get(from), byId.get(to)];
    return a && b ? linkShape(a, b, graph.nodes, ports.get(`${from}@${to}`) ?? 0, ports.get(`${to}@${from}`) ?? 0, link.via) : null;
  };
  return {
    way,
    links: graph.edges.flatMap((e) => {
      const shape = way(e, e);
      return shape ? [{ ...e, key: `${e.from}>${e.to}`, d: shape.d }] : [];
    }),
  };
}

/** What stands out now: the box under the pointer or chosen, with its neighbours, and the way that a replay has walked. */
export function highlight({ links, way }: Drawing, { focus, selected, walked }: { focus?: string | null; selected?: string | null; walked: GraphHop[] }) {
  const near = focus ? new Set([focus, ...links.flatMap((l) => (l.from === focus ? [l.to] : l.to === focus ? [l.from] : []))]) : null;
  const walkedLinks = new Set(walked.map((h) => edgeKey(h.from, h.to)));
  const walkedNodes = new Set(walked.flatMap((h) => [h.from, h.to]));
  const hop = walked.at(-1);
  const link = hop && links.find((l) => edgeKey(l.from, l.to) === edgeKey(hop.from, hop.to));
  const shape = hop && link ? way(link, hop) : null;
  return {
    active: shape && link && hop ? { ...shape, label: link.from === hop.from ? link.label : "returns" } : null,
    linkClass(l: Link): string {
      const touches = !!focus && (l.from === focus || l.to === focus);
      const isWalked = walkedLinks.has(edgeKey(l.from, l.to));
      return names("edge", l.secondary && "secondary", touches && "focus", isWalked && "walked", ((near && !touches) || (walked.length > 0 && !isWalked && !touches)) && "dim");
    },
    nodeClass(n: GraphNode): string {
      const dim = near ? !near.has(n.id) : walked.length > 0 && !walkedNodes.has(n.id);
      return names("node", `kind-${n.kind}`, n.id === selected && "selected", walkedNodes.has(n.id) && "walked", hop?.to === n.id && "active", dim && "dim");
    },
  };
}

export const nodeName = (n: GraphNode): string => (n.sub ? `${n.label}, ${n.sub}` : n.label);
export const linkName = (l: Link): string => `${l.from} → ${l.to}${l.label ? `: ${l.label}` : ""}`;
