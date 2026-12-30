import { knownPieces } from "../garden/pieces/known";
import { type Piece, PIECE_SETS, placeOfSet, setOf, type Style, STYLES } from "../garden/pieces/piece";
import type { LayoutElement } from "../types";

const line = (p: Piece) => `${p.id} ${p.width}x${p.depth}x${p.height} ${p.materials.join("+")}${p.traits.full ? " full" : ""}`;

/** As short as it can be, because every design carries it whole. */
export const pieceList = () => PIECE_SETS.flatMap((set) => STYLES.flatMap((style) => {
  const own = knownPieces().filter((p) => p.set === set && p.style === style);
  return own.length ? [`${set}, ${style}:\n${own.map(line).join("\n")}`] : [];
})).join("\n\n");

type Asked = Pick<LayoutElement, "id" | "kind" | "item" | "existing">;
type Body = Pick<LayoutElement, "kind" | "item" | "piece" | "width" | "depth" | "height" | "round">;
const OWN_STYLE: Style = "children";

/** Turns the ids of an answer into things of a real size. A size that a person gave to a Piece of the saved garden stays. */
export class PieceBook {
  constructor(private readonly saved: LayoutElement[] = []) {}

  reader() {
    const wrong: string[] = [];
    const read = (e: Asked, answered: string | null): Body | null => {
      const id = answered?.trim();
      if (!id || !(e.kind === "furniture" || setOf(e))) return null;
      const before = this.saved.find((s) => s.id === e.id && s.piece === id);
      if (before) return { kind: before.kind, item: before.item, piece: id, width: before.width, depth: before.depth, height: before.height, round: before.round };
      const piece = knownPieces().find((p) => p.id === id);
      if (!piece) {
        wrong.push(`- ${e.id}: the piece "${id.replace(/[\s"<>]+/g, " ")}" is not in the list of pieces. Take an id from the list, letter by letter`);
        return null;
      }
      const place = placeOfSet(piece.set);
      if (place.kind !== e.kind) {
        wrong.push(`- ${e.id}: the piece ${id} is a ${piece.set}, and the element is of the kind ${e.kind}. Take a piece of the right set, or give the element the kind ${place.kind}`);
        return null;
      }
      return { ...place, piece: id, width: piece.width, depth: piece.depth, height: piece.height, round: piece.round };
    };
    return { read, wrong };
  }

  /** A garden holds together with one main style and one beside it. */
  judge(elements: LayoutElement[]): string[] {
    const fresh = elements.flatMap((e) => {
      const piece = e.piece && !e.existing && !this.saved.some((s) => s.id === e.id && s.piece === e.piece) ? knownPieces().find((p) => p.id === e.piece) : undefined;
      return piece && piece.style !== OWN_STYLE ? [{ e, piece }] : [];
    });
    const styles = new Map<Style, typeof fresh>();
    for (const one of fresh) styles.set(one.piece.style, [...(styles.get(one.piece.style) ?? []), one]);
    const outside = [...styles.values()].toSorted((a, b) => b.length - a.length).slice(2).flat();
    if (outside.length * 4 <= fresh.length) return [];
    return [`- [style] the pieces mix too many styles: ${[...styles].toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([style, all]) => `${style} (${all.map(({ e }) => e.id).join(", ")})`).join("; ")}. Keep one main style and at most one more`];
  }
}
