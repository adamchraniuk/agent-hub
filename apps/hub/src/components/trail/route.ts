export interface Box { l: number; r: number; t: number; b: number }

/** The ring stands this far from its words. The same room is in trail.css. */
export const RING = { x: 6, y: 1 };
export const ringOf = ({ l, r, t, b }: Box): Box => ({ l: l - RING.x, r: r + RING.x, t: t - RING.y, b: b + RING.y });
const EDGE = 8;
const ROOM = 3;
/** Farther than this the thread would leave its own row for one that has nothing to do with it. */
const REACH = 60;

export interface Way { hole: [number, number]; d: string; isStraight: boolean }

/** The way of the thread over a paper, from its edge to the ring round a value, without crossing any words. Null when there is none: then the thread stays under the paper. */
export function wayTo(paper: Box, ring: Box, words: Box[], side: "left" | "right"): Way | null {
  const isLeft = side === "left";
  const edge = isLeft ? paper.l + EDGE : paper.r - EDGE;
  const near = isLeft ? ring.l : ring.r;
  const middle = (ring.t + ring.b) / 2;
  const isFree = (l: number, r: number, t: number, b: number) => words.every((word) => word.r <= Math.min(l, r) - ROOM || word.l >= Math.max(l, r) + ROOM || word.b <= Math.min(t, b) - ROOM || word.t >= Math.max(t, b) + ROOM);
  if (isFree(edge, near, middle, middle)) return { hole: [edge, middle], d: `M${edge} ${middle}H${near}`, isStraight: true };
  const turn = isLeft ? ring.l + 12 : ring.r - 12;
  for (let step = 0; step <= REACH; step += 0.5) {
    for (const [y, from] of [[ring.b + step, ring.b], [ring.t - step, ring.t]] as const) {
      if (y > paper.t + 4 && y < paper.b - 4 && isFree(edge, turn, y, y) && isFree(turn, turn, from, y)) return { hole: [edge, y], d: `M${edge} ${y}H${turn}V${from}`, isStraight: false };
    }
  }
  return null;
}
