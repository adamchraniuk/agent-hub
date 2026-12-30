import type { Piece, PieceSet } from "../piece";
import { ROWS as swing } from "./swing/rows";
import { ROWS as compost } from "./compost/rows";
import { ROWS as shed } from "./shed/rows";
import { ROWS as gazebo } from "./gazebo/rows";
import { ROWS as carport } from "./carport/rows";
import { ROWS as dining } from "./dining/rows";
import { ROWS as lounge } from "./lounge/rows";
import { ROWS as lounger } from "./lounger/rows";
import { ROWS as bench } from "./bench/rows";
import { ROWS as hammock } from "./hammock/rows";
import { ROWS as grill } from "./grill/rows";
import { ROWS as firepit } from "./firepit/rows";
import { ROWS as trampoline } from "./trampoline/rows";
import { ROWS as sandbox } from "./sandbox/rows";
import { ROWS as planter } from "./planter/rows";
import { ROWS as rainBarrel } from "./rain-barrel/rows";
import { traitsOf } from "./traits";

/** True once every Set has its 50 Pieces. The tests then demand it. */
export const COMPLETE = true;

type Plain = Omit<Piece, "set" | "settings" | "name" | "traits"> & Partial<Pick<Piece, "settings">> & { pl: string; en: string };
const ALL: Record<PieceSet, Plain[]> = {
  swing, compost, shed, gazebo, carport, dining, lounge, lounger, bench, hammock, grill, firepit, trampoline, sandbox, planter, "rain-barrel": rainBarrel,
};

/** Only for the server and the tests. A browser gets the Pieces from the database. */
export const STARTER_PIECES: Piece[] = Object.entries(ALL).flatMap(([set, rows]) => rows.map(({ pl, en, settings = {}, ...row }) => ({ ...row, set: set as PieceSet, name: { pl, en }, settings, traits: traitsOf(set as PieceSet, row.id) })));
