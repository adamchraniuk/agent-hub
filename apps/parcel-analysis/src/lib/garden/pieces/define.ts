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
/** Without it `false` would be the only value that a row may give. */
type Wide<S> = { [K in keyof S]: S[K] extends boolean ? boolean : S[K] };
export const define = <S extends Settings>(usual: S, draw: Build<Wide<S>>["draw"]): Build<Wide<S>> => ({ usual: usual as Wide<S>, draw });

type Row<Name, S> = Omit<Piece, "set" | "build" | "settings" | "name" | "traits"> & { pl: string; en: string; build: Name; settings?: Partial<S> };
/** The starter rows of a Set. The compiler checks that each names a Build of the Set and settings that it has. */
export type Rows<B> = { [Name in keyof B]: Row<Name, B[Name] extends { usual: infer S } ? S : never> }[keyof B][];
