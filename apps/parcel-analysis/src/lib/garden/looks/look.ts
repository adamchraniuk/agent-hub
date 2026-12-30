import type { BufferGeometry } from "three";
import type { Form, Named, Species } from "../catalogue";
import { GROWN, grownPart, lookOf, NEUTRAL } from "../growth";
import { APPROXIMATE } from "./approximate";
import { type Colour, Mesh, mix, random, tone, v } from "./mesh";
import type { Drawn } from "./parts";
import { type CheckedLook, checkedLook, isColour, type SettingsOf, type ShapeId } from "./settings";
import { BUILDERS } from "./shapes";

export const SEASON_STATES = ["leaves", "bloom", "autumn", "winter"] as const;
export type SeasonState = (typeof SEASON_STATES)[number];
export interface Season {
  state: SeasonState;
  /** Early: fresh green, and in April the first small leaves on bare wood. Late: also what still blooms has its autumn leaves. */
  time?: "early" | "late";
}

/** The Season State of a month. It follows `lookOf`, so the 3D garden, the drawing from above and the shade agree. */
export function seasonAt(plant: Named, month: number, form: Form): Season {
  const { blooming, bare, gone } = lookOf(plant, month, form);
  const winter = month <= 3 || month >= 11;
  return {
    state: gone ? "winter" : blooming ? "bloom" : bare || winter ? "winter" : month >= 10 ? "autumn" : "leaves",
    time: month === 4 || month === 5 ? "early" : month >= 10 ? "late" : undefined,
  };
}

export interface Asked extends Season {
  species: Species | null;
  form: Form;
  /** Grown size of the Plant, in metres. */
  spread: number;
  height: number;
  years: number;
  /** Another number gives another plant of the same kind. */
  variant?: number;
}

export interface BuiltLook {
  /** In metres, with the stem at 0. Empty when nothing stands above the ground. */
  geometry: BufferGeometry;
  triangles: number;
  /** The general shape of the Form, because the Species has no Look or a wrong one. */
  approximate: boolean;
}

/** The size of a Species is that of its mass, so the tips of a few leaves stand out a little. */
const TIPS = 1.08;
const FRESH = tone("#b6d65c");
const STRAW = tone("#cdb383");

function coloursOf({ species: s, form, state, time }: Asked) {
  const summerLeaf = tone(isColour(s?.leaf) ? s.leaf : NEUTRAL);
  const autumnLeaf = isColour(s?.autumn) ? tone(s.autumn) : null;
  const dry = state === "winter" && form === "grass" && !s?.evergreen;
  let leaf: Colour = summerLeaf;
  if (dry) leaf = STRAW;
  else if (time === "early") leaf = mix(summerLeaf, FRESH, summerLeaf.r > summerLeaf.g ? 0 : s?.evergreen || form === "perennial" ? 0.12 : 0.3);
  else if (autumnLeaf && state === "bloom" && time === "late") leaf = mix(autumnLeaf, summerLeaf, 0.55);
  else if (autumnLeaf && s?.evergreen && state === "winter" && time !== "late") leaf = mix(summerLeaf, autumnLeaf, 0.8);
  else if (autumnLeaf && (state === "autumn" || time === "late")) leaf = autumnLeaf;
  const flower = isColour(s?.bloom?.[2]) ? tone(s.bloom[2]) : summerLeaf;
  return { summerLeaf, leaf, dry, flower };
}

function draw(asked: Asked, own: CheckedLook | null): Mesh {
  const { species: s, form, state, time, years, variant = 0 } = asked;
  const woody = form === "tree" || form === "shrub";
  const { flower, ...colours } = coloursOf(asked);
  const bare = state === "winter" && woody && !s?.evergreen;
  const drawn: Drawn = {
    mesh: new Mesh(), random: random(variant + 4), seed: variant + 1, radius: asked.spread / 2, height: asked.height, ...colours, flower,
    bloom: state === "bloom" && s?.bloom ? flower : null, autumn: state === "autumn", late: time === "late", bare, winter: state === "winter", tree: form === "tree", sprouting: bare && time === "early", full: woody ? 0.35 + 0.65 * grownPart(form, years) : 1,
  };
  if (own) (BUILDERS[own.shape] as (d: Drawn, settings: SettingsOf<ShapeId>) => void)(drawn, own.settings);
  else APPROXIMATE[form](drawn);
  return drawn.mesh;
}

/** The plant as triangles. Its size is that of the Plant after some years, whatever its Shape and settings are. */
export function buildLook(asked: Asked): BuiltLook {
  const { species: s, form, state, spread, height, years } = asked;
  const own = checkedLook(s?.look);
  const nothing = state === "winter" && form === "perennial" && !s?.evergreen;
  const mesh = nothing ? new Mesh() : draw(asked, own);
  // Fitted where the plant is largest, so that it does not grow when its flowers fall.
  const fullest = nothing ? { across: 1, up: 1 } : draw({ ...asked, state: s?.bloom ? "bloom" : "leaves", time: undefined, years: GROWN }, own).extent();
  const now = mesh.extent();
  const [across, up] = [Math.max(fullest.across, now.across), Math.max(fullest.up, now.up)];
  // A pine without a trunk takes the light as a shrub does, or its lower half goes black.
  const crown = form === "tree" && own?.shape !== "mountain-pine" ? [v(0, height * 0.5, 0), v(spread * 0.42, height * 0.5, spread * 0.42)] as const : [v(0, height * 0.12, 0), v(spread / 2, height * 0.75, spread / 2)] as const;
  const geometry = mesh.geometry(v((TIPS * spread) / across, height / up, (TIPS * spread) / across), ...crown);
  const part = grownPart(form, years);
  geometry.scale(part, part, part);
  return { geometry, triangles: mesh.triangles, approximate: !own };
}
