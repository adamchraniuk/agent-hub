import type { GraphEdge, GraphNode } from "@/lib/contract";

export const NODE = { width: 176, height: 48 };
export const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

interface Point { x: number; y: number }
export interface Shape { d: string; mid: Point }

function cubic(start: Point, c1: Point, c2: Point, end: Point): Shape {
  return { d: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`, mid: { x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8, y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8 } };
}

export function linkShape(from: GraphNode, to: GraphNode, nodes: GraphNode[], fromPort: number, toPort: number, via?: number): Shape {
  if (Math.abs(from.x - to.x) < 1) {
    const [top, bottom] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
    if (nodes.some((n) => Math.abs(n.x - from.x) < 1 && n.y > top && n.y < bottom)) {
      const x = from.x - NODE.width / 2;
      const edge = Math.max(0, ...nodes.filter((n) => n.x + NODE.width / 2 < x).map((n) => n.x + NODE.width / 2));
      const bulge = Math.min(70, 24 + (bottom - top) / 8, (x - edge - 4) / 0.75);
      return cubic({ x, y: from.y }, { x: x - bulge, y: from.y }, { x: x - bulge, y: to.y }, { x, y: to.y });
    }
    const half = Math.sign(to.y - from.y) * (NODE.height / 2);
    return { d: `M ${from.x} ${from.y + half} L ${to.x} ${to.y - half}`, mid: { x: from.x, y: (from.y + to.y) / 2 } };
  }
  const side = Math.sign(to.x - from.x);
  const start = { x: from.x + (side * NODE.width) / 2, y: from.y + fromPort };
  const end = { x: to.x - (side * NODE.width) / 2, y: to.y + toPort };
  if (via !== undefined) {
    const [low, high] = [Math.min(start.x, end.x), Math.max(start.x, end.x)];
    const column = nodes.filter((n) => n.x > low && n.x < high).map((n) => n.x);
    const near = Math.min(...column) - NODE.width / 2 - 8;
    const far = Math.max(...column) + NODE.width / 2 + 8;
    const [a, b] = side > 0 ? [near, far] : [far, near];
    return { d: `M ${start.x} ${start.y} C ${(start.x + a) / 2} ${start.y}, ${(start.x + a) / 2} ${via}, ${a} ${via} L ${b} ${via} C ${(b + end.x) / 2} ${via}, ${(b + end.x) / 2} ${end.y}, ${end.x} ${end.y}`, mid: { x: (a + b) / 2, y: via } };
  }
  const pull = Math.max(30, Math.abs(end.x - start.x) / 2) * side;
  return cubic(start, { x: start.x + pull, y: start.y }, { x: end.x - pull, y: end.y }, end);
}

/** Links on one side of a box are spread, so that they do not run on top of each other. */
export function sidePorts(nodes: GraphNode[], edges: GraphEdge[]): Map<string, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const sides = new Map<string, { key: string; other: GraphNode }[]>();
  const attach = (node: GraphNode, other: GraphNode) => {
    const side = `${node.id}:${other.x > node.x}`;
    sides.set(side, [...(sides.get(side) ?? []), { key: `${node.id}@${other.id}`, other }]);
  };
  for (const e of edges) {
    const [from, to] = [byId.get(e.from), byId.get(e.to)];
    if (!from || !to || Math.abs(from.x - to.x) < 1) continue;
    attach(from, to);
    attach(to, from);
  }
  return new Map([...sides.values()].flatMap((links) => {
    const spread = Math.min(NODE.height - 16, (links.length - 1) * 6);
    return links.toSorted((a, b) => a.other.y - b.other.y || a.other.x - b.other.x)
      .map(({ key }, i): [string, number] => [key, links.length === 1 ? 0 : -spread / 2 + (i * spread) / (links.length - 1)]);
  }));
}
