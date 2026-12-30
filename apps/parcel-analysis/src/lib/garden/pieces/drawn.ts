import type { LayoutElement } from "../../types";
import { chosenPiece, knownPieces } from "./known";
import { type Piece, setOf } from "./piece";

export interface DrawnPiece {
  piece: Piece;
  /** The size to draw it in, along its own width, depth and height. */
  width: number;
  depth: number;
  height: number;
  /** Stands a quarter turn from the element. */
  turned: boolean;
}

const apart = (a: number, b: number) => Math.abs(Math.log(a / b));
/** More than any difference of size that two things of one Set usually have. */
const OTHER_SHAPE = 1;

function closest(e: LayoutElement): DrawnPiece | null {
  const set = setOf(e);
  if (!set) return null;
  const round = !!e.round && !e.outline;
  let best: { found: DrawnPiece; far: number } | null = null;
  for (const piece of knownPieces().filter((p) => p.set === set).toSorted((a, b) => (a.id < b.id ? -1 : 1)))
    for (const turned of [false, true]) {
      const [width, depth] = turned ? [e.depth, e.width] : [e.width, e.depth];
      const far = apart(width, piece.width) + apart(depth, piece.depth) + (round === !!piece.round ? 0 : OTHER_SHAPE);
      if (best && far >= best.far - 1e-9) continue;
      best = { far, found: { piece, width, depth, height: e.kind === "furniture" ? piece.height : e.height ?? piece.height, turned } };
    }
  return best?.found ?? null;
}

/** What stands for this element in a view: the chosen Piece, or the closest of its Set. Null for what has no Set. */
export function drawnPiece(e: LayoutElement): DrawnPiece | null {
  const piece = chosenPiece(e);
  return piece ? { piece, width: e.width, depth: e.depth, height: e.height ?? piece.height, turned: false } : closest(e);
}
