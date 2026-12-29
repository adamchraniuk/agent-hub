import type { FlowEdge, FlowNode } from "../../shared/types.ts";

export const NODE_WIDTH = 176;
export const NODE_HEIGHT = 48;

export type Point = { x: number; y: number };

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function cubic(start: Point, c1: Point, c2: Point, end: Point) {
  return {
    d: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`,
    mid: { x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8, y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8 },
  };
}

export function linkGeometry(
  from: FlowNode,
  to: FlowNode,
  nodes: FlowNode[],
  fromOffset = 0,
  toOffset = 0,
): { d: string; mid: Point } {
  const halfWidth = NODE_WIDTH / 2;
  const halfHeight = NODE_HEIGHT / 2;
  if (Math.abs(from.x - to.x) < 1) {
    const top = Math.min(from.y, to.y);
    const bottom = Math.max(from.y, to.y);
    const blocked = nodes.some((node) => Math.abs(node.x - from.x) < 1 && node.y > top && node.y < bottom);
    if (!blocked) {
      const direction = Math.sign(to.y - from.y);
      const start = { x: from.x, y: from.y + direction * halfHeight };
      const end = { x: to.x, y: to.y - direction * halfHeight };
      return { d: `M ${start.x} ${start.y} L ${end.x} ${end.y}`, mid: { x: start.x, y: (start.y + end.y) / 2 } };
    }
    const x = from.x - halfWidth;
    const bulge = Math.min(70, 24 + (bottom - top) / 8);
    return cubic({ x, y: from.y }, { x: x - bulge, y: from.y }, { x: x - bulge, y: to.y }, { x, y: to.y });
  }
  const direction = Math.sign(to.x - from.x);
  const startX = from.x + direction * halfWidth;
  const endX = to.x - direction * halfWidth;
  const pull = Math.max(30, Math.abs(endX - startX) / 2);
  const startY = from.y + fromOffset;
  const endY = to.y + toOffset;
  return cubic({ x: startX, y: startY }, { x: startX + direction * pull, y: startY }, { x: endX - direction * pull, y: endY }, { x: endX, y: endY });
}

export function sidePorts(nodes: FlowNode[], edges: FlowEdge[]): Map<string, number> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const sides = new Map<string, { key: string; other: FlowNode }[]>();
  const attach = (node: FlowNode, other: FlowNode, key: string) => {
    const side = `${node.id}:${other.x > node.x ? "right" : "left"}`;
    sides.set(side, [...(sides.get(side) ?? []), { key, other }]);
  };
  for (const edge of edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to || Math.abs(from.x - to.x) < 1) continue;
    attach(from, to, `${edge.id}@${from.id}`);
    attach(to, from, `${edge.id}@${to.id}`);
  }
  const ports = new Map<string, number>();
  for (const attached of sides.values()) {
    attached.sort((a, b) => a.other.y - b.other.y || a.other.x - b.other.x);
    const spread = Math.min(NODE_HEIGHT - 16, (attached.length - 1) * 6);
    attached.forEach(({ key }, index) => {
      ports.set(key, attached.length === 1 ? 0 : -spread / 2 + (index * spread) / (attached.length - 1));
    });
  }
  return ports;
}

export function codeRef(path: string): string {
  return path.replace("#L", ":");
}

export function json(value: unknown, limit = 4000): string {
  const text = JSON.stringify(value, null, 2) ?? "";
  return text.length <= limit ? text : `${text.slice(0, limit)}\n…`;
}
