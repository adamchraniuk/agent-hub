import { AsyncLocalStorage } from "node:async_hooks";
import type { Queries } from "database";
import { KNOWN_PIECES } from "../garden/pieces/known";
import type { Piece } from "../garden/pieces/piece";

type PieceRow = Omit<Piece, "set" | "name" | "round"> & { piece_set: Piece["set"]; name_pl: string; name_en: string; round: boolean };

export interface PieceStore {
  all(): Promise<Piece[]>;
}

const pieceFrom = ({ piece_set, name_pl, name_en, round, ...row }: PieceRow): Piece => ({ ...row, set: piece_set, name: { pl: name_pl, en: name_en }, ...(round && { round }) });

export const pieceStore = (db: Pick<Queries, "all">): PieceStore => ({
  all: async () => (await db.all<PieceRow>("SELECT id, piece_set, name_pl, name_en, style, materials, width, depth, height, round, build, settings, description, traits FROM pieces ORDER BY position, id")).map(pieceFrom),
});

const shared = globalThis as typeof globalThis & { [KNOWN_PIECES]?: AsyncLocalStorage<Piece[]> };
const known = (shared[KNOWN_PIECES] ??= new AsyncLocalStorage<Piece[]>());
/** Everything that the work does, also later and in the functions it calls, uses this one list. */
export const knowingPieces = <T>(pieces: Piece[], work: () => T): T => known.run(pieces, work);
