"use client";

import { type KeyboardEvent, useMemo, useState } from "react";
import { edgeKey, linkShape, NODE, sidePorts } from "./graphGeometry";
import type { AgentGraph, GraphEdge, GraphStep } from "@/lib/contract";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

interface Props {
  graph: AgentGraph;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Hops of the current step already walked, the active one last. */
  walked: GraphStep["hops"];
  /** Restarts the moving dot when the same link is walked twice in a row. */
  hopKey: string;
}

export function GraphCanvas({ graph, selected, onSelect, walked, hopKey }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const { edges, shape } = useMemo(() => {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const ports = sidePorts(graph.nodes, graph.edges);
    const shape = (edge: GraphEdge, from: string, to: string) => {
      const [a, b] = [byId.get(from), byId.get(to)];
      return a && b && linkShape(a, b, graph.nodes, ports.get(`${from}@${to}`) ?? 0, ports.get(`${to}@${from}`) ?? 0, edge.via);
    };
    return { shape, edges: graph.edges.flatMap((e) => { const s = shape(e, e.from, e.to); return s ? [{ ...e, key: edgeKey(e.from, e.to), d: s.d }] : []; }) };
  }, [graph]);

  const focus = hovered ?? selected;
  const near = focus ? new Set([focus, ...graph.edges.flatMap((e) => (e.from === focus ? [e.to] : e.to === focus ? [e.from] : []))]) : null;
  const walkedLinks = new Set(walked.map((h) => edgeKey(h.from, h.to)));
  const walkedNodes = new Set(walked.flatMap((h) => [h.from, h.to]));
  const hop = walked.at(-1);
  const link = hop && edges.find((e) => e.key === edgeKey(hop.from, hop.to));
  const active = hop && link && shape(link, hop.from, hop.to);
  const label = active && (link.from === hop.from ? link.label : "wraca");

  const toggle = (id: string) => onSelect(selected === id ? null : id);
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    toggle(id);
  };
  return (
    <svg className="flow-graph" viewBox={`0 0 ${graph.width} ${graph.height}`} role="group" aria-label="Budowa agenta" onClick={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
      <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" className="arrow-head" /></marker></defs>
      {graph.groups.map((g) => <g key={g.id}><rect x={g.x} y={g.y} width={g.width} height={g.height} rx={14} className="group" /><text x={g.x + 12} y={g.y + 18} className="group-label">{g.label}</text></g>)}
      {edges.map((e) => {
        const touches = !!focus && (e.from === focus || e.to === focus);
        const isWalked = walkedLinks.has(e.key);
        return <path key={`${e.from}>${e.to}`} d={e.d} className={cx("edge", e.secondary && "secondary", touches && "focus", isWalked && "walked", ((near && !touches) || (walked.length > 0 && !isWalked && !touches)) && "dim")}>{e.label && <title>{e.label}</title>}</path>;
      })}
      {active && (
        <g>
          <path d={active.d} className="hop-line" markerEnd="url(#flow-arrow)" />
          <circle key={hopKey} r={6} className="packet"><animateMotion ref={(el: SVGElement | null) => { (el as SVGAnimationElement | null)?.beginElement(); }} path={active.d} dur="0.55s" begin="indefinite" fill="freeze" /></circle>
        </g>
      )}
      {graph.nodes.map((n) => (
        <g key={n.id} transform={`translate(${n.x - NODE.width / 2}, ${n.y - NODE.height / 2})`} tabIndex={0} role="button" aria-pressed={n.id === selected} aria-label={n.sub ? `${n.label}, ${n.sub}` : n.label}
          className={cx("node", `kind-${n.kind}`, n.id === selected && "selected", walkedNodes.has(n.id) && "walked", hop?.to === n.id && "active", (near ? !near.has(n.id) : walked.length > 0 && !walkedNodes.has(n.id)) && "dim")}
          onClick={() => toggle(n.id)} onKeyDown={(e) => onKey(e, n.id)} onMouseEnter={() => setHovered(n.id)} onMouseLeave={() => setHovered(null)} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setHovered(n.id); }} onBlur={() => setHovered(null)}>
          <rect width={NODE.width} height={NODE.height} rx={n.kind === "actor" ? NODE.height / 2 : 9} className="body" />
          {n.kind === "storage" && <line x1={0} x2={NODE.width} y1={9} y2={9} className="storage-lid" />}
          <text x={NODE.width / 2} y={n.sub ? 21 : 29} className="label">{n.label}</text>
          {n.sub && <text x={NODE.width / 2} y={37} className="sublabel">{n.sub}</text>}
          {n.needsApproval && <g className="approval-mark" transform={`translate(${NODE.width - 10}, 0)`}><circle r={8} /><path d="M -3.5 0 L -1 2.5 L 3.5 -2.5" /></g>}
        </g>
      ))}
      {active && label && <text className="hop-label" x={active.mid.x} y={active.mid.y - 10}>{label}</text>}
    </svg>
  );
}
