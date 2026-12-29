export type GraphNodeKind = "actor" | "ui" | "route" | "agent" | "model" | "tool" | "state" | "storage" | "outside";

export interface GraphNode {
  id: string;
  label: string;
  sub?: string;
  kind: GraphNodeKind;
  /** Centre of the box. */
  x: number;
  y: number;
  what?: string;
  /** Paths in the repository, optionally with `#L<line>`. */
  code?: string[];
  /** What the agent's model reads about this tool. */
  modelText?: string;
  /** Runs only after a person confirms it. */
  needsApproval?: boolean;
}

export interface GraphEdge {
  from: string;
  to: string;
  label?: string;
  /** Used only in some cases. */
  secondary?: boolean;
  /** The height at which the link crosses a column of boxes, so that it does not run behind them. */
  via?: number;
}

export interface GraphGroup {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AgentGraph {
  width: number;
  height: number;
  groups: GraphGroup[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphHop {
  from: string;
  to: string;
}
