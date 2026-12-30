import { type Piece, PIECE_SETS, STYLES } from "@/lib/garden/pieces/piece";

/** A Piece that no Set has, so a test does not depend on what the Sets hold. */
export const madePiece = (id: string, set: Piece["set"], width: number, depth: number, height: number, over: Partial<Piece> = {}): Piece =>
  ({ id, set, name: { pl: `Rzecz ${id}`, en: `Thing ${id}` }, style: "classic", materials: ["wood"], width, depth, height, build: "x", settings: {}, traits: {}, description: `Looks like ${id}`, ...over });

const WORDS = ["low", "lean-to", "two-seats", "corner", "round", "slatted", "arched", "folding", "raised", "canopy"];
/** As many as the full Sets will have, with ids and numbers of a usual length. */
export const manyPieces = (perSet = 50): Piece[] => PIECE_SETS.flatMap((set, s) => Array.from({ length: perSet }, (_, i) =>
  madePiece(`${set}-${WORDS[i % 10]}-${WORDS[(i + 3 + Math.floor(i / 10)) % 10]}${i >= 40 ? "-xl" : ""}`, set, (120 + (i % 17) * 15) / 100, (85 + (i % 7) * 25) / 100, (75 + (i % 11) * 10) / 100, { style: STYLES[(i + s) % 6]!, materials: i % 2 ? ["wood", "metal"] : ["wood"] })));
