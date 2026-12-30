import type { Kit } from "./kit";
import type { Piece, Settings } from "./piece";

/** The whole thing in metres: width along x, depth along z, height along y. */
export interface Room { w: number; d: number; h: number }
export interface Build<S extends Settings = Settings> {
  /** The settings with their usual values. A Piece gives only those that differ. */
  usual: S;
  draw: (k: Kit, size: Room, settings: S) => void;
}
export type Builds = Record<string, Build<never>>;
export const define = <S extends Settings>(usual: S, draw: Build<S>["draw"]): Build<S> => ({ usual, draw });

type Row<Name, S> = Omit<Piece, "set" | "build" | "settings" | "name"> & { pl: string; en: string; build: Name; settings?: Partial<S> };
/** The starter rows of a Set. The compiler checks that each names a Build of the Set and settings that it has. */
export type Rows<B> = { [Name in keyof B]: Row<Name, B[Name] extends { usual: infer S } ? S : never> }[keyof B][];
