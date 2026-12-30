import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";
import type { Planting } from "../../plantings";

const { PI, sin, cos, min, max } = Math;
const TURN = PI * 2;
/** How far a tap reaches out of the front of a tank. */
const TAP = 0.085;
type Pair = [number, number];

const brass = paint.metal("#c39a4a");
const iron = paint.metal("#454b4f");

function tap(k: Kit, [x, y, z]: At, p: Paint = brass) {
  k.pole([x, y, z - 0.02], [x, y, z + 0.066], 0.013, p, { sides: 8 });
  k.pole([x, y - 0.05, z + 0.07], [x, y + 0.012, z + 0.07], 0.0149, p, { sides: 8 });
  k.pole([x, y + 0.012, z + 0.045], [x, y + 0.04, z + 0.045], 0.007, p, { sides: 6 });
  k.box([x, y + 0.036, z + 0.045], [0.062, 0.01, 0.015], p);
}

/** A gutter pipe that comes down from `top` and ends at the height `low`. */
function gutterPipe(k: Kit, [x, z]: Pair, top: number, low: number, p: Paint) {
  k.pole([x, low, z], [x, top, z], 0.04, p, { sides: 12 });
  for (const y of [low + (top - low) * 0.3, top - 0.1]) k.pole([x, y, z], [x, y + 0.035, z], 0.047, p, { sides: 12 });
}

function can(k: Kit, [x, y, z]: At, s: number, p: Paint) {
  k.lathe([x, y, z], [[0.1 * s, 0], [0.105 * s, 0.2 * s], [0.09 * s, 0.215 * s], [0.04 * s, 0.225 * s]], p, { sides: 14 });
  k.tube([[x + 0.09 * s, y + 0.06 * s, z], [x + 0.26 * s, y + 0.25 * s, z]], 0.013 * s, p, { sides: 6 });
  k.pole([x + 0.25 * s, y + 0.24 * s, z], [x + 0.285 * s, y + 0.275 * s, z], [0.014 * s, 0.036 * s], p, { sides: 8 });
  k.tube([[x - 0.1 * s, y + 0.05 * s, z], [x - 0.18 * s, y + 0.15 * s, z], [x - 0.12 * s, y + 0.3 * s, z], [x + 0.03 * s, y + 0.3 * s, z], [x + 0.06 * s, y + 0.2 * s, z]], 0.009 * s, p, { sides: 5 });
}

/** A round body that fills `w` and `d`, turned from a profile of parts of its radius and its height. */
function body(k: Kit, [x, y, z]: At, [w, h, d]: At, profile: Pair[], p: Paint, { sides = 24, upright = false, facets = false }: { sides?: number; upright?: boolean; facets?: boolean } = {}) {
  k.lathe([x, y, z], profile.map(([r, q]): Pair => [(r * w) / 2, q * h]), p, { sides, upright, facets, stretch: [1, d / w] });
}

/** A barrel of staves with hoops. */
function barrel(k: Kit, at: At, [w, h, d]: At, wood: Paint, open = false) {
  const [m, n] = [w - 0.014, d - 0.014];
  const bulge = (t: number) => 0.84 + 0.16 * sin(PI * t);
  const steps = 8;
  body(k, at, [m, h, n], [...Array.from({ length: steps + 1 }, (_, i): Pair => [bulge(i / steps), i / steps]), [0.78, 1], ...(open ? [[0.78, 0.86] as Pair] : [[0.77, 0.97], [0, 0.97]] as Pair[])], wood, { upright: true });
  for (const t of [0.06, 0.27, 0.73, 0.94]) k.lathe([at[0], at[1] + t * h - 0.02, at[2]], [[(bulge(t) * m) / 2 - 0.002, 0], [(bulge(t) * m) / 2 + 0.007, 0.002], [(bulge(t) * m) / 2 + 0.007, 0.038], [(bulge(t) * m) / 2 - 0.002, 0.04]], iron, { sides: 24, stretch: [1, n / m] });
  if (open) k.lathe([at[0], at[1] + h * 0.94, at[2]], [[(0.8 * m) / 2, 0], [0, 0.001]], paint.water(), { sides: 20, stretch: [1, n / m] });
}

/** A hand pump of cast iron, 0.62 m high at a scale of 1. It pours towards the front. */
function pump(k: Kit, [x, y, z]: At, s: number, p: Paint) {
  k.lathe([x, y, z], [[0.09 * s, 0], [0.09 * s, 0.02 * s], [0.045 * s, 0.05 * s], [0.045 * s, 0.24 * s], [0.07 * s, 0.27 * s], [0.07 * s, 0.44 * s], [0.082 * s, 0.45 * s], [0.082 * s, 0.475 * s], [0.03 * s, 0.5 * s], [0, 0.51 * s]], p, { sides: 14 });
  k.tube([[x, y + 0.37 * s, z + 0.05 * s], [x, y + 0.38 * s, z + 0.16 * s], [x, y + 0.31 * s, z + 0.2 * s]], 0.026 * s, p, { sides: 8 });
  k.pole([x, y + 0.48 * s, z], [x, y + 0.6 * s, z], 0.01 * s, p, { sides: 6 });
  k.beam([x, y + 0.47 * s, z - 0.07 * s], [x, y + 0.585 * s, z - 0.07 * s], [0.02 * s, 0.03 * s], p);
  k.tube([[x, y + 0.6 * s, z + 0.01 * s], [x, y + 0.585 * s, z - 0.08 * s], [x, y + 0.42 * s, z - 0.22 * s], [x, y + 0.16 * s, z - 0.27 * s]], 0.013 * s, p, { sides: 6, curve: 2 });
}

const grow = (k: Kit, at: At, kind: Planting, spread: number, top: number, flower?: string) => k.plant(at, kind, { spread, height: max(0.05, top - at[1]), flower });

/** Boards around a box, with posts at its corners. */
function cladding(k: Kit, [x, y, z]: At, [w, h, d]: At, wood: Paint, { board = 0.095, gap = 0.014, lie = true }: { board?: number; gap?: number; lie?: boolean } = {}) {
  const t = 0.022;
  for (const s of [-1, 1]) {
    k.wall([x - w / 2, y, z + s * (d / 2 - t / 2)], [x + w / 2, y, z + s * (d / 2 - t / 2)], h, { board, gap, thick: t, lie }, wood);
    k.wall([x + s * (w / 2 - t / 2), y, z - d / 2 + t], [x + s * (w / 2 - t / 2), y, z + d / 2 - t], h, { board, gap, thick: t, lie }, wood);
    for (const b of [-1, 1]) k.box([x + s * (w / 2 - t - 0.025), y, z + b * (d / 2 - t - 0.025)], [0.05, h - 0.004, 0.05], wood);
  }
}

/** A table of beams under a tank. */
function stand(k: Kit, [x, z]: Pair, [w, h, d]: At, wood: Paint) {
  k.legs([x, 0, z], [w, h - 0.035, d], 0.075, wood);
  k.deck([x, h - 0.035, z], [w, d], { board: 0.1, gap: 0.012, thick: 0.035 }, wood);
  for (const s of [-1, 1]) { k.box([x, h - 0.125, z + s * (d / 2 - 0.02)], [w - 0.15, 0.09, 0.03], wood); k.box([x + s * (w / 2 - 0.037), h * 0.3, z], [0.03, 0.07, d - 0.15], wood); }
}

function level(k: Kit, [x, y, z]: At, h: number) {
  k.pole([x, y, z + 0.018], [x, y + h, z + 0.018], 0.008, paint.polycarbonate(), { sides: 6 });
  for (const q of [0, h]) k.box([x, y + q - 0.01, z + 0.012], [0.024, 0.022, 0.032], iron);
}

export const BUILDS = {
  /** A real barrel of oak staves. */
  "oak-barrel": define({ top: "open" as "open" | "lid" | "pump", foot: "ground" as "ground" | "bricks" }, (k, { w, d, h }, s) => {
    const oak = paint.wood("#9c6b40");
    const low = s.foot === "bricks" ? 0.23 : 0;
    const deep = d - (s.top === "pump" ? 0 : TAP);
    const z = s.top === "pump" ? 0 : -TAP / 2;
    if (low) for (const y of [0, 0.115]) for (const e of [-1, 1]) k.box(y ? [0, y, z + e * deep * 0.25] : [e * w * 0.25, y, z], y ? [w * 0.8, 0.115, 0.13] : [0.13, 0.115, deep * 0.8], paint.redBrick());
    const tall = h - low - (s.top === "lid" ? 0.075 : s.top === "pump" ? 0.56 : 0);
    barrel(k, [0, low, z], [w, tall, deep], oak, s.top === "open");
    if (s.top === "lid") { body(k, [0, low + tall, z], [w * 0.88, 0.028, deep * 0.88], [[1, 0], [1, 1], [0, 1]], oak); k.box([0, low + tall + 0.028, z], [w * 0.62, 0.018, 0.07], oak); k.box([0, low + tall + 0.046, z], [0.14, 0.029, 0.035], oak); }
    if (s.top === "pump") pump(k, [0, low + tall * 0.968, 0], (0.56 + tall * 0.032) / 0.61, paint.castIron("#2f4a3c"));
    else { const y = low + tall * 0.2; k.pole([0, y, z + deep * 0.4], [0, y, d / 2 - TAP + 0.01], 0.013, brass, { sides: 8 }); tap(k, [0, y, d / 2 - TAP]); }
  }),

  /** A barrel that lies in a cradle, with the tap in its round end. */
  "lying-barrel": define({}, (k, { w, d, h }) => {
    const oak = paint.wood("#9c6b40");
    const r = w / 2 - 0.008;
    const rise = h - 2 * r - 0.016;
    const long = d - TAP + 0.03;
    const y = rise + r + 0.008;
    const z0 = -d / 2;
    const radius = (t: number) => r * (0.83 + 0.17 * sin(PI * t));
    k.sheet((u, v) => { const a = -u * TURN; return [sin(a) * radius(v), y + cos(a) * radius(v), z0 + v * long]; }, oak, { parts: [24, 8], thickness: 0.025, size: [r * TURN, long] });
    for (const t of [0.06, 0.27, 0.73, 0.94]) k.sheet((u, v) => { const a = -u * TURN; const q = t + (v - 0.5) * 0.05; return [sin(a) * (radius(q) + 0.007), y + cos(a) * (radius(q) + 0.007), z0 + q * long]; }, iron, { parts: [24, 1], thickness: 0.008 });
    for (const t of [0.035, 0.965]) k.pole([0, y, z0 + t * long - 0.012], [0, y, z0 + t * long + 0.012], r * 0.83, oak, { sides: 24 });
    for (const t of [0.24, 0.76]) { const z = z0 + t * long; k.box([0, 0, z], [w, 0.09, 0.09], oak); for (const e of [-1, 1]) k.slab([[e * w / 2, 0.085, z], [e * w * 0.16, 0.085, z], [e * w * 0.3, y - r * 0.72, z], [e * w / 2, y - r * 0.42, z]], 0.085, oak); }
    for (const e of [-1, 1]) k.box([e * w * 0.4, 0.01, z0 + long / 2], [0.07, 0.07, long * 0.45], oak);
    tap(k, [0, y - r * 0.55, z0 + long * 0.965 + 0.012 - 0.0075]);
    k.pole([0, y + r - 0.004, z0 + long / 2], [0, h, z0 + long / 2], 0.04, oak, { sides: 10 });
  }),

  /** The usual plastic water butt with a lid, on a hollow stand. */
  butt: define({ form: "round" as "round" | "square", colour: "#3f6b4a" }, (k, { w, d, h }, s) => {
    const green = paint.plastic(s.colour);
    const black = paint.plastic("#34383a");
    const foot = 0.3;
    const deep = d - TAP;
    const z = -TAP / 2;
    const tall = h - foot - 0.075;
    if (s.form === "round") {
      body(k, [0, 0, z], [w * 0.92, foot, deep * 0.92], [[1, 0], [0.97, 0.05], [0.9, 0.9], [0.94, 0.92], [0.94, 1], [0, 1]], black);
      for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TURN; k.within([sin(a) * w * 0.437, 0.05, z + cos(a) * deep * 0.437], [-0.06, a, 0], () => k.box([0, 0, 0], [w * 0.2, foot * 0.62, 0.012], paint.plastic("#212426"))); }
      const rings: Pair[] = [[0.8, 0]];
      for (let i = 0; i < 5; i++) { const q = i / 5; const r = 0.82 + 0.12 * q; rings.push([r, q + 0.02], [r + 0.02, q + 0.15], [r + 0.045, q + 0.165], [r + 0.045, q + 0.19]); }
      body(k, [0, foot, z], [w, tall, deep], [...rings, [0.96, 1]], green, { sides: 28 });
      body(k, [0, foot + tall - 0.02, z], [w, 0.095, deep], [[0.98, 0], [1, 0.1], [1, 0.4], [0.94, 0.55], [0.5, 0.72], [0, 0.76]], black, { sides: 28 });
      k.box([0, h - 0.045, z], [0.13, 0.045, 0.035], black);
    } else {
      const q = 0.84;
      for (const [y, a, high, p, m] of [[0, 0.9, foot, black, 0.84], [foot, q, tall, green, 0.92]] as const) { const at = (c: number, e: number, o: number): At => [(c * w * o) / 2, 0, z + (e * deep * o) / 2]; const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const; c.forEach(([x0, z0], i) => { const [x1, z1] = c[(i + 1) % 4]!; const [p0, p1, p2, p3] = [at(x0, z0, a), at(x1, z1, a), at(x1, z1, m), at(x0, z0, m)]; k.slab([[p0[0], y, p0[2]], [p1[0], y, p1[2]], [p2[0], y + high, p2[2]], [p3[0], y + high, p3[2]]], 0.02, p); }); }
      k.box([0, foot - 0.012, z], [w * 0.88, 0.014, deep * 0.88], black);
      for (let f = 0; f < 4; f++) k.within([0, 0, z], (f * PI) / 2, () => { const [m, o] = f % 2 ? [deep, w] : [w, deep]; for (const x of [-0.3, 0, 0.3]) { if (x === 0 && f === 0) continue; k.beam([x * m * 0.86, foot + 0.07, (o / 2) * q + 0.014], [x * m * 0.97, foot + tall - 0.07, (o / 2) * 0.92 + 0.014], [m * 0.13, 0.022], green); } k.box([0, 0.06, o * 0.435], [m * 0.42, 0.16, 0.012], paint.plastic("#212426"), { turn: [-0.03, 0, 0] }); });
      k.box([0, h - 0.08, z], [w, 0.035, deep], black); k.box([0, h - 0.045, z], [w * 0.86, 0.018, deep * 0.86], black); k.box([0, h - 0.027, z], [0.13, 0.027, 0.035], black);
    }
    tap(k, [0, foot + 0.09, z + deep * (s.form === "round" ? 0.42 : 0.429)], paint.plastic("#212426"));
    k.pole([0, foot + 0.09, z + deep * 0.4], [0, foot + 0.09, d / 2 - TAP], 0.02, paint.plastic("#212426"), { sides: 8 });
    k.pole([0, foot + 0.04, d / 2 - 0.02], [0, foot + 0.05, d / 2 - 0.0001], 0.008, paint.plastic("#212426"), { sides: 6 });
  }),

  /** One, two or three drums on a timber stand, joined by a hose. */
  drums: define({ count: 1, skin: "plastic" as "plastic" | "steel", colour: "#2f62a0", pipe: false as boolean }, (k, { w, d, h }, s) => {
    const wood = paint.wood(paint.WOOD.larch);
    const drum = s.skin === "steel" ? paint.metal(s.colour) : paint.plastic(s.colour);
    const foot = 0.42;
    const deep = d - TAP;
    const z = -TAP / 2;
    const top = s.pipe ? foot + 0.86 : h;
    stand(k, [0, z], [w, foot, deep], wood);
    const each = w / s.count;
    const wide = each * 0.94;
    for (let i = 0; i < s.count; i++) {
      const x = (i - (s.count - 1) / 2) * each;
      const tall = top - foot;
      const ribs: Pair[] = s.skin === "steel" ? [[0.96, 0], [0.98, 0.012], [0.96, 0.03], [0.96, 0.31], [1, 0.33], [0.96, 0.35], [0.96, 0.64], [1, 0.66], [0.96, 0.68], [0.96, 0.96], [0.985, 0.985], [0.97, 1], [0.93, 1], [0.92, 0.975], [0, 0.975]] : [[0.86, 0], [0.94, 0.04], [0.96, 0.28], [1, 0.31], [0.96, 0.34], [0.96, 0.7], [1, 0.73], [0.96, 0.76], [0.93, 0.88], [0.8, 0.93], [0.8, 0.94]];
      body(k, [x, foot, z], [wide, tall, deep * 0.94], ribs, drum);
      if (s.skin === "plastic") { body(k, [x, foot + tall * 0.94, z], [wide * 0.86, tall * 0.06, deep * 0.81], [[1, 0], [1, 0.8], [0.95, 1], [0, 1]], paint.plastic("#2b2f31")); body(k, [x, foot + tall * 0.925, z], [wide * 0.9, 0.024, deep * 0.85], [[1, 0], [1, 1]], iron); }
      else { k.pole([x + wide * 0.22, top - tall * 0.03, z], [x + wide * 0.22, top - 0.002, z], 0.035, iron, { sides: 10 }); }
      tap(k, [x, foot + 0.1, d / 2 - TAP - 0.0005]);
      k.pole([x, foot + 0.1, z + deep * 0.4], [x, foot + 0.1, d / 2 - TAP + 0.01], 0.02, iron, { sides: 8 });
      if (i) k.tube([[x - each * 0.75, top - tall * 0.16, z + deep * 0.36], [x - each * 0.62, top - tall * 0.18, z + deep * 0.46], [x - each * 0.38, top - tall * 0.18, z + deep * 0.46], [x - each * 0.25, top - tall * 0.16, z + deep * 0.36]], 0.018, paint.rubber(), { sides: 6, curve: 2 });
    }
    if (s.pipe) gutterPipe(k, [-(s.count - 1) / 2 * each - wide * 0.15, z - deep * 0.2], h, top - 0.02, paint.galvanised());
    if (s.count === 1) can(k, [-0.04, 0, z + deep * 0.05], min(1, w), paint.galvanised());
  }),

  /** A clay-coloured jar with two handles. */
  amphora: define({ form: "round" as "round" | "pointed", colour: "#c47a4e", plant: true as boolean }, (k, { w, d, h }, s) => {
    const clay = paint.stone(s.colour);
    const round = s.form === "round";
    const deep = d - TAP;
    const z = -TAP / 2;
    const top = s.plant ? h - 0.24 : h;
    const low = round ? 0 : 0.05;
    const tall = top - low;
    const m = w - (round ? 0.02 : 0);
    const profile: Pair[] = round
      ? [[0.56, 0], [0.6, 0.03], [0.56, 0.05], [0.84, 0.24], [0.99, 0.46], [1, 0.56], [0.92, 0.69], [0.68, 0.81], [0.5, 0.87], [0.48, 0.93], [0.62, 0.98], [0.62, 1], [0.5, 1], [0.42, 0.93]]
      : [[0.06, 0], [0.16, 0.03], [0.42, 0.2], [0.68, 0.42], [0.76, 0.58], [0.7, 0.7], [0.46, 0.79], [0.32, 0.84], [0.3, 0.94], [0.42, 0.98], [0.42, 1], [0.33, 1], [0.27, 0.94]];
    body(k, [0, low, z], [m, tall, deep], profile, clay, { sides: 28 });
    for (const q of round ? [0.5, 0.6] : [0.56, 0.63]) { const r = round ? 0.99 : 0.76; body(k, [0, low + tall * q - 0.012, z], [m, 0.026, deep], [[r - 0.03, 0], [r, 0.3], [r, 0.7], [r - 0.05, 1]], clay, { sides: 28 }); }
    for (const e of [-1, 1]) k.tube((round ? [[0.44, 0.92], [0.72, 0.93], [0.86, 0.84], [0.8, 0.74]] : [[0.3, 0.92], [0.62, 0.95], [0.74, 0.84], [0.6, 0.72]]).map(([x, y]): At => [e * x! * (m / 2), low + tall * y!, z]), 0.024, clay, { sides: 7, curve: 2 });
    if (!round) {
      for (const [y, r] of [[0.02, 0.98], [h * 0.36, 0.8]] as const) k.tube(Array.from({ length: 20 }, (_, i): At => [sin((i / 20) * TURN) * (w / 2 - 0.012) * r, y, z + cos((i / 20) * TURN) * (deep / 2 - 0.012) * r]), 0.012, iron, { sides: 5, closed: true });
      for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (PI / 2); k.pole([sin(a) * (w / 2 - 0.012) * 0.98, 0, z + cos(a) * (deep / 2 - 0.012) * 0.98], [sin(a) * (w / 2 - 0.012) * 0.8, h * 0.36, z + cos(a) * (deep / 2 - 0.012) * 0.8], 0.011, iron, { sides: 6 }); }
      tap(k, [0, low + tall * 0.4, d / 2 - TAP - 0.0005]); k.pole([0, low + tall * 0.4, z + deep * 0.3], [0, low + tall * 0.4, d / 2 - TAP + 0.01], 0.013, brass, { sides: 8 });
    } else { tap(k, [0, tall * 0.2, d / 2 - TAP - 0.0005]); k.pole([0, tall * 0.2, z + deep * 0.36], [0, tall * 0.2, d / 2 - TAP + 0.01], 0.013, brass, { sides: 8 }); }
    if (s.plant) { body(k, [0, top - 0.04, z], [m * 0.5, 0.01, deep * 0.5], [[1, 0], [0, 1]], paint.soil(), { sides: 16 }); grow(k, [0, top - 0.04, z], "geranium", min(m, deep) * 0.6, h); for (const e of [-1, 1]) grow(k, [e * m * 0.17, top - 0.05, z + 0.02], "trailing", m * 0.32, top + 0.08); }
  }),

  /** A smooth tank with a bowl for plants as its lid. */
  "planter-top": define({ form: "cone" as "cone" | "square" | "waist", colour: "#4d5356" }, (k, { w, d, h }, s) => {
    const skin = s.form === "waist" ? paint.rattan(s.colour) : paint.plastic(s.colour);
    const deep = d - TAP;
    const z = -TAP / 2;
    const y = h - 0.36;
    const low = 0.3;
    let front = 0.4;
    if (s.form === "square") {
      const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
      const at = ([a, b]: readonly [number, number], r: number, q: number): At => [(a * w * r) / 2, q, z + (b * deep * r) / 2];
      c.forEach((a, i) => { const b = c[(i + 1) % 4]!; k.slab([at(a, 0.76, 0), at(b, 0.76, 0), at(b, 0.96, y - 0.16), at(a, 0.96, y - 0.16)], 0.02, skin); });
      k.box([0, y - 0.175, z], [w * 0.9, 0.022, deep * 0.9], paint.plastic("#2b2f31"));
      for (const e of [-1, 1]) { k.box([0, y - 0.153, z + e * (deep / 2 - 0.018)], [w, 0.153, 0.036], skin); k.box([e * (w / 2 - 0.018), y - 0.153, z], [0.036, 0.153, deep - 0.072], skin); }
      k.box([0, y - 0.15, z], [w - 0.07, 0.11, deep - 0.07], paint.soil()); front = 0.4;
    } else {
      const cone: Pair[] = s.form === "cone" ? [[0.7, 0], [0.71, 0.01], [0.94, 0.79], [0.9, 0.8], [0.9, 0.82], [0.96, 0.83], [1, 0.99], [0.99, 1], [0.91, 1], [0.88, 0.94]] : [[0.95, 0], [1, 0.02], [1, 0.05], [0.94, 0.07], [0.94, 0.79], [1, 0.81], [1, 0.84], [0.95, 0.86], [0.95, 0.97], [1, 0.98], [1, 1], [0.9, 1], [0.88, 0.94]];
      body(k, [0, 0, z], [w, y, deep], cone, skin, { sides: 28 }); body(k, [0, y - 0.045, z], [w * 0.9, 0.012, deep * 0.9], [[1, 0], [0, 1]], paint.soil(), { sides: 20 }); front = s.form === "cone" ? 0.39 : 0.47;
    }
    k.pole([0, low, z + deep * (front - 0.03)], [0, low, d / 2 - TAP + 0.01], 0.014, brass, { sides: 8 }); tap(k, [0, low, d / 2 - TAP - 0.0005]);
    const m = min(w, deep);
    if (s.form === "square") { grow(k, [-w * 0.2, y - 0.045, z], "grass", m * 0.55, h); grow(k, [w * 0.22, y - 0.045, z + 0.02], "hosta", m * 0.5, y + 0.2); }
    else if (s.form === "cone") { grow(k, [0, y - 0.04, z], "lavender", m * 0.7, h); for (const e of [-1, 1]) grow(k, [e * w * 0.27, y - 0.045, z + 0.04], "trailing", m * 0.4, y + 0.1); }
    else { grow(k, [0, y - 0.04, z], "geranium", m * 0.6, h, "#e58fb0"); for (const e of [-1, 1]) grow(k, [e * w * 0.25, y - 0.045, z], "daisies", m * 0.45, y + 0.2); }
  }),

  /** A flat tank that stands close to a house wall. */
  "wall-tank": define({ face: "smooth" as "smooth" | "stones" | "planks" | "wave" | "trellis", colour: "#565c5f" }, (k, { w, d, h }, s) => {
    const deep = d - TAP;
    const z = -TAP / 2;
    const plinth = 0.1;
    const top = s.face === "trellis" ? 0.95 : h - 0.045;
    const face = z + deep / 2;
    const skin = paint.plastic(s.colour);
    if (s.face === "stones") {
      const stone = paint.stone(s.colour);
      k.box([0, 0, z - 0.02], [w - 0.03, top, deep - 0.05], stone);
      const rows = Math.round(top / 0.16);
      for (let r = 0; r < rows; r++) { let x = -w / 2; const y = (r * top) / rows; while (x < w / 2 - 0.01) { let m = k.random(0.14, 0.27); if (w / 2 - x - m < 0.1) m = w / 2 - x; k.box([x + m / 2, y + 0.004, z], [m - 0.012, top / rows - 0.01, deep - k.random(0, 0.024)], stone); x += m; } }
      k.box([0, top, z], [w, 0.03, deep], stone);
    } else if (s.face === "planks") {
      const wood = paint.wood(s.colour);
      k.box([0, 0, z], [w - 0.03, top, deep - 0.03], paint.wood("#3d2a1c"));
      const n = Math.round(w / 0.12);
      for (let i = 0; i < n; i++) k.box([((i + 0.5) / n - 0.5) * w, 0, z], [w / n - 0.01, top, deep - 0.016], wood, { grain: "y" }); k.box([0, top, z], [w, 0.03, deep], wood);
      for (const y of [0.18, top - 0.22]) k.box([0, y, face - 0.007], [w, 0.035, 0.014], iron);
    } else if (s.face === "wave") {
      const n = 4;
      k.box([0, 0, z - deep * 0.15], [w, top, deep * 0.7], skin);
      k.sheet((u, v) => [(u - 0.5) * w, v * top, z + deep * 0.33 + deep * 0.17 * -cos(u * n * TURN)], skin, { parts: [32, 1], thickness: 0.02 });
      k.box([0, top, z], [w, 0.03, deep], paint.plastic("#34383a"));
    } else {
      const base = 0.03;
      k.box([0, 0, z - 0.01], [w - 0.06, plinth, deep - 0.06], paint.plastic("#34383a")); k.box([0, plinth, z], [w, top - plinth, deep - 0.03], skin);
      for (const e of [-1, 1]) k.box([e * w * 0.245, plinth + 0.07, z], [w * 0.43, top - plinth - 0.14, deep], skin);
      k.box([0, top, z], [w - 0.02, base, deep - 0.02], paint.plastic("#34383a"));
      if (s.face === "smooth") level(k, [w * 0.43, plinth + 0.2, face - 0.002], top - 0.5);
      else {
        const wood = paint.wood(paint.WOOD.larch); const back = z - deep / 2 + 0.03;
        for (let i = 0; i < 5; i++) k.box([(i / 4 - 0.5) * (w - 0.04), top, back], [0.036, h - top, 0.022], wood); for (let i = 0; i < 5; i++) k.box([0, top + 0.12 + (i / 4) * (h - top - 0.16), back + 0.02], [w, 0.036, 0.018], wood);
        k.box([0, top + base, z + 0.03], [w - 0.06, 0.14, deep - 0.1], wood); k.box([0, top + base + 0.13, z + 0.03], [w - 0.1, 0.016, deep - 0.14], paint.soil());
        for (const [x, y] of [[-0.3, 0.15], [0.28, 0.15], [-0.22, 0.42], [0.32, 0.46], [-0.33, 0.7]] as const) k.plant([x * w, top + y, back + 0.13], "trailing", { spread: 0.25, height: 0.32 });
      }
    }
    if (s.face !== "trellis") { k.pole([-w * 0.28, top, z], [-w * 0.28, h, z], min(0.09, deep * 0.3), paint.plastic("#34383a"), { sides: 14 }); }
    tap(k, [0, 0.33, face]);
  }),

  /** A cube tank of 1000 litres on a pallet, bare or behind boards. */
  "cube-tank": define({ cover: "none" as "none" | "roof" | "planter" | "reed" }, (k, { w, d, h }, s) => {
    const deep = d - TAP;
    const z = -TAP / 2;
    const wood = paint.wood(paint.WOOD.larch);
    if (s.cover === "none") {
      const pallet = paint.roughWood("#b08d63"); const steel = paint.metal("#a7aeb2");
      for (const e of [-1, 0, 1]) { k.box([0, 0, z + e * (deep / 2 - 0.05)], [w, 0.022, 0.1], pallet); for (const b of [-1, 0, 1]) k.box([b * (w / 2 - 0.06), 0.022, z + e * (deep / 2 - 0.05)], [0.12, 0.08, 0.1], pallet); }
      k.deck([0, 0.102, z], [w, deep], { board: 0.12, gap: 0.04, thick: 0.022, along: "z" }, pallet);
      const [y, top] = [0.124, h - 0.05]; const white = paint.plastic("#dfe3e0");
      k.box([0, y, z], [w - 0.06, top - y - 0.02, deep - 0.06], white); k.box([0, top - 0.02, z], [w - 0.2, 0.025, deep - 0.2], white); k.lathe([0, top, z], [[0.11, 0], [0.11, 0.05], [0, 0.05]], paint.plastic("#2b2f31"), { sides: 16 });
      for (let f = 0; f < 4; f++) k.within([0, 0, z], (f * PI) / 2, () => { const [m, o] = f % 2 ? [deep, w] : [w, deep]; for (let i = 0; i < 7; i++) k.pole([(i / 6 - 0.5) * (m - 0.02), y, o / 2 - 0.01], [(i / 6 - 0.5) * (m - 0.02), top, o / 2 - 0.01], 0.009, steel, { sides: 5, open: true }); for (let i = 0; i < 5; i++) k.pole([-m / 2 + 0.01, y + 0.02 + (i / 4) * (top - y - 0.03), o / 2 - 0.013], [m / 2 - 0.01, y + 0.02 + (i / 4) * (top - y - 0.03), o / 2 - 0.013], 0.009, steel, { sides: 5, open: true }); });
      for (const e of [-1, 1]) k.box([e * w * 0.2, top - 0.005, z], [0.03, 0.018, deep - 0.02], steel); k.box([w * 0.2, y + 0.55, z + deep / 2 - 0.006], [0.36, 0.26, 0.008], paint.metal("#c9ced0"));
      tap(k, [0, y + 0.08, d / 2 - TAP], paint.plastic("#a83a32")); k.pole([0, y + 0.08, d / 2 - TAP - 0.04], [0, y + 0.08, d / 2 - TAP + 0.012], 0.04, paint.plastic("#2b2f31"), { sides: 10 }); return;
    }
    if (s.cover === "reed") {
      const top = h - 0.05; const reed = paint.rattan("#c0a26a");
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.box([e * (w / 2 - 0.035), 0, z + b * (deep / 2 - 0.035)], [0.07, h, 0.07], wood);
      k.box([0, 0.03, z], [w - 0.05, top - 0.03, deep - 0.05], reed); for (const y of [0.02, top * 0.5, top - 0.03]) { for (const e of [-1, 1]) { k.box([0, y, z + e * (deep / 2 - 0.015)], [w - 0.14, 0.06, 0.03], wood); k.box([e * (w / 2 - 0.015), y, z], [0.03, 0.06, deep - 0.14], wood); } } k.deck([0, top - 0.01, z], [w - 0.08, deep - 0.08], { board: 0.12, thick: 0.025 }, wood);
      tap(k, [0, 0.35, d / 2 - TAP]); k.pole([0, 0.35, d / 2 - TAP - 0.04], [0, 0.35, d / 2 - TAP + 0.01], 0.013, brass); return;
    }
    const over = s.cover === "roof" ? 0.06 : 0;
    const top = s.cover === "roof" ? h - 0.36 : h - 0.38;
    const [m, o] = [w - over, deep - over];
    cladding(k, [0, 0, z], [m, top, o], wood, s.cover === "roof" ? { lie: false, gap: 0.004 } : {});
    if (s.cover === "roof") { k.roof("mono", { at: [0, top - 0.005, z], size: [w, deep], rise: 0.3, paint: paint.shingles("#5f6a60"), thickness: 0.035, trim: wood }); k.slab([[-m / 2, top, z - o / 2 + 0.02], [m / 2, top, z - o / 2 + 0.02], [m / 2, top + 0.27, z - o / 2 + 0.02], [-m / 2, top + 0.27, z - o / 2 + 0.02]], 0.022, wood); for (const e of [-1, 1]) k.slab([[e * (m / 2 - 0.015), top, z + o / 2], [e * (m / 2 - 0.015), top, z - o / 2], [e * (m / 2 - 0.015), top + 0.27, z - o / 2]], 0.022, wood); }
    else { k.deck([0, top, z], [w, deep], { board: 0.12, gap: 0.008, thick: 0.03 }, wood); }
    if (s.cover === "planter") { k.box([0, 0.03, z], [m - 0.12, top - 0.06, o - 0.12], paint.plastic("#4a4238")); for (const e of [-1, 1]) { k.box([0, top + 0.03, z + e * (deep / 2 - 0.02)], [w, 0.12, 0.025], wood); k.box([e * (w / 2 - 0.02), top + 0.03, z], [0.025, 0.12, deep - 0.05], wood); } k.box([0, top + 0.03, z], [w - 0.06, 0.08, deep - 0.06], paint.soil()); for (const [i, kind] of (["lavender", "hosta", "daisies", "herbs"] as const).entries()) grow(k, [((i + 0.5) / 4 - 0.5) * w * 0.9, top + 0.1, z + (i % 2 ? -0.16 : 0.14) * deep], kind, w * 0.28, i ? top + 0.33 : h); }
    tap(k, [0, 0.35, d / 2 - TAP - over / 2]); if (over) k.pole([0, 0.28, d / 2 - 0.035], [0, 0.3, d / 2 - 0.0003], 0.012, brass, { sides: 8 });
  }),

  /** A fluted column of stone colour. */
  column: define({ colour: "#cdc3ae" }, (k, { w, d, h }, s) => {
    const stone = paint.stone(s.colour);
    const deep = d - TAP;
    const z = -TAP / 2;
    const y = h - 0.3;
    k.box([0, 0, z], [w, 0.09, deep], stone); body(k, [0, 0.09, z], [w, 0.1, deep], [[0.96, 0], [0.98, 0.3], [0.9, 0.6], [0.86, 1]], stone, { sides: 28 });
    body(k, [0, 0.19, z], [w, y - 0.36, deep], [[0.78, 0], [0.72, 1]], stone, { sides: 24 });
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * TURN; k.beam([sin(a) * w * 0.385, 0.21, z + cos(a) * deep * 0.385], [sin(a) * w * 0.358, y - 0.19, z + cos(a) * deep * 0.358], [w * 0.062, 0.022], stone, a); }
    body(k, [0, y - 0.18, z], [w, 0.1, deep], [[0.76, 0], [0.8, 0.2], [0.78, 0.35], [0.95, 0.9], [0.95, 1]], stone, { sides: 28 });
    for (const e of [-1, 1]) { k.box([0, y - 0.08, z + e * (deep / 2 - 0.03)], [w, 0.08, 0.06], stone); k.box([e * (w / 2 - 0.03), y - 0.08, z], [0.06, 0.08, deep - 0.12], stone); }
    k.box([0, y - 0.08, z], [w - 0.11, 0.05, deep - 0.11], paint.soil()); grow(k, [0, y - 0.03, z], "geranium", min(w, deep) * 0.75, h, "#e9e4da"); for (const e of [-1, 1]) grow(k, [e * w * 0.29, y - 0.04, z + 0.05], "trailing", w * 0.36, y + 0.1);
    tap(k, [0, 0.38, d / 2 - TAP - 0.0005]); k.pole([0, 0.38, z + deep * 0.35], [0, 0.38, d / 2 - TAP + 0.01], 0.013, brass);
  }),

  /** A tank in the shape of a tree trunk. */
  trunk: define({}, (k, { w, d, h }) => {
    const bark = paint.bark("#8d7358");
    const deep = d - TAP;
    const z = -TAP / 2;
    const y = h - 0.012;
    const r = (u: number, v: number) => { const a = u * TURN; return 0.735 * (1 + 0.36 * (1 - v) ** 5 * (0.5 + 0.5 * cos(a * 4))) * (1 + 0.025 * sin(a * 3 + 1) * v); };
    k.sheet((u, v) => { const a = u * TURN; return [(sin(a) * r(u, v) * w) / 2, v * y, z + (cos(a) * r(u, v) * deep) / 2]; }, bark, { parts: [32, 7], size: [w * PI, y] });
    k.sheet((u, v) => { const a = u * TURN; return [(sin(a) * r(u, 1) * w * (1 - v * 0.98)) / 2, y + 0.012 * v, z + (cos(a) * r(u, 1) * deep * (1 - v * 0.98)) / 2]; }, paint.logEnd(), { parts: [32, 1] });
    k.pole([w * 0.2, h * 0.68, z + deep * 0.2], [w * 0.4, h * 0.82, z + deep * 0.3], [0.07, 0.055], bark, { sides: 9, ends: paint.logEnd() }); k.pole([-w * 0.25, h * 0.5, z + deep * 0.1], [-w * 0.42, h * 0.58, z + deep * 0.14], [0.055, 0.042], bark, { sides: 8, ends: paint.logEnd() });
    tap(k, [0, 0.36, d / 2 - TAP - 0.0005]); k.pole([0, 0.36, z + deep * 0.34], [0, 0.36, d / 2 - TAP + 0.01], 0.013, brass);
  }),

  /** A tank that looks like a boulder. */
  boulder: define({}, (k, { w, d, h }) => {
    const deep = d - TAP;
    const z = -TAP / 2;
    const rough = (a: number, v: number) => 1 + 0.07 * sin(a * 3 + v * 4) + 0.05 * sin(a * 5 + 2 - v * 7) + 0.03 * sin(a * 9 + v * 11);
    const up = (v: number) => 1 - (1 - v) ** 1.6;
    const wide = (v: number) => (0.86 + 0.14 * min(1, up(v) * 3)) * Math.sqrt(1.0004 - up(v) ** 2.8);
    const at = (u: number, v: number): Pair => { const a = u * TURN; const r = wide(v) * rough(a, v); return [sin(a) * r, cos(a) * r]; };
    const all = Array.from({ length: 24 * 9 }, (_, i) => at((i % 24) / 24, Math.floor(i / 24) / 8));
    const [x0, x1, z0, z1] = [min(...all.map(([x]) => x)), max(...all.map(([x]) => x)), min(...all.map(([, q]) => q)), max(...all.map(([, q]) => q))];
    k.sheet((u, v) => { const [x, q] = at(u, v); return [((x - x0) / (x1 - x0) - 0.5) * w, up(v) * h, z + ((q - z0) / (z1 - z0) - 0.5) * deep]; }, paint.stone("#9d978b"), { parts: [24, 8], size: [w * 3, h * 1.3] });
    tap(k, [0, h * 0.34, d / 2 - TAP - 0.0005]); k.pole([0, h * 0.34, z + deep * 0.3], [0, h * 0.34, d / 2 - TAP + 0.01], 0.013, brass);
    k.rock([-w * 0.36, 0, z + deep * 0.36], [0.24, 0.13, 0.2], paint.stone("#9d978b"), true); k.rock([w * 0.33, 0, z + deep * 0.4], [0.2, 0.1, 0.17], paint.stone("#9d978b"), true);
    grow(k, [-w * 0.33, 0, z + deep * 0.31], "blue-grass", w * 0.24, 0.36); grow(k, [w * 0.35, 0, z + deep * 0.34], "hosta", w * 0.24, 0.3);
  }),

  /** A tank of corrugated steel sheets. */
  "steel-tank": define({ roof: true as boolean, colour: "#b7bdc0" }, (k, { w, d, h }, s) => {
    const deep = d - TAP;
    const z = -TAP / 2;
    const top = s.roof ? h - 0.24 : h - 0.02;
    const n = 24;
    const steel = paint.corrugated(s.colour);
    const at = (i: number, y: number, r = 1): At => [(sin((i / n) * TURN) * (w / 2 - 0.02) * r), y, z + cos((i / n) * TURN) * (deep / 2 - 0.02) * r];
    for (let i = 0; i < n; i++) { const [a, b] = [at(i, 0), at(i + 1, 0)]; k.slab([a, b, at(i + 1, top), at(i, top)], 0.008, steel, { grain: [b[0] - a[0], 0, b[2] - a[2]] }); }
    for (const y of [0.02, top * 0.36, top * 0.68, top]) k.tube(Array.from({ length: n }, (_, i) => at(i, y)), 0.017, iron, { sides: 5, closed: true });
    if (s.roof) { body(k, [0, top, z], [w, h - top, deep], [[1, 0], [1, 0.08], [0.24, 0.72], [0.24, 0.96], [0.2, 1], [0, 1]], paint.metal("#8d969a"), { sides: 24 }); level(k, [w * 0.2, 0.25, z + deep * 0.44], top - 0.45); }
    else { body(k, [0, top - 0.12, z], [w - 0.05, 0.001, deep - 0.05], [[1, 0], [0, 1]], paint.water()); gutterPipe(k, [0, z - deep * 0.3], h, top - 0.1, iron); }
    tap(k, [0, 0.24, d / 2 - TAP - 0.0005]); k.pole([0, 0.24, z + deep * 0.44], [0, 0.24, d / 2 - TAP + 0.01], 0.02, iron);
  }),

  /** A cistern built like a well, with a hand pump. */
  cistern: define({ wall: "brick" as "brick" | "ring" }, (k, { w, d, h }, s) => {
    const y = h - 0.68;
    if (s.wall === "brick") {
      const brick = paint.redBrick(); const cap = paint.concrete("#c9c3b6");
      k.box([0, 0, 0], [w - 0.05, y - 0.06, d - 0.05], brick); k.box([0, y - 0.06, 0], [w, 0.06, d], cap);
      k.box([w * 0.2, y, 0.02], [w * 0.38, 0.03, d * 0.56], paint.wood(paint.WOOD.larch)); k.box([w * 0.2, y + 0.03, d * 0.16], [0.12, 0.02, 0.025], iron);
      pump(k, [-w * 0.24, y - 0.002, -0.02], 0.682 / 0.612, paint.castIron("#2f4a3c"));
    } else {
      const grey = paint.concrete("#bdbab3"); const wood = paint.wood(paint.WOOD.larch);
      for (let i = 0; i < 2; i++) body(k, [0, (i * (y - 0.05)) / 2, 0], [w, (y - 0.05) / 2, d], [[0.98, 0], [1, 0.03], [1, 0.95], [0.98, 0.98], [0.98, 1], [0.86, 1]], grey, { sides: 28 });
      const m = 8; for (let i = 0; i < m; i++) { const x = ((i + 0.5) / m - 0.5) * 1.92; const long = Math.sqrt(1 - min(1, Math.abs(x) + 0.08) ** 2 * 0.98); k.box([(x * w) / 2, y - 0.05, 0], [(0.96 * w) / m - 0.006, 0.035, max(0.25, long) * d * 0.98], wood, { grain: "z" }); } for (const e of [-1, 1]) k.box([0, y - 0.015, e * d * 0.24], [w * 0.72, 0.025, 0.07], wood);
      pump(k, [0, y - 0.016, -0.03], 0.696 / 0.612, paint.castIron());
      k.lathe([w * 0.25, y - 0.012, d * 0.24], [[0.075, 0], [0.105, 0.19], [0.112, 0.2], [0.098, 0.2], [0.09, 0.17], [0, 0.17]], paint.metal("#aab1b4"), { sides: 14 });
    }
  }),

  /** A drinking trough of stone with a wall behind it. */
  "wall-trough": define({}, (k, { w, d, h }) => {
    const stone = paint.stone("#b3aa99");
    const wall = 0.24;
    const back = -d / 2 + wall / 2;
    k.box([0, 0, back], [w - 0.06, h - 0.3, wall - 0.04], paint.masonry("#b5ab9b")); k.box([0, h - 0.3, back], [w, 0.06, wall], stone);
    k.slab(Array.from({ length: 11 }, (_, i): At => { const a = (i / 10) * PI; return [cos(a) * w * 0.4, h - 0.24 + sin(a) * 0.2385, back]; }), 0.16, stone);
    const [z, deep, y] = [wall / 2 - 0.01, d - wall + 0.02, 0.46];
    for (const e of [-1, 1]) { k.box([0, 0.05, z + e * (deep / 2 - 0.05)], [w * 0.92, y - 0.05, 0.1], stone); k.box([e * (w * 0.46 - 0.05), 0.05, z], [0.1, y - 0.05, deep - 0.2], stone); } k.box([0, 0, z], [w * 0.86, 0.06, deep - 0.05], stone); k.box([0, 0.06, z], [w * 0.8, y - 0.13, deep - 0.18], paint.water());
    k.box([0, 0.72, back + wall / 2 - 0.018], [0.26, 0.26, 0.05], stone); k.tube([[0, 0.85, back + 0.1], [0, 0.86, back + wall / 2 + 0.12], [0, 0.8, back + wall / 2 + 0.16]], 0.017, brass, { sides: 8, curve: 2 }); k.pole([0, 0.87, back + wall / 2 + 0.05], [0, 0.92, back + wall / 2 + 0.05], 0.008, brass, { sides: 6 }); k.box([0, 0.915, back + wall / 2 + 0.05], [0.08, 0.014, 0.014], brass);
    can(k, [w * 0.27, y, z - deep / 2 + 0.05], 0.7, paint.metal("#aab1b4"));
  }),

  /** An open vessel under a gutter pipe. */
  "open-tub": define({ kind: "zinc" as "zinc" | "bath" | "vat" }, (k, { w, d, h }, s) => {
    if (s.kind === "vat") {
      const wood = paint.wood(paint.WOOD.larch); const deep = d - TAP; const z = -TAP / 2; const n = 22;
      for (let i = 0; i < n; i++) { const a = (i / n) * TURN; const m = ((w + deep) / 2) * (PI / n); k.box([sin(a) * (w / 2 - 0.028), 0, z + cos(a) * (deep / 2 - 0.028)], [m * 0.97, h - (i % 2) * 0.006, 0.038], wood, { turn: [0, a, 0], grain: "y" }); }
      for (const y of [0.14, h - 0.16]) k.tube(Array.from({ length: n }, (_, i): At => [sin((i / n) * TURN) * (w / 2 - 0.003), y, z + cos((i / n) * TURN) * (deep / 2 - 0.003)]), 0.008, iron, { sides: 5, closed: true });
      body(k, [0, h - 0.12, z], [w - 0.09, 0.001, deep - 0.09], [[1, 0], [0, 1]], paint.water()); k.within([-w * 0.12, h - 0.115, z - deep * 0.1], 0.5, () => { for (const [x, q] of [[0, 0], [0.2, 0.06], [0.08, 0.2]] as const) k.lathe([x, 0, q], [[0.075, 0], [0.078, 0.006], [0, 0.004]], paint.plastic("#5d8a50"), { sides: 10 }); });
      tap(k, [0, 0.16, d / 2 - TAP]); return;
    }
    const pipe = paint.metal("#8d969a");
    if (s.kind === "zinc") {
      const zinc = paint.galvanised("#b9c0c3"); const y = min(0.72, h * 0.45); const m = w - 0.06;
      body(k, [0, 0, 0], [m, y, d], [[0.8, 0], [0.82, 0.03], [0.88, 0.34], [0.905, 0.36], [0.89, 0.38], [0.94, 0.68], [0.965, 0.7], [0.95, 0.72], [0.98, 0.985], [1, 0.99], [1, 1], [0.95, 1], [0.93, 0.8]], zinc, { sides: 28 }); body(k, [0, y * 0.86, 0], [m * 0.94, 0.001, d * 0.94], [[1, 0], [0, 1]], paint.water());
      for (const e of [-1, 1]) k.tube([[e * m * 0.47, y - 0.08, -0.08], [e * (w / 2 - 0.009), y - 0.07, -0.06], [e * (w / 2 - 0.009), y - 0.07, 0.06], [e * m * 0.47, y - 0.08, 0.08]], 0.009, zinc);
      const back = -d / 2 + 0.05; k.tube([[0, h, back], [0, y + 0.42, back], [0, y + 0.26, back + 0.05], [0, y + 0.12, back + 0.19]], 0.042, pipe, { sides: 12, curve: 2 }); for (const q of [0.35, 0.8]) k.pole([0, y + (h - y) * q + 0.1, back], [0, y + (h - y) * q + 0.13, back], 0.049, pipe, { sides: 12 });
      can(k, [m * 0.14, y * 0.862, d * 0.16], 0.9, paint.metal("#3f6b4a"));
    } else {
      const white = paint.metal("#e6e3da"); const y = 0.58;
      const ringAt = (r: number, q: number, lift = 0) => (u: number): At => { const a = u * TURN; return [sin(a) * (w / 2) * r, q + lift * max(0, sin(a)) ** 3, cos(a) * (d / 2) * r * (1 + 0.2 * sin(a) ** 2)]; };
      const rows = [ringAt(0.6, 0.13), ringAt(0.78, 0.2), ringAt(0.92, 0.42), ringAt(0.96, y - 0.02, 0.1), ringAt(1, y, 0.1), ringAt(0.97, y + 0.018, 0.1), ringAt(0.9, y - 0.02, 0.1), ringAt(0.84, 0.36)];
      k.sheet((u, v) => { const j = min(6, Math.floor(v * 7 + 1e-6)); const t = v * 7 - j; const [a, b] = [rows[j]!(u), rows[j + 1]!(u)]; return a.map((c, i) => c + (b[i]! - c) * t) as unknown as At; }, white, { parts: [28, 7] }); k.box([0, 0.12, 0], [w * 0.56, 0.02, d * 0.54], white);
      k.slab(Array.from({ length: 20 }, (_, i): At => { const p = ringAt(0.875, 0)(i / 20); return [p[0], y - 0.09, p[2]]; }).reverse(), 0.01, paint.water());
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.tube([[e * w * 0.27, 0.2, b * d * 0.3], [e * w * 0.31, 0.1, b * d * 0.37], [e * w * 0.29, 0.03, b * d * 0.36]], 0.024, brass, { sides: 6, curve: 2 });
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.lathe([e * w * 0.29, 0, b * d * 0.36], [[0.022, 0], [0.032, 0.015], [0.022, 0.035], [0, 0.04]], brass, { sides: 8 });
      const x = -w * 0.4; k.tube([[x, h, -d * 0.3], [x, y + 0.4, -d * 0.3], [x + 0.06, y + 0.25, -d * 0.24], [x + 0.17, y + 0.12, -d * 0.12]], 0.042, pipe, { sides: 12, curve: 2 }); k.pole([x, h - 0.2, -d * 0.3], [x, h - 0.17, -d * 0.3], 0.049, pipe, { sides: 12 }); grow(k, [w * 0.24, y - 0.09, 0], "grass", d * 0.6, y + 0.42);
    }
  }),

  /** A tank high on a timber tower, so that the water runs by itself. */
  tower: define({}, (k, { w, d, h }) => {
    const wood = paint.wood(paint.WOOD.larch);
    const y = h * 0.52;
    const deck = [w - 0.04, d - 0.04] as const;
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([a * (w / 2 - 0.05), 0, b * (d / 2 - 0.05)], [a * (w / 2 - 0.11), y - 0.08, b * (d / 2 - 0.11)], [0.09, 0.09], wood);
    for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => { const [m, o] = f % 2 ? [d, w] : [w, d]; const at = (e: number, q: number): At => { const t = q / y; return [e * (m / 2 - 0.05 - 0.06 * t), q, o / 2 - 0.05 - 0.06 * t]; }; if (f) { k.beam(at(-1, 0.18), at(1, y - 0.2), [0.025, 0.07], wood); k.beam(at(1, 0.18), at(-1, y - 0.2), [0.025, 0.07], wood); } k.box([0, y - 0.13, o / 2 - 0.09], [m - 0.18, 0.1, 0.05], wood); });
    k.deck([0, y - 0.035, 0], [deck[0] + 0.04, deck[1] + 0.04], { board: 0.12, gap: 0.01, thick: 0.035 }, wood);
    const tall = h - y - 0.2; barrel(k, [0, y, 0], [w * 0.82, tall, d * 0.82], paint.wood("#9c6b40")); body(k, [0, h - 0.205, 0], [w * 0.84, 0.205, d * 0.84], [[1, 0], [1, 0.08], [0, 1]], paint.shakes(), { sides: 8, facets: true });
    k.tube([[w * 0.18, y + 0.08, d * 0.33], [w * 0.18, y + 0.06, d / 2 - 0.02], [w * 0.18, y - 0.1, d / 2 - 0.02], [w * 0.18, 0.75, d / 2 - 0.03], [w * 0.18, 0.68, d / 2 - 0.02]], 0.015, iron, { sides: 7 }); k.box([w * 0.18, 0.8, d / 2 - 0.012], [0.09, 0.015, 0.02], brass);
    can(k, [-0.02, 0, 0.02], 1.1, paint.galvanised());
  }),

  /** A cupboard that hides the barrel. */
  cabinet: define({ form: "gable" as "gable" | "slats" }, (k, { w, d, h }, s) => {
    const deep = d - 0.05;
    const z = -0.025;
    if (s.form === "gable") {
      const green = paint.paintedWood("#7d9183"); const white = paint.paintedWood("#eeeae0"); const y = h - 0.36; const [m, o] = [w - 0.14, deep - 0.12];
      for (const e of [-1, 1]) k.wall([e * (m / 2 - 0.012), 0, z - o / 2], [e * (m / 2 - 0.012), 0, z + o / 2], y, { board: 0.1, thick: 0.024 }, green); k.wall([-m / 2, 0, z - o / 2 + 0.012], [m / 2, 0, z - o / 2 + 0.012], y, { board: 0.1, thick: 0.024 }, green);
      for (const e of [-1, 1]) k.box([e * (m / 2 - 0.03), 0, z + o / 2], [0.06, y, 0.05], white); k.box([0, y - 0.07, z + o / 2], [m - 0.12, 0.07, 0.05], white); k.box([0, 0, z + o / 2], [m - 0.12, 0.05, 0.04], white);
      const door = (m - 0.13) / 2; for (const e of [-1, 1]) { const c = e * (door / 2 + 0.004); k.wall([c - door / 2, 0.055, z + o / 2 + 0.005], [c + door / 2, 0.055, z + o / 2 + 0.005], y - 0.13, { board: 0.09, thick: 0.022 }, green); for (const q of [0.14, y - 0.22]) k.box([c, q, z + o / 2 + 0.022], [door - 0.02, 0.06, 0.014], white); k.beam([c - e * (door / 2 - 0.03), 0.2, z + o / 2 + 0.022], [c + e * (door / 2 - 0.03), y - 0.22, z + o / 2 + 0.022], [0.012, 0.05], white, 0); }
      k.box([0.03, y * 0.55, z + o / 2 + 0.03], [0.02, 0.09, 0.02], iron);
      k.roof("gable", { at: [0, y - 0.01, z], size: [w, deep], rise: 0.33, paint: paint.shingles(), thickness: 0.035, gable: green, ridge: "z" }); k.pole([0, y + 0.13, z + deep / 2 - 0.1], [0, y + 0.13, d / 2], 0.012, iron, { sides: 6 });
      return;
    }
    const thermo = paint.wood(paint.WOOD.thermo); const y = h - 0.26; const t = 0.05;
    k.box([0, 0.05, z], [w - 0.13, y - 0.06, deep - 0.13], paint.plastic("#2b2f31"));
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - t / 2), 0, z + b * (deep / 2 - t / 2)], [t, y, t], iron);
    const n = Math.floor((y - 0.06) / 0.085); for (let i = 0; i < n; i++) { const q = 0.05 + (i * (y - 0.06)) / n; for (const e of [-1, 1]) { k.box([0, q, z + e * (deep / 2 - 0.016)], [w - 2 * t, 0.066, 0.022], thermo); k.box([e * (w / 2 - 0.016), q, z], [0.022, 0.066, deep - 2 * t], thermo); } }
    for (const e of [-1, 1]) { k.box([0, y, z + e * (deep / 2 - 0.008)], [w, 0.12, 0.016], iron); k.box([e * (w / 2 - 0.008), y, z], [0.016, 0.12, deep - 0.032], iron); } k.box([0, y, z], [w - 0.03, 0.09, deep - 0.03], paint.soil());
    for (let i = 0; i < 3; i++) grow(k, [(i - 1) * w * 0.3, y + 0.085, z], (["daisies", "trailing", "blue-grass"] as const)[i]!, min(w * 0.36, deep * 0.9), i ? y + 0.21 : h); k.box([w * 0.36, y * 0.5, d / 2 - 0.04], [0.02, 0.16, 0.08], iron);
  }),

  /** A chain of small cups that leads the rain down from a bracket. */
  "rain-chain": define({ into: "jar" as "jar" | "pebbles" }, (k, { w, d, h }, s) => {
    const copper = paint.metal("#b06a42"); const back = -d / 2 + 0.04;
    k.box([0, 0, back], [0.08, h, 0.08], paint.wood(paint.WOOD.thermo)); k.beam([0, h - 0.035, back + 0.03], [0, h - 0.035, 0.12], [0.07, 0.07], paint.wood(paint.WOOD.thermo)); k.beam([0, h - 0.34, back + 0.03], [0, h - 0.06, 0.02], [0.05, 0.05], paint.wood(paint.WOOD.thermo));
    const z = 0.06; const low = s.into === "jar" ? h * 0.42 : 0.26; const n = 8; const each = (h - 0.12 - low) / n;
    for (let i = 0; i < n; i++) { const y = low + i * each; k.lathe([0, y, z], [[0.012, 0], [0.03, each * 0.18], [0.055, each * 0.55], [0.047, each * 0.55], [0.01, each * 0.12]], copper, { sides: 9 }); k.chain([0, y + each * 0.1, z], [0, y + each * 1.05, z], paint.chains("#b06a42"), 0.02); } k.pole([0, h - 0.12, z], [0, h - 0.06, z], 0.01, copper, { sides: 6 });
    const deep = 2 * (d / 2 - z);
    if (s.into === "jar") { const y = low - 0.06; body(k, [0, 0, z], [w, y, deep], [[0.55, 0], [0.6, 0.02], [0.9, 0.3], [1, 0.55], [0.95, 0.75], [0.78, 0.9], [0.86, 0.97], [0.86, 1], [0.76, 1], [0.7, 0.88]], paint.metal("#3d5f66"), { sides: 28 }); body(k, [0, y * 0.91, z], [w * 0.74, 0.001, deep * 0.74], [[1, 0], [0, 1]], paint.water()); }
    else { body(k, [0, 0, z], [w, 0.22, deep], [[0.6, 0], [0.86, 0.3], [1, 0.9], [0.99, 1], [0.92, 1], [0.86, 0.7]], paint.stone("#8f8b84"), { sides: 24 }); body(k, [0, 0.165, z], [w * 0.88, 0.001, deep * 0.88], [[1, 0], [0, 1]], paint.water()); for (let i = 0; i < 16; i++) { const a = i * 2.4; const r = 0.1 + 0.27 * Math.sqrt(i / 16); k.rock([sin(a) * w * r, 0.13, z + cos(a) * deep * r], [0.13, k.random(0.06, 0.09), 0.1], paint.stone(i % 3 ? "#b9b4a9" : "#7d7a75")); } }
  }),

  /** A tank of rust-brown steel that lets its water fall into a basin. */
  "corten-fall": define({}, (k, { w, d, h }) => {
    const rust = paint.rustedSteel(); const back = 0.32; const z = -d / 2 + back / 2;
    k.box([0, 0, z], [w * 0.8, h, back], rust); k.box([0, h * 0.74, z + back / 2], [w * 0.5, 0.05, 0.14], iron); k.box([0, h * 0.74 + 0.035, z + back / 2 + 0.03], [w * 0.46, 0.017, 0.13], paint.water());
    const [y, c, deep] = [0.36, back / 2, d - back]; for (const e of [-1, 1]) { k.box([0, 0, c + e * (deep / 2 - 0.008)], [w, y, 0.016], rust); k.box([e * (w / 2 - 0.008), 0, c], [0.016, y, deep - 0.032], rust); k.box([0, y - 0.014, c + e * (deep / 2 - 0.025)], [w, 0.014, 0.05], rust); k.box([e * (w / 2 - 0.025), y - 0.014, c], [0.05, 0.014, deep - 0.1], rust); }
    k.box([0, 0.02, c], [w - 0.03, y - 0.09, deep - 0.03], paint.water());
    k.sheet((u, v) => [(u - 0.5) * w * 0.44, h * 0.77 - v * v * (h * 0.77 - y + 0.08), z + back / 2 + 0.13 + 0.1 * v], paint.polycarbonate("#cfe0e4"), { parts: [6, 7], thickness: 0.006 });
    for (let i = 0; i < 5; i++) k.rock([-w * 0.36 + (i * w) / 26, y - 0.13, c + deep * (0.12 + 0.16 * (i % 2))], [0.17, 0.12, 0.14], paint.stone()); grow(k, [w * 0.36, y - 0.1, c + deep * 0.05], "grass", min(0.4, deep * 0.7), y + 0.5); tap(k, [-w * 0.3, h * 0.5, z + back / 2]);
  }),

  /** A tank behind another skin. */
  jacket: define({ skin: "gabion" as "gabion" | "wicker" | "palisade" }, (k, { w, d, h }, s) => {
    const deep = d - TAP; const z = -TAP / 2; const black = paint.plastic("#34383a");
    if (s.skin === "gabion") {
      const [fill, wire, steel] = [paint.gravel("#ddd6c9"), paint.wire("#d4d9dc"), paint.metal("#a9afb3")]; const y = h - 0.06;
      k.box([0, 0, z], [w - 0.03, y - 0.01, deep - 0.03], fill);
      for (let f = 0; f < 4; f++) k.within([0, 0, z], (f * PI) / 2, () => { const [m, o] = f % 2 ? [deep, w / 2] : [w, deep / 2]; k.sheet((u, v) => [(u - 0.5) * m, v * y, o - 0.002], wire, { parts: [1, 1] }); k.box([m / 2 - 0.006, 0, o - 0.006], [0.012, y, 0.012], steel); for (const q of [0, y / 2, y - 0.012]) k.box([0, q, o - 0.006], [m - 0.02, 0.012, 0.012], steel); const [n, rows] = [Math.round(m / 0.19), Math.round(y / 0.19)]; for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) if (f !== 2) k.rock([((i + 0.5) / n - 0.5) * (m - 0.06), (j * y) / rows, o - 0.06], [m / n, y / rows, 0.09], fill); });
      k.box([0, y - 0.01, z], [w - 0.1, 0.03, deep - 0.1], paint.wood(paint.WOOD.larch)); k.lathe([0, y + 0.02, z], [[0.11, 0], [0.11, h - y - 0.02], [0, h - y - 0.02]], black, { sides: 14 });
    } else if (s.skin === "wicker") {
      const n = 12; const y = h - 0.1; const at = (u: number, r: number, q: number): At => [(sin(u * TURN) * w * r) / 2, q, z + (cos(u * TURN) * deep * r) / 2];
      for (let r = 0; r < 9; r++) k.sheet((u, v) => at(u, 0.955 + 0.035 * cos(u * n * PI + r * PI), 0.01 + ((r + v * 0.97) * (y - 0.03)) / 9), paint.rattan("#a07a50"), { parts: [24, 1], thickness: 0.012 });
      for (let i = 0; i < n; i++) { const p = at(i / n, 0.955, 0); k.pole(p, [p[0], y + (i % 2) * 0.03, p[2]], 0.015, paint.bark("#94785b"), { sides: 5 }); }
      body(k, [0, 0.03, z], [w * 0.86, h - 0.08, deep * 0.86], [[1, 0], [1, 1], [0.9, 1]], black); body(k, [0, h - 0.06, z], [w * 0.88, 0.06, deep * 0.88], [[1, 0], [1, 0.4], [0.4, 0.8], [0.16, 0.8], [0.16, 1], [0, 1]], black);
    } else {
      const wood = paint.wood("#a9744a"); const n = 18; const r = ((w + deep) / 4) * (PI / n) * 1.12; for (let i = 0; i < n; i++) { const a = (i / n) * TURN; const p: At = [sin(a) * (w / 2 - r), 0, z + cos(a) * (deep / 2 - r)]; k.pole(p, [p[0], h - (i % 3) * 0.035, p[2]], r, wood, { sides: 8, ends: paint.logEnd() }); }
      body(k, [0, h - 0.13, z], [w - 3 * r, 0.03, deep - 3 * r], [[1, 0], [1, 0.8], [0, 1]], black); k.lathe([0, h - 0.11, z], [[0.08, 0], [0.08, 0.04], [0, 0.04]], black, { sides: 12 }); for (const y of [h * 0.25, h * 0.7]) k.tube(Array.from({ length: 24 }, (_, i): At => [sin((i / 24) * TURN) * (w / 2 - 0.006), y, z + cos((i / 24) * TURN) * (deep / 2 - 0.006)]), 0.006, paint.ropes(), { sides: 5, closed: true });
    }
    tap(k, [0, 0.3, d / 2 - TAP]);
  }),

  /** A bag of fabric held up by rods. It folds away for the winter. */
  "folding-tank": define({ colour: "#4f6b4a" }, (k, { w, d, h }, s) => {
    const deep = d - TAP; const z = -TAP / 2; const cloth = paint.fabric(s.colour); const y = h - 0.03;
    const at = (u: number, r: number, q: number): At => [sin(u * TURN) * (w / 2 - 0.017) * r, q, z + cos(u * TURN) * (deep / 2 - 0.017) * r];
    k.sheet((u, v) => at(u, 0.95 + 0.025 * sin(v * PI) + 0.022 * cos(u * 6 * TURN), v * y), cloth, { parts: [36, 4] }); k.sheet((u, v) => at(u, 0.972 * (1 - v * 0.98), y + 0.012 * v), cloth, { parts: [24, 1] });
    for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6; k.pole(at(u, 1, 0), at(u, 1, h - 0.012), 0.013, paint.plastic("#d9dbd6"), { sides: 7 }); k.pole(at(u, 1, h - 0.03), at(u, 1, h), 0.017, iron, { sides: 7 }); for (const q of [0.16, 0.5, 0.84]) { const p = at(u, 0.99, h * q); k.box(p, [0.06, 0.05, 0.034], cloth, { turn: [0, u * TURN, 0] }); } }
    k.lathe([0, y - 0.004, z], [[0.13, 0], [0.13, 0.022], [0.115, 0.022], [0.11, 0.012], [0, 0.012]], iron, { sides: 16 }); body(k, [0, y - 0.045, z], [w - 0.05, 0.02, deep - 0.05], [[1, 0], [1, 1]], paint.fabric("#38493a"), { sides: 24 }); tap(k, [0, 0.12, d / 2 - TAP]);
  }),

  /** A smooth tank like a falling drop. */
  drop: define({ colour: "#5f8f9c" }, (k, { w, d, h }, s) => {
    const deep = d - TAP; const z = -TAP / 2; const skin = paint.plastic(s.colour);
    body(k, [0, 0, z], [w, h, deep], [[0.62, 0], [0.66, 0.012], [0.64, 0.03], [0.82, 0.1], [0.96, 0.2], [1, 0.3], [0.95, 0.42], [0.8, 0.55], [0.58, 0.68], [0.38, 0.79], [0.23, 0.88], [0.12, 0.95], [0.05, 0.99], [0, 1]], skin, { sides: 32 });
    tap(k, [0, h * 0.18, d / 2 - TAP - 0.0005]); k.pole([0, h * 0.18, z + deep * 0.42], [0, h * 0.18, d / 2 - TAP + 0.01], 0.02, paint.metal("#c9ced0")); level(k, [w * 0.12, h * 0.24, z + deep * 0.485], h * 0.12);
  }),

  /** A wall of tanks that lock into each other. */
  "block-wall": define({ colour: "#8a9a86" }, (k, { w, d, h }, s) => {
    const deep = d - TAP; const z = -TAP / 2; const rows = 4; const y = h - 0.22; const high = y / rows; const dark = paint.plastic("#4a5049");
    for (let r = 0; r < rows; r++) { const odd = r % 2; const n = 2; const m = w / n; const list = odd ? [[-w / 2 + m / 4, m / 2], [0, m], [w / 2 - m / 4, m / 2]] : [[-m / 2, m], [m / 2, m]]; for (const [x, a] of list as Pair[]) { const p = paint.plastic((r + (x > 0 ? 1 : 0)) % 2 ? s.colour : "#a2af9c"); k.box([x, r * high, z], [a - 0.012, high - 0.012, deep - 0.05], p); k.box([x, r * high + 0.035, z], [a - 0.09, high - 0.08, deep], p); } }
    k.box([0, 0, z], [w - 0.05, y - 0.02, deep - 0.09], dark); for (const e of [-1, 1]) { k.box([0, y - 0.012, z + e * (deep / 2 - 0.035)], [w, 0.07, 0.03], dark); k.box([e * (w / 2 - 0.015), y - 0.012, z], [0.03, 0.07, deep - 0.1], dark); } k.box([0, y - 0.012, z], [w - 0.05, 0.05, deep - 0.09], paint.soil());
    for (let i = 0; i < 4; i++) grow(k, [((i + 0.5) / 4 - 0.5) * (w - 0.04), y + 0.03, z], (["hosta", "daisies", "trailing", "daisies"] as const)[i]!, min((w - 0.04) / 4, deep), i ? y + 0.17 : h); tap(k, [0, high * 0.55, d / 2 - TAP]);
  }),

  /** A wide open funnel that fills a drum in the middle of the garden. */
  funnel: define({}, (k, { w, d, h }) => {
    const cloth = paint.fabric("#e8dcc2"); const y = 0.72; const n = 8;
    k.sheet((u, v) => { const a = u * TURN; const r = 0.1 + 0.9 * v; const c = 1 - 0.05 * (1 - Math.abs(cos((u * n * TURN) / 2))) * v; return [(sin(a) * r * c * w) / 2, h - (h - y - 0.18) * (1 - v) ** 1.5 - 0.012, (cos(a) * r * c * d) / 2]; }, cloth, { parts: [32, 6], thickness: 0.004 });
    k.around(n, [w / 2 - 0.01, d / 2 - 0.01], ([x, , z]) => { k.tube([[x * 0.16, y + 0.12, z * 0.16], [x * 0.4, y + 0.24 + (h - y) * 0.16, z * 0.4], [x, h - 0.01, z]], 0.01, iron, { sides: 5, curve: 2 }); });
    const [a, b] = [w * 0.42, d * 0.42]; body(k, [0, 0, 0], [a, y, b], [[0.9, 0], [0.96, 0.03], [0.96, 0.3], [1, 0.33], [0.96, 0.36], [0.96, 0.68], [1, 0.71], [0.96, 0.74], [0.94, 0.96], [0.8, 1], [0, 1]], paint.plastic("#4d6470")); k.lathe([0, y, 0], [[0.075, 0], [0.06, 0.1], [0.1, 0.2]], iron, { sides: 14 }); tap(k, [0, 0.14, b / 2 - 0.004]); for (const e of [0, 1, 2, 3]) { const q = (e + 0.5) * (PI / 2); k.beam([sin(q) * a * 0.42, y - 0.05, cos(q) * b * 0.42], [sin(q) * a * 0.75, 0.01, cos(q) * b * 0.75], [0.03, 0.03], iron); }
  }),

  /** A barrel on two wheels to take the water to the beds. */
  cart: define({}, (k, { w, d, h }) => {
    const wood = paint.wood("#a9744a"); const r = 0.27; const zinc = paint.galvanised("#b9c0c3"); const z = d / 2 - 0.1 - 0.29;
    for (const e of [-1, 1]) k.wheel([e * (w / 2 - 0.03), r, z], r, 0.055, wood, iron, { axle: "x", spokes: 8 }); k.pole([-w / 2 + 0.03, r, z], [w / 2 - 0.03, r, z], 0.018, iron);
    const [m, y] = [w - 0.2, 0.36]; for (const e of [-1, 1]) { k.beam([e * (m / 2 - 0.03), y - 0.04, d / 2 - 0.1], [e * (m / 2 - 0.03), y - 0.04, z - 0.32], [0.045, 0.06], wood); k.beam([e * (m / 2 - 0.03), y - 0.04, z - 0.3], [e * (m / 2 - 0.03), h * 0.82, -d / 2 + 0.02], [0.045, 0.05], wood); k.box([e * (m / 2 - 0.03), 0, z - 0.32], [0.05, y - 0.03, 0.05], wood); } k.pole([-m / 2 + 0.03, h * 0.82, -d / 2 + 0.022], [m / 2 - 0.03, h * 0.82, -d / 2 + 0.022], 0.02, wood);
    k.deck([0, y - 0.01, z], [m, 0.58], { board: 0.1, thick: 0.025 }, wood); body(k, [0, y + 0.015, z], [m * 0.94, h - y - 0.015, 0.56], [[0.92, 0], [0.96, 0.02], [0.96, 0.3], [1, 0.33], [0.96, 0.36], [0.96, 0.66], [1, 0.69], [0.96, 0.72], [0.96, 0.9], [1, 0.91], [1, 0.95], [0.4, 0.985], [0, 0.99]], zinc); k.tube([[-0.07, h - 0.05, z], [-0.05, h - 0.012, z], [0.05, h - 0.012, z], [0.07, h - 0.05, z]], 0.011, iron);
    k.pole([0, y + 0.1, z + 0.25], [0, y + 0.1, d / 2 - TAP + 0.01], 0.014, brass); tap(k, [0, y + 0.1, d / 2 - TAP]);
  }),

  /** A giant milk churn. */
  churn: define({ colour: "#8b9498" }, (k, { w, d, h }, s) => {
    const deep = d - TAP; const z = -TAP / 2; const skin = paint.metal(s.colour);
    body(k, [0, 0, z], [w, h - 0.03, deep], [[0.92, 0], [0.95, 0.015], [0.95, 0.05], [0.92, 0.06], [0.92, 0.6], [0.95, 0.61], [0.95, 0.64], [0.9, 0.66], [0.62, 0.8], [0.57, 0.83], [0.57, 0.92], [0.72, 0.925], [0.72, 0.965], [0.6, 0.985], [0, 1]], skin, { sides: 28 });
    for (const e of [-1, 1]) k.tube([[e * w * 0.43, h * 0.6, z], [e * (w / 2 - 0.013), h * 0.68, z], [e * w * 0.42, h * 0.78, z], [e * w * 0.29, h * 0.79, z]], 0.013, skin, { sides: 7, curve: 2 }); k.tube([[-0.07, h - 0.04, z], [-0.06, h - 0.01, z], [0.06, h - 0.01, z], [0.07, h - 0.04, z]], 0.01, skin); k.pole([0, 0.2, z + deep * 0.44], [0, 0.2, d / 2 - TAP + 0.01], 0.014, brass); tap(k, [0, 0.2, d / 2 - TAP]);
  }),

  /** A tank with a work top and a sink in front of it. */
  "wash-place": define({}, (k, { w, d, h }) => {
    const wood = paint.wood(paint.WOOD.larch); const y = 0.86; const back = -d / 2; const tank = 0.4;
    k.wall([-w / 2, 0, back + 0.03], [w / 2, 0, back + 0.03], h, { board: 0.14, gap: 0.01, thick: 0.02, lie: true }, wood); for (const e of [-1, 0, 1]) k.box([e * (w / 2 - 0.05), 0, back + 0.01], [0.06, h, 0.02], wood); for (const e of [-1, 1]) k.box([e * (w / 2 - 0.03), 0, d / 2 - 0.03], [0.06, y, 0.06], wood);
    k.deck([0, y, 0.02], [w, d - 0.04], { board: 0.12, gap: 0.006, thick: 0.03 }, wood); k.deck([0, 0.22, 0.02], [w - 0.08, d - 0.1], { board: 0.1, gap: 0.015, thick: 0.025 }, wood); k.box([0, y - 0.09, d / 2 - 0.03], [w - 0.12, 0.09, 0.03], wood);
    const top = h - 0.12; k.box([-w * 0.2, y + 0.24, back + 0.04 + tank / 2 - 0.05], [w * 0.52, top - y - 0.24, tank - 0.1], paint.plastic("#4f7a5a")); k.box([-w * 0.2, top, back + 0.19], [w * 0.55, 0.035, tank - 0.06], paint.plastic("#34383a")); for (const e of [-1, 1]) k.box([-w * 0.2 + e * w * 0.2, y + 0.03, back + 0.17], [0.05, 0.21, 0.24], wood);
    tap(k, [-w * 0.2, y + 0.32, back + 0.34]); k.lathe([-w * 0.2, y + 0.022, 0.1], [[0.1, 0], [0.18, 0.09], [0.19, 0.095], [0.175, 0.1], [0.1, 0.02], [0, 0.02]], paint.metal("#c9ced0"), { sides: 18, stretch: [1, 0.82] });
    can(k, [w * 0.22, y + 0.03, 0.03], 0.95, paint.galvanised()); for (const [x, r] of [[-0.3, 0.09], [-0.12, 0.075], [0.04, 0.09]] as const) k.lathe([x * w, 0.245, 0.02], [[r * 0.65, 0], [r * 0.88, r * 1.3], [r, r * 1.31], [r, r * 1.7], [r * 0.88, r * 1.7], [r * 0.8, r * 1.2], [0, r * 1.2]], paint.stone("#c26a42"), { sides: 12 }); gutterPipe(k, [-w * 0.34, back + 0.17], h, top + 0.02, paint.galvanised());
  }),
};
