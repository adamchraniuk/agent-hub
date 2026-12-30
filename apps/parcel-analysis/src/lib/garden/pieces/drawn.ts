import { type Point, pointInPolygon } from "../../geo/polygon";
import { shapeOf } from "../../rules/check";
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
  const all = knownPieces().filter((p) => p.set === set);
  const plain = all.filter((p) => p.traits.plain);
  let best: { found: DrawnPiece; far: number } | null = null;
  for (const piece of (plain.length ? plain : all).toSorted((a, b) => (a.id < b.id ? -1 : 1)))
    for (const turned of [false, true]) {
      const [width, depth] = turned ? [e.depth, e.width] : [e.width, e.depth];
      const far = apart(width, piece.width) + apart(depth, piece.depth) + (round === !!piece.round ? 0 : OTHER_SHAPE);
      if (best && far >= best.far - 1e-9) continue;
      best = { far, found: { piece, width, depth, height: e.kind === "furniture" ? piece.height : e.height ?? piece.height, turned } };
    }
  return best?.found ?? null;
}

/** What stands for this element in a view: the chosen Piece, or the closest of the plain ones of its Set. Null for what has no Set. */
export function drawnPiece(e: LayoutElement): DrawnPiece | null {
  const piece = chosenPiece(e);
  return piece ? { piece, width: e.width, depth: e.depth, height: e.height ?? piece.height, turned: false } : closest(e);
}

const [LAWN, TERRACE] = [0.02, 0.1];
/** Height of the ground, the terrace or the floor of a gazebo that this thing stands on. */
export function standsAt(e: LayoutElement, elements: LayoutElement[]): number {
  const at: Point = [e.x, e.y];
  const under = elements.filter((x) => x !== e && (x.kind === "terrace" || x.kind === "gazebo") && pointInPolygon(at, [shapeOf(x)]));
  const gazebo = e.kind === "furniture" && under.find((x) => x.kind === "gazebo");
  return (under.some((x) => x.kind === "terrace") ? TERRACE : LAWN) + ((gazebo && drawnPiece(gazebo)?.piece.traits.floor) || 0);
}
