"use client";

import { type KeyboardEvent, useMemo, useState } from "react";
import { NODE } from "./geometry";
import type { AgentGraph, GraphHop } from "./types";
import { draw, highlight, linkName, nodeName } from "./view";

interface Props {
  graph: AgentGraph;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Hops of the current step already walked, the active one last. */
  walked: GraphHop[];
  /** Restarts the moving dot when the same link is walked twice in a row. */
  hopKey: string | number;
}

export function GraphCanvas({ graph, selected, onSelect, walked, hopKey }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const drawing = useMemo(() => draw(graph), [graph]);
  const { active, linkClass, nodeClass } = highlight(drawing, { focus: hovered ?? selected, selected, walked });
  const toggle = (id: string) => onSelect(selected === id ? null : id);
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    toggle(id);
  };
  return (
    <svg className="agent-graph" viewBox={`0 0 ${graph.width} ${graph.height}`} role="group" aria-label="How the agent works" onClick={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
      <defs><marker id="agent-graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" className="arrow-head" /></marker></defs>
      {graph.groups.map((g) => <g key={g.id}><rect x={g.x} y={g.y} width={g.width} height={g.height} rx={14} className="group" /><text x={g.x + 12} y={g.y + 18} className="group-label">{g.label}</text></g>)}
      {drawing.links.map((l) => <path key={l.key} d={l.d} className={linkClass(l)}><title>{linkName(l)}</title></path>)}
      {active && (
        <g>
          <path d={active.d} className="hop-line" markerEnd="url(#agent-graph-arrow)" />
          <circle key={hopKey} r={6} className="packet"><animateMotion ref={(el: SVGElement | null) => { (el as SVGAnimationElement | null)?.beginElement(); }} path={active.d} dur="0.55s" begin="indefinite" fill="freeze" /></circle>
        </g>
      )}
      {graph.nodes.map((n) => (
        <g key={n.id} transform={`translate(${n.x - NODE.width / 2}, ${n.y - NODE.height / 2})`} tabIndex={0} role="button" aria-pressed={n.id === selected} aria-label={nodeName(n)} className={nodeClass(n)}
          onClick={() => toggle(n.id)} onKeyDown={(e) => onKey(e, n.id)} onMouseEnter={() => setHovered(n.id)} onMouseLeave={() => setHovered(null)} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setHovered(n.id); }} onBlur={() => setHovered(null)}>
          <rect width={NODE.width} height={NODE.height} rx={n.kind === "actor" ? NODE.height / 2 : 9} className="body" />
          {n.kind === "storage" && <line x1={0} x2={NODE.width} y1={9} y2={9} className="storage-lid" />}
          <text x={NODE.width / 2} y={n.sub ? 21 : 29} className="label">{n.label}</text>
          {n.sub && <text x={NODE.width / 2} y={37} className="sublabel">{n.sub}</text>}
          {n.needsApproval && <g className="approval-mark" transform={`translate(${NODE.width - 10}, 0)`}><circle r={8} /><path d="M -3.5 0 L -1 2.5 L 3.5 -2.5" /></g>}
        </g>
      ))}
      {active?.label && <text className="hop-label" x={active.mid.x} y={active.mid.y - 10}>{active.label}</text>}
    </svg>
  );
}
