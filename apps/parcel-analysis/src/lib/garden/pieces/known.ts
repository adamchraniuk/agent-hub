import type { LayoutElement } from "../../types";
import { type Piece, setOf } from "./piece";

// Next.js puts a copy of this module into each bundle, and all of them must see one list.
export const KNOWN_PIECES = Symbol.for("parcel-analysis.pieces");
const shared = globalThis as { [KNOWN_PIECES]?: { getStore(): Piece[] | undefined } };
let ofPage: Piece[] | null = null;

/** Only for a browser, where one page has one list. A server serves many people at once. */
export const showPieces = (pieces: Piece[] | null) => { ofPage = pieces; };

/** The Pieces that this page, or this request on a server, got from the database. */
export function knownPieces(): Piece[] {
  const pieces = shared[KNOWN_PIECES]?.getStore() ?? ofPage;
  if (!pieces) throw new Error("Pieces were used before they were read from the database.");
  return pieces;
}

/** The Piece that was chosen for this element. Null when there is none, or when it is of another Set. */
export function chosenPiece(e: Pick<LayoutElement, "kind" | "item" | "piece">): Piece | null {
  const set = e.piece && setOf(e);
  return set ? knownPieces().find((p) => p.id === e.piece && p.set === set) ?? null : null;
}
