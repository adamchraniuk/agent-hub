import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

/** A place on the ground: x and z. */
export type Spot = readonly [x: number, z: number];
/** How high the underside of a roof is over a place on the ground. */
export type Under = (x: number, z: number) => number;
export interface Body { x0: number; x1: number; z0: number; z1: number }
type Face = "front" | "back" | "left" | "right";

/** Roofs seen from the side: from -1 to 1 across, from the eaves (0) to the top (1). For a roof across z, 1 is the front. */
export const PROFILES = {
  gable: [[-1, 0], [0, 1], [1, 0]],
  up: [[-1, 0], [1, 1]],
  down: [[-1, 1], [1, 0]],
  gambrel: [[-1, 0], [-0.64, 0.62], [0, 1], [0.64, 0.62], [1, 0]],
  saltbox: [[-1, 0], [0.38, 1], [1, 0.52]],
  round: Array.from({ length: 11 }, (_, i): [number, number] => { const a = (i / 5 - 1) * 1.15; return [Math.sin(a) / Math.sin(1.15), (Math.cos(a) - Math.cos(1.15)) / (1 - Math.cos(1.15))]; }),
  valley: [[-1, 1], [0.2, 0], [1, 0.75]],
} satisfies Record<string, [number, number][]>;
export type Profile = keyof typeof PROFILES;

export interface RoofPlan { across: "x" | "z"; size: [w: number, d: number]; at?: Spot; eave: number; top: number; paint: Paint; thick?: number; trim?: Paint; seams?: boolean; cap?: boolean }

/** A roof with the same profile along its whole length. Gives back its underside, so that walls and posts can end there. */
export function profileRoof(k: Kit, profile: Profile, { across, size: [w, d], at = [0, 0], eave, top, paint: cover, thick = 0.035, trim, seams = false, cap = true }: RoofPlan): Under {
  const [span, run] = across === "x" ? [w, d] : [d, w];
  const half = run / 2 - (trim ? 0.021 : 0);
  const crest = top - (cap ? 0.008 : 0) - (seams ? 0.025 : 0);
  const shape: [number, number][] = PROFILES[profile];
  const [[s0, f0], [s1, f1]] = [shape[0]!, shape[1]!];
  const steep = Math.sin(Math.atan2((crest - eave) * Math.abs(f1 - f0), (span / 2) * (s1 - s0)));
  const wide = span - (trim ? 0.11 * steep : 0);
  const line = shape.map(([s, f]) => [(s * wide) / 2, eave + (crest - eave) * f] as const);
  const put = (s: number, y: number, t: number): At => (across === "x" ? [at[0] + s, y, at[1] + t] : [at[0] + t, y, at[1] + s]);
  line.slice(1).forEach(([s1, y1], i) => {
    const [s0, y0] = line[i]!;
    k.slab([put(s0, y0, half), put(s1, y1, half), put(s1, y1, -half), put(s0, y0, -half)], thick, cover, { edge: trim });
    if (trim) for (const e of [-1, 1]) k.beam(put(s0, y0 - 0.045, e * (half + 0.01)), put(s1, y1 - 0.045, e * (half + 0.01)), [0.02, 0.11], trim);
    if (seams) { const n = Math.max(2, Math.round(run / 0.42)); for (let j = 0; j <= n; j++) k.beam(put(s0, y0 + 0.012, (j / n - 0.5) * 2 * (half - 0.012)), put(s1, y1 + 0.012, (j / n - 0.5) * 2 * (half - 0.012)), [0.018, 0.026], cover); }
  });
  if (trim) for (const [s, y] of [line[0]!, line[line.length - 1]!]) k.beam(put(s * (1 - 0.03 / span), y - thick - 0.035, -half), put(s * (1 - 0.03 / span), y - thick - 0.035, half), [0.02, 0.08], trim);
  if (cap && profile !== "round") for (let i = 1; i + 1 < line.length; i++) {
    const [s, y] = line[i]!;
    if (y < line[i - 1]![1] || y < line[i + 1]![1]) continue;
    for (const [q, z] of [line[i - 1]!, line[i + 1]!]) { const t = Math.min(0.9, 0.12 / Math.hypot(q - s, z - y)); k.slab([put(s, y + 0.008, half), put(s + (q - s) * t, y + 0.008 + (z - y) * t, half), put(s + (q - s) * t, y + 0.008 + (z - y) * t, -half), put(s, y + 0.008, -half)], 0.012, cover); }
  }
  return (x, z) => {
    const s = Math.max(-span / 2, Math.min(span / 2, across === "x" ? x - at[0] : z - at[1]));
    const i = Math.max(0, Math.min(line.length - 2, line.findIndex(([q]) => q > s) - 1));
    const [[s0, y0], [s1, y1]] = [line[i]!, line[i + 1]!];
    const slope = (y1 - y0) / (s1 - s0);
    return y0 + (s - s0) * slope - thick * Math.hypot(1, slope) - 0.004;
  };
}

/** A roof with four slopes, with round caps on its edges and a board under the eaves. */
export function hipRoof(k: Kit, [w, d]: [number, number], eave: number, crest: number, cover: Paint, trim: Paint): Under {
  k.roof("hip", { at: [0, eave - 0.04, 0], size: [w, d], rise: crest - eave, paint: cover, trim });
  const least = Math.min(w, d) / 2;
  const run = Math.max(0, Math.max(w, d) / 2 - least);
  const tip = (e: number): At => (w >= d ? [e * run, crest - 0.004, 0] : [0, crest - 0.004, e * run]);
  if (run > 0.02) k.pole(tip(-1), tip(1), 0.028, cover, { sides: 6 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.pole([(x * w * 0.985) / 2, eave, (z * d * 0.985) / 2], tip(w >= d ? x : z), 0.024, cover, { sides: 5 });
  for (const e of [-1, 1]) { k.box([0, eave - 0.095, e * (d / 2 - 0.012)], [w - 0.02, 0.06, 0.02], trim); k.box([e * (w / 2 - 0.012), eave - 0.095, 0], [0.02, 0.06, d - 0.04], trim); }
  return (x, z) => eave + ((crest - eave) * Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z))) / least - 0.055;
}

export type Clad = "stand" | "lie" | "lap" | "batten" | "panel" | "slats" | "pickets" | "log";
export interface Skin { clad: Clad; paint: Paint; base?: number; board?: number; /** What is seen in the gaps. */ behind?: Paint; out?: Spot }

/** One wall from `a` to `b` that ends under the roof. */
export function side(k: Kit, a: Spot, b: Spot, under: Under, { clad, paint: cover, base = 0, board = 0.14, behind = cover, out = [0, 0] }: Skin) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (long < 0.02) return;
  const at = (s: number, y: number, o = 0): At => [a[0] + (b[0] - a[0]) * s + out[0] * o, y, a[1] + (b[1] - a[1]) * s + out[1] * o];
  const high = (s: number) => Math.max(base + 0.01, under(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s));
  const N = 48;
  const outline = Array.from({ length: N + 1 }, (_, i) => [i / N, high(i / N)] as const).filter(([s, y], i) => i === 0 || i === N || Math.abs(high(s - 1 / N) + high(s + 1 / N) - 2 * y) > 1e-4);
  const panel = (thick: number, o: number, p: Paint) => k.slab([at(0, base, o), at(1, base, o), ...outline.toReversed().map(([s, y]) => at(s, y, o))], thick, p);
  if (clad === "panel") return panel(0.04, 0, cover);
  if (clad === "slats" || clad === "pickets") panel(0.015, -0.022, behind);
  if (clad === "stand" || clad === "batten" || clad === "pickets") {
    const [each, gap] = clad === "pickets" ? [0.05, 0.028] : [clad === "batten" ? 0.21 : board, 0.004];
    const count = Math.max(2, 2 * Math.round(long / (each + gap) / 2));
    for (let i = 0; i < count; i++) {
      const [s, t] = [(i + (gap / (each + gap)) / 2) / count, (i + 1 - (gap / (each + gap)) / 2) / count];
      k.slab([at(s, base), at(t, base), at(t, high(t)), at(s, high(s))], clad === "pickets" ? 0.026 : 0.02, cover, { grain: [0, 1, 0] });
      if (clad === "batten" && i) k.beam(at(i / count, base, 0.018), at(i / count, high(i / count), 0.018), Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? [0.045, 0.018] : [0.018, 0.045], cover);
    }
    return;
  }
  const reach = (y: number): [number, number] | null => {
    let [low, up] = [2, -1];
    for (let i = 0; i <= N; i++) if (high(i / N) >= y) [low, up] = [Math.min(low, i / N), i / N];
    if (up < 0) return null;
    const edge = (s: number, way: -1 | 1) => { const q = s + way / N; if (q < 0 || q > 1) return s; const [h0, h1] = [high(s), high(q)]; return h0 - h1 < 1e-6 ? s : s + ((h0 - y) / (h0 - h1)) * (way / N); };
    return [edge(low, -1), edge(up, 1)];
  };
  const peak = Math.max(...outline.map(([, y]) => y));
  const top = outline.find(([, y]) => y === peak)![0];
  const [each, gap] = clad === "slats" ? [0.07, 0.014] : clad === "log" ? [board, 0] : [board, 0.004];
  const rows = Math.max(1, Math.round((peak - base) / (each + gap)));
  const lift = (peak - base) / rows;
  for (let i = 0; i < rows; i++) {
    const [y0, y1] = [base + i * lift, base + (i + 1) * lift - gap];
    if (clad === "log") {
      const r = lift * 0.54;
      const s = reach(y0 + lift * 0.8);
      const over = s && s[1] - s[0] > 0.999 ? 0.13 / long : -0.03 / long;
      if (s) k.pole(at(s[0] - over, y0 + lift / 2), at(s[1] + over, y0 + lift / 2), r, cover, { sides: 8, ends: paint.logEnd() });
      continue;
    }
    const s = reach(y0);
    const t = reach(y1) ?? ([top, top] as const);
    if (!s || s[1] - s[0] < 0.01) continue;
    const lean = clad === "lap" ? 0.014 : 0;
    const four = [at(s[0], y0, lean), at(s[1], y0, lean), at(t[1], y1), at(t[0], y1)];
    k.slab(t[1] - t[0] < 0.004 ? four.slice(0, 3) : four, 0.02, cover);
  }
}

const OUT: Record<Face, Spot> = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] };
export const cornersOf = ({ x0, x1, z0, z1 }: Body): Record<Face, [Spot, Spot]> => ({ front: [[x0, z1], [x1, z1]], back: [[x1, z0], [x0, z0]], left: [[x0, z0], [x0, z1]], right: [[x1, z1], [x1, z0]] });

/** Four walls, boards at the corners and a base. */
export function shell(k: Kit, body: Body, under: Under, skin: Skin, { corner, foot, skip = [], base = 0.07 }: { corner?: Paint; foot?: Paint; skip?: Face[]; base?: number } = {}) {
  const { x0, x1, z0, z1 } = body;
  for (const face of ["front", "back", "left", "right"] as const) if (!skip.includes(face)) {
    const [a, b] = cornersOf(face === "left" || face === "right" ? { ...body, z0: z0 + 0.012, z1: z1 - 0.012 } : body)[face];
    side(k, a, b, under, { base, ...skin, out: OUT[face] });
  }
  if (foot) k.box([(x0 + x1) / 2, 0, (z0 + z1) / 2], [x1 - x0 - 0.05, base + 0.004, z1 - z0 - 0.05], foot);
  if (corner) for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]] as const) {
    const [sx, sz] = [x === x0 ? -1 : 1, z === z0 ? -1 : 1];
    const top = Math.min(under(x + sx * 0.02, z + sz * 0.02), under(x - sx * 0.06, z - sz * 0.06));
    k.box([x - sx * 0.022, base - 0.012, z - sz * 0.022], [0.085, top - base + 0.012, 0.085], corner);
  }
}

/** Draws on the outer side of a wall: x along it, z out of it. `s` goes from the middle of the wall to the right of a person who looks at it. */
export function on(k: Kit, { x0, x1, z0, z1 }: Body, face: Face, s: number, y: number, draw: () => void, away = 0.013) {
  const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const [at, turn]: [At, number] = face === "front" ? [[x + s, y, z1 + away], 0] : face === "back" ? [[x - s, y, z0 - away], Math.PI] : face === "right" ? [[x1 + away, y, z - s], Math.PI / 2] : [[x0 - away, y, z + s], -Math.PI / 2];
  k.within(at, turn, draw);
}

const DARK = "#3d484d";
type DoorKind = "ledged" | "cross" | "panel" | "glazed" | "flush" | "roller";
interface DoorPlan { kind: DoorKind; paint: Paint; trim?: Paint; leaves?: number; iron?: Paint }

/** A closed door in the frame of `on`, with its sill at 0. */
export function door(k: Kit, w: number, h: number, { kind, paint: leaf, trim = leaf, leaves = 1, iron = paint.metal("#3a3d40") }: DoorPlan) {
  for (const s of [-1, 1]) k.box([s * (w / 2 + 0.03), 0, 0.014], [0.07, h, 0.034], trim);
  k.box([0, h, 0.016], [w + 0.15, 0.075, 0.042], trim);
  const each = w / leaves;
  if (kind === "roller") {
    const n = Math.round(h / 0.1);
    for (let i = 0; i < n; i++) k.box([0, (i * h) / n, i % 2 ? 0.006 : 0.004], [w, h / n - 0.008, 0.02], leaf);
    k.box([0, 0.02, 0.012], [w, 0.06, 0.03], iron);
    k.box([0, 0.3, 0.02], [0.16, 0.03, 0.03], iron);
    return;
  }
  for (let i = 0; i < leaves; i++) {
    const c = (i + 0.5) * each - w / 2;
    const hinge = leaves === 1 || i === 0 ? -1 : 1;
    k.within([c, 0.015, 0], 0, () => {
      const [lw, lh] = [each - 0.012, h - 0.02];
      const rail = (y: number, tall = 0.1) => k.box([0, y, 0.022], [lw, tall, 0.02], trim);
      const stile = (s: number, wide = 0.08) => k.box([s * (lw / 2 - wide / 2), 0, 0.021], [wide, lh, 0.02], trim);
      if (kind === "ledged") {
        k.wall([-lw / 2, 0, 0.004], [lw / 2, 0, 0.004], lh, { board: 0.115, thick: 0.02 }, leaf);
        for (const y of [0.16, lh - 0.28]) k.box([0, y, 0.024], [lw * 0.94, 0.1, 0.02], leaf);
        k.beam([hinge * lw * 0.4, 0.25, 0.022], [-hinge * lw * 0.4, lh - 0.27, 0.022], [0.016, 0.09], leaf);
        for (const y of [0.21, lh - 0.23]) k.box([hinge * lw * 0.24, y - 0.018, 0.036], [lw * 0.5, 0.036, 0.008], iron);
      } else if (kind === "flush") k.box([0, 0, 0.004], [lw, lh, 0.024], leaf);
      else {
        const split = kind === "glazed" ? lh * 0.4 : lh * 0.5;
        k.box([0, 0, 0.002], [lw, lh, 0.016], kind === "glazed" ? { ...trim, colour: DARK } : leaf, { grain: "y" });
        for (const s of [-1, 1]) stile(s);
        for (const y of [0, split - 0.05, lh - 0.1]) rail(y);
        if (kind === "cross") for (const s of [-1, 1]) k.beam([-s * lw * 0.42, 0.08, 0.018], [s * lw * 0.42, split - 0.03, 0.018], [0.014, 0.08], trim);
        if (kind === "glazed") {
          k.box([0, 0.1, 0.008], [lw - 0.15, split - 0.14, 0.018], leaf);
          k.box([0, split + 0.05, 0.012], [lw - 0.15, lh - split - 0.15, 0.006], paint.glass());
          k.box([0, split + 0.05, 0.02], [0.022, lh - split - 0.15, 0.014], trim);
          k.box([0, (split + lh) / 2 - 0.03, 0.021], [lw - 0.15, 0.022, 0.014], trim);
        }
      }
      const grip = -hinge * (lw / 2 - 0.05);
      k.box([grip, h * 0.46, 0.036], [0.034, 0.15, 0.008], iron);
      k.tube(kind === "flush" ? [[grip, h * 0.3, 0.02], [grip, h * 0.3, 0.07], [grip, h * 0.68, 0.07], [grip, h * 0.68, 0.02]] : [[grip, h * 0.46 + 0.09, 0.036], [grip, h * 0.46 + 0.09, 0.075], [grip + hinge * 0.09, h * 0.46 + 0.09, 0.075]], 0.009, iron, { sides: 5 });
    });
  }
}

/** A window in the frame of `on`, with its lower edge at 0. */
export function windowIn(k: Kit, w: number, h: number, trim: Paint, { panes = [2, 2], shutters, flowers = false }: { panes?: [number, number]; shutters?: Paint; flowers?: boolean } = {}) {
  k.box([0, 0, 0.002], [w, h, 0.01], { ...trim, colour: DARK });
  k.box([0, 0, 0.011], [w, h, 0.005], paint.glass());
  for (const s of [-1, 1]) k.box([s * (w / 2 + 0.018), -0.05, 0.016], [0.055, h + 0.1, 0.034], trim);
  for (const y of [-0.05, h]) k.box([0, y, 0.016], [w, 0.05, 0.034], trim);
  k.box([0, -0.075, 0.035], [w + 0.14, 0.025, 0.08], trim);
  for (let i = 1; i < panes[0]; i++) k.box([(i / panes[0] - 0.5) * w, 0, 0.018], [0.024, h, 0.016], trim);
  for (let i = 1; i < panes[1]; i++) k.box([0, (i / panes[1]) * h - 0.012, 0.017], [w, 0.024, 0.016], trim);
  if (shutters) for (const s of [-1, 1]) {
    const c = s * (w / 2 + 0.05 + w * 0.26);
    k.wall([c - w * 0.25, -0.05, 0.012], [c + w * 0.25, -0.05, 0.012], h + 0.1, { board: 0.1, thick: 0.018 }, shutters);
    for (const y of [0.05, h - 0.12]) k.box([c, y, 0.026], [w * 0.46, 0.06, 0.014], shutters);
  }
  if (flowers) {
    k.box([0, -0.26, 0.11], [w + 0.06, 0.17, 0.17], trim);
    for (const s of [-1, 1]) k.plant([s * w * 0.26, -0.11, 0.11], "geranium", { spread: 0.36, height: 0.26 });
  }
}

/** Split logs in rows, with their sawn ends to the front. */
export function woodpile(k: Kit, [x0, x1]: [number, number], [y0, y1]: [number, number], z: number, deep: number, size = 0.13) {
  const across = Math.max(1, Math.floor((x1 - x0) / size));
  const step = (x1 - x0) / across;
  const rows = Math.max(1, Math.floor((y1 - y0) / (step * 0.88)));
  for (let r = 0; r < rows; r++) for (let i = 0; i < across - (r % 2); i++) {
    const [x, y, q] = [x0 + (i + 0.5 + (r % 2) / 2) * step, y0 + step / 2 + r * step * 0.88, k.random(-0.03, 0.03)];
    k.pole([x, y, z - deep / 2], [x, y, z + deep / 2 + q], step * k.random(0.44, 0.53), paint.bark("#8a7058"), { sides: 6, ends: paint.logEnd(["#d9b27c", "#e0c190", "#c99f6a"][Math.floor(k.random(0, 3))]) });
  }
}

/** A mat of stonecrop with tufts of grass. */
export function greenRoof(k: Kit, [x, z]: Spot, [w, d]: [number, number], y: (x: number, z: number) => number, tufts: number, tall = 0.16) {
  k.sheet((u, v) => [x + (u - 0.5) * w, y(x + (u - 0.5) * w, z + (0.5 - v) * d) + 0.012 * Math.sin(u * 23) * Math.sin(v * 17), z + (0.5 - v) * d], paint.soil("#a9c069"), { parts: [10, 8] });
  for (let i = 0; i < tufts; i++) {
    const [px, pz] = [x + (((i * 0.618) % 1) - 0.5) * (w - 0.35), z + ((i + 0.5) / tufts - 0.5) * (d - 0.35)];
    k.plant([px, y(px, pz) - 0.01, pz], (["trailing", "blue-grass", "daisies"] as const)[i % 3]!, { spread: 0.42, height: i % 3 ? tall : tall * 0.5, flower: i % 3 === 2 ? "#e8c93f" : undefined });
  }
}

export const FINISH = { oiled: paint.wood, rough: paint.roughWood, painted: paint.paintedWood };
export type Finish = keyof typeof FINISH;
export const COVER = { shingles: paint.shingles, felt: paint.felt, tiles: paint.tiles, corrugated: paint.corrugated, shakes: paint.shakes, metal: paint.metal, thatch: paint.thatch };
export type Cover = keyof typeof COVER;
const about = (w: number, d: number, side = 0.14, front = 0.16): Body => ({ x0: -w / 2 + side, x1: w / 2 - side, z0: -d / 2 + side, z1: d / 2 - front });

export const BUILDS = {
  /** The common garden house with a pitched roof. */
  "gable-house": define({ gableFront: true as boolean, clad: "stand" as Clad, finish: "oiled" as Finish, wall: paint.WOOD.spruce as string, trim: "#f1ece0", cover: "shingles" as Cover, roof: "#6b4038", door: "ledged" as DoorKind, leaf: "#c99a63", leaves: 1, windows: "none" as "none" | "front" | "sides", shutters: false as boolean, flowers: false as boolean, steep: 0.3 }, (k, { w, d, h }, s) => {
    const [wall, trim] = [FINISH[s.finish](s.wall), FINISH[s.finish](s.trim)];
    const eave = h * (1 - s.steep);
    const under = profileRoof(k, "gable", { across: s.gableFront ? "x" : "z", size: [w, d], eave, top: h, paint: COVER[s.cover](s.roof), trim, seams: s.cover === "metal" });
    const body = about(w, d, 0.14, s.flowers ? 0.3 : 0.16);
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, foot: paint.roughWood("#6f655a") });
    const wide = body.x1 - body.x0;
    const tall = Math.min(1.88, eave - 0.24);
    const dw = Math.min(s.leaves > 1 ? 1.5 : 0.82, wide * 0.7);
    const aside = s.windows === "front" ? -wide * 0.22 : 0;
    on(k, body, "front", aside, 0.07, () => door(k, dw, tall, { kind: s.door, paint: FINISH[s.finish](s.leaf), trim, leaves: s.leaves }));
    const pane = (free: number) => windowIn(k, Math.min(0.72, free * 0.42), 0.62, trim, { shutters: s.shutters ? FINISH[s.finish](s.leaf) : undefined, flowers: s.flowers });
    if (s.windows === "front") on(k, body, "front", wide * 0.24, 1.08, () => pane(wide * 0.5));
    if (s.windows === "sides") for (const f of ["left", "right"] as const) on(k, body, f, 0, 1.08, () => pane(d * 0.7));
    k.box([aside, 0, d / 2 - 0.08], [dw + 0.2, 0.05, 0.15], paint.roughWood("#6f655a"));
  }),

  /** A big door that slides on a steel rail in front of the wall. */
  "sliding-barn": define({ clad: "batten" as Clad, wall: "#a39d92", leaf: "#a06a42", roof: "#4a4f53" }, (k, { w, d, h }, s) => {
    const wall = paint.roughWood(s.wall);
    const under = profileRoof(k, "gable", { across: "x", size: [w, d], eave: h * 0.68, top: h, paint: paint.metal(s.roof), seams: true, trim: paint.metal(s.roof) });
    const body = about(w, d, 0.14, 0.2);
    shell(k, body, under, { clad: s.clad, paint: wall }, { foot: paint.concrete() });
    const wide = body.x1 - body.x0;
    const [dw, tall] = [Math.min(1.25, wide * 0.52), Math.min(1.95, h * 0.68 - 0.2)];
    const iron = paint.metal("#2f3336");
    on(k, body, "front", 0, 0.05, () => {
      k.box([dw * 0.42, 0, 0], [dw * 0.9, tall, 0.03], paint.paintedWood("#4a453f"));
      k.box([0, tall + 0.04, 0.075], [wide * 0.96, 0.05, 0.012], iron);
      k.within([-dw * 0.36, 0, 0.055], 0, () => {
        const wood = paint.wood(s.leaf);
        k.wall([-dw / 2, 0, 0], [dw / 2, 0, 0], tall, { board: 0.13, thick: 0.022 }, wood);
        for (const y of [0, tall / 2 - 0.06, tall - 0.12]) k.box([0, y, 0.021], [dw, 0.12, 0.02], wood);
        for (const e of [-1, 1]) k.box([e * (dw / 2 - 0.06), 0, 0.02], [0.12, tall, 0.02], wood);
        for (const [a, b] of [[0.1, tall / 2 - 0.04], [tall / 2 + 0.04, tall - 0.1]] as const) k.beam([-dw * 0.42, a, 0.018], [dw * 0.42, b, 0.018], [0.018, 0.1], wood);
        for (const e of [-1, 1]) { k.box([e * dw * 0.34, tall - 0.2, 0.036], [0.045, 0.32, 0.008], iron); k.pole([e * dw * 0.34, tall + 0.1, 0.012], [e * dw * 0.34, tall + 0.1, 0.044], 0.055, iron, { sides: 10 }); }
        k.tube([[dw * 0.4, 0.8, 0.03], [dw * 0.4, 0.8, 0.075], [dw * 0.4, 1.15, 0.075], [dw * 0.4, 1.15, 0.03]], 0.012, iron, { sides: 5 });
      });
    });
  }),

  /** One roof slope, to the back, to the front or to a side. */
  "lean-to": define({ high: "front" as "front" | "back" | "left", clad: "lie" as Clad, finish: "painted" as Finish, wall: "#3b3f42", trim: "#3b3f42", leaf: "#b98350", cover: "felt" as Cover, roof: "#55585a", pitch: 0.18, door: "flush" as DoorKind, leaves: 1, glass: "strip" as "none" | "strip" | "window" | "tall", doorAt: 0 }, (k, { w, d, h }, s) => {
    const [wall, trim] = [FINISH[s.finish](s.wall), FINISH[s.finish](s.trim)];
    const eave = h * (1 - s.pitch);
    const under = profileRoof(k, s.high === "front" ? "up" : "down", { across: s.high === "left" ? "x" : "z", size: [w, d], eave, top: h, paint: COVER[s.cover](s.roof), trim, seams: s.cover === "metal", cap: false });
    const body = about(w, d, 0.1, 0.18);
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, foot: paint.concrete() });
    const wide = body.x1 - body.x0;
    const low = Math.min(under(body.x0, body.z1), under(body.x1, body.z1));
    const tall = Math.min(1.92, low - 0.18 - (s.glass === "strip" ? 0.36 : 0));
    const dw = Math.min(s.leaves > 1 ? 1.45 : 0.86, wide * 0.66);
    on(k, body, "front", s.doorAt * wide, 0.07, () => door(k, dw, tall, { kind: s.door, paint: paint.wood(s.leaf), trim, leaves: s.leaves }));
    if (s.glass === "strip") on(k, body, "front", 0, tall + 0.24, () => windowIn(k, wide * 0.84, 0.2, trim, { panes: [Math.max(2, Math.round(wide / 0.7)), 1] }));
    if (s.glass === "window") on(k, body, "front", -Math.sign(s.doorAt || -1) * wide * 0.25, 1.05, () => windowIn(k, wide * 0.3, 0.6, trim));
    if (s.glass === "tall") on(k, body, "front", -Math.sign(s.doorAt || -1) * wide * 0.27, 0.3, () => windowIn(k, wide * 0.24, tall - 0.3, trim, { panes: [1, 3] }));
    if (s.high !== "left") k.beam([-w / 2 + 0.02, under(0, -d / 2) - 0.05, -d / 2 + 0.03], [w / 2 - 0.02, under(0, -d / 2) - 0.05, -d / 2 + 0.03], [0.05, 0.05], trim);
  }),

  /** A modern box with a flat roof. */
  "flat-box": define({ clad: "slats" as Clad, wall: "#a8713f", frame: "#383d41", door: "hidden" as "hidden" | "glass" | "double", canopy: 0, plain: "wood" as "wood" | "plaster" }, (k, { w, d, h }, s) => {
    const metal = paint.metal(s.frame);
    const top = h - 0.16;
    const wall = s.plain === "plaster" ? paint.concrete(s.wall) : paint.wood(s.wall);
    k.box([0, top, 0], [w, 0.13, d], metal);
    k.box([0, h - 0.031, 0], [w - 0.12, 0.012, d - 0.12], paint.felt("#777b7c"));
    for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.03), h - 0.032, 0], [0.06, 0.032, d], metal); k.box([0, h - 0.032, e * (d / 2 - 0.03)], [w - 0.12, 0.032, 0.06], metal); }
    const body: Body = { x0: -w / 2 + 0.05 , x1: w / 2 - 0.05, z0: -d / 2 + 0.05, z1: d / 2 - 0.08 - s.canopy * d };
    shell(k, body, () => top, { clad: s.clad, paint: wall, behind: paint.wood("#3a332c") }, { foot: paint.concrete(), corner: s.clad === "panel" ? undefined : metal });
    if (s.canopy) for (const e of [-1, 1]) k.box([e * (w / 2 - 0.06), 0, d / 2 - 0.06], [0.08, top, 0.08], metal);
    const wide = body.x1 - body.x0;
    const tall = Math.min(2, top - 0.2);
    if (s.door === "hidden") on(k, body, "front", wide * 0.2, 0.07, () => {
      const dw = Math.min(0.95, wide * 0.5);
      for (const e of [-1, 1]) k.box([(e * dw) / 2, 0, 0.004], [0.012, tall, 0.01], paint.wood("#3a332c"));
      k.box([0, tall, 0.004], [dw, 0.012, 0.01], paint.wood("#3a332c"));
      k.tube([[-dw * 0.4, 0.75, 0], [-dw * 0.4, 0.75, 0.06], [-dw * 0.4, 1.35, 0.06], [-dw * 0.4, 1.35, 0]], 0.014, metal, { sides: 6 });
    });
    else on(k, body, "front", 0, 0.07, () => {
      const dw = Math.min(1.7, wide * 0.72);
      if (s.door === "double") return door(k, dw, tall, { kind: "flush", paint: metal, leaves: 2, iron: paint.steel() });
      k.box([0, 0, 0.002], [dw, tall, 0.01], paint.metal(DARK));
      k.box([0, 0, 0.012], [dw, tall, 0.006], paint.glass());
      for (const x of [-dw / 2, 0, 0.05, dw / 2]) k.box([x, 0, 0.022], [0.05, tall, 0.035], metal);
      for (const y of [0, tall]) k.box([0, y, 0.021], [dw + 0.05, 0.05, 0.035], metal);
      k.box([0.05, 0.95, 0.045], [0.022, 0.4, 0.02], paint.metal("#c9cdd0"));
    });
    if (s.canopy) k.deck([0, 0, d / 2 - 0.04 - (s.canopy * d) / 2], [w - 0.02, s.canopy * d + 0.06], { board: 0.14, thick: 0.06 }, paint.wood(s.wall));
  }),

  /** A roof with four slopes. */
  "hip-house": define({ clad: "lap" as Clad, finish: "painted" as Finish, wall: "#dfe3da", trim: "#ffffff", leaf: "#54707a", cover: "tiles" as Cover, roof: "#a9563c", pitch: 0.28, leaves: 1, windows: 2, finial: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, trim] = [FINISH[s.finish](s.wall), FINISH[s.finish](s.trim)];
    const crest = h - (s.finial ? 0.2 : 0.02);
    const eave = crest * (1 - s.pitch);
    const cover = COVER[s.cover](s.roof);
    const under = hipRoof(k, [w, d], eave, crest, cover, trim);
    if (s.finial) k.lathe([0, crest - 0.02, 0], [[0.03, 0], [0.045, 0.03], [0.02, 0.06], [0.05, 0.12], [0.02, 0.17], [0, 0.22]], trim, { sides: 8 });
    const body = about(w, d, 0.2, 0.2);
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, foot: paint.concrete() });
    const wide = body.x1 - body.x0;
    on(k, body, "front", 0, 0.07, () => door(k, Math.min(s.leaves > 1 ? 1.4 : 0.85, wide * 0.5), Math.min(1.95, eave - 0.22), { kind: s.leaves > 1 ? "glazed" : "panel", paint: FINISH[s.finish](s.leaf), trim, leaves: s.leaves }));
    if (s.windows > 1) for (const e of [-1, 1]) on(k, body, "front", e * wide * 0.36, 1.05, () => windowIn(k, wide * 0.15, 0.7, trim, { panes: [1, 3] }));
    if (s.windows > 0) for (const f of ["left", "right"] as const) on(k, body, f, 0, 1.05, () => windowIn(k, Math.min(0.8, d * 0.35), 0.7, trim));
  }),

  /** A roof bent into an arch over straight walls. */
  "arched-roof": define({ clad: "stand" as Clad, wall: "#c08650", trim: "#5a4636", cover: "shakes" as Cover, roof: "#a58262" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.wood(s.wall), paint.wood(s.trim)];
    const under = profileRoof(k, "round", { across: "x", size: [w, d], eave: h * 0.66, top: h, paint: COVER[s.cover](s.roof), trim });
    const body = about(w, d);
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, foot: paint.roughWood("#6f655a") });
    const wide = body.x1 - body.x0;
    const dw = Math.min(0.95, wide * 0.46);
    const tall = h * 0.62;
    on(k, body, "front", 0, 0.07, () => {
      const arc = Array.from({ length: 9 }, (_, i): At => { const a = (i / 8) * Math.PI; return [(Math.cos(a) * dw) / 2, tall - dw * 0.32 + Math.sin(a) * dw * 0.4, 0.012]; });
      k.slab([[-dw / 2, 0, 0.012], [dw / 2, 0, 0.012], ...arc], 0.024, trim, { grain: [0, 1, 0] });
      k.tube([[dw / 2 + 0.02, 0, 0.02], ...arc.map(([x, y]): At => [x * 1.05, y + 0.012, 0.02]), [-dw / 2 - 0.02, 0, 0.02]], 0.028, wall, { sides: 6 });
      for (const y of [0.3, tall * 0.62]) k.box([-dw * 0.14, y, 0.03], [dw * 0.6, 0.04, 0.012], paint.metal("#2f3336"));
      k.pole([dw * 0.32, tall * 0.5, 0.02], [dw * 0.32, tall * 0.5, 0.075], 0.03, paint.metal("#2f3336"));
      k.pole([0, tall * 0.8, 0.02], [0, tall * 0.8, 0.032], 0.1, paint.glass(), { sides: 12 });
      k.tube(Array.from({ length: 12 }, (_, i): At => [Math.sin((i / 12) * 6.283) * 0.11, tall * 0.8 + Math.cos((i / 12) * 6.283) * 0.11, 0.03]), 0.014, wall, { sides: 5, closed: true });
    });
    for (const f of ["left", "right"] as const) on(k, body, f, 0, 0.95, () => windowIn(k, d * 0.3, 0.45, trim));
  }),

  /** A small barn: a broken roof with a loft, large doors with crosses. */
  "gambrel-barn": define({ clad: "stand" as Clad, wall: "#8f3a2e", trim: "#f3efe6", roof: "#4d5052", leaves: 2, hatch: true as boolean, store: false as boolean, sideDoor: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.paintedWood(s.wall), paint.paintedWood(s.trim)];
    const extra = s.store ? w * 0.28 : 0;
    const main = w - extra;
    const cx = extra / 2;
    const under = profileRoof(k, "gambrel", { across: "x", size: [main, d], at: [cx, 0], eave: h * 0.56, top: h, paint: paint.shingles(s.roof), trim });
    const body: Body = { x0: cx - main / 2 + 0.12, x1: cx + main / 2 - 0.12, z0: -d / 2 + 0.12, z1: d / 2 - 0.16 };
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, foot: paint.paintedWood("#7d7a74") });
    const wide = body.x1 - body.x0;
    const dw = Math.min(s.leaves > 1 ? 1.6 : 0.95, wide * 0.72);
    const tall = Math.min(1.95, h * 0.62);
    on(k, body, "front", 0, 0.07, () => door(k, dw, tall, { kind: "cross", paint: wall, trim, leaves: s.leaves }));
    if (s.hatch) on(k, body, "front", 0, h * 0.72, () => { k.box([0, 0, 0.004], [0.5, h * 0.15, 0.02], wall); for (const e of [-1, 1]) { k.box([e * 0.26, -0.03, 0.014], [0.05, h * 0.15 + 0.08, 0.03], trim); k.beam([-e * 0.22, 0.02, 0.02], [e * 0.22, h * 0.15 - 0.02, 0.02], [0.012, 0.05], trim); } for (const y of [-0.03, h * 0.15]) k.box([0, y, 0.014], [0.47, 0.05, 0.03], trim); });
    else on(k, body, "front", 0, h * 0.72, () => windowIn(k, 0.42, h * 0.13, trim));
    if (s.sideDoor) on(k, body, "right", 0, 1, () => windowIn(k, Math.min(0.9, d * 0.35), 0.55, trim, { panes: [3, 2] }));
    if (s.store) {
      const [x0, x1] = [-w / 2, cx - main / 2 + 0.12];
      k.slab([[x0, h * 0.42, d / 2 - 0.1], [x1 + 0.02, h * 0.55, d / 2 - 0.1], [x1 + 0.02, h * 0.55, -d / 2 + 0.05], [x0, h * 0.42, -d / 2 + 0.05]], 0.035, paint.shingles(s.roof), { edge: trim });
      for (const z of [-d / 2 + 0.12, 0, d / 2 - 0.2]) k.box([x0 + 0.07, 0, z], [0.08, h * 0.42 - 0.03, 0.08], trim);
      woodpile(k, [x0 + 0.14, x1 - 0.04], [0.05, h * 0.36], -0.02, d - 0.5);
    }
  }),

  /** A long slope to the back and a short one to the front. */
  saltbox: define({ clad: "lap" as Clad, wall: "#7e8f86", trim: "#efeade", leaf: "#b35f3a", roof: "#5b5552" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.paintedWood(s.wall), paint.paintedWood(s.trim)];
    const crest = h * 0.82;
    const under = profileRoof(k, "saltbox", { across: "z", size: [w, d], eave: h * 0.44, top: crest, paint: paint.shingles(s.roof), trim });
    const body = about(w, d, 0.14, 0.32);
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, foot: paint.paintedWood("#7d7a74") });
    const wide = body.x1 - body.x0;
    const tall = under(0, body.z1) - 0.18;
    on(k, body, "front", -wide * 0.2, 0.07, () => door(k, 0.8, tall, { kind: "panel", paint: paint.paintedWood(s.leaf), trim }));
    on(k, body, "front", wide * 0.24, 1, () => windowIn(k, wide * 0.32, 0.62, trim, { panes: [3, 2], flowers: true }));
    on(k, body, "right", -d * 0.12, 0.95, () => windowIn(k, 0.45, 0.5, trim));
    const z = d * 0.19;
    k.box([0, crest - 0.12, z], [0.42, h - crest - 0.06, 0.42], trim);
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { k.box([0, crest + 0.02 + i * 0.05, z + e * 0.212], [0.3, 0.028, 0.014], wall); k.box([e * 0.212, crest + 0.02 + i * 0.05, z], [0.014, 0.028, 0.3], wall); }
    k.pointedRoof([0, h - 0.24, z], 0.4, 0.2, 4, paint.shingles(s.roof), 0.025);
  }),

  /** Round logs that cross at the corners. */
  "log-cabin": define({ wood: "#c08a52", roof: "#7b6a55", cover: "shakes" as Cover, thick: 0.15, gableFront: true as boolean, chimney: false as boolean }, (k, { w, d, h }, s) => {
    const log = paint.wood(s.wood);
    const crest = s.chimney ? h - 0.24 : h;
    const under = profileRoof(k, "gable", { across: s.gableFront ? "x" : "z", size: [w, d], eave: h * 0.64, top: crest, paint: COVER[s.cover](s.roof), thick: 0.05, trim: log });
    const body = about(w, d, 0.28, 0.3);
    const down: Under = (x, z) => under(x, z) - 0.02;
    for (const [face, base] of [["front", 0.04], ["back", 0.04], ["left", 0.04 + s.thick / 2], ["right", 0.04 + s.thick / 2]] as const) side(k, ...cornersOf(body)[face], down, { clad: "log", paint: log, board: s.thick, base });
    for (const x of [body.x0, body.x1]) for (const z of [body.z0, body.z1]) k.rock([x, 0, z], [0.36, 0.1, 0.36], paint.stone());
    const wide = body.x1 - body.x0;
    const trim = paint.wood("#8a5d38");
    on(k, body, "front", !s.gableFront ? -wide * 0.2 : 0, 0.06, () => door(k, 0.8, h * 0.6, { kind: "ledged", paint: trim }), s.thick * 0.54);
    on(k, body, s.gableFront ? "right" : "front", s.gableFront ? 0 : wide * 0.24, 0.9, () => windowIn(k, 0.55, 0.5, trim, { shutters: s.gableFront ? undefined : trim }), s.thick * 0.54);
    if (s.chimney) { k.box([w * 0.22, h * 0.7, -d * 0.18], [0.3, h * 0.3 - 0.05, 0.3], paint.stone("#b3aa9b")); k.box([w * 0.22, h - 0.05, -d * 0.18], [0.36, 0.05, 0.36], paint.stone()); }
  }),

  /** Thin pressed steel sheets with sliding doors. */
  "sheet-metal": define({ profile: "gable" as Profile, wall: "#6d7f72", trim: "#e4e4dc", doors: 2, window: false as boolean, ribs: 0.16, side: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.metal(s.wall), paint.metal(s.trim)];
    const under = profileRoof(k, s.profile, { across: s.side ? "z" : "x", size: [w, d], eave: h * (s.profile === "gable" ? 0.84 : 0.88), top: h, paint: wall, thick: 0.02, trim, seams: true });
    const body = about(w, d, 0.06, 0.09);
    shell(k, body, under, { clad: "panel", paint: wall }, { corner: trim, foot: paint.metal("#4b5257"), base: 0.03 });
    const wide = body.x1 - body.x0;
    const dw = s.doors > 1 ? Math.min(1.5, wide * 0.6) : 0.75;
    const tall = Math.min(1.75, under(0, body.z1) - 0.2, under(body.x1, body.z1) - 0.12);
    const ribs = (face: Face, long: number, skip = 0) => on(k, body, face, 0, 0, () => {
      const n = Math.round(long / s.ribs);
      for (let i = 1; i < n; i++) {
        const x = (i / n - 0.5) * long;
        if (Math.abs(x) < skip) continue;
        const top = face === "front" || face === "back" ? under(face === "front" ? x : -x, face === "front" ? body.z1 : body.z0) : Math.min(under(body.x0, face === "right" ? -x : x), under(body.x1, face === "right" ? -x : x));
        k.box([x, 0.04, 0.012], [0.05, top - 0.05, 0.016], wall);
      }
    });
    ribs("front", wide, dw / 2 + 0.06); ribs("back", wide); ribs("left", body.z1 - body.z0); ribs("right", body.z1 - body.z0);
    on(k, body, "front", 0, 0.04, () => {
      for (const y of [0, tall]) k.box([0, y, 0.03], [Math.min(wide * 0.98, dw * 1.7), 0.05, 0.05], trim);
      for (let i = 0; i < s.doors; i++) {
        const each = dw / s.doors;
        k.within([(i + 0.5) * each - dw / 2, 0.05, 0.022 + (s.doors > 1 ? 0 : 0.004)], 0, () => {
          k.box([0, 0, 0], [each - 0.01, tall - 0.05, 0.018], trim);
          for (let r = 0; r < 3; r++) k.box([0, 0.08 + (r * (tall - 0.2)) / 3, 0.013], [each * 0.74, (tall - 0.2) / 3 - 0.08, 0.012], wall);
          k.box([(i ? -1 : 1) * each * 0.42, tall * 0.48, 0.03], [0.03, 0.16, 0.03], paint.plastic("#2f3336"));
        });
      }
      for (const e of [-1, 1]) k.box([e * (dw / 2 + 0.035), 0, 0.02], [0.05, tall, 0.04], trim);
    });
    if (s.window) on(k, body, "right", 0, 1.1, () => windowIn(k, d * 0.36, 0.4, trim, { panes: [2, 1] }), 0.024);
  }),

  /** Moulded plastic panels with rounded edges. */
  resin: define({ profile: "gable" as Profile, wall: "#cfc8b8", trim: "#6f665c", roof: "#5d5a56", planks: true as boolean, skylight: false as boolean, window: true as boolean, across: "x" as "x" | "z" }, (k, { w, d, h }, s) => {
    const [wall, trim, roof] = [paint.plastic(s.wall), paint.plastic(s.trim), paint.plastic(s.roof)];
    const under = profileRoof(k, s.profile, { across: s.across, size: [w, d], eave: h * 0.8, top: h, paint: roof, thick: 0.05, trim: roof, seams: s.profile !== "round" });
    const body = about(w, d, 0.08, 0.12);
    shell(k, body, under, s.planks ? { clad: "lap", paint: wall, board: 0.2 } : { clad: "pickets", paint: wall, behind: wall }, { foot: trim, base: 0.08 });
    for (const x of [body.x0 + 0.03, body.x1 - 0.03]) for (const z of [body.z0 + 0.03, body.z1 - 0.03]) k.pole([x, 0.02, z], [x, under(x * 1.04, z * 1.04), z], 0.07, trim, { sides: 10 });
    const wide = body.x1 - body.x0;
    const [dw, tall] = [Math.min(1.36, wide * 0.68), Math.min(1.82, h * 0.74)];
    on(k, body, "front", 0, 0.08, () => {
      k.box([0, tall, 0.02], [dw + 0.16, 0.09, 0.06], trim);
      for (const e of [-1, 1]) k.within([(e * dw) / 4, 0, 0.012], 0, () => {
        k.box([0, 0, 0], [dw / 2 - 0.01, tall, 0.03], trim);
        for (const [y, t] of [[0.08, tall * 0.42], [tall * 0.52, tall * 0.4]] as const) k.box([0, y, 0.014], [dw / 2 - 0.14, t, 0.02], wall);
        k.tube([[-e * (dw / 4 - 0.05), tall * 0.42, 0.015], [-e * (dw / 4 - 0.05), tall * 0.42, 0.065], [-e * (dw / 4 - 0.05), tall * 0.58, 0.065], [-e * (dw / 4 - 0.05), tall * 0.58, 0.015]], 0.012, paint.plastic("#2f3336"), { sides: 6 });
        for (const y of [0.2, tall * 0.8]) k.pole([e * (dw / 4 - 0.004), y, 0.02], [e * (dw / 4 - 0.004), y + 0.12, 0.02], 0.02, trim);
      });
    });
    if (s.window) on(k, body, "right", 0, h * 0.5, () => windowIn(k, d * 0.32, 0.42, trim, { panes: [1, 1] }), 0.02);
    if (s.skylight) for (const e of [-1, 1]) { const x = (e * w) / 4; k.within([x, under(x, 0) + 0.075, 0], [0, 0, -e * Math.atan2(h * 0.2, w / 2)], () => k.box([0, 0, 0], [w * 0.22, 0.012, d * 0.4], paint.polycarbonate())); }
  }),

  /** Walls of brick or stone under a real roof. */
  "masonry-house": define({ wall: "red" as "red" | "yellow" | "dark" | "stone", profile: "gable" as Profile, gableFront: true as boolean, cover: "tiles" as Cover, roof: "#a9563c", trim: "#6b4a33", leaf: "#5a7060", arch: true as boolean, window: true as boolean }, (k, { w, d, h }, s) => {
    const wall = { red: paint.redBrick(), yellow: paint.yellowBrick(), dark: paint.darkBrick(), stone: paint.masonry() }[s.wall];
    const trim = paint.wood(s.trim);
    const under = profileRoof(k, s.profile, { across: s.profile === "gable" && s.gableFront ? "x" : "z", size: [w, d], eave: h * (s.profile === "gable" ? 0.66 : 0.8), top: h, paint: COVER[s.cover](s.roof), thick: 0.06, trim, seams: s.cover === "metal" });
    const body = about(w, d, 0.16, 0.2);
    shell(k, body, under, { clad: "panel", paint: wall }, { base: 0 });
    k.box([0, 0, (body.z0 + body.z1) / 2], [body.x1 - body.x0 + 0.1, 0.14, body.z1 - body.z0 + 0.1], paint.stone("#8e8a83"));
    const wide = body.x1 - body.x0;
    const [dw, tall] = [0.86, Math.min(1.95, under(body.x1, body.z1) - 0.3)];
    const lintel = (long: number, y: number) => {
      const n = Math.round(long / 0.075);
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; k.box([t * long, y + (s.arch ? 0.07 * (1 - 4 * t * t) : 0), 0.014], [long / n - 0.008, 0.2, 0.04], s.wall === "stone" ? paint.stone("#a39c90") : paint.stone(s.wall === "red" ? "#a4523d" : s.wall === "dark" ? "#6d6764" : "#c9ab7c"), { turn: [0, 0, s.arch ? -t * 0.5 : 0] }); }
    };
    const off = s.window ? -wide * 0.2 : 0;
    on(k, body, "front", off, 0.14, () => { door(k, dw, tall - 0.14, { kind: "ledged", paint: paint.wood(s.leaf), trim }); lintel(dw + 0.3, tall - 0.08); }, 0.022);
    if (s.window) on(k, body, "front", wide * 0.25, 1, () => { windowIn(k, Math.min(0.7, wide * 0.28), 0.65, trim, { panes: [2, 3] }); lintel(Math.min(0.7, wide * 0.28) + 0.2, 0.7); }, 0.022);
    on(k, body, "right", 0, 1, () => { windowIn(k, 0.5, 0.5, trim); lintel(0.7, 0.55); }, 0.022);
    k.box([off, 0, d / 2 - 0.07], [dw + 0.24, 0.1, 0.14], paint.stone());
  }),

  /** Dark beams with braces and light panels between them. */
  "timber-frame": define({ fill: "plaster" as "plaster" | "brick", beams: "#4a3527", roof: "#9d4f38", plaster: "#f0eadb" }, (k, { w, d, h }, s) => {
    const timber = paint.roughWood(s.beams);
    const wall = s.fill === "brick" ? paint.redBrick() : paint.concrete(s.plaster);
    const under = profileRoof(k, "gable", { across: "x", size: [w, d], eave: h * 0.6, top: h, paint: paint.tiles(s.roof), thick: 0.06, trim: timber });
    const body = about(w, d, 0.2, 0.22);
    shell(k, body, under, { clad: "panel", paint: wall }, { foot: paint.concrete("#9a968e"), corner: timber, base: 0.14 });
    const eave = under(body.x1, 0);
    const wide = body.x1 - body.x0;
    const deep = body.z1 - body.z0;
    const post = (x: number, y0: number, y1: number) => k.box([x, y0, 0], [0.1, y1 - y0, 0.04], timber);
    const rail = (y: number, x0: number, x1: number) => k.box([(x0 + x1) / 2, y, 0.002], [x1 - x0, 0.1, 0.04], timber);
    const brace = (x0: number, y0: number, x1: number, y1: number) => k.beam([x0, y0, -0.002], [x1, y1, -0.002], [0.036, 0.09], timber);
    for (const f of ["front", "back"] as const) on(k, body, f, 0, 0, () => {
      rail(0.14, -wide / 2, wide / 2); rail(eave - 0.12, -wide / 2, wide / 2);
      const up = under(0, 0);
      post(0, eave - 0.05, up - 0.02);
      const half = wide * 0.27;
      rail(eave + (up - eave) * 0.42, -half, half);
      for (const e of [-1, 1]) { post(e * half * 0.98, eave - 0.05, under(half, 0) - 0.02); post(e * 0.52, 0.2, eave - 0.05); brace(e * (wide / 2 - 0.06), 0.24, e * 0.58, eave * 0.52); if (wide > 2) rail(eave * 0.52, Math.min(e * 0.52, (e * wide) / 2), Math.max(e * 0.52, (e * wide) / 2)); }
      if (f === "back") post(0, 0.2, eave);
    }, 0.026);
    on(k, body, "front", 0, 0.14, () => door(k, 0.88, eave - 0.34, { kind: "ledged", paint: paint.roughWood("#8a6442"), trim: timber }), 0.024);
    for (const f of ["left", "right"] as const) on(k, body, f, 0, 0, () => {
      rail(0.14, -deep / 2, deep / 2); rail(eave - 0.12, -deep / 2, deep / 2); rail(eave * 0.5, -deep / 2, deep / 2);
      for (const x of [-deep * 0.17, deep * 0.17]) post(x, 0.2, eave - 0.05);
      for (const e of [-1, 1]) { brace(e * (deep / 2 - 0.05), 0.24, e * deep * 0.2, eave * 0.5); brace(e * (deep / 2 - 0.05), eave - 0.16, e * deep * 0.2, eave * 0.55); }
      k.within([0, eave * 0.5 + 0.1, 0], 0, () => windowIn(k, deep * 0.26, eave * 0.5 - 0.28, timber));
    }, 0.026);
  }),

  /** A glazed front with a bench for pots, a closed part behind. */
  "potting-shed": define({ wood: "#8f9f8a", half: false as boolean, roof: "#5b5f61", brick: false as boolean }, (k, { w, d, h }, s) => {
    const timber = paint.paintedWood(s.wood);
    const eave = h * 0.7;
    const [z0, z1] = [-d / 2 + 0.08, d / 2 - 0.12];
    const [x0, x1] = [-w / 2 + 0.08, w / 2 - 0.08];
    const mid = s.half ? 0 : x0;
    const cap = h - 0.012;
    const slope = (z: number) => eave + (cap - eave) * (1 - Math.abs(z) / (d / 2));
    const plane = (a: number, b: number, front: boolean, cover: Paint, thick: number) => { const e = front ? 1 : -1; k.slab([[a, eave, (e * d) / 2], [b, eave, (e * d) / 2], [b, cap, 0], [a, cap, 0]], thick, cover); };
    const solid = paint.shingles(s.roof);
    if (s.half) { plane(-w / 2, mid, true, solid, 0.04); plane(-w / 2, mid, false, solid, 0.04); }
    const from = s.half ? mid : -w / 2;
    plane(from, w / 2, true, paint.glass(), 0.008);
    plane(from, w / 2, false, solid, 0.04);
    k.box([0, cap - 0.045, 0], [w, 0.055, 0.07], timber);
    { const n = Math.max(2, Math.round((w / 2 - from) / 0.55)); for (let i = 0; i <= n; i++) { const x = from + 0.02 + ((w / 2 - from - 0.04) * i) / n; k.beam([x, eave - 0.004, d / 2 - 0.006], [x, cap - 0.004, 0], [0.035, 0.04], timber); } k.box([(from + w / 2) / 2, eave - 0.05, d / 2 - 0.025], [w / 2 - from, 0.05, 0.05], timber); }
    const under: Under = (_, z) => slope(z) - 0.05;
    const low = s.brick ? paint.redBrick() : timber;
    side(k, [x0, z0], [x1, z0], under, { clad: "lap", paint: timber, out: [0, -1] });
    const sill = 0.8;
    const glazed = (a: Spot, b: Spot, out: Spot) => {
      side(k, a, b, () => sill, { clad: s.brick ? "panel" : "lap", paint: low, out });
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(long / 0.5));
      const spot = (t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (let i = 0; i <= n; i++) { const [x, z] = spot(i / n); k.beam([x, sill, z], [x, under(x, z), z], [0.05, 0.05], timber); if (i < n) { const [p, q] = spot((i + 1) / n); k.slab([[x, sill, z], [p, sill, q], [p, under(p, q), q], [x, under(x, z), z]], 0.006, paint.glass()); } }
      const [p, q] = [spot(0), spot(1)];
      k.beam([p[0], sill + 0.01, p[1]], [q[0], sill + 0.01, q[1]], [0.1, 0.04], timber);
      const level = Math.min(under(...p), under(...q));
      k.beam([p[0], level - 0.02, p[1]], [q[0], level - 0.02, q[1]], [0.05, 0.05], timber);
      k.beam([p[0], (sill + level) / 2, p[1]], [q[0], (sill + level) / 2, q[1]], [0.03, 0.03], timber);
    };
    const dw = 0.8;
    const gate = s.half ? x0 + (mid - x0) / 2 : 0;
    if (s.half) {
      side(k, [x0, z0], [x0, z1], under, { clad: "lap", paint: timber, out: [-1, 0] });
      side(k, [x0, z1], [mid, z1], under, { clad: "lap", paint: timber, out: [0, 1] });
      side(k, [mid, z0], [mid, z1], under, { clad: "stand", paint: timber });
      glazed([mid, z1], [x1, z1], [0, 1]);
    } else {
      glazed([x0, z0], [x0, z1], [-1, 0]);
      glazed([x0, z1], [gate - dw / 2, z1], [0, 1]); glazed([gate + dw / 2, z1], [x1, z1], [0, 1]);
    }
    glazed([x1, z1], [x1, z0], [1, 0]);
    k.within([gate, 0.02, z1 + (s.half ? 0.013 : 0)], 0, () => {
      if (s.half) return door(k, dw, under(0, z1) - 0.14, { kind: "ledged", paint: timber, iron: paint.plastic("#3a3d40") });
      const tall = under(0, z1) - 0.04;
      for (const e of [-1, 1]) k.box([e * (dw / 2 - 0.04), 0, 0], [0.08, tall, 0.045], timber);
      for (const [y, t] of [[0, 0.5], [tall * 0.55, 0.05], [tall - 0.08, 0.08]] as const) k.box([0, y, 0], [dw - 0.16, t, 0.04], timber);
      k.box([0, 0.5, 0], [dw - 0.16, tall - 0.58, 0.006], paint.glass());
      k.tube([[dw * 0.38, 0.95, 0.02], [dw * 0.38, 0.95, 0.06], [dw * 0.27, 0.95, 0.06]], 0.009, paint.plastic("#3a3d40"), { sides: 5 });
    });
    const [a, b] = s.half ? [mid + 0.1, x1 - 0.08] : [gate + dw / 2 + 0.08, x1 - 0.08];
    k.deck([(a + b) / 2, sill + 0.03, z1 - 0.25], [b - a, 0.38], { board: 0.12 }, timber);
    const pots = Math.max(2, Math.min(4, Math.round((b - a) / 0.35)));
    for (let i = 0; i < pots; i++) { const x = a + ((i + 0.5) * (b - a)) / pots; k.lathe([x, sill + 0.058, z1 - 0.24], [[0.06, 0], [0.09, 0.14], [0.1, 0.14], [0.1, 0.17], [0.085, 0.17], [0.08, 0.14], [0, 0.14]], paint.plastic("#b5653f"), { sides: 10 }); if (i < 3) k.plant([x, sill + 0.19, z1 - 0.24], i % 2 ? "herbs" : "geranium", { spread: 0.28, height: 0.28 }); }
  }),

  /** A closed part for tools beside an open one for firewood. */
  "wood-store": define({ share: 0.5, high: "front" as "front" | "gable", clad: "stand" as Clad, wall: "#b98a5a", trim: "#8a6240", cover: "felt" as Cover, roof: "#5d6062", tiers: 1, leaves: 1 }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.roughWood(s.wall), paint.roughWood(s.trim)];
    const under = profileRoof(k, s.high === "gable" ? "gable" : "up", { across: "z", size: [w, d], eave: h * (s.high === "gable" ? 0.76 : 0.84), top: h, paint: COVER[s.cover](s.roof), trim });
    const [x0, x1, z0, z1] = [-w / 2 + 0.1, w / 2 - 0.1, -d / 2 + 0.08, d / 2 - 0.16];
    const mid = x0 + (x1 - x0) * s.share;
    if (s.share > 0.05) {
      shell(k, { x0, x1: mid, z0, z1 }, under, { clad: s.clad, paint: wall }, { corner: trim });
      on(k, { x0, x1: mid, z0, z1 }, "front", 0, 0.07, () => door(k, Math.min(s.leaves > 1 ? 1.3 : 0.78, (mid - x0) * 0.76), Math.min(1.88, under(0, z1) - 0.24), { kind: "ledged", paint: wall, trim, leaves: s.leaves }));
    }
    const slat = (a: Spot, b: Spot) => { const top = Math.min(under(...a), under(...b)) - 0.05; const n = Math.max(3, Math.round(top / 0.2)); k.slats([a[0], 0.14, a[1]], [b[0], 0.14, b[1]], [0, (top - 0.14) / n, 0], n, [0.02, 0.1], wall); };
    slat([mid, z0], [x1, z0]); slat([x1, z0], [x1, z1]);
    if (s.share <= 0.05) slat([mid, z0], [mid, z1]);
    for (const x of s.share > 0.05 ? [x1] : [mid, (mid + x1) / 2, x1]) for (const z of [z0, z1]) k.box([x, 0, z], [0.09, under(x, z + 0.045), 0.09], trim);
    const room = under(0, 0) - 0.16;
    for (let t = 0; t < s.tiers; t++) {
      const y = 0.08 + (t * room) / s.tiers;
      k.deck([(mid + x1) / 2, y - 0.03, (z0 + z1) / 2], [x1 - mid - 0.1, z1 - z0 - 0.06], { board: 0.12, gap: 0.05, thick: 0.03 }, trim);
      if (s.share > 0.05) woodpile(k, [mid + 0.07, x1 - 0.06], [y, y + (room / s.tiers) * (t % 2 ? 0.55 : 0.78)], (z0 + z1) / 2 + 0.05, (z1 - z0) * 0.8, 0.15);
      else { const c = (mid + x1) / 2; woodpile(k, [mid + 0.07, c - 0.06], [y, y + (room / s.tiers) * 0.85], (z0 + z1) / 2, (z1 - z0) * 0.8, 0.15); woodpile(k, [c + 0.06, x1 - 0.06], [y, y + (room / s.tiers) * (t % 2 ? 0.8 : 0.5)], (z0 + z1) / 2, (z1 - z0) * 0.8, 0.15); }
    }
  }),

  /** The roof goes on over a deck with posts and a railing. */
  veranda: define({ deep: 0.32, clad: "lie" as Clad, wall: "#c9995f", trim: "#f2ede2", leaf: "#5f7f86", cover: "shingles" as Cover, roof: "#4f5a52", gableFront: true as boolean, rail: true as boolean, bench: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.wood(s.wall), paint.paintedWood(s.trim)];
    const under = profileRoof(k, "gable", { across: s.gableFront ? "x" : "z", size: [w, d], eave: h * 0.7, top: h, paint: COVER[s.cover](s.roof), trim });
    const base = 0.16;
    const back = about(w, d);
    const body: Body = { ...back, z1: back.z1 - d * s.deep };
    shell(k, body, under, { clad: s.clad, paint: wall, base }, { corner: trim, base });
    k.deck([0, base - 0.028, 0], [w - 0.2, d - 0.1], { board: 0.14 }, paint.wood("#9b744d"));
    for (const x of [-1, 0, 1]) k.box([x * (w / 2 - 0.16), 0, 0], [0.09, base - 0.03, d - 0.14], paint.wood("#6b513a"));
    k.box([0, 0, d / 2 - 0.02], [0.9, 0.08, 0.06], paint.wood("#9b744d"));
    const z = d / 2 - 0.12;
    const posts = s.gableFront ? [-1, 1] : [-1, -0.32, 0.32, 1];
    const px = (e: number) => e * (w / 2 - 0.16);
    const lintel = under(px(1), z) - 0.02;
    for (const e of posts) {
      k.box([px(e), base, z], [0.1, lintel - base, 0.1], trim);
      for (const t of [-1, 1]) if (Math.abs(px(e) + t * 0.3) < w / 2 - 0.1) k.beam([px(e), lintel - 0.36, z], [px(e) + t * 0.3, lintel - 0.06, z], [0.05, 0.06], trim);
    }
    k.box([0, lintel - 0.06, z], [w - 0.24, 0.1, 0.08], trim);
    if (s.gableFront) side(k, [-w / 2 + 0.16, z], [w / 2 - 0.16, z], under, { clad: "stand", paint: wall, base: lintel + 0.03 });
    if (s.rail) for (const e of [-1, 1]) {
      const inner = s.gableFront ? 0.5 : (w / 2 - 0.16) * 0.32;
      for (const y of [0.24, 0.92]) { k.beam([e * inner, y, z], [px(e), y, z], [0.05, 0.06], trim); k.beam([px(e), y, z], [px(e), y, body.z1], [0.05, 0.06], trim); }
      const n = Math.max(2, Math.round((w / 2 - 0.16 - inner) / 0.13));
      k.slats([e * inner, 0.24, z], [e * inner, 0.92, z], [(e * (w / 2 - 0.16 - inner)) / n, 0, 0], n, [0.03, 0.03], trim);
      const m = Math.max(2, Math.round((z - body.z1) / 0.13));
      k.slats([px(e), 0.24, z], [px(e), 0.92, z], [0, 0, -(z - body.z1) / m], m, [0.03, 0.03], trim);
    }
    const wide = body.x1 - body.x0;
    on(k, body, "front", s.gableFront ? 0 : -wide * 0.18, base, () => door(k, 0.84, Math.min(1.92, lintel - 0.3), { kind: "glazed", paint: paint.paintedWood(s.leaf), trim }));
    for (const e of s.gableFront ? [-1, 1] : [1]) on(k, body, "front", e * wide * (s.gableFront ? 0.35 : 0.22), 1.02, () => windowIn(k, wide * (s.gableFront ? 0.15 : 0.28), 0.65, trim));
    if (s.bench) { const x = wide * 0.27; k.deck([x, base + 0.4, body.z1 + 0.24], [1, 0.36], { board: 0.11 }, wall); for (const e of [-1, 1]) k.box([x + e * 0.4, base, body.z1 + 0.24], [0.06, 0.4, 0.32], wall); }
  }),

  /** A narrow cupboard for tools, closed or with open doors. */
  cupboard: define({ open: false as boolean, profile: "up" as Profile, clad: "stand" as Clad, finish: "oiled" as Finish, wall: "#c08650", trim: "#8f6038", cover: "felt" as Cover, roof: "#55585a", leaves: 2, louvre: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, trim] = [FINISH[s.finish](s.wall), FINISH[s.finish](s.trim)];
    const deep = s.open ? Math.max(d * 0.3, d - w * 0.32) : d;
    const cz = -(d - deep) / 2;
    const wide = s.open ? w * 0.86 : w;
    const under = profileRoof(k, s.profile, { across: s.profile === "up" ? "z" : "x", size: [wide, deep], at: [0, cz], eave: h * (s.profile === "up" ? 0.92 : 0.84), top: h, paint: COVER[s.cover](s.roof), trim, thick: 0.025 });
    const body: Body = { x0: -wide / 2 + 0.05, x1: wide / 2 - 0.05, z0: cz - deep / 2 + 0.04, z1: cz + deep / 2 - 0.1 };
    shell(k, body, under, { clad: s.clad, paint: wall }, { corner: trim, base: 0.08, skip: s.open ? ["front"] : [] });
    for (const x of [body.x0 + 0.022, body.x1 - 0.022]) for (const z of [body.z0 + 0.022, body.z1 - 0.022]) k.box([x, 0, z], [0.075, 0.08, 0.075], trim);
    k.deck([0, 0.06, (body.z0 + body.z1) / 2], [body.x1 - body.x0, body.z1 - body.z0], { board: 0.12, thick: 0.025 }, trim);
    const inner = body.x1 - body.x0 - 0.1;
    const tall = Math.min(under(body.x0, body.z1), under(body.x1, body.z1)) - 0.17;
    if (!s.open) return on(k, body, "front", 0, 0.08, () => {
      if (!s.louvre) return door(k, inner - 0.06, tall, { kind: "ledged", paint: wall, trim, leaves: s.leaves });
      door(k, inner - 0.06, tall, { kind: "flush", paint: wall, trim, leaves: s.leaves });
      const each = (inner - 0.06) / s.leaves;
      for (let i = 0; i < s.leaves; i++) for (let j = 0; j < Math.round((tall - 0.24) / 0.07); j++) k.box([(i + 0.5) * each - (inner - 0.06) / 2, 0.13 + j * 0.07, 0.022], [each - 0.17, 0.055, 0.014], wall, { turn: [-0.5, 0, 0] });
    });
    for (const e of [-1, 1]) k.within([e * (inner / 2 + 0.03), 0.09, body.z1 + 0.02], e * (Math.PI - 1.25), () => { k.wall([e > 0 ? -inner / 2 : 0, 0, 0], [e > 0 ? 0 : inner / 2, 0, 0], tall, { board: 0.115, thick: 0.02 }, wall); for (const y of [0.2, tall - 0.3]) k.box([(-e * inner) / 4, y, e * 0.018], [inner / 2 - 0.04, 0.09, 0.018], trim); });
    side(k, [body.x0, body.z1], [body.x1, body.z1], under, { clad: "lie", paint: trim, base: tall + 0.09 });
    k.box([inner * 0.14, 0.08, (body.z0 + body.z1) / 2], [0.02, tall * 0.96, body.z1 - body.z0 - 0.06], wall);
    for (const y of [0.45, 0.85, 1.25]) if (y < tall) k.box([inner * 0.32, y, (body.z0 + body.z1) / 2], [inner * 0.35, 0.025, body.z1 - body.z0 - 0.08], wall);
    const z = body.z0 + 0.1;
    const steel = paint.metal("#5d6a70");
    for (const [i, x] of [-0.4, -0.24, -0.08].entries()) {
      k.pole([x * inner, 0.12, z], [x * inner, tall * 0.84, z], 0.016, paint.wood("#d3a86b"), { sides: 6 });
      if (i === 0) k.slab([[x * inner - 0.09, 0.42, z + 0.02], [x * inner + 0.09, 0.42, z + 0.02], [x * inner + 0.07, 0.14, z + 0.02], [x * inner, 0.09, z + 0.02], [x * inner - 0.07, 0.14, z + 0.02]], 0.01, steel);
      else { k.box([x * inner, 0.36, z + 0.01], [0.2, 0.03, 0.02], steel); k.slats([x * inner - 0.085, 0.36, z + 0.01], [x * inner - 0.085, 0.15, z + 0.03], [0.0425, 0, 0], 5, [0.01, 0.01], steel); }
    }
    for (const [i, y] of [0.475, 0.875, 1.275].entries()) if (y < tall) for (const e of [-1, 1]) k.lathe([inner * (0.32 + e * 0.08), y, (body.z0 + body.z1) / 2], [[0.055, 0], [0.075, 0.13], [0.065, 0.13], [0, 0.1]], paint.plastic(["#b5653f", "#3f6b58", "#d0a13c"][i]), { sides: 10 });
  }),

  /** A little house for children that also keeps their toys. */
  playhouse: define({ stilts: 0, crooked: false as boolean, wall: "#8fb3b8", trim: "#ffffff", leaf: "#e0a040", roof: "#b5483f", slide: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.paintedWood(s.wall), paint.paintedWood(s.trim)];
    const floor = s.stilts ? Math.max(0.5, h * s.stilts) : 0.1;
    const long = s.slide ? Math.min(d * 0.62, d - 0.7) : s.stilts ? d - 0.45 : d;
    const cz = -(d - long) / 2;
    const under = profileRoof(k, s.crooked ? "saltbox" : "gable", { across: "x", size: [w, long], at: [0, cz], eave: floor + (h - floor) * 0.56, top: h, paint: paint.shingles(s.roof), trim });
    const body: Body = { x0: -w / 2 + 0.12, x1: w / 2 - 0.12, z0: cz - long / 2 + 0.12, z1: cz + long / 2 - (s.stilts ? long * 0.3 : 0.3) };
    shell(k, body, under, { clad: "lap", paint: wall, base: floor, board: 0.11 }, { corner: trim, base: floor });
    const wide = body.x1 - body.x0;
    const deck = paint.wood("#c79a63");
    if (s.stilts) {
      k.deck([0, floor - 0.03, cz], [w - 0.16, long - 0.12], { board: 0.12, thick: 0.03 }, deck);
      for (const x of [-1, 1]) for (const z of [cz - long / 2 + 0.14, cz + long / 2 - 0.14]) k.box([x * (w / 2 - 0.15), 0, z], [0.1, z > cz ? floor + 0.62 : floor - 0.03, 0.1], deck);
      const z = cz + long / 2 - 0.14;
      for (const e of [-1, 1]) {
        k.box([e * (w / 2 - 0.15), floor, z - 0.001], [0.07, under(e * (w / 2 - 0.15), z) - floor, 0.07], deck);
        for (const y of [0.12, 0.56]) { k.beam([e * (w / 2 - 0.15), floor + y, z], [e * (w / 2 - 0.15), floor + y, body.z1], [0.04, 0.05], deck); k.beam([e * (w / 2 - 0.15), floor + y, z], [e * 0.28, floor + y, z], [0.04, 0.05], deck); }
        k.slats([e * 0.28, floor, z], [e * 0.28, floor + 0.58, z], [(e * (w / 2 - 0.43)) / 3, 0, 0], 3, [0.05, 0.03], trim);
        k.slats([e * (w / 2 - 0.15), floor + 0.1, z - 0.12], [e * (w / 2 - 0.15), floor + 0.58, z - 0.12], [0, 0, -0.13], Math.max(1, Math.floor((z - body.z1 - 0.1) / 0.13)), [0.03, 0.05], trim);
      }
      const reach = d / 2 - 0.02;
      if (s.slide) {
        const bed = (u: number, v: number): At => { const t = v; const y = floor * (1 - t) ** 1.15 + 0.12; return [(u - 0.5) * 0.44, y + 0.12 * (2 * u - 1) ** 4, z + 0.05 + (reach - z - 0.05) * t]; };
        k.sheet((u, v) => bed(1 - u, v), paint.plastic("#e8b93c"), { parts: [6, 10], thickness: 0.02 });
        for (const e of [-1, 1]) k.beam([e * 0.16, 0, reach - 0.4], [e * 0.16, 0.22, reach - 0.4], [0.05, 0.05], deck);
        for (const e of [-1, 1]) k.beam([-w / 2 + 0.1, 0, cz + e * 0.2], [-w / 2 + 0.1, floor, cz + e * 0.2], [0.07, 0.04], deck);
        k.slats([-w / 2 + 0.1, 0.22, cz - 0.2], [-w / 2 + 0.1, 0.22, cz + 0.2], [0, 0.22, 0], Math.max(1, Math.floor(floor / 0.22) - 1), [0.06, 0.03], deck);
      } else {
        for (const e of [-1, 1]) k.beam([e * 0.24, 0, reach], [e * 0.24, floor, z + 0.05], [0.04, 0.09], deck);
        const n = Math.max(2, Math.round(floor / 0.21));
        for (let i = 1; i < n; i++) k.box([0, (i * floor) / n - 0.015, reach + ((z + 0.05 - reach) * i) / n], [0.46, 0.03, 0.12], deck);
      }
    } else k.box([0, 0, (body.z0 + body.z1) / 2], [wide - 0.04, floor, body.z1 - body.z0 - 0.04], paint.roughWood("#6f655a"));
    const tall = Math.min(1.25, under(0, body.z1) - floor - 0.3);
    on(k, body, "front", s.crooked ? -wide * 0.18 : s.stilts ? 0 : -wide * 0.2, floor, () => door(k, 0.55, tall, { kind: "ledged", paint: paint.paintedWood(s.leaf), trim }));
    if (!s.stilts || s.crooked) on(k, body, "front", wide * 0.25, floor + 0.5, () => windowIn(k, 0.42, 0.42, trim, { shutters: paint.paintedWood(s.leaf), flowers: true }));
    for (const f of ["left", "right"] as const) on(k, body, f, 0, floor + 0.45, () => windowIn(k, 0.42, 0.42, trim));
  }),

  /** Stonecrop and grass on the roof. */
  "living-roof": define({ slope: 0.1, clad: "pickets" as Clad, wall: "#b58a5e", frame: "#6d5a48", glass: true as boolean, hut: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, frame] = [paint.wood(s.wall), paint.wood(s.frame)];
    const crest = h - 0.13;
    const eave = crest - h * s.slope;
    const under = profileRoof(k, s.hut ? "gable" : "up", { across: s.hut ? "x" : "z", size: [w, d], eave, top: crest, paint: frame, thick: 0.05, cap: false });
    const top: Under = (x, z) => under(x, z) + 0.095;
    if (s.hut) for (const e of [-1, 1]) greenRoof(k, [(e * w) / 4, 0], [w / 2 - 0.03, d - 0.06], top, 5, 0.12);
    else greenRoof(k, [0, 0], [w - 0.06, d - 0.06], top, 8, 0.13);
    for (const e of [-1, 1]) {
      if (s.hut) { for (const t of [-1, 1]) k.beam([0, crest + 0.01, e * (d / 2 - 0.015)], [(t * w) / 2, eave + 0.01, e * (d / 2 - 0.015)], [0.03, 0.16], frame); k.box([e * (w / 2 - 0.015), eave - 0.05, 0], [0.03, 0.14, d - 0.06], frame); }
      else { k.beam([e * (w / 2 - 0.015), eave + 0.01, -d / 2], [e * (w / 2 - 0.015), crest + 0.01, d / 2], [0.03, 0.16], frame); k.box([0, (e > 0 ? crest : eave) - 0.07, e * (d / 2 - 0.015)], [w - 0.06, 0.16, 0.03], frame); }
    }
    const body = about(w, d, 0.16, 0.26);
    shell(k, body, under, { clad: s.clad, paint: wall, behind: paint.wood("#3a332c") }, { corner: s.clad === "panel" ? undefined : frame, foot: paint.wood("#5d5145") });
    const wide = body.x1 - body.x0;
    const tall = Math.min(1.95, under(body.x1, body.z1) - 0.24);
    on(k, body, "front", s.glass ? -wide * 0.22 : 0, 0.07, () => door(k, Math.min(0.88, wide * 0.42), tall, { kind: s.hut ? "ledged" : "flush", paint: s.hut ? wall : frame, trim: frame }));
    if (s.glass) on(k, body, "front", wide * 0.24, 0.9, () => windowIn(k, wide * 0.32, tall - 0.95, frame, { panes: [2, 1] }));
  }),

  /** Low, for bicycles: an open shelter or a box with a lid. */
  "bike-store": define({ clad: "slats" as Clad, wall: "#a8713f", frame: "#3a3f43", bikes: 2, arch: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, frame] = [paint.wood(s.wall), paint.metal(s.frame)];
    const under = profileRoof(k, s.arch ? "round" : "up", { across: s.arch ? "x" : "z", size: [w, d], eave: h * (s.arch ? 0.72 : 0.84), top: h, paint: s.arch ? paint.polycarbonate("#b9c9cc") : frame, thick: s.arch ? 0.012 : 0.03, trim: frame, seams: !s.arch, cap: false });
    const body: Body = { x0: -w / 2 + 0.06, x1: w / 2 - 0.06, z0: -d / 2 + 0.06, z1: d / 2 - 0.1 };
    shell(k, body, under, { clad: s.clad, paint: wall, behind: paint.wood("#3a332c") }, { corner: frame, base: 0.05, skip: s.arch ? ["front", "left", "right"] : ["front"] });
    if (s.arch) for (const f of ["left", "right"] as const) side(k, ...cornersOf(body)[f], () => h * 0.42, { clad: s.clad, paint: wall, base: 0.05, behind: paint.wood("#3a332c") });
    k.box([0, 0, 0], [w - 0.1, 0.04, d - 0.12], paint.concrete());
    for (let i = 0; i < s.bikes; i++) {
      const [z, flip] = [body.z0 + 0.3 + (i * (d - 0.7)) / Math.max(1, s.bikes), i % 2 ? -1 : 1];
      k.within([0, 0.04, z], 0, () => {
        const r = 0.33;
        const steel = paint.metal(["#b8443a", "#3f7a8c", "#d8b23f"][i % 3]);
        const at = (x: number, y: number): At => [x * flip, y, 0];
        for (const x of [-0.52, 0.52]) k.wheel([x * flip, r, 0], r, 0.04, paint.rubber(), paint.steel(), { axle: "z", spokes: 8 });
        for (const [a, b] of [[at(-0.52, r), at(-0.06, 0.3)], [at(-0.52, r), at(-0.2, 0.78)], [at(-0.06, 0.3), at(-0.22, 0.88)], [at(-0.06, 0.3), at(0.36, 0.74)], [at(-0.2, 0.78), at(0.34, 0.82)], [at(0.52, r), at(0.32, 0.96)]] as const) k.pole(a, b, 0.017, steel, { sides: 6 });
        k.box(at(-0.24, 0.88), [0.25, 0.05, 0.13], paint.rubber());
        k.pole([0.32 * flip, 0.96, -0.24], [0.32 * flip, 0.96, 0.24], 0.013, paint.rubber(), { sides: 6 });
        k.pole([-0.06 * flip, 0.3, 0.02], [-0.06 * flip, 0.3, 0.05], 0.09, paint.steel(), { sides: 10 });
      });
    }
  }),

  /** Five walls: it stands in a corner of the garden and its door looks out of it. */
  "corner-house": define({ clad: "stand" as Clad, finish: "oiled" as Finish, wall: "#c49461", trim: "#7a5a3f", roof: "#59645a" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [FINISH[s.finish](s.wall), FINISH[s.finish](s.trim)];
    const eave = h * 0.72;
    const plan = (q: number): Spot[] => [[-w * 0.27 * q, (d / 2) * q], [w * 0.27 * q, (d / 2) * q], [(w / 2) * q, d * 0.18 * q], [0, (-d / 2) * q], [(-w / 2) * q, d * 0.18 * q]];
    const [outer, inner] = [plan(1), plan(0.88)];
    const tip: At = [0, h - 0.03, d * 0.05];
    outer.forEach(([x, z], i) => { const [p, q] = outer[(i + 1) % 5]!; k.slab([[x, eave, z], [p, eave, q], tip], 0.04, paint.shingles(s.roof), { edge: trim }); k.pole([x * 0.98, eave - 0.004, z * 0.98], [tip[0], tip[1] - 0.004, tip[2]], 0.022, paint.shingles(s.roof), { sides: 5 }); });
    k.lathe([0, h - 0.09, tip[2]], [[0.06, 0], [0.05, 0.04], [0, 0.09]], trim, { sides: 8 });
    const under: Under = () => eave - 0.02;
    inner.forEach((a, i) => { const b = inner[(i + 1) % 5]!; const long = Math.hypot(b[0] - a[0], b[1] - a[1]); side(k, a, b, under, { clad: s.clad, paint: wall, base: 0.07, out: [-(b[1] - a[1]) / long, (b[0] - a[0]) / long] }); k.box([a[0], 0, a[1]], [0.1, eave - 0.02, 0.1], trim, { turn: [0, i < 2 ? 0 : Math.PI / 4, 0] }); });
    const front = { x0: inner[0]![0], x1: inner[1]![0], z0: 0, z1: inner[0]![1] };
    on(k, front, "front", 0, 0.07, () => door(k, Math.min(1.35, (front.x1 - front.x0) * 0.8), eave - 0.28, { kind: "glazed", paint: trim, trim, leaves: 2 }));
    for (const e of [-1, 1]) { const [a, b] = [inner[1]!, inner[2]!]; const turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); k.within([(e * (a[0] + b[0])) / 2, 1, (a[1] + b[1]) / 2], e * turn, () => k.within([0, 0, 0.013], 0, () => windowIn(k, 0.42, 0.62, trim, { panes: [1, 2] }))); }
  }),

  /** The roof reaches the ground. */
  "a-frame": define({ wall: "#d3a266", trim: "#75563d", cover: "shingles" as Cover, roof: "#8a5f4a" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.wood(s.wall), paint.wood(s.trim)];
    const under = profileRoof(k, "gable", { across: "x", size: [w, d], eave: 0.09, top: h, paint: COVER[s.cover](s.roof), trim, thick: 0.05 });
    const z1 = d / 2 - 0.1 - d * 0.1;
    const [x0, x1] = [-w / 2 + 0.12, w / 2 - 0.12];
    k.box([0, 0, 0], [w - 0.22, 0.09, d - 0.08], trim);
    side(k, [x0, -d / 2 + 0.14], [x1, -d / 2 + 0.14], under, { clad: "lie", paint: wall, base: 0.09 });
    const body: Body = { x0, x1, z0: -d / 2, z1 };
    side(k, [x0, z1], [x1, z1], under, { clad: "lie", paint: wall, base: 0.09 });
    on(k, body, "front", 0, 0.09, () => door(k, 0.72, h * 0.6, { kind: "ledged", paint: trim }));
    on(k, body, "front", 0, h * 0.73, () => windowIn(k, 0.24, 0.24, trim));
  }),

  /** A steel box like a sea container. */
  container: define({ wall: "#3f6472" }, (k, { w, d, h }, s) => {
    const steel = paint.metal(s.wall);
    const post = 0.1;
    const [x, z] = [w / 2 - post / 2, d / 2 - post / 2 - 0.03];
    for (const e of [-1, 1]) for (const f of [-1, 1]) { k.box([e * x, 0, f * z], [post, h, post], steel); for (const y of [0, h - 0.09]) k.box([e * x, y, f * z], [post + 0.02, 0.09, post + 0.02], paint.metal("#2f3438")); }
    for (const y of [0.05, h - 0.11]) { for (const f of [-1, 1]) k.box([0, y, f * z], [w - 2 * post, 0.1, 0.07], steel); for (const e of [-1, 1]) k.box([e * x, y, 0], [0.07, 0.1, d - 2 * post - 0.06], steel); }
    k.box([0, h - 0.06, 0], [w - 0.14, 0.025, d - 0.2], steel);
    const waves = (from: Spot, to: Spot, out: Spot) => {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const n = Math.max(4, Math.round(long / 0.14)) * 2;
      const at = (i: number): Spot => { const t = i / n; const o = i % 4 === 1 || i % 4 === 2 ? 0.02 : -0.02; return [from[0] + (to[0] - from[0]) * t + out[0] * o, from[1] + (to[1] - from[1]) * t + out[1] * o]; };
      for (let i = 0; i < n; i++) { const [a, b] = [at(i), at(i + 1)]; k.slab([[a[0], 0.14, a[1]], [b[0], 0.14, b[1]], [b[0], h - 0.1, b[1]], [a[0], h - 0.1, a[1]]], 0.006, steel); }
    };
    waves([-x, -z], [-x, z], [-1, 0]); waves([x, z], [x, -z], [1, 0]); waves([x, -z], [-x, -z], [0, -1]);
    const wide = w - 2 * post;
    for (const e of [-1, 1]) k.within([(e * wide) / 4, 0.14, z], 0, () => {
      k.box([0, 0, 0], [wide / 2 - 0.02, h - 0.26, 0.05], steel);
      for (const y of [0.1, 0.78, 1.46]) if (y + 0.5 < h) k.box([0, y, 0.028], [wide / 2 - 0.16, 0.5, 0.012], steel);
      for (const t of [-0.22, 0.22]) { k.pole([t * wide * 0.4, 0.02, 0.05], [t * wide * 0.4, h - 0.3, 0.05], 0.016, paint.galvanised(), { sides: 6 }); for (const y of [0.3, h - 0.55]) k.box([t * wide * 0.4, y, 0.04], [0.07, 0.06, 0.04], paint.galvanised()); k.beam([t * wide * 0.4, 0.95, 0.07], [t * wide * 0.4 - e * 0.2, 0.95, 0.07], [0.014, 0.035], paint.galvanised()); }
    });
  }),

  /** A shepherd's hut on wheels. */
  wagon: define({ wall: "#5f7f78", trim: "#efe9da", roof: "#9aa1a3" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.paintedWood(s.wall), paint.paintedWood(s.trim)];
    const floor = 0.55;
    const steps = 0.5;
    const long = d - steps;
    const cz = -steps / 2;
    const crest = h - 0.25;
    const under = profileRoof(k, "round", { across: "x", size: [w, long], at: [0, cz], eave: floor + (crest - floor) * 0.78, top: crest, paint: paint.corrugated(s.roof), thick: 0.03, trim });
    const body: Body = { x0: -w / 2 + 0.14, x1: w / 2 - 0.14, z0: cz - long / 2 + 0.12, z1: cz + long / 2 - 0.14 };
    shell(k, body, under, { clad: "stand", paint: wall, base: floor }, { corner: trim, base: floor });
    const iron = paint.metal("#3a3f42");
    k.box([0, floor - 0.12, cz], [w - 0.34, 0.13, long - 0.26], paint.roughWood("#6d5a48"));
    for (const z of [body.z0 + long * 0.17, body.z1 - long * 0.17]) { k.pole([-w / 2 + 0.12, 0.3, z], [w / 2 - 0.12, 0.3, z], 0.03, iron); k.box([0, 0.3, z], [w - 0.6, 0.16, 0.08], paint.roughWood("#6d5a48")); for (const e of [-1, 1]) k.wheel([e * (w / 2 - 0.09), 0.3, z], 0.3, 0.08, iron, iron, { spokes: 8 }); }
    on(k, body, "front", 0, floor, () => { door(k, 0.78, Math.min(1.85, under(0, 0) - floor - 0.2), { kind: "glazed", paint: trim, trim, leaves: 1 }); });
    for (const f of ["left", "right"] as const) for (const e of long > 3 ? [-1, 1] : [0]) on(k, body, f, e * long * 0.2, floor + 0.7, () => windowIn(k, 0.55, 0.55, trim));
    const wood = paint.roughWood("#8a6a4a");
    for (let i = 0; i < 3; i++) k.box([0, 0.12 + i * 0.15, d / 2 - 0.12 - i * 0.16], [0.8, 0.035, 0.22], wood);
    for (const e of [-1, 1]) k.beam([e * 0.38, 0, d / 2 - 0.02], [e * 0.38, floor, d / 2 - steps - 0.04], [0.035, 0.12], wood);
    k.pole([w * 0.24, under(w * 0.24, 0) - 0.03, cz - long * 0.25], [w * 0.24, h - 0.06, cz - long * 0.25], 0.055, iron);
    k.lathe([w * 0.24, h - 0.08, cz - long * 0.25], [[0.11, 0], [0, 0.08]], iron, { sides: 10 });
  }),

  /** A low screen house for waste bins. */
  "bin-store": define({ bins: 2, clad: "slats" as Clad, wall: "#8f6a48", frame: "#3a3f43" }, (k, { w, d, h }, s) => {
    const frame = paint.metal(s.frame);
    const wood = paint.wood(s.wall);
    const top = h - 0.16;
    k.box([0, 0, 0], [w - 0.02, 0.05, d - 0.02], paint.concrete());
    const n = s.bins;
    const each = (w - 0.08) / n;
    for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.04 + i * each; for (const z of [-1, 1]) k.box([x, 0.05, z * (d / 2 - 0.05)], [0.07, top - 0.09, 0.07], frame); }
    const body: Body = { x0: -w / 2 + 0.03, x1: w / 2 - 0.03, z0: -d / 2 + 0.03, z1: d / 2 - 0.05 };
    for (const f of ["back", "left", "right"] as const) side(k, ...cornersOf(body)[f], () => top - 0.05, { clad: s.clad, paint: wood, base: 0.07, behind: paint.wood("#3a332c"), out: OUT[f] });
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.04 + (i + 0.5) * each;
      if (i === n - 1) {
        const [bw, bd, bh] = [Math.min(0.56, each - 0.14), Math.min(0.66, d - 0.24), Math.min(1.02, top - 0.14)];
        const bin = paint.plastic(["#3c5a41", "#3d5a78", "#e6c23f"][i % 3]);
        k.slab([[x - bw / 2, bh, bd / 2], [x + bw / 2, bh, bd / 2], [x + bw / 2, bh, -bd / 2], [x - bw / 2, bh, -bd / 2]], 0.05, bin);
        k.lathe([x, 0.06, 0], [[0.32, 0], [0.38, bh - 0.12], [0, bh - 0.12]], bin, { sides: 4, turn: Math.PI / 4, facets: true, stretch: [bw * 1.7, bd * 1.7] });
        k.pole([x - bw / 2, bh - 0.02, -bd / 2 - 0.02], [x + bw / 2, bh - 0.02, -bd / 2 - 0.02], 0.016, bin);
        for (const e of [-1, 1]) k.wheel([x + e * bw * 0.42, 0.15, -bd * 0.4], 0.1, 0.05, paint.plastic("#2a2a2b"), bin);
        k.within([x + each / 2 - 0.04, 0.09, d / 2 - 0.03], 0, () => { k.wall([0, 0, 0], [0.012, 0, 0.02], top - 0.16, { board: 0.02, thick: 0.02 }, frame); });
        continue;
      }
      k.within([x, 0.09, d / 2 - 0.05], 0, () => {
        const [dw, tall] = [each - 0.08, top - 0.16];
        for (const e of [-1, 1]) k.box([e * (dw / 2 - 0.025), 0, 0], [0.05, tall, 0.035], frame);
        for (const y of [0, tall - 0.05]) k.box([0, y, 0], [dw - 0.1, 0.05, 0.034], frame);
        k.wall([-dw / 2 + 0.05, 0.05, 0], [dw / 2 - 0.05, 0.05, 0], tall - 0.1, s.clad === "pickets" ? { board: 0.06, gap: 0.02, thick: 0.022 } : { board: 0.075, gap: 0.014, lie: true, thick: 0.022 }, wood);
        k.box([dw / 2 - 0.09, tall * 0.55, 0.024], [0.025, 0.16, 0.03], paint.metal("#c9cdd0"));
      });
    }
    for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.015), top - 0.05, 0], [0.03, 0.13, d], frame); k.box([0, top - 0.05, e * (d / 2 - 0.015)], [w - 0.06, 0.13, 0.03], frame); }
    k.box([0, top - 0.04, 0], [w - 0.06, 0.03, d - 0.06], frame);
    greenRoof(k, [0, 0], [w - 0.06, d - 0.06], () => top + 0.05, 7, 0.12);
  }),

  /** Eight walls under a pointed roof. */
  octagon: define({ wall: "#e6e1d3", trim: "#7f8f7c", cover: "shakes" as Cover, roof: "#8c7358" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.paintedWood(s.wall), paint.paintedWood(s.trim)];
    const eave = h * 0.6;
    const ratio = d / w;
    k.within([0, 0, 0], 0, () => {
      const wide = w / 2 / Math.cos(Math.PI / 8);
      k.pointedRoof([0, eave, 0], wide, h - eave - 0.24, 8, COVER[s.cover](s.roof), 0.045);
      k.lathe([0, h - 0.3, 0], [[0.09, 0], [0.1, 0.06], [0.03, 0.1], [0.06, 0.17], [0.03, 0.23], [0, 0.3]], trim, { sides: 10 });
      const r = wide * 0.86;
      const ring = Array.from({ length: 8 }, (_, i): Spot => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; });
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % 8]!;
        const turn = ((i + 1) / 8) * Math.PI * 2;
        side(k, a, b, () => eave + 0.1, { clad: "lap", paint: wall, base: 0.1, out: [Math.sin(turn), Math.cos(turn)] });
        k.box([a[0], 0, a[1]], [0.09, eave + 0.1, 0.09], trim, { turn: [0, turn, 0] });
        const m = r * Math.cos(Math.PI / 8) + 0.014;
        const long = 2 * r * Math.sin(Math.PI / 8);
        k.within([Math.sin(turn) * m, 0.1, Math.cos(turn) * m], turn, () => { if (i === 7) door(k, long * 0.78, eave - 0.18, { kind: "glazed", paint: trim, trim, leaves: long > 1 ? 2 : 1 }); else if (i % 2) k.within([0, 0.85, 0], 0, () => windowIn(k, long * 0.5, eave - 1.15, trim, { panes: [2, 3] })); });
      });
      k.lathe([0, 0, 0], [[r * 1.02, 0], [r * 1.02, 0.1], [0, 0.1]], paint.stone(), { sides: 8, turn: Math.PI / 8, facets: true });
    }, [1, 1, ratio]);
  }),
};
