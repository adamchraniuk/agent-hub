import type { Both } from "language";
import type { Furniture, LayoutElement } from "../../types";

export const PIECE_SETS = ["swing", "compost", "shed", "gazebo", "carport", "dining", "lounge", "lounger", "bench", "hammock", "grill", "firepit", "trampoline", "sandbox", "planter", "rain-barrel"] as const;
export type PieceSet = (typeof PIECE_SETS)[number];

export const STYLES = ["classic", "modern", "rustic", "industrial", "natural", "children"] as const;
export type Style = (typeof STYLES)[number];

/** What a person filters by. The surfaces of a model are finer. */
export const MATERIALS = ["wood", "metal", "stone", "brick", "concrete", "plastic", "rattan", "fabric", "glass"] as const;
export type Material = (typeof MATERIALS)[number];

export type Settings = Record<string, number | string | boolean>;

/** What the rules and the views have to know about a Piece and cannot see from its size. */
export interface Traits {
  /** May stand for a thing that was saved without a Piece. */
  plain?: boolean;
  /** A gazebo with furniture of its own, or without room: nothing goes under it. */
  full?: boolean;
  /** Has an open fire, so it keeps its distance from buildings and the boundary. */
  fire?: boolean;
  /** Height of the floor of a gazebo in metres. */
  floor?: number;
}

/** One concrete thing that can stand in a garden. */
export interface Piece {
  id: string;
  set: PieceSet;
  name: Both;
  style: Style;
  materials: Material[];
  /** The whole thing in metres, with its roof, handles and plants. At rotation 0 the width runs east and the front faces south. */
  width: number;
  depth: number;
  height: number;
  /** Stands on a circle and not on a rectangle. */
  round?: boolean;
  /** The Build that draws it, and its settings. */
  build: string;
  settings: Settings;
  traits: Traits;
  /** For an image model, in English: construction, materials, colours. */
  description: string;
}

const BUILDINGS = ["shed", "gazebo", "carport"] as const;
export const setOf = (e: Pick<LayoutElement, "kind" | "item">): PieceSet | null => {
  const name = e.kind === "furniture" ? e.item : e.kind;
  return PIECE_SETS.find((s) => s === name && (BUILDINGS.includes(s as never) ? e.kind !== "furniture" : e.kind === "furniture")) ?? null;
};
export const placeOfSet = (set: PieceSet): Pick<LayoutElement, "kind" | "item"> =>
  BUILDINGS.includes(set as never) ? { kind: set as (typeof BUILDINGS)[number] } : { kind: "furniture", item: set as Furniture };
