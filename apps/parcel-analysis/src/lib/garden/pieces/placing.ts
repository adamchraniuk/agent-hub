import { say } from "language";
import { type Point, pointInPolygon } from "../../geo/polygon";
import { shapeOf } from "../../rules/check";
import { LARGEST } from "../../rules/size";
import type { LayoutElement, ParcelCard } from "../../types";
import { chosenPiece } from "./known";
import { type Piece, placeOfSet } from "./piece";

const LONGEST_LABEL = 80;
const nameOf = (piece: Piece) => say(piece.name.pl, piece.name.en).slice(0, LONGEST_LABEL);
const bodyOf = (piece: Piece) => ({ ...placeOfSet(piece.set), piece: piece.id, width: piece.width, depth: piece.depth, height: piece.height, round: piece.round, outline: undefined });
const without = (e: LayoutElement) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) as unknown as LayoutElement;

/** The element as this Piece, in the same place. */
export function withPiece(e: LayoutElement, piece: Piece): LayoutElement {
  const old = chosenPiece(e)?.name;
  return without({ ...e, ...bodyOf(piece), label: old && [old.pl, old.en].includes(e.label) ? nameOf(piece) : e.label });
}

export type Placed = { elements: LayoutElement[]; id: string } | { problem: string };

/** The rules mark what a new element covers, so only a place that can never be right is refused. */
export function refusedAt(card: ParcelCard, elements: LayoutElement[], at: Point): string | null {
  if (!pointInPolygon(at, card.polygon)) return say("To miejsce leży poza działką.", "This place is outside the plot.");
  if (card.buildings.some((b) => b.onParcel && pointInPolygon(at, b.polygon))) return say("Tu stoi dom.", "The house stands here.");
  if (elements.length >= LARGEST.elements) return say(`Ogród ma już ${LARGEST.elements} elementów. Usuń któryś, żeby dodać nowy.`, `The garden already has ${LARGEST.elements} elements. Remove one to add another.`);
  return null;
}

export function placePiece(card: ParcelCard, elements: LayoutElement[], piece: Piece, at: Point, base: LayoutElement[] = []): Placed {
  const problem = refusedAt(card, elements, at);
  if (problem) return { problem };
  const under = elements.findLast((e) => (e.kind === "terrace" || e.kind === "gazebo") && !e.outline && pointInPolygon(at, [shapeOf(e)]));
  let n = 1;
  while ([...elements, ...base].some((e) => e.id === `${piece.set}-${n}`)) n++;
  const id = `${piece.set}-${n}`;
  const round = (v: number) => Math.round(v * 100) / 100;
  return { id, elements: [...elements, without({ id, label: nameOf(piece), x: round(at[0]), y: round(at[1]), rotation: under?.rotation ?? 0, ...bodyOf(piece) } as LayoutElement)] };
}
