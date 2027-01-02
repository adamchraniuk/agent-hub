import type { Ring } from "./geo/polygon";
import type { Decision, Task } from "./project";
import type { ElementKind } from "./types";

export interface Shape {
  kind: ElementKind;
  ring: Ring;
}
/** In metres, only as exact as a small sheet needs. */
export interface Ground {
  outline: Ring[];
  /** The single plots of a site. */
  parts: Ring[];
  near: Ring[];
  houses: Ring[];
}
export type ListedState =
  | { kind: "decided"; verdict: Decision["verdict"] }
  | { kind: "empty" }
  /** Without a skill, limits or data of the plot nothing says whether the rules are kept. */
  | { kind: "unchecked" }
  | { kind: "counting" }
  | { kind: "kept" }
  /** `marked`: what the first broken rule is about, by its place in the shapes. */
  | { kind: "broken"; fails: number; rule: string; detail: string; marked: number[] };

/** Every variant breaks a rule and nobody has decided yet. The heading of the projects and the number in the hub both count by this. */
export const isWaiting = ({ state }: { state: ListedState }): boolean => state.kind === "broken";

export interface ListedProject {
  id: string;
  version: string;
  name: string;
  plots: string[];
  commune: string;
  area: number | null;
  changed: string;
  /** Null when nothing is saved about the plot, or the site cannot be put together any more. */
  ground: Ground | null;
  /** The variant that the shapes and the state are about. */
  variant: number;
  shapes: Shape[];
  state: ListedState;
  tasks: Task[];
}
/** `shapes` only when the state is about another variant than the first one. */
export type CountedState = Pick<ListedProject, "id" | "version" | "state" | "variant"> & { shapes?: Shape[] };
export interface CountedStates {
  states: CountedState[];
  left: number;
}
