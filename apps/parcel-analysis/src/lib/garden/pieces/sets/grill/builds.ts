import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paints from "../../paints";
import type { Paint } from "../../paints";

const { PI, sin, cos, min, max } = Math;

/** Every surface is a draw call and a grill has many small parts, so all its metal, knobs and tyres share one. */
const paint = { ...paints, steel: (c = "#b7bdc0") => paints.metal(c), castIron: (c = "#45423f") => paints.metal(c), galvanised: (c = "#b9bfc2") => paints.metal(c), rubber: (c = "#2b2c2d") => paints.metal(c), plastic: (c = "#4a4f52") => paints.metal(c) };

type Wall = "red" | "yellow" | "stone" | "concrete";
const walls = (kind: Wall): Paint => ({ red: paint.redBrick(), yellow: paint.yellowBrick(), stone: paint.masonry(), concrete: paint.concrete("#d8d2c4") })[kind];

function grate(k: Kit, [x, y, z]: At, [w, d]: [number, number], steel = paint.steel(), handles = false) {
  const rods = max(5, Math.round(w / 0.05));
  for (const s of [-1, 1]) k.beam([x - w / 2, y, z + (s * d) / 2], [x + w / 2, y, z + (s * d) / 2], [0.012, 0.012], steel);
  k.slats([x - w / 2, y, z - d / 2], [x - w / 2, y, z + d / 2], [w / rods, 0, 0], rods + 1, [0.009, 0.009], steel);
  if (handles) for (const s of [-1, 1]) k.tube([[x + s * w * 0.3 - 0.06, y, z + d / 2], [x + s * w * 0.3 - 0.05, y + 0.02, z + d / 2 + 0.06], [x + s * w * 0.3 + 0.05, y + 0.02, z + d / 2 + 0.06], [x + s * w * 0.3 + 0.06, y, z + d / 2]], 0.007, steel, { sides: 5 });
}

function roundGrate(k: Kit, [x, y, z]: At, r: number, steel = paint.steel()) {
  k.tube(Array.from({ length: 18 }, (_, i): At => [x + sin((i / 18) * PI * 2) * r, y, z + cos((i / 18) * PI * 2) * r]), 0.007, steel, { sides: 4, closed: true });
  const rods = max(7, Math.round((2 * r) / 0.045));
  for (let i = 1; i < rods; i++) { const a = -r + (2 * r * i) / rods; const long = Math.sqrt(r * r - a * a); k.beam([x + a, y, z - long], [x + a, y, z + long], [0.008, 0.008], steel); }
}

/** A handle that stands off by `out`. */
const grip = (k: Kit, from: At, to: At, out: At, radius: number, p: Paint) => {
  const by = (a: At, t = 1): At => [a[0] + out[0] * t, a[1] + out[1] * t, a[2] + out[2] * t];
  k.tube([from, by(from), by(to), to], radius, p, { sides: 7 });
};

const knob = (k: Kit, [x, y, z]: At, r: number, p: Paint) => { k.pole([x, y, z], [x, y, z + 0.03], [r, r * 0.8], p, { sides: 10 }); k.box([x, y - r * 0.8, z + 0.028], [r * 0.35, r * 1.6, 0.012], paint.steel()); };

const dial = (k: Kit, at: At, r = 0.032) => { k.pole(at, [at[0], at[1], at[2] + 0.016], r, paint.steel(), { sides: 12 }); k.pole([at[0], at[1], at[2] + 0.014], [at[0], at[1], at[2] + 0.019], r * 0.78, paint.plastic("#f1eee4"), { sides: 12 }); };

const castor = (k: Kit, [x, y, z]: At) => { k.pole([x - 0.015, y + 0.03, z], [x + 0.015, y + 0.03, z], 0.032, paint.rubber(), { sides: 10 }); k.box([x, y + 0.034, z], [0.04, 0.04, 0.022], paint.metal()); };

/** Part of a pipe that lies along x: the angle goes from the top to the front, in turns. */
function arc(k: Kit, [x, y, z]: At, r: number, long: number, from: number, to: number, p: Paint, ends = true, parts = 9) {
  const at = (t: number): [number, number] => { const a = (from + (to - from) * t) * PI * 2; return [y + cos(a) * r, z + sin(a) * r]; };
  k.sheet((u, v) => { const [b, c] = at(u); return [x + (v - 0.5) * long, b, c]; }, p, { parts: [parts, 1], thickness: 0.008 });
  if (ends) for (const s of [-1, 1]) k.slab(Array.from({ length: parts + 1 }, (_, i): At => { const [b, c] = at(i / parts); return [x + s * (long / 2 - 0.006), b, c]; }), 0.01, p);
}

/** The lid of a box grill. `at` is the middle of its lower edge. */
function hood(k: Kit, at: At, [w, h, d]: At, p: Paint, { sides = p, handle = paint.steel() }: { sides?: Paint; handle?: Paint } = {}) {
  const ring: [number, number][] = [[d / 2, 0], [d / 2, h * 0.42], [d * 0.37, h * 0.78], [d * 0.12, h * 0.98], [-d * 0.2, h], [-d * 0.42, h * 0.8], [-d / 2, h * 0.45], [-d / 2, 0]];
  k.within(at, 0, () => {
    ring.slice(1).forEach(([z, y], i) => { const [a, b] = ring[i]!; k.slab([[-w / 2 + 0.01, b, a], [w / 2 - 0.01, b, a], [w / 2 - 0.01, y, z], [-w / 2 + 0.01, y, z]], 0.01, p); });
    for (const s of [-1, 1]) k.slab(ring.map(([z, y]): At => [s * (w / 2 - 0.012), y * 1.02, z * 1.02]), 0.024, sides);
    const wide = w * 0.36;
    grip(k, [-wide, h * 0.3, d / 2], [wide, h * 0.3, d / 2], [0, 0, 0.045], 0.011, handle);
    dial(k, [0, h * 0.22, d / 2 + 0.002]);
  });
}

function gasBottle(k: Kit, [x, y, z]: At, colour = "#3f6f9e") {
  k.lathe([x, y, z], [[0.12, 0], [0.13, 0.03], [0.15, 0.06], [0.15, 0.33], [0.12, 0.4], [0.05, 0.43], [0, 0.43]], paint.metal(colour), { sides: 14 });
  k.lathe([x, y, z], [[0.075, 0.4], [0.075, 0.5], [0.068, 0.5], [0.068, 0.42]], paint.metal(colour), { sides: 10, sharp: true });
}

/** Split logs in a stack with their ends to the front. */
function logs(k: Kit, [x, y, z]: At, [w, h, d]: At, r = 0.055) {
  const across = max(1, Math.floor(w / (r * 2)));
  const rows = max(1, Math.floor(h / (r * 1.75)));
  for (let j = 0; j < rows; j++) for (let i = 0; i < across - (j % 2); i++) { const a = x + (i - (across - 1 - (j % 2)) / 2) * r * 2; const b = y + r + j * r * 1.75; const f = z + d / 2 - k.random(0, 0.03); k.pole([a, b, z - d / 2], [a, b, f], r * k.random(0.85, 1), paint.bark("#8d7358"), { sides: 6, ends: paint.logEnd() }); }
}

/** An upright wall that faces the front, with an opening from its foot. */
function gate(k: Kit, [x, y, z]: At, [w, h, thick]: At, [open, high]: [number, number], arch: boolean, p: Paint) {
  const a = open / 2;
  const spring = arch ? max(0.02, high - a * 0.75) : high;
  const bow: At[] = arch ? Array.from({ length: 9 }, (_, i): At => { const t = (i / 8) * PI; return [x + cos(t) * a, y + spring + sin(t) * (high - spring), z]; }) : [[x + a, y + high, z], [x - a, y + high, z]];
  k.slab([[x - w / 2, y, z], [x - w / 2, y + h, z], [x + w / 2, y + h, z], [x + w / 2, y, z], [x + a, y, z], ...bow, [x - a, y, z]], thick, p);
}

function taper(k: Kit, y: number, [w0, d0]: [number, number], z0: number, high: number, [w1, d1]: [number, number], z1: number, p: Paint) {
  const low = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
  low.forEach(([a, b], i) => { const [c, e] = low[(i + 1) % 4]!; k.slab([[(a * w0) / 2, y, z0 + (b * d0) / 2], [(c * w0) / 2, y, z0 + (e * d0) / 2], [(c * w1) / 2, y + high, z1 + (e * d1) / 2], [(a * w1) / 2, y + high, z1 + (b * d1) / 2]], 0.012, p); });
}

function kettleBody(k: Kit, [x, y, z]: At, r: number, colour: string) {
  const enamel = paint.metal(colour);
  k.lathe([x, y - r * 0.74, z], [[0, 0], [r * 0.36, r * 0.05], [r * 0.7, r * 0.24], [r * 0.92, r * 0.5], [r, r * 0.74], [r * 0.95, r * 0.74], [r * 0.86, r * 0.5], [r * 0.6, r * 0.3], [0, r * 0.26]], enamel, { sides: 22 });
  k.within([x, y, z], 0, () => {
    k.lathe([0, 0, 0], [[r * 1.03, -0.012], [r * 1.03, 0.02], [r * 0.95, r * 0.25], [r * 0.74, r * 0.45], [r * 0.4, r * 0.58], [0, r * 0.62], [0, r * 0.6], [r * 0.7, r * 0.42], [r * 0.98, 0]], enamel, { sides: 22 });
    grip(k, [-0.06, r * 0.57, 0], [0.06, r * 0.57, 0], [0, 0.05, 0], 0.012, paint.wood(paint.WOOD.oak));
    k.disc([r * 0.45, r * 0.53, r * 0.2], 0.03, 0.012, paint.steel(), { sides: 10 });
  });
  for (const s of [-1, 1]) grip(k, [x + s * r * 0.93, y - 0.05, z - 0.06], [x + s * r * 0.93, y - 0.05, z + 0.06], [s * 0.045, 0, 0], 0.01, paint.wood(paint.WOOD.oak));
}

/** A closed ceramic egg with bands, a chimney cap and a wooden handle. Its foot is at `at`. */
function egg(k: Kit, at: At, r: number, h: number, colour: string) {
  const [shell, band] = [paint.stone(colour), paint.steel()];
  k.lathe(at, [[r * 0.55, 0], [r * 0.6, h * 0.03], [r * 0.86, h * 0.22], [r * 0.99, h * 0.42], [r, h * 0.5]], shell, { sides: 24 });
  k.lathe(at, [[r, h * 0.52], [r * 0.97, h * 0.62], [r * 0.82, h * 0.77], [r * 0.52, h * 0.88], [r * 0.24, h * 0.92]], shell, { sides: 24 });
  for (const y of [0.47, 0.53]) k.lathe([at[0], at[1] + h * y - 0.017, at[2]], [[r * 0.985, 0], [r * 1.02, 0], [r * 1.02, 0.03], [r * 0.985, 0.03]], band, { sides: 24, sharp: true });
  k.lathe([at[0], at[1] + h * 0.91, at[2]], [[r * 0.26, 0], [r * 0.26, h * 0.05], [r * 0.32, h * 0.055], [r * 0.3, h * 0.085], [0, h * 0.09]], paint.castIron(), { sides: 14 });
  const f = at[2] + r * 0.99;
  grip(k, [at[0] - r * 0.4, at[1] + h * 0.6, f - r * 0.1], [at[0] + r * 0.4, at[1] + h * 0.6, f - r * 0.1], [0, 0, 0.09], 0.014, paint.wood(paint.WOOD.oak));
  k.box([at[0], at[1] + h * 0.09, at[2] + r * 0.72], [r * 0.5, h * 0.09, 0.05], paint.steel(), { turn: [0.5, 0, 0] });
  dial(k, [at[0], at[1] + h * 0.72, at[2] + r * 0.86], 0.028);
  for (const s of [-1, 1]) k.box([at[0] + s * 0.045, at[1] + h * 0.42, at[2] - r * 1.02], [0.02, h * 0.18, 0.03], band);
}

function cauldron(k: Kit, [x, y, z]: At, r: number, lid: boolean) {
  const iron = paint.castIron("#4b4947");
  k.lathe([x, y, z], [[0, 0], [r * 0.6, r * 0.08], [r * 0.95, r * 0.45], [r, r * 0.8], [r * 0.84, r * 1.2], [r * 0.92, r * 1.3], [r * 0.84, r * 1.3], [r * 0.76, r * 1.18], [0, r * 1.1]], iron, { sides: 18 });
  k.lathe([x, y + r * 0.72, z], [[r * 0.99, 0], [r * 1.03, 0.008], [r * 0.99, 0.016]], iron, { sides: 18 });
  for (const s of [-1, 1]) k.tube([[x + s * r * 0.9, y + r * 1.18, z - 0.02], [x + s * r * 1.08, y + r * 1.12, z], [x + s * r * 0.95, y + r * 0.95, z]], 0.01, iron, { sides: 5 });
  if (!lid) { k.disc([x, y + r * 1.1, z], r * 0.8, 0.012, paint.metal("#a8622f"), { sides: 14 }); return; }
  k.lathe([x, y + r * 1.29, z], [[r * 0.95, 0], [r * 0.95, 0.015], [r * 0.6, r * 0.14], [0, r * 0.2]], iron, { sides: 18 });
  grip(k, [x - 0.04, y + r * 1.46, z], [x + 0.04, y + r * 1.46, z], [0, 0.04, 0], 0.009, paint.steel());
}

/** A worktop with its cabinet. The front is at `z`, doors are drawn on it. */
function cabinet(k: Kit, [x, y, z]: At, [w, h, d]: At, doors: number, front: Paint, body: Paint, handle = paint.steel()) {
  k.box([x, y, z - d / 2 - 0.01], [w, h, d - 0.02], body);
  const each = (w - 0.03) / doors;
  for (let i = 0; i < doors; i++) {
    const c = x + (i - (doors - 1) / 2) * each;
    k.box([c, y + 0.02, z - 0.012], [each - 0.012, h - 0.04, 0.02], front);
    const side = doors === 1 ? 1 : i % 2 ? -1 : 1;
    k.beam([c + side * (each / 2 - 0.05), y + h * 0.5, z + 0.016], [c + side * (each / 2 - 0.05), y + h * 0.82, z + 0.016], [0.014, 0.014], handle);
  }
}

export const BUILDS = {
  /** A round bowl with a domed lid. */
  kettle: define({ stand: "legs" as "legs" | "cart", colour: "#33383d" }, (k, { w, d, h }, s) => {
    const steel = paint.steel("#aeb4b8");
    const r = s.stand === "cart" ? min(d / 2 - 0.05, 0.3) : w / 2 - 0.05;
    const x = s.stand === "cart" ? -w / 2 + r + 0.1 : 0;
    const y = h - r * 0.62 - 0.045;
    kettleBody(k, [x, y, 0], r, s.colour);
    if (s.stand === "legs") {
      const out = d / 2 - 0.076;
      const low = 0.16;
      for (const [a, wheel] of [[-1, true], [1, true], [0, false]] as const) {
        const foot: At = a ? [a * r * 0.78, 0.085, -out + 0.03] : [0, 0, out + 0.07];
        k.pole(foot, [foot[0] * 0.72, y - r * 0.4, foot[2] * 0.62], 0.013, steel, { sides: 8 });
        if (wheel) k.wheel([a * (r * 0.78 + 0.02), 0.085, -out + 0.02], 0.085, 0.035, paint.rubber(), steel);
      }
      k.pole([-r * 0.8, 0.085, -out + 0.03], [r * 0.8, 0.085, -out + 0.03], 0.008, steel);
      k.lathe([0, y - r * 0.74 - 0.16, 0], [[0.08, 0], [0.13, 0.06], [0.125, 0.06], [0, 0.02]], steel, { sides: 14 });
      k.pole([0, y - r * 0.74 - 0.12, 0], [0, y - r * 0.7, 0], 0.03, steel);
      roundGrate(k, [0, y * low + 0.1, 0], r * 0.6, steel);
    } else {
      const wood = paint.wood(paint.WOOD.thermo);
      const top = y - 0.09;
      const side = x + r + 0.02;
      k.deck([(side + w / 2) / 2, top, 0], [w / 2 - side, d], { board: 0.09, thick: 0.028, along: "z" }, wood);
      for (const z of [-1, 1]) k.beam([-w / 2, top + 0.01, z * (d / 2 - 0.012)], [side, top + 0.01, z * (d / 2 - 0.012)], [0.024, 0.06], wood);
      k.beam([-w / 2 + 0.012, top + 0.01, -d / 2], [-w / 2 + 0.012, top + 0.01, d / 2], [0.024, 0.06], wood);
      for (const a of [-1, 1]) for (const z of [-1, 1]) k.beam([a * (w / 2 - 0.05) + (a < 0 ? 0.05 : 0), a < 0 ? 0.1 : 0, z * (d / 2 - 0.05)], [a * (w / 2 - 0.05), top, z * (d / 2 - 0.05)], [0.045, 0.045], steel);
      k.deck([0, 0.2, 0], [w - 0.1, d - 0.08], { board: 0.09, gap: 0.02, thick: 0.022 }, wood);
      for (const z of [-1, 1]) k.wheel([-w / 2 + 0.1, 0.1, z * (d / 2 - 0.03)], 0.1, 0.035, paint.rubber(), steel, { axle: "z" });
      grip(k, [w / 2 - 0.02, top - 0.04, -d * 0.3], [w / 2 - 0.02, top - 0.04, d * 0.3], [0.02, -0.03, 0], 0.01, steel);
      logs(k, [w * 0.2, 0.222, 0], [w * 0.4, 0.22, d * 0.6], 0.05);
    }
  }),

  /** A gas grill on a trolley, with a lid, knobs and side shelves. */
  "gas-trolley": define({ burners: 3, bottle: false as boolean, body: "#3a3f44", lid: "#3a3f44" }, (k, { w, d, h }, s) => {
    const [body, steel] = [paint.metal(s.body), paint.steel()];
    const shelf = s.bottle ? 0.05 : min(0.42, w * 0.25);
    const bw = w - 2 * shelf;
    const bd = d - 0.06;
    const z = -0.03;
    const y = h - 0.3;
    const box = 0.16;
    const low = 0.09;
    const under = y - box;
    if (!s.bottle) {
      k.box([0, low, z], [bw, 0.025, bd], body);
      cabinet(k, [0, low + 0.025, z + bd / 2], [bw, under - low - 0.025, bd], max(2, Math.round(bw / 0.42)), body, paint.metal("#2f3336"));
    } else {
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([a * (bw / 2 - 0.02), low, z + b * (bd / 2 - 0.02)], [a * (bw / 2 - 0.02), under, z + b * (bd / 2 - 0.02)], [0.036, 0.036], body);
      k.box([0, low + 0.05, z], [bw, 0.02, bd], body);
      gasBottle(k, [-bw * 0.16, low + 0.07, z]); k.rope([-bw * 0.16, low + 0.55, z], [bw * 0.3, under + 0.02, z - bd * 0.2], paint.rubber("#c86a2a"), { radius: 0.007, sag: 0.05, parts: 5 });
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) castor(k, [a * (bw / 2 - 0.05), 0, z + b * (bd / 2 - 0.05)]);
    k.box([0, under, z - 0.01], [bw, box, bd - 0.02], paint.metal("#34383b"));
    k.box([0, under + 0.02, z + bd / 2], [bw - 0.004, box - 0.045, 0.03], steel);
    for (let i = 0; i < s.burners; i++) knob(k, [((i + 0.5) / s.burners - 0.5) * bw * 0.92, under + 0.072, z + bd / 2 + 0.012], 0.024, paint.plastic("#33383b"));
    hood(k, [0, y, z], [bw, h - y - 0.005, bd - 0.02], paint.metal(s.lid), { sides: body });
    for (const a of [-1, 1]) {
      const c = a * (bw / 2 + shelf / 2);
      if (s.bottle) { k.box([a * (bw / 2 + 0.022), under - 0.3, z], [0.02, 0.4, bd * 0.86], steel); for (const b of [-1, 1]) k.box([a * (bw / 2 + 0.03), under + 0.07, z + b * bd * 0.3], [0.038, 0.03, 0.04], body); continue; }
      k.box([c, y - 0.05, z], [shelf, 0.03, bd - 0.04], steel); k.box([c, y - 0.08, z + bd / 2 - 0.03], [shelf - 0.004, 0.07, 0.022], body);
      k.beam([a * bw * 0.5, y - 0.2, z], [a * (bw / 2 + shelf * 0.75), y - 0.05, z], [0.03, 0.02], body);
      k.slats([c - shelf * 0.25, y - 0.06, z + bd / 2 - 0.015], [c - shelf * 0.25, y - 0.12, z + bd / 2 - 0.008], [shelf * 0.25, 0, 0], 3, [0.012, 0.012], steel);
    }
  }),

  /** A box for charcoal with a lid, on a light trolley with two wheels. */
  "charcoal-trolley": define({ colour: "#33383d" }, (k, { w, d, h }, s) => {
    const [body, pipe] = [paint.metal(s.colour), paint.metal("#5b6165")];
    const side = w * 0.3;
    const bw = w - side - 0.05;
    const x = -w / 2 + bw / 2 + 0.05;
    const bd = d - 0.06;
    const z = -0.03;
    const y = h - 0.4;
    k.slab([[x - bw / 2, y, z + bd / 2], [x - bw / 2 + 0.03, y - 0.2, z + bd * 0.34], [x + bw / 2 - 0.03, y - 0.2, z + bd * 0.34], [x + bw / 2, y, z + bd / 2]], 0.01, body);
    k.slab([[x - bw / 2, y, z - bd / 2], [x - bw / 2 + 0.03, y - 0.2, z - bd * 0.34], [x + bw / 2 - 0.03, y - 0.2, z - bd * 0.34], [x + bw / 2, y, z - bd / 2]], 0.01, body);
    for (const a of [-1, 1]) k.slab([[x + a * bw / 2, y, z + bd / 2], [x + a * (bw / 2 - 0.03), y - 0.2, z + bd * 0.34], [x + a * (bw / 2 - 0.03), y - 0.2, z - bd * 0.34], [x + a * bw / 2, y, z - bd / 2]], 0.01, body);
    k.box([x, y - 0.21, z], [bw - 0.05, 0.02, bd * 0.68], body);
    k.box([x, y - 0.15, z + bd * 0.43], [bw * 0.5, 0.07, 0.015], paint.steel(), { turn: [0.35, 0, 0] });
    hood(k, [x, y, z], [bw + 0.01, 0.25, bd], body, { handle: paint.wood(paint.WOOD.oak) });
    k.pole([x + bw * 0.32, y + 0.2, z - bd * 0.12], [x + bw * 0.32, h - 0.03, z - bd * 0.12], 0.035, body, { sides: 12 }); k.disc([x + bw * 0.32, h - 0.014, z - bd * 0.12], 0.052, 0.014, body, { sides: 12 }); k.pole([x + bw * 0.32, h - 0.03, z - bd * 0.12], [x + bw * 0.32, h - 0.01, z - bd * 0.12], 0.008, body);
    const foot = d / 2 - 0.05;
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.pole([x + a * (bw / 2 - 0.05), a < 0 ? 0.1 : 0, b * foot], [x + a * (bw / 2 - 0.05), y - 0.1, b * (foot - 0.03)], 0.014, pipe);
    for (const b of [-1, 1]) k.wheel([x - bw / 2 + 0.05, 0.1, b * (foot + 0.02)], 0.1, 0.035, paint.rubber(), pipe, { axle: "z" });
    grate(k, [x, 0.24, 0], [bw - 0.1, foot * 2 - 0.02], pipe);
    const c = w / 2 - side / 2;
    k.box([c, y - 0.04, z], [side - 0.02, 0.022, bd - 0.05], paint.steel());
    k.pole([c - side * 0.45, y - 0.2, z], [c + side * 0.2, y - 0.04, z], 0.01, pipe);
    grip(k, [w / 2 - 0.03, y - 0.03, z - bd * 0.35], [w / 2 - 0.03, y - 0.03, z + bd * 0.35], [0.02, -0.03, 0], 0.01, pipe);
  }),

  /** The cheapest one: a tray for charcoal on thin legs. */
  tray: define({ legs: "crossed" as "crossed" | "straight", screen: false as boolean, colour: "#33383d" }, (k, { w, d, h }, s) => {
    const [body, pipe] = [paint.metal(s.colour), paint.steel("#aeb4b8")];
    const y = s.screen ? h - 0.24 : h - 0.03;
    const [tw, td] = [w - 0.18, d - 0.014];
    k.box([0, y - 0.13, 0], [tw, 0.015, td], body);
    for (const a of [-1, 1]) { k.box([0, y - 0.125, a * (td / 2 - 0.006)], [tw, 0.125, 0.012], body); k.box([a * (tw / 2 - 0.006), y - 0.125, 0], [0.012, 0.125, td - 0.024], body); }
    for (const a of [-1, 1]) for (let i = 0; i < 5; i++) k.box([(i - 2) * tw * 0.17, y - 0.08, a * (td / 2 + 0.001)], [tw * 0.07, 0.014, 0.004], paint.rubber());
    k.sheet((u, v) => [(u - 0.5) * (tw - 0.03), y - 0.07 + 0.02 * sin(u * 23) * sin(v * 11), (0.5 - v) * (td - 0.03)], paint.embers(), { parts: [8, 4] });
    grate(k, [0, y + 0.004, 0], [tw - 0.02, td]);
    for (const a of [-1, 1]) grip(k, [a * tw / 2, y - 0.04, -0.07], [a * tw / 2, y - 0.04, 0.07], [a * 0.07, 0.01, 0], 0.012, paint.wood(paint.WOOD.oak));
    if (s.screen) { k.box([0, y + 0.01, -td / 2 + 0.005], [tw, 0.23, 0.01], body); for (const a of [-1, 1]) k.slab([[a * (tw / 2 - 0.005), y + 0.01, -td / 2 + 0.01], [a * (tw / 2 - 0.005), y + 0.24, -td / 2 + 0.01], [a * (tw / 2 - 0.005), y + 0.2, 0], [a * (tw / 2 - 0.005), y + 0.01, td * 0.3]], 0.01, body); }
    if (s.legs === "crossed") for (const b of [-1, 1]) {
      for (const a of [-1, 1]) { k.tube([[a * (w / 2 - 0.02), 0.012, b * (td / 2 - 0.02)], [-a * tw * 0.4, y - 0.13, b * (td / 2 - 0.02 - (a > 0 ? 0.022 : 0))]], 0.011, pipe); k.lathe([a * (w / 2 - 0.02), 0, b * (td / 2 - 0.02)], [[0.018, 0], [0.018, 0.04], [0, 0.045]], paint.rubber(), { sides: 7 }); }
    } else {
      for (const a of [-1, 1]) { for (const b of [-1, 1]) k.pole([a * (tw / 2 - 0.02), 0, b * (td / 2 - 0.02)], [a * (tw / 2 - 0.03), y - 0.12, b * (td / 2 - 0.03)], 0.012, pipe); k.pole([a * (tw / 2 - 0.02), 0.25, -td / 2 + 0.02], [a * (tw / 2 - 0.02), 0.25, td / 2 - 0.02], 0.009, pipe); }
      grate(k, [0, 0.255, 0], [tw - 0.04, td - 0.04], pipe);
    }
  }),

  /** An oil drum that lies in a frame and is sawn open. */
  drum: define({ second: false as boolean, shelf: true as boolean, colour: "#3d4246", base: "legs" as "legs" | "cross" }, (k, { w, d, h }, s) => {
    const [skin, frame] = [paint.metal(s.colour), paint.metal("#5a5f63")];
    const front = s.shelf ? 0.2 : 0.05;
    const back = 0.26;
    const r = min(0.29, (d - front - back) / 2);
    const z = -d / 2 + back + r;
    const long = w - (s.base === "cross" ? 0.02 : 0.12);
    const parts = s.second ? 2 : 1;
    const y = h - r * 1.86 - 0.1;
    arc(k, [0, y, z], r, long, 0.25, 0.75, skin);
    for (const e of [-0.32, 0, 0.32]) arc(k, [e * long, y, z], r + 0.008, 0.025, 0.25, 0.75, skin, false);
    k.sheet((u, v) => [(u - 0.5) * (long - 0.03), y - r * 0.4 + 0.02 * sin(u * 27) * sin(v * 9), z + (0.5 - v) * r * 1.75], paint.embers(), { parts: [8, 3] });
    grate(k, [0, y - 0.01, z], [long - 0.05, r * 1.9]);
    const each = long / parts;
    for (let i = 0; i < parts; i++) {
      const x = (i - (parts - 1) / 2) * each;
      k.within([x, y, z - r], [i === 0 ? -1.45 : 0, 0, 0], () => {
        arc(k, [0, 0.008, r], r + 0.004, each - 0.012, -0.25, 0.25, skin);
        grip(k, [-each * 0.22, r * 0.45, r * 1.88], [each * 0.22, r * 0.45, r * 1.88], [0, 0.02, 0.055], 0.013, paint.wood(paint.WOOD.oak));
        for (const e of [-0.3, 0.3]) arc(k, [e * each, 0.008, r], r + 0.012, 0.025, -0.25, 0.25, skin, false);
      });
    }
    for (const a of [-1, 1]) {
      const x = a * (long / 2 - 0.1);
      if (s.base === "legs") { for (const b of [-1, 1]) k.beam([x, 0, z + b * r * 1.02], [x, y - 0.02, z + b * (r + 0.012)], [0.035, 0.035], frame); k.beam([x, 0.2, z - r], [x, 0.2, z + r], [0.03, 0.03], frame); }
      else { const wood = paint.roughWood("#9b7650"); for (const b of [-1, 1]) k.beam([x + b * 0.03, 0, z + b * r * 1.15], [x + b * 0.03, y - r * 0.18, z - b * r * 1.12], [0.055, 0.09], wood); }
    }
    if (s.base === "legs") grate(k, [0, 0.215, z], [long - 0.22, r * 1.9], frame); else k.beam([-long / 2 + 0.1, 0.33, z], [long / 2 - 0.1, 0.33, z], [0.05, 0.09], paint.roughWood("#9b7650"));
    if (s.shelf) { k.deck([0, y - 0.09, d / 2 - 0.09], [long * 0.92, 0.18], { board: 0.085, gap: 0.01, thick: 0.024 }, paint.wood(paint.WOOD.larch)); for (const a of [-1, 1]) k.beam([a * long * 0.36, y - 0.24, z + r * 0.9], [a * long * 0.36, y - 0.095, d / 2 - 0.05], [0.025, 0.025], frame); }
    if (s.base === "legs") for (const a of [-1, 1]) grip(k, [a * long / 2, y - 0.07, z - 0.08], [a * long / 2, y - 0.07, z + 0.08], [a * 0.055, 0, 0], 0.012, frame);
  }),

  /** A smoker: a long pipe for the meat and a firebox lower at its side. */
  "offset-smoker": define({ colour: "#3a3d40" }, (k, { w, d, h }, s) => {
    const [skin, steel] = [paint.metal(s.colour), paint.steel("#aeb4b8")];
    const r = min(0.25, d * 0.3);
    const y = min(0.95, h - r - 0.3);
    const z = -d / 2 + r + 0.05;
    const fire = min(0.46, w * 0.27);
    const right = w / 2 - 0.03;
    const left = -w / 2 + 0.03;
    const long = right - fire - left;
    const x = left + long / 2;
    k.pole([left, y, z], [left + long, y, z], r, skin, { sides: 18 });
    for (const e of [0.1, 0.9]) arc(k, [left + long * e, y, z], r + 0.008, 0.03, 0, 1, skin, false, 14);
    arc(k, [x, y, z], r + 0.014, long * 0.68, -0.06, 0.3, skin, false, 6);
    k.within([x, y, z], [0.7, 0, 0], () => { grip(k, [-long * 0.2, 0, r + 0.01], [long * 0.2, 0, r + 0.01], [0, 0, 0.06], 0.013, paint.wood(paint.WOOD.oak)); });
    k.within([x, y, z], [-0.35, 0, 0], () => dial(k, [0, 0, r + 0.012], 0.04));
    const f = right - fire / 2;
    k.box([f, y - r - 0.16, z], [fire, 0.42, r * 2 - 0.02], skin);
    k.box([f, y - r + 0.262, z], [fire + 0.02, 0.018, r * 2], skin);
    k.box([f, y - r - 0.1, z + r - 0.006], [fire * 0.74, 0.27, 0.018], skin);
    grip(k, [f - fire * 0.26, y - r - 0.02, z + r + 0.01], [f - fire * 0.26, y - r + 0.1, z + r + 0.01], [0, 0, 0.04], 0.01, steel);
    k.box([f + 0.04, y - r - 0.06, z + r + 0.01], [fire * 0.3, 0.08, 0.01], paint.embers());
    const c = left + 0.1;
    k.pole([c, y + r * 0.8, z], [c, h - 0.05, z], 0.045, skin, { sides: 12 });
    k.pole([c, h - 0.05, z], [c, h - 0.02, z], 0.012, steel); k.disc([c, h - 0.02, z], 0.07, 0.02, skin, { sides: 12 });
    k.deck([x, y - r * 0.5 - 0.02, d / 2 - (d - 2 * r - 0.07) / 2], [long * 0.92, d - 2 * r - 0.07], { board: 0.075, gap: 0.008, thick: 0.024 }, paint.wood(paint.WOOD.larch));
    for (const e of [-1, 1]) k.beam([x + e * long * 0.36, y - r * 0.8, z + r * 0.5], [x + e * long * 0.36, y - r * 0.5 - 0.02, d / 2 - 0.05], [0.025, 0.025], skin);
    const wheels = 0.12;
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.beam([e < 0 ? left + 0.08 : right - 0.08, e > 0 ? wheels : 0, z + b * (r - 0.03)], [e < 0 ? left + 0.08 : right - 0.08, y - r * (e < 0 ? 0.6 : 1.4), z + b * (r - 0.05)], [0.035, 0.035], skin);
      for (const b of [-1, 1]) k.wheel([right - 0.08, wheels, z + b * (r + 0.02)], wheels, 0.045, paint.rubber(), steel, { axle: "z" });
      grate(k, [(left + right) / 2, 0.24, z], [right - left - 0.18, r * 1.75], skin);
  }),

  /** An upright round smoker or a tall round grill in rings. */
  bullet: define({ colour: "#33383d" }, (k, { w, h }, s) => {
    const skin = paint.metal(s.colour);
    const r = w / 2 - 0.06;
    const low = 0.16;
    const dome = r * 0.62 + 0.05;
    const tall = h - dome - low;
    k.lathe([0, low, 0], [[r * 0.55, 0], [r * 0.9, 0.05], [r, 0.12], [r, tall]], skin, { sides: 22 });
    for (const i of [1, 2]) { const y = low + (tall * i) / 3; k.lathe([0, y - 0.02, 0], [[r * 0.99, 0], [r * 1.03, 0.004], [r * 1.03, 0.036], [r * 0.99, 0.04]], paint.steel("#aeb4b8"), { sides: 22 }); for (const a of [-1, 1]) { k.box([a * r * 1.02, y - 0.05, 0], [0.025, 0.1, 0.05], paint.steel()); grip(k, [a * r, y + 0.09, -0.05], [a * r, y + 0.09, 0.05], [a * 0.045, 0, 0], 0.009, paint.wood(paint.WOOD.oak)); } }
    k.lathe([0, low + tall, 0], [[r * 1.04, -0.015], [r * 1.04, 0.02], [r * 0.93, r * 0.28], [r * 0.7, r * 0.47], [r * 0.35, r * 0.58], [0, r * 0.62]], skin, { sides: 22 });
    grip(k, [-0.07, h - 0.07, 0], [0.07, h - 0.07, 0], [0, 0.058, 0], 0.012, paint.wood(paint.WOOD.oak));
    k.within([0, low + tall + r * 0.18, r * 0.94], [-0.5, 0, 0], () => dial(k, [0, 0, 0], 0.035));
    const door = r * 0.6;
    k.sheet((u, v) => { const a = (u - 0.5) * 1.2; return [sin(a) * (r + 0.012), low + 0.13 + v * min(0.24, tall * 0.28), cos(a) * (r + 0.012)]; }, paint.steel("#aeb4b8"), { parts: [6, 1], thickness: 0.01 });
    knob(k, [door * 0.55, low + 0.13 + min(0.12, tall * 0.14), r * 0.95], 0.018, paint.plastic());
    k.around(4, r * 0.85, ([x, , z], turn) => { k.within([x, 0, z], turn, () => { k.beam([0, 0, 0.065], [0, low + 0.13, 0.03], [0.035, 0.012], skin); k.box([0, 0, 0.062], [0.05, 0.012, 0.06], skin); }); });
  }),

  /** Burns pellets: a round body, a hopper on the left and a chimney on the right. */
  "pellet-grill": define({ colour: "#3f4448", lid: "#7d3b2b" }, (k, { w, d, h }, s) => {
    const [body, lid, steel] = [paint.metal(s.colour), paint.metal(s.lid), paint.steel()];
    const hopper = 0.28;
    const long = w - hopper - 0.16;
    const x = -w / 2 + hopper + long / 2;
    const r = min(0.25, d * 0.36);
    const z = -d / 2 + r + 0.02;
    const y = h - r - 0.2;
    arc(k, [x, y, z], r, long, 0.22, 0.78, body); arc(k, [x, y, z], r, long, -0.22, 0.22, lid);
    k.within([x, y, z], [-0.05, 0, 0], () => grip(k, [-long * 0.3, 0.03, r], [long * 0.3, 0.03, r], [0, 0, 0.055], 0.013, steel));
    k.within([x, y, z], [-0.6, 0, 0], () => dial(k, [0, 0, r], 0.035));
    k.box([-w / 2 + hopper / 2, y - 0.2, z], [hopper, 0.42, r * 1.8], body); k.box([-w / 2 + hopper / 2, y + 0.22, z], [hopper + 0.01, 0.03, r * 1.84], lid);
    k.box([-w / 2 + hopper / 2, y - 0.06, z + r * 0.9], [hopper * 0.8, 0.13, 0.012], steel); k.box([-w / 2 + hopper / 2 - 0.03, y, z + r * 0.9 + 0.006], [0.09, 0.04, 0.01], paint.glass("#5fb0a0")); knob(k, [-w / 2 + hopper / 2 + 0.07, y + 0.01, z + r * 0.9 + 0.008], 0.022, paint.plastic());
    k.tube([[x + long / 2 - 0.01, y + 0.05, z], [x + long / 2 + 0.1, y + 0.05, z], [x + long / 2 + 0.1, h - 0.04, z]], 0.04, body, { sides: 10 }); k.disc([x + long / 2 + 0.1, h - 0.02, z], 0.062, 0.02, body, { sides: 12 });
    k.box([x, y - 0.12, z + r + (d - 2 * r - 0.02) / 2], [long * 0.9, 0.018, d - 2 * r - 0.02], steel);
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.beam([x + e * (long / 2 - 0.08), e < 0 ? 0.1 : 0.05, z + b * r * 0.9], [x + e * (long / 2 - 0.1), y - r * 0.75, z + b * r * 0.5], [0.035, 0.035], body);
    k.deck([x, 0.2, z], [long - 0.1, r * 1.75], { board: 0.09, gap: 0.012, thick: 0.02 }, paint.wood(paint.WOOD.oak));
    for (const b of [-1, 1]) { k.wheel([x - long / 2 + 0.08, 0.1, z + b * r * 0.95], 0.1, 0.04, paint.rubber(), steel, { axle: "z" }); castor(k, [x + long / 2 - 0.08, 0, z + b * r * 0.9]); }
    k.lathe([x + long * 0.25, y - r - 0.2, z + 0.02], [[0.06, 0], [0.075, 0.12], [0.07, 0.12], [0.055, 0.01], [0, 0.01]], paint.galvanised(), { sides: 12 }); k.pole([x + long * 0.25, y - r - 0.09, z + 0.02], [x + long * 0.25, y - r + 0.02, z + 0.02], 0.012, steel);
  }),

  /** A kamado: a thick ceramic egg. */
  "ceramic-egg": define({ stand: "trolley" as "trolley" | "table", colour: "#47624f" }, (k, { w, d, h }, s) => {
    const steel = paint.metal("#4a4f53");
    const wood = paint.wood(paint.WOOD.larch);
    const r = min(0.27, d / 2 - 0.05);
    const tall = r * 2.6;
    const y = h - tall;
    const x = s.stand === "table" ? -w / 2 + r + 0.12 : 0;
    egg(k, [x, y, s.stand === "table" ? 0 : -0.03], r, tall, s.colour);
    if (s.stand === "trolley") return k.within([0, 0, -0.03], 0, () => {
      const side = (w - 2 * r) / 2 - 0.02;
      for (const e of [-1, 1]) {
        k.deck([e * (r + 0.02 + side / 2), y + tall * 0.48, 0], [side, d * 0.72], { board: 0.075, gap: 0.008, thick: 0.024, along: "z" }, wood);
        for (const b of [-1, 1]) k.beam([e * r * 0.9, y + tall * 0.3, b * d * 0.2], [e * (r + side * 0.7), y + tall * 0.48, b * d * 0.24], [0.02, 0.02], steel);
        for (const b of [-1, 1]) { k.beam([e * r * 0.88, 0.07, b * r * 0.88], [e * r * 0.88, y + tall * 0.28, b * r * 0.88], [0.032, 0.032], steel); castor(k, [e * r * 0.88, 0, b * r * 0.88]); }
      }
      for (const t of [0.14, y - 0.02]) { for (const e of [-1, 1]) { k.beam([e * r * 0.88, t, -r * 0.88], [e * r * 0.88, t, r * 0.88], [0.025, 0.025], steel); k.beam([-r * 0.88, t, e * r * 0.88], [r * 0.88, t, e * r * 0.88], [0.025, 0.025], steel); } k.beam([-r * 0.88, t, 0], [r * 0.88, t, 0], [0.06, 0.012], steel); k.beam([0, t, -r * 0.88], [0, t, r * 0.88], [0.06, 0.012], steel); }
    });
    const top = y + tall * 0.4;
    const from = x + r + 0.04;
    k.deck([(from + w / 2) / 2, top, 0], [w / 2 - from, d], { board: 0.11, thick: 0.035, along: "z" }, wood);
    k.box([-w / 2 + 0.04, top, 0], [0.08, 0.035, d], wood, { grain: "z" });
    for (const b of [-1, 1]) k.box([(from - w / 2 + 0.08) / 2, top, b * (d / 2 - (d / 2 - r - 0.02) / 2)], [from + w / 2 - 0.08, 0.035, d / 2 - r - 0.02], wood);
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.box([e * (w / 2 - 0.06), 0, b * (d / 2 - 0.06)], [0.08, top, 0.08], wood);
    for (const b of [-1, 1]) k.beam([-w / 2 + 0.06, top - 0.06, b * (d / 2 - 0.05)], [w / 2 - 0.06, top - 0.06, b * (d / 2 - 0.05)], [0.03, 0.1], wood);
    k.deck([0, y - 0.035, 0], [w - 0.08, d - 0.08], { board: 0.12, gap: 0.01, thick: 0.03 }, wood);
    k.box([x, y - 0.006, 0], [r * 1.5, 0.018, r * 1.5], paint.stone());
    logs(k, [(from + w / 2) / 2, y, 0], [w / 2 - from - 0.1, 0.2, d * 0.6], 0.055);
  }),

  /** A fireplace of brick or stone in the garden, open to the front. */
  "masonry-hearth": define({ wall: "red" as Wall, above: "chimney" as "chimney" | "stepped" | "low" | "roof", counter: false as boolean, arch: true as boolean, store: true as boolean, top: "#bdbab3" }, (k, { w, d, h }, s) => {
    const [wall, slab] = [walls(s.wall), paint.concrete(s.top)];
    const [inside, bd] = [w - 0.06, d - 0.06];
    const cw = s.counter ? inside * 0.56 : inside;
    const cx = s.counter ? -(inside - cw) / 2 : 0;
    const t = 0.76;
    const thick = 0.11;
    const bay = (x: number, wide: number, y: number, high: number, arch: boolean, open = wide - 2 * thick) => {
      gate(k, [x, y, bd / 2 - thick / 2], [wide, high, thick], [open, high * 0.8], arch, wall);
      for (const e of [-1, 1]) k.box([x + e * (wide / 2 - thick / 2), y, -thick / 2], [thick, high, bd - thick], wall);
      k.box([x, y, -bd / 2 + thick / 2], [wide - thick * 2, high, thick], wall);
    };
    if (s.store) { bay(cx, cw, 0, t, s.arch); logs(k, [cx, 0, 0], [cw - thick * 2 - 0.02, t * 0.5, bd - 0.25]); } else { k.box([cx, 0, 0], [cw, t, bd], wall); k.box([cx, 0.08, bd / 2 - 0.004], [cw * 0.4, 0.28, 0.02], paint.castIron()); k.box([cx + cw * 0.12, 0.2, bd / 2 + 0.01], [0.05, 0.03, 0.02], paint.steel()); }
    if (s.counter) {
      const wide = inside - cw;
      const x = cx + (cw + wide) / 2;
      bay(x, wide, 0, t, false);
      k.box([x, t * 0.4, -0.05], [wide - thick * 2, 0.03, bd - 0.25], slab);
    }
    k.box([0, t, 0], [w, 0.055, d], slab);
    const f = t + 0.055;
    const mouth = s.above === "low" ? h - f : 0.52;
    const hearth = bd - 0.04;
    if (s.above === "low") {
      for (const e of [-1, 1]) k.box([cx + e * (cw / 2 - thick / 2), f, -0.02], [thick, mouth, hearth], wall);
      k.box([cx, f, -hearth / 2 - 0.02 + thick / 2], [cw - thick * 2, mouth, thick], wall);
    } else {
      gate(k, [cx, f, hearth / 2 - 0.02 - thick / 2], [cw, mouth, thick], [cw - 2 * thick, mouth * 0.82], s.arch, wall);
      for (const e of [-1, 1]) k.box([cx + e * (cw / 2 - thick / 2), f, -0.02 - thick / 2], [thick, mouth, hearth - thick], wall);
      k.box([cx, f, -hearth / 2 - 0.02 + thick / 2], [cw - thick * 2, mouth, thick], wall);
    }
    k.box([cx, f, 0], [cw - thick * 2 - 0.02, 0.06, hearth - 0.24], s.above === "low" ? paint.embers() : paint.concrete("#4a403a"));
    if (s.above !== "low") k.fire([cx, f + 0.04, -0.05], min(0.15, cw * 0.16), 0.22, { logs: s.above === "roof" ? 0 : 3, flames: 5 });
    grate(k, [cx, f + min(0.2, mouth * 0.55), 0.03], [cw - thick * 2 - 0.004, hearth - 0.2], paint.steel(), true);
    if (s.above === "low") return;
    const y = f + mouth;
    const flue = min(0.34, cw * 0.4);
    k.box([cx, y, -0.02], [cw + 0.05, 0.05, hearth + 0.05], slab);
    k.within([cx, 0, 0], 0, () => {
      if (s.above === "roof") {
        const rise = (h - y - 0.05) * 0.55;
        k.roof("gable", { at: [0, y + 0.05, 0], size: [cw + 0.06, d], rise, paint: paint.tiles(), thickness: 0.04, gable: wall, ridge: "z" });
        k.box([0, y + 0.3, -d * 0.2], [flue * 0.8, h - y - 0.35, flue * 0.8], wall); k.box([0, h - 0.05, -d * 0.2], [flue * 0.8 + 0.07, 0.05, flue * 0.8 + 0.07], slab);
        return;
      }
      const room = h - y - 0.05;
      const back = -hearth / 2 - 0.02 + flue / 2;
      let foot = y + 0.05;
      if (s.above === "chimney") { taper(k, foot, [cw - 0.02, hearth - 0.02], -0.02, room * 0.42, [flue, flue], back, wall); foot += room * 0.42; }
      else for (let i = 0; i < 4; i++) { const q = 1 - (i + 1) / 5; const [a, b] = [flue + (cw - 0.04 - flue) * q, flue + (hearth - 0.02 - flue) * q]; k.box([0, foot, -hearth / 2 - 0.02 + b / 2], [a, room * 0.1, b], wall); foot += room * 0.1; }
      k.box([0, foot, back], [flue, h - 0.13 - foot, flue], wall);
      k.box([0, h - 0.17, back], [flue + 0.05, 0.05, flue + 0.05], slab);
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.box([e * (flue / 2 - 0.03), h - 0.13, back + b * (flue / 2 - 0.03)], [0.05, 0.085, 0.05], wall);
      k.box([0, h - 0.05, back], [flue + 0.08, 0.05, flue + 0.08], slab);
    });
  }),

  /** Loose blocks in a U, with a grate on top: made in an hour without mortar. */
  "stacked-blocks": define({ block: "concrete" as "concrete" | "gabion", colour: "#bdbab3" }, (k, { w, d, h }, s) => {
    const steel = paint.steel();
    if (s.block === "gabion") {
      const t = 0.3;
      const stone = paint.stone("#b3aea3");
      const cage = (x: number, z: number, a: number, b: number, high: number) => {
        k.box([x, 0, z], [a - 0.03, high - 0.02, b - 0.03], paint.gravel("#d8d2c6"));
        for (const f of [0, 1, 2, 3]) k.within([x, 0, z], (f * PI) / 2, () => { const [m, n] = f % 2 ? [b, a] : [a, b]; const c = max(2, Math.round(m / 0.22)); for (let i = 0; i < c; i++) for (let j = 0; j < 4; j++) if (n > 0.2) k.rock([((i + 0.5) / c - 0.5) * (m - 0.06), (j * high) / 4, n / 2 - 0.05], [m / c, high / 4.2, 0.09], stone); });
        for (const e of [-1, 1]) for (const f of [-1, 1]) k.beam([x + (e * a) / 2 - e * 0.006, 0, z + (f * b) / 2 - f * 0.006], [x + (e * a) / 2 - e * 0.006, high, z + (f * b) / 2 - f * 0.006], [0.012, 0.012], steel);
        for (const f of [0, 1, 2, 3]) k.within([x, 0, z], (f * PI) / 2, () => { const [m, n] = f % 2 ? [b, a] : [a, b]; k.sheet((u, v) => [(u - 0.5) * m, v * high, n / 2 - 0.002], paint.wire(), { parts: [1, 1] }); });
      };
      for (const e of [-1, 1]) cage(e * (w / 2 - t / 2), 0, t, d, h);
      cage(0, -d / 2 + 0.1, w - 2 * t, 0.19, h - 0.05);
      k.box([0, h * 0.62, 0.08], [w - 2 * t, 0.04, d - 0.2], paint.concrete());
      k.box([0, h * 0.62 + 0.04, 0.06], [w - 2 * t - 0.08, 0.04, d - 0.32], paint.embers());
      grate(k, [0, h - 0.05, 0.05], [w - 2 * t - 0.01, d - 0.28], steel, true);
      return;
    }
    const block = paint.concrete(s.colour);
    const rows = max(3, Math.round(h / 0.19));
    const high = (h - 0.012) / rows;
    const [bw, long] = [0.19, 0.39];
    const row = (r: number, from: At, to: At, shift: number) => { const l = Math.hypot(to[0] - from[0], to[2] - from[2]); const n = max(1, Math.round(l / long)); const turn = Math.atan2(-(to[2] - from[2]), to[0] - from[0]); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.box([from[0] + (to[0] - from[0]) * t + shift * 0, r * high, from[2] + (to[2] - from[2]) * t], [l / n - 0.006, high - 0.005, bw - k.random(0, 0.008)], block, { turn: [0, turn, 0] }); } };
    for (let r = 0; r < rows; r++) {
      const odd = r % 2;
      row(r, [-w / 2, 0, -d / 2 + bw / 2], [w / 2, 0, -d / 2 + bw / 2], odd);
      for (const e of [-1, 1]) { if (odd) { row(r, [e * (w / 2 - bw / 2), 0, -d / 2 + bw], [e * (w / 2 - bw / 2), 0, d / 2], 0); } else { k.box([e * (w / 2 - bw / 2), r * high, d / 2 - 0.095], [bw - 0.004, high - 0.005, 0.185], block); row(r, [e * (w / 2 - bw / 2), 0, -d / 2 + bw], [e * (w / 2 - bw / 2), 0, d / 2 - 0.19], 0); } }
    }
    const f = high * (rows - 1);
    k.box([0, f - high * 0.9, bw / 2], [w - 2 * bw + 0.06, 0.05, d - bw], paint.concrete("#9f9b93"));
    k.box([0, f - high * 0.9 + 0.05, bw / 2 - 0.03], [w - 2 * bw - 0.02, 0.05, d - bw - 0.14], paint.embers());
    grate(k, [0, h - 0.006, bw / 2], [w - bw * 1.2, d - bw - 0.03], steel, false);
    logs(k, [0, 0, 0.05], [w - 2 * bw - 0.05, high * 1.2, d - 0.35]);
  }),

  /** A small house for smoking meat over a brick firebox. */
  smokehouse: define({ body: "boards" as "boards" | "barrel", roof: "gable" as "gable" | "mono", channel: false as boolean, wood: "#a9744a", brick: "red" as Wall }, (k, { w, d, h }, s) => {
    const [wood, wall, iron] = [paint.wood(s.wood), walls(s.brick), paint.castIron()];
    const x = s.channel ? w / 2 - 0.5 : 0;
    const bw = s.channel ? 0.8 : w - (s.body === "barrel" ? 0.05 : 0.2);
    const bd = d - (s.body === "barrel" ? 0.1 : 0.24);
    const base = s.channel ? 0.3 : 0.55;
    const door = (at: number, y: number, [a, b]: [number, number], z: number) => { k.box([at, y, z], [a, b, 0.02], iron); grip(k, [at + a * 0.32, y + b * 0.35, z + 0.01], [at + a * 0.32, y + b * 0.65, z + 0.01], [0, 0, 0.018], 0.008, paint.steel()); for (const q of [0.2, 0.75]) k.box([at - a * 0.42, y + b * q, z + 0.012], [a * 0.25, 0.025, 0.012], iron); };
    k.box([x, 0, 0], [bw, base, bd], wall);
    if (s.channel) {
      const f = -w / 2 + 0.31;
      k.box([f, 0, 0], [0.58, 0.46, bd * 0.8], wall); k.box([f, 0.46, 0], [0.62, 0.05, bd * 0.8 + 0.05], paint.concrete());
      door(f, 0.1, [0.3, 0.28], bd * 0.4 + 0.01);
      k.pole([f + 0.28, 0.2, 0], [x - bw / 2 + 0.02, 0.24, 0], 0.09, paint.galvanised(), { sides: 12 });
    } else door(x, 0.12, [bw * 0.46, 0.3], bd / 2 + 0.009);
    k.box([x, base, 0], [bw + 0.05, 0.045, bd + 0.05], paint.concrete());
    const y = base + 0.045;
    if (s.body === "barrel") {
      const r = min(bw, bd) / 2 - 0.01;
      const tall = h - y - 0.13;
      const at = (t: number) => r * (0.86 + 0.14 * sin(PI * t));
      k.lathe([x, y, 0], Array.from({ length: 7 }, (_, i): [number, number] => [at(i / 6), (tall * i) / 6]), wood, { sides: 20, upright: true });
      for (const t of [0.07, 0.3, 0.7, 0.93]) k.lathe([x, y + tall * t - 0.02, 0], [[at(t), 0], [at(t) + 0.008, 0.002], [at(t) + 0.008, 0.038], [at(t), 0.04]], paint.galvanised("#8b9093"), { sides: 20 });
      k.disc([x, h - 0.13, 0], r * 0.94, 0.035, wood, { sides: 18 }); k.beam([x - r * 0.75, h - 0.08, 0.1], [x + r * 0.75, h - 0.08, 0.1], [0.07, 0.03], wood); k.beam([x - r * 0.75, h - 0.08, -0.1], [x + r * 0.75, h - 0.08, -0.1], [0.07, 0.03], wood);
      grip(k, [x - 0.08, h - 0.07, 0], [x + 0.08, h - 0.07, 0], [0, 0.058, 0], 0.012, iron);
      dial(k, [x, y + tall * 0.6, r * 0.985], 0.04);
      return;
    }
    const rise = s.roof === "gable" ? min(0.38, bw * 0.45) : 0.2;
    const pipe = s.roof === "gable" ? 0.2 : 0.18;
    const eave = h - rise - 0.04 - pipe;
    const tall = eave - y;
    for (const b of [-1, 1]) k.wall([x - bw / 2, y, b * (bd / 2 - 0.012)], [x + bw / 2, y, b * (bd / 2 - 0.012)], tall, { board: 0.11, thick: 0.024 }, wood);
    for (const e of [-1, 1]) k.wall([x + e * (bw / 2 - 0.014), y, -bd / 2 + 0.026], [x + e * (bw / 2 - 0.014), y, bd / 2 - 0.026], tall, { board: 0.11, thick: 0.024 }, wood);
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.box([x + e * (bw / 2 - 0.01), y, b * (bd / 2 - 0.01)], [0.05, tall, 0.05], wood);
    const z = bd / 2 + 0.014;
    k.wall([x - bw * 0.31, y + 0.07, z], [x + bw * 0.31, y + 0.07, z], tall - 0.16, { board: 0.1, thick: 0.022 }, wood);
    for (const q of [0.2, 0.78]) { k.box([x, y + tall * q, z + 0.016], [bw * 0.58, 0.07, 0.018], wood); k.box([x - bw * 0.22, y + tall * q + 0.02, z + 0.028], [bw * 0.26, 0.026, 0.008], iron); }
    grip(k, [x + bw * 0.25, y + tall * 0.44, z + 0.01], [x + bw * 0.25, y + tall * 0.58, z + 0.01], [0, 0, 0.045], 0.01, iron);
    dial(k, [x, y + tall * 0.56, z + 0.01], 0.04);
    k.roof(s.roof, { at: [x, eave, 0], size: [bw + 0.2, d], rise, paint: paint.shingles(), thickness: 0.035, gable: wood, ridge: "z" });
    if (s.roof === "mono") for (const b of [-1, 1]) k.slab([[x + bw / 2, eave - 0.01, b * (bd / 2 - 0.02)], [x - bw / 2, eave - 0.01, b * (bd / 2 - 0.02)], [x - bw / 2, eave + rise * 0.88, b * (bd / 2 - 0.02)]], 0.024, wood);
    const c = s.roof === "mono" ? x - bw * 0.2 : x + bw * 0.2;
    k.pole([c, eave + rise * 0.3, -bd * 0.2], [c, h - 0.05, -bd * 0.2], 0.05, paint.galvanised(), { sides: 12 }); k.lathe([c, h - 0.06, -bd * 0.2], [[0.09, 0], [0.09, 0.01], [0, 0.06]], paint.galvanised(), { sides: 12 });
  }),

  /** A steel cupboard for smoking, with a chimney on its top. */
  "smoking-cupboard": define({ window: true as boolean, colour: "#5b6165" }, (k, { w, d, h }, s) => {
    const [body, steel] = [paint.metal(s.colour), paint.steel()];
    const [y, top, bd] = [0.22, h - 0.26, d - 0.075];
    const z = -0.03;
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.beam([e * (w / 2 - 0.03), 0, z + b * (bd / 2 - 0.03)], [e * (w / 2 - 0.03), y, z + b * (bd / 2 - 0.03)], [0.035, 0.035], body);
    k.box([0, y, z], [w - 0.01, top - y, bd - 0.02], body); k.box([0, top, z], [w, 0.03, bd], steel);
    k.box([0, y + 0.02, z + bd / 2], [w * 0.94, 0.24, 0.022], steel); k.box([0, y + 0.29, z + bd / 2], [w * 0.94, top - y - 0.31, 0.022], steel);
    if (s.window) { k.box([0, y + 0.42, z + bd / 2 + 0.008], [w * 0.5, (top - y) * 0.42, 0.012], paint.glass("#8fa5a5")); for (const e of [-1, 1]) { k.box([e * w * 0.26, y + 0.4, z + bd / 2 + 0.01], [0.025, (top - y) * 0.45, 0.018], body); k.box([0, y + (e < 0 ? 0.4 : 0.4 + (top - y) * 0.43), z + bd / 2 + 0.012], [w * 0.52, 0.025, 0.018], body); } }
    for (const [a, b] of [[y + 0.08, y + 0.2], [y + 0.5, y + 0.75]] as const) grip(k, [w * 0.38, a, z + bd / 2 + 0.01], [w * 0.38, b, z + bd / 2 + 0.01], [0, 0, 0.045], 0.011, paint.wood(paint.WOOD.oak));
    dial(k, [0, top - 0.13, z + bd / 2 + 0.01], 0.045);
    for (const q of [0.06, 0.2, 0.45, 0.9]) k.box([-w * 0.46, y + (top - y) * q, z + bd / 2 + 0.012], [0.05, 0.05, 0.02], body);
    k.pole([0, top + 0.03, z - bd * 0.15], [0, h - 0.06, z - bd * 0.15], 0.05, body, { sides: 14 }); k.lathe([0, h - 0.07, z - bd * 0.15], [[0.085, 0], [0.085, 0.012], [0, 0.07]], body, { sides: 14 });
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) k.box([e * (w / 2 - 0.004), y + 0.08 + i * 0.03, z], [0.008, 0.012, bd * 0.4], paint.rubber());
  }),

  /** An oven for pizza and bread, with a mouth at the front. */
  "pizza-oven": define({ shape: "dome" as "dome" | "vault" | "house", base: "brick" as "brick" | "stone" | "timber", skin: "#e6ddcb", chimney: true as boolean }, (k, { w, d, h }, s) => {
    const dark = paint.concrete("#3d3834");
    const steel = paint.metal("#4a4f53");
    const skin = s.shape === "house" ? walls("stone") : paint.concrete(s.skin);
    const t = 0.78;
    const wall = s.base === "stone" ? walls("stone") : walls("red");
    const [bw, bd] = [w - 0.06, d - 0.06];
    if (s.base === "brick" || s.base === "stone") {
      gate(k, [0, 0, bd / 2 - 0.06], [bw, t, 0.12], [bw * 0.62, t * 0.76], true, wall);
      for (const e of [-1, 1]) k.box([e * (bw / 2 - 0.07), 0, -0.06], [0.14, t, bd - 0.12], wall);
      k.box([0, 0, -bd / 2 + 0.06], [bw - 0.28, t, 0.12], wall);
      logs(k, [0, 0, 0], [bw * 0.6, 0.32, bd - 0.3]);
    } else {
      const beam = paint.roughWood("#a57f58");
      for (let i = 0; i < 4; i++) for (const e of [-1, 1]) { const y = i * 0.19 - 0.003; if (i % 2) k.beam([-bw / 2, y + 0.095, e * (bd / 2 - 0.09)], [bw / 2, y + 0.095, e * (bd / 2 - 0.09)], [0.17, 0.185], beam); else k.beam([e * (bw / 2 - 0.09), y + 0.095, -bd / 2], [e * (bw / 2 - 0.09), y + 0.095, bd / 2], [0.17, 0.185], beam); }
      logs(k, [0, 0, 0], [bw - 0.42, 0.3, bd - 0.1]);
    }
    k.box([0, t, 0], [w, 0.07, d], paint.concrete("#aaa69d"));
    const y = t + 0.07;
    const flue = 0.075;
    const high = (h - y) * (s.chimney ? 0.68 : 0.98);
    const r = min(bw, bd * 0.94) / 2;
    const mouth = r * 0.95;
    const front = s.shape === "dome" ? r * 0.86 : bd / 2 - 0.02;
    const back = s.shape === "dome" ? -bd / 2 + r : 0;
    if (s.shape === "dome") {
      k.lathe([0, y, back], [[r, 0], [r * 0.985, high * 0.28], [r * 0.88, high * 0.56], [r * 0.68, high * 0.79], [r * 0.38, high * 0.94], [0, high]], skin, { sides: 24 });
      const f = min(bd / 2 - 0.02, back + front + 0.16);
      gate(k, [0, y, f - 0.05], [mouth * 1.05, high * 0.68, 0.1], [mouth * 0.7, high * 0.46], true, wall);
      k.box([0, y + high * 0.68, back + r * 0.72], [mouth * 1.05, 0.03, (f - back - r * 0.72) * 2 - 0.02], paint.concrete("#aaa69d"));
      for (const e of [-1, 1]) k.box([e * mouth * 0.47, y, f - 0.16], [mouth * 0.1, high * 0.68, 0.16], wall);
      k.box([0, y + 0.001, f - 0.12], [mouth * 0.7, 0.012, 0.18], dark);
      k.within([0, y, f - 0.115], 0, () => k.box([0, 0, 0], [mouth * 0.72, high * 0.47, 0.012], dark));
      k.fire([0, y + 0.01, f - 0.06], 0.07, high * 0.36, { logs: 2, flames: 4 });
    } else {
      const spring = high * (s.shape === "vault" ? 0.42 : 0.6);
      const profile: [number, number][] = s.shape === "vault" ? Array.from({ length: 11 }, (_, i): [number, number] => [cos((i / 10) * PI) * (bw / 2 - 0.02), spring + sin((i / 10) * PI) * (high - spring)]) : [[bw / 2 - 0.02, spring], [0, high], [-bw / 2 + 0.02, spring]];
      const a = bw * 0.27;
      const mh = high * 0.55;
      const bow = Array.from({ length: 9 }, (_, i): At => { const q = (i / 8) * PI; return [-cos(q) * a, y + mh * 0.5 + sin(q) * mh * 0.5, bd / 2 - 0.08]; });
      k.slab([[bw / 2 - 0.02, y, bd / 2 - 0.08], ...profile.map(([p, q]): At => [p, y + q, bd / 2 - 0.08]), [-bw / 2 + 0.02, y, bd / 2 - 0.08], [-a, y, bd / 2 - 0.08], ...bow, [a, y, bd / 2 - 0.08]], 0.1, wall);
      const over = s.shape === "house" ? paint.tiles() : skin;
      const shell: [number, number][] = [[bw / 2 - 0.02, 0], ...profile, [-bw / 2 + 0.02, 0]];
      shell.slice(1).forEach(([p, q], i) => { const [m, n] = shell[i]!; const roof = s.shape === "house" && i > 0 && i < 3; const o = roof ? 0.05 : 0; const lift = roof ? 0.035 : 0; const tip = (c: number, e: number): At => [c + Math.sign(c) * o, y + e + lift - (c ? o * 0.7 : 0), 0]; const [f, g] = [tip(m, n), tip(p, q)]; const end = roof ? bd / 2 - 0.005 : bd / 2 - 0.12; k.slab([[f[0], f[1], end], [g[0], g[1], end], [g[0], g[1], -bd / 2 + 0.01], [f[0], f[1], -bd / 2 + 0.01]], 0.04, roof ? over : skin); });
      k.slab([[bw / 2 - 0.05, y, -bd / 2 + 0.05], ...profile.map(([p, q]): At => [p * 0.95, y + q * 0.97, -bd / 2 + 0.05]), [-bw / 2 + 0.05, y, -bd / 2 + 0.05]], 0.05, wall);
      k.box([0, y, bd / 2 - 0.16], [a * 2.05, mh * 1.02, 0.012], dark);
      k.fire([0, y + 0.01, bd / 2 - 0.09], 0.07, mh * 0.75, { logs: s.shape === "house" ? 0 : 2, flames: 4 });
    }
    if (s.chimney) {
      const c = s.shape === "dome" ? back + r * 0.72 : bd / 2 - 0.22;
      if (s.shape === "house") { k.box([0, y + high * 0.7, c], [0.2, h - 0.05 - y - high * 0.7, 0.2], wall); k.box([0, h - 0.05, c], [0.25, 0.05, 0.25], paint.concrete()); }
      else { k.pole([0, y + high * 0.6, c], [0, h - 0.07, c], flue, steel, { sides: 14 }); k.lathe([0, h - 0.08, c], [[flue * 1.5, 0], [flue * 1.5, 0.012], [0, 0.08]], steel, { sides: 14 }); }
    }
  }),

  /** A light steel oven with a round back, on a trolley. */
  "steel-oven": define({ colour: "#a8432f" }, (k, { w, d, h }, s) => {
    const [skin, steel, frame] = [paint.metal(s.colour), paint.steel(), paint.metal("#4a4f53")];
    const t = 0.92;
    const ow = w - 0.5;
    const x = 0;
    const od = d - 0.08;
    const y = t + 0.02;
    const high = (h - y) * 0.6;
    k.box([x, y, 0], [ow, 0.05, od], steel);
    const r = ow / 2;
    const ring = Array.from({ length: 11 }, (_, i): [number, number] => { const q = (i / 10) * PI; return [cos(q) * r, 0.05 + sin(q) * (high - 0.05)]; });
    ring.slice(1).forEach(([p, q], i) => { const [m, n] = ring[i]!; k.slab([[x + m, y + n, od / 2 - 0.05], [x + p, y + q, od / 2 - 0.05], [x + p, y + q, -od / 2], [x + m, y + n, -od / 2]], 0.012, skin); });
    k.slab(ring.map(([p, q]): At => [x + p * 0.98, y + q * 0.98, -od / 2 + 0.01]), 0.012, skin);
    k.slab([...ring.map(([p, q]): At => [x + p * 1.03, y + q * 1.03, od / 2 - 0.04]), ...ring.toReversed().map(([p, q]): At => [x + p * 0.72, y + 0.05 + (q - 0.05) * 0.7, od / 2 - 0.04])], 0.025, steel);
    k.slab(ring.map(([p, q]): At => [x + p * 0.75, y + 0.05 + (q - 0.05) * 0.74, od / 2 - 0.08]), 0.01, paint.rubber());
    k.fire([x, y + 0.055, od / 2 - 0.06], 0.07, high * 0.5, { logs: 2, flames: 4 });
    dial(k, [x + r * 0.8, y + high * 0.62, od / 2 - 0.03], 0.03);
    k.pole([x, y + high * 0.9, od * 0.1], [x, h - 0.05, od * 0.1], 0.055, steel, { sides: 14 }); k.lathe([x, h - 0.06, od * 0.1], [[0.09, 0], [0.09, 0.012], [0, 0.06]], steel, { sides: 14 });
    const side = 0.23;
    for (const e of [-1, 1]) { k.deck([e * (w / 2 - side / 2), t - 0.03, 0], [side, d - 0.06], { board: 0.075, gap: 0.006, thick: 0.026, along: "z" }, paint.wood(paint.WOOD.teak)); for (const b of [-1, 1]) { k.beam([e * (ow / 2 - 0.03), 0.1, b * (d / 2 - 0.06)], [e * (ow / 2 - 0.03), t, b * (d / 2 - 0.06)], [0.04, 0.04], frame); k.beam([e * (ow / 2 - 0.02), t - 0.18, b * d * 0.3], [e * (w / 2 - 0.06), t - 0.03, b * d * 0.3], [0.02, 0.02], frame); } for (const b of [-1, 1]) k.wheel([e * (ow / 2 - 0.03), 0.1, b * (d / 2 - 0.022)], 0.1, 0.035, paint.rubber(), steel, { axle: "z" }); }
    k.box([0, t - 0.02, 0], [ow, 0.04, d - 0.08], frame); k.box([0, 0.2, 0], [ow - 0.02, 0.02, d - 0.1], frame);
    logs(k, [0, 0.22, 0], [ow - 0.12, 0.26, d - 0.2], 0.05);
  }),

  /** A kitchen in the garden: a long worktop with a grill let into it. */
  "outdoor-kitchen": define({ front: "stone" as "stone" | "wood" | "concrete" | "brick", gear: "gas" as "gas" | "egg" | "charcoal", sink: true as boolean, corner: false as boolean, roof: false as boolean, top: "#8f8b84" }, (k, { w, d, h }, s) => {
    const deep = s.corner ? 0.68 : min(0.75, d - (s.roof ? 0.3 : 0.02));
    const z = s.corner ? -d / 2 + deep / 2 : s.roof ? -0.02 : 0;
    const top = paint.stone(s.top);
    const face = { stone: walls("stone"), wood: paint.wood(paint.WOOD.larch), concrete: paint.concrete("#c7c4bd"), brick: walls("red") }[s.front];
    const t = 0.88;
    const f = z + deep / 2 - 0.035;
    const wide = w - (s.roof ? 0.3 : 0.06);
    const body = (x: number, long: number) => {
      if (s.front === "wood") { k.box([x, 0, z - 0.02], [long - 0.08, 0.06, deep - 0.2], paint.metal("#3f4346")); k.box([x, 0.06, z], [long - 0.04, t - 0.06, deep - 0.12], paint.wood(paint.WOOD.dark)); for (const c of [f - 0.012, z - deep / 2 + 0.04]) k.wall([x - long / 2, 0.06, c], [x + long / 2, 0.06, c], t - 0.07, { board: 0.1, gap: 0.01, thick: 0.022, lie: true }, face); for (const e of [-1, 1]) k.wall([x + e * (long / 2 - 0.012), 0.06, z - deep / 2 + 0.054], [x + e * (long / 2 - 0.012), 0.06, f - 0.026], t - 0.07, { board: 0.1, gap: 0.01, thick: 0.022, lie: true }, face); }
      else k.box([x, 0, z], [long, t, deep - 0.07], face);
    };
    body(0, wide);
    const gap = min(0.8, wide * 0.36);
    const gx = s.corner ? wide * 0.02 : -wide * 0.18;
    const doors = paint.metal("#4a4f53");
    if (s.front !== "wood" || s.gear !== "egg") for (const [x, a] of [[gx, gap * 0.92], ...(wide > 1.9 ? [[wide * 0.3, 0.5] as const] : [])] as const) for (const e of [-1, 1]) { k.box([x + (e * a) / 4, 0.14, f + 0.004], [a / 2 - 0.012, 0.5, 0.022], doors); k.beam([x + e * 0.035, 0.42, f + 0.026], [x + e * 0.035, 0.58, f + 0.026], [0.014, 0.014], paint.steel()); }
    if (s.gear === "egg") {
      const r = 0.25;
      k.box([gx, t, z], [r * 2.5, 0.045, deep], paint.concrete("#a9a59d"));
      for (const [a, b] of [[-w / 2 + (s.roof ? 0.12 : 0), gx - r * 1.25], [gx + r * 1.25, w / 2 - (s.roof ? 0.12 : 0)]] as const) k.box([(a + b) / 2, t, z], [b - a - 0.004, 0.05, deep], top);
      egg(k, [gx, t + 0.02, z], r, 0.62, "#3f5f6b");
    } else {
      k.box([0, t, z], [w - (s.roof ? 0.24 : 0), 0.05, deep], top);
      k.box([gx, t - 0.11, f + 0.012], [gap, 0.12, 0.03], paint.steel());
      if (s.gear === "gas") { for (let i = 0; i < 4; i++) knob(k, [gx + (i - 1.5) * gap * 0.21, t - 0.05, f + 0.026], 0.022, paint.plastic("#33383b")); k.box([gx, t + 0.05, z], [gap, 0.05, deep - 0.14], paint.steel()); hood(k, [gx, t + 0.1, z], [gap, 0.27, deep - 0.18], paint.steel(), { sides: paint.metal("#454b50") }); }
      else { const deepness = deep - 0.24; for (const b of [-1, 1]) k.box([gx, t + 0.05, z + (b * deepness) / 2], [gap, 0.06, 0.03], paint.steel()); for (const e of [-1, 1]) k.box([gx + e * (gap / 2 - 0.015), t + 0.05, z], [0.03, 0.06, deepness - 0.03], paint.steel()); k.box([gx, t + 0.05, z], [gap - 0.06, 0.02, deepness - 0.03], paint.embers()); grate(k, [gx, t + 0.105, z], [gap - 0.04, deepness], paint.steel("#aeb4b8"), true); k.box([gx, t + 0.05, z - deep / 2 + 0.035], [gap + 0.1, 0.36, 0.03], paint.steel()); }
    }
    if (s.sink) {
      const x = wide * 0.31;
      for (const b of [-1, 1]) k.box([x, t + 0.05, z + b * 0.17], [0.44, 0.012, 0.03], paint.steel());
      for (const e of [-1, 1]) k.box([x + e * 0.205, t + 0.05, z], [0.03, 0.012, 0.31], paint.steel());
      k.box([x, t + 0.05, z], [0.38, 0.004, 0.31], paint.steel("#8d9397"));
      k.tube([[x, t + 0.05, z - 0.22], [x, t + 0.3, z - 0.22], [x, t + 0.36, z - 0.16], [x, t + 0.33, z - 0.07], [x, t + 0.28, z - 0.06]], 0.013, paint.steel(), { sides: 8, curve: 2 });
      k.beam([x + 0.015, t + 0.09, z - 0.22], [x + 0.07, t + 0.12, z - 0.22], [0.012, 0.012], paint.steel());
    } else { const x = wide * 0.32; k.box([x, t + 0.05, z], [0.34, 0.025, 0.24], paint.wood(paint.WOOD.oak)); k.lathe([x + 0.02, t + 0.075, z], [[0.07, 0], [0.12, 0.06], [0.112, 0.06], [0.06, 0.012], [0, 0.012]], paint.wood(paint.WOOD.walnut), { sides: 14 }); }
    if (s.corner) {
      const long = d - deep;
      const x = -w / 2 + 0.34;
      k.box([x, 0, z + deep / 2 + long / 2 - 0.035], [0.61, t, long - 0.01], face); k.box([x, t, z + deep / 2 + long / 2], [0.68, 0.05, long], top);
      for (const e of [-1, 1]) { const c = z + deep / 2 + long * 0.45 + e * 0.2; k.box([x + 0.306, 0.14, c], [0.022, 0.5, 0.385], doors); k.beam([x + 0.326, 0.42, c - e * 0.14], [x + 0.326, 0.58, c - e * 0.14], [0.014, 0.014], paint.steel()); }
    }
    if (s.roof) {
      const wood = paint.wood(paint.WOOD.thermo);
      const back = 0.2;
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.box([e * (w / 2 - 0.1), 0, b * (d / 2 - 0.1)], [0.09, h - (b < 0 ? 0.14 : 0.14 + back), 0.09], wood);
      for (const b of [-1, 1]) k.beam([-w / 2 + 0.05, h - (b < 0 ? 0.12 : 0.12 + back) - 0.06, b * (d / 2 - 0.1)], [w / 2 - 0.05, h - (b < 0 ? 0.12 : 0.12 + back) - 0.06, b * (d / 2 - 0.1)], [0.07, 0.12], wood);
      for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * (w - 0.24); k.beam([x, h - 0.07, -d / 2 + 0.02], [x, h - 0.07 - back * 1.05, d / 2 - 0.02], [0.05, 0.09], wood); }
      k.within([0, h - back - 0.075, 0], 0, () => k.roof("mono", { at: [0, 0, 0], size: [w, d], rise: back, paint: paint.metal("#5b6165"), thickness: 0.03 }));
    }
  }),

  /** A wide steel plate round an open fire: food is fried on the ring. */
  "fire-plate": define({ base: "block" as "block" | "cone" | "store", square: false as boolean, rust: true as boolean }, (k, { w, h }, s) => {
    const body = s.rust ? paint.rustedSteel() : paint.metal("#43484c");
    const plate = paint.castIron("#55514d");
    const r = w / 2;
    const y = h - min(0.3, h * 0.28);
    const hole = r * 0.5;
    const side = hole * 0.72;
    if (s.square) for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => k.slab([[-r, y, r], [r, y, r], [side, y, side], [-side, y, side]], 0.02, plate));
    else k.lathe([0, y - 0.02, 0], [[hole, 0], [r, 0], [r, 0.02], [hole, 0.012]], plate, { sides: 32, sharp: true });
    k.lathe([0, y - 0.2, 0], [[0, 0], [hole * 0.6, 0.02], [hole * 1.02, 0.185], [hole, 0.185], [hole * 0.55, 0.05], [0, 0.035]], plate, { sides: 20 });
    k.disc([0, y - 0.13, 0], hole * 0.72, 0.03, paint.embers(), { sides: 14 });
    k.fire([0, y - 0.1, 0], hole * 0.9, h - y + 0.1, { logs: 5, flames: 7 });
    const b = r * 0.62;
    if (s.base === "block") { k.box([0, 0.03, 0], [b * 1.7, y - 0.06, b * 1.7], body); k.box([0, 0, 0], [b * 1.5, 0.03, b * 1.5], paint.metal("#43484c")); for (const e of [-1, 1]) for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => k.box([e * b * 0.8, 0.03, b * 0.85], [0.012, y - 0.06, 0.012], body)); }
    else if (s.base === "cone") k.lathe([0, 0, 0], [[r * 0.36, 0], [r * 0.36, 0.02], [r * 0.3, 0.05], [r * 0.88, y - 0.022]], body, { sides: 28 });
    else {
      const t = 0.014;
      for (const e of [-1, 1]) k.box([e * b * 0.95, 0, 0], [t, y - 0.03, b * 1.7], body);
      for (const q of [0.03, y - 0.05]) k.box([0, q, 0], [b * 1.9 - t, t, b * 1.7], body);
      k.box([0, 0.03, -b * 0.4], [b * 1.9 - t, y - 0.07, t], body);
      logs(k, [0, 0.046, b * 0.22], [b * 1.85, y * 0.68, b * 1.1], 0.06);
      logs(k, [0, 0.046, -b * 0.63], [b * 1.85, 0.12, b * 0.4], 0.06);
    }
  }),

  /** A flat hot plate for gas, without a lid. */
  plancha: define({ colour: "#c9c2b2" }, (k, { w, d, h }, s) => {
    const [body, steel, frame] = [paint.metal(s.colour), paint.steel(), paint.metal("#4a4f53")];
    const pw = w * 0.62;
    const x = -w / 2 + pw / 2;
    const y = h - 0.1;
    const pd = d - 0.05;
    k.box([x, y - 0.15, -0.015], [pw, 0.13, pd], body);
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.pole([x + e * (pw / 2 - 0.07), y - 0.18, b * (pd / 2 - 0.07)], [x + e * (pw / 2 - 0.07), y - 0.15, b * (pd / 2 - 0.07)], 0.02, paint.rubber());
    k.box([x, y - 0.02, 0], [pw - 0.04, 0.024, pd - 0.06], paint.castIron("#55514d"));
    k.box([x, y, -pd / 2 + 0.02], [pw - 0.03, 0.1, 0.014], steel); for (const e of [-1, 1]) k.box([x + e * (pw / 2 - 0.02), y, -pd * 0.1], [0.014, 0.075, pd * 0.72], steel);
    for (let i = 0; i < 3; i++) knob(k, [x + (i - 1) * pw * 0.26, y - 0.085, pd / 2 - 0.018], 0.026, paint.plastic("#33383b"));
    for (const [a, b, c] of [[-0.25, 0.02, "#a8432f"], [-0.1, -0.05, "#c7782f"], [0.08, 0.03, "#6d8f3c"], [0.24, -0.03, "#a8432f"]] as const) k.box([x + a * pw, y + 0.004, b], [0.09, 0.022, 0.06], paint.metal(c), { turn: [0, a * 4, 0] });
    const wood = paint.wood(paint.WOOD.teak);
    const t = y - 0.18;
    k.deck([0, t - 0.03, 0], [w, d], { board: 0.09, thick: 0.03 }, wood); k.deck([0, 0.2, 0], [w - 0.06, d - 0.06], { board: 0.09, gap: 0.012, thick: 0.022 }, wood);
    for (const e of [-1, 1]) for (const b of [-1, 1]) { k.beam([e * (w / 2 - 0.09), 0.09, b * (d / 2 - 0.05)], [e * (w / 2 - 0.09), t - 0.03, b * (d / 2 - 0.05)], [0.045, 0.045], frame); k.wheel([e * (w / 2 - 0.09), 0.09, b * (d / 2 - 0.02)], 0.09, 0.03, paint.rubber(), steel, { axle: "z" }); }
    gasBottle(k, [x, 0.222, 0], "#b5542f"); k.lathe([w * 0.33, t, 0], [[0.08, 0], [0.13, 0.07], [0.122, 0.07], [0.07, 0.012], [0, 0.012]], paint.wood(paint.WOOD.walnut), { sides: 14 });
    grip(k, [w / 2 - 0.02, t - 0.1, -d * 0.3], [w / 2 - 0.02, t - 0.1, d * 0.3], [0.02, 0.02, 0], 0.011, steel);
  }),

  /** Three poles over a fire, with a grate or a pot on a chain. */
  tripod: define({ camp: false as boolean }, (k, { w, h }, s) => {
    const r = w / 2 / sin(PI / 3) - 0.012;
    const z = -r / 4;
    const pole = s.camp ? paint.bark("#9a7c5c") : paint.metal("#454a4e");
    const thick = s.camp ? 0.026 : 0.014;
    const top = h - 0.02;
    const cross = s.camp ? 0.9 : 0.975;
    k.around(3, r, ([x, , c]) => { const over = s.camp ? -0.1 : 0.015; k.pole([x, 0, z + c], [x * over, s.camp ? top : top * cross, z + c * over], [thick, thick * 0.9], pole, { sides: 8, ...(s.camp && { ends: paint.logEnd() }) }); });
    if (s.camp) k.lathe([0, top * 0.87, z], [[0.05, 0], [0.056, 0.01], [0.05, 0.02], [0.056, 0.03], [0.05, 0.04], [0.056, 0.05], [0.05, 0.06]], paint.bark("#e8d2a0"), { sides: 10 }); else k.lathe([0, top * cross - 0.02, z], [[0, 0], [0.04, 0], [0.04, 0.03], [0, 0.05 + h * 0.012]], pole, { sides: 12 });
    const pit = r * 0.42;
    if (!s.camp) { k.around(11, pit, ([x, , c]) => k.rock([x, 0, z + c], [pit * 0.6, k.random(0.13, 0.19), pit * 0.5], paint.stone())); k.disc([0, 0, z], pit * 0.85, 0.025, paint.stone("#7d7770"), { sides: 16 }); }
    else { k.disc([0, 0, z], pit * 1.3, 0.015, paint.metal("#5e5953"), { sides: 18 }); for (const e of [-1, 1]) k.pole([-pit * 1.4, 0.06, z + e * pit * 0.9], [pit * 1.4, 0.06, z + e * pit * 1.0], 0.06, paint.bark(), { sides: 8, ends: paint.logEnd() }); }
    k.fire([0, 0.02, z], pit * 0.72, h * 0.17, { logs: 5, flames: 7 });
    const y = !s.camp ? h * 0.42 : h * 0.36;
    const g = r * 0.52;
    if (!s.camp) { roundGrate(k, [0, y, z], g); k.around(3, g, ([x, , c]) => k.chain([x, y, z + c], [0, h * 0.72, z], paint.chains()), PI); k.chain([0, h * 0.72, z], [0, top * 0.93, z], paint.chains()); for (const [x, c] of [[-0.09, 0.03], [0.05, 0.09], [0.08, -0.07]] as const) k.pole([x - 0.05, y + 0.024, z + c], [x + 0.05, y + 0.024, z + c + 0.02], 0.019, paint.metal("#9c4a2c"), { sides: 7 }); }
    else { const p = min(0.17, r * 0.3); cauldron(k, [0, y, z], p, false); k.tube([[-p * 1.05, y + p * 1.15, z], [-p * 0.75, y + p * 2, z], [0, y + p * 2.35, z], [p * 0.75, y + p * 2, z], [p * 1.05, y + p * 1.15, z]], 0.008, paint.steel(), { sides: 5, curve: 2 }); k.chain([0, y + p * 2.33, z], [0, top * 0.93, z], paint.chains()); }
  }),

  /** A grate on an arm that turns away from the fire, on one post. */
  "swing-arm": define({}, (k, { w, d, h }) => {
    const iron = paint.metal("#45494d");
    const r = min(w - 0.08, d) / 2;
    const x = w / 2 - r;
    const post = -w / 2 + 0.025;
    k.pole([post, 0, 0], [post, h - 0.03, 0], 0.02, iron, { sides: 10 }); k.lathe([post, h - 0.035, 0], [[0.02, 0], [0.03, 0.015], [0, 0.035]], iron, { sides: 10 });
    k.lathe([x, 0.12, 0], [[0, 0], [r * 0.55, 0.04], [r * 0.96, 0.2], [r, 0.2], [r, 0.215], [r * 0.93, 0.215], [r * 0.5, 0.065], [0, 0.04]], iron, { sides: 26 }); k.around(3, r * 0.55, ([a, , c]) => k.pole([x + a * 1.25, 0, c * 1.25], [x + a, 0.2, c], 0.016, iron)); k.beam([post, 0.3, 0], [x - r * 0.95, 0.3, 0], [0.03, 0.02], iron);
    k.disc([x, 0.19, 0], r * 0.6, 0.02, paint.embers(), { sides: 14 });
    k.fire([x, 0.2, 0], r * 0.5, 0.26, { logs: 5, flames: 7 });
    const y = h * 0.62;
    roundGrate(k, [x, y, 0], r * 0.72); k.lathe([x, y - 0.002, 0], [[r * 0.72, 0], [r * 0.745, 0], [r * 0.745, 0.035], [r * 0.72, 0.035]], iron, { sides: 24 });
    k.beam([post, y - 0.012, 0], [x - r * 0.7, y - 0.012, 0], [0.028, 0.028], iron); k.beam([post, y - 0.2, 0], [x - r * 0.75, y - 0.02, 0], [0.018, 0.018], iron); k.lathe([post, y - 0.23, 0], [[0.03, 0], [0.03, 0.26], [0, 0.26]], iron, { sides: 10 }); k.tube([[x + r * 0.74, y, 0.05], [x + r * 0.95, y + 0.02, 0.03], [x + r * 0.95, y + 0.02, -0.03], [x + r * 0.74, y, -0.05]], 0.009, iron, { sides: 5 });
    const t = h * 0.93; k.tube([[post, t, 0], [post + r * 0.4, t, -r * 0.35], [post + r * 0.75, t - 0.01, -r * 0.6]], 0.012, iron); const p: At = [post + r * 0.75, t - 0.3, -r * 0.6]; k.chain([p[0], t, p[2]], [p[0], p[1] + 0.1, p[2]], paint.chains()); cauldron(k, [p[0], p[1] - 0.12, p[2]], 0.11, true);
  }),

  /** A cast-iron pot with its own legs, over a small fire. */
  "hunter-pot": define({}, (k, { w, h }) => {
    const r = w / 2 - 0.05;
    const y = h - r * 1.46 - 0.05;
    cauldron(k, [0, y, 0], r, true);
    const iron = paint.castIron("#4b4947");
    k.around(4, r * 0.72, ([x, , z]) => { k.pole([x * 1.55, 0, z * 1.55], [x, y + r * 0.3, z], [0.013, 0.02], iron, { sides: 8 }); k.disc([x * 1.55, 0, z * 1.55], 0.03, 0.01, iron, { sides: 8 }); });
    k.tube(Array.from({ length: 18 }, (_, i): At => [sin((i / 18) * PI * 2) * r * 0.98, y * 0.5, cos((i / 18) * PI * 2) * r * 0.98]), 0.008, iron, { sides: 5, closed: true });
    k.around(9, r * 0.98, ([x, , z]) => k.rock([x, 0, z], [r * 0.42, 0.09, r * 0.34], paint.stone())); k.disc([0, 0, 0], r * 0.85, 0.02, paint.ash("#8f8a83"), { sides: 14 }); k.fire([0, 0.015, 0], r * 0.6, y * 0.95, { logs: 5, flames: 6 });
  }),

  /** A long trough of coals with a spit above it. */
  spit: define({}, (k, { w, d, h }) => {
    const [iron, steel] = [paint.metal("#484d51"), paint.steel()];
    const long = w - 0.3;
    const y = min(0.5, h * 0.48);
    const bar = h - 0.15;
    const deep = d - 0.06;
    for (const b of [-1, 1]) k.slab([[-long / 2, y, (b * deep) / 2], [long / 2, y, (b * deep) / 2], [long / 2 - 0.03, y - 0.2, b * deep * 0.3], [-long / 2 + 0.03, y - 0.2, b * deep * 0.3]], 0.012, iron);
    for (const e of [-1, 1]) k.slab([[(e * long) / 2, y, deep / 2], [(e * long) / 2, y, -deep / 2], [e * (long / 2 - 0.03), y - 0.2, -deep * 0.3], [e * (long / 2 - 0.03), y - 0.2, deep * 0.3]], 0.012, iron);
    k.box([0, y - 0.21, 0], [long - 0.05, 0.015, deep * 0.6], iron); k.box([0, y - 0.12, 0], [long - 0.04, 0.04, deep * 0.78], paint.embers());
    for (let i = 0; i < 6; i++) k.pole([(i / 5 - 0.5) * long * 0.8, y - 0.07, -deep * 0.25], [(i / 5 - 0.5) * long * 0.8 + 0.08, y - 0.05, deep * 0.25], 0.03, paint.bark("#4a3a2e"), { sides: 6 });
    for (const e of [-1, 1]) {
      const x = e * (long / 2 + 0.05);
      k.beam([x, 0, 0], [x, bar - 0.03, 0], [0.04, 0.04], iron); for (const b of [-1, 1]) k.beam([x, bar - 0.04, 0], [x, bar + 0.055, b * 0.05], [0.03, 0.02], iron);
      k.beam([x, 0.02, -d / 2], [x, 0.02, d / 2], [0.04, 0.04], iron); for (const b of [-1, 1]) k.beam([e * (long / 2 - 0.12), 0, b * deep * 0.38], [e * (long / 2 - 0.12), y - 0.15, b * deep * 0.34], [0.03, 0.03], iron);
      for (let i = 0; i < 4; i++) k.box([x, y + 0.08 + i * 0.09, 0.025], [0.015, 0.02, 0.03], steel);
    }
    k.pole([-w / 2 + 0.02, bar, 0], [w / 2 - 0.13, bar, 0], 0.012, steel);
    k.beam([w / 2 - 0.13, bar, 0], [w / 2 - 0.1, bar - 0.13, 0.05], [0.016, 0.016], steel); k.pole([w / 2 - 0.1, bar - 0.13, 0.05], [w / 2, bar - 0.13, 0.05], 0.015, paint.wood(paint.WOOD.oak));
    k.box([-w / 2 + 0.035, bar - 0.06, 0], [0.07, 0.12, 0.09], iron);
    const meat = paint.metal("#a4552c");
    k.within([0, bar, 0], [0, 0, PI / 2], () => k.lathe([0, 0, 0], [[0, -long * 0.34], [0.07, -long * 0.32], [0.13, -long * 0.2], [0.15, 0], [0.13, long * 0.18], [0.08, long * 0.26], [0.085, long * 0.31], [0, long * 0.35]], meat, { sides: 14 }));
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.beam([e * long * 0.38, bar + b * 0.03, 0], [e * long * 0.26, bar + b * 0.03, 0], [0.008, 0.008], steel);
  }),

  /** A grate that a wheel moves up and down over the coals. */
  "wheel-grate": define({}, (k, { w, d, h }) => {
    const [iron, steel] = [paint.metal("#454a4e"), paint.steel()];
    const t = 0.72;
    const gw = w * 0.6;
    const gx = w * 0.13;
    k.box([0, t, 0], [w - 0.04, 0.02, d - 0.04], iron); for (const b of [-1, 1]) k.box([0, t + 0.02, b * (d / 2 - 0.03)], [w - 0.04, 0.1, 0.015], iron); for (const e of [-1, 1]) k.box([e * (w / 2 - 0.03), t + 0.02, 0], [0.015, 0.1, d - 0.08], iron);
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.beam([e * (w / 2 - 0.09), 0.09, b * (d / 2 - 0.06)], [e * (w / 2 - 0.09), t, b * (d / 2 - 0.06)], [0.045, 0.045], iron);
    k.box([0, 0.22, 0], [w - 0.12, 0.02, d - 0.12], iron); logs(k, [0, 0.24, 0], [w - 0.3, 0.22, d - 0.25]);
    for (const e of [-1, 1]) for (const b of [-1, 1]) k.wheel([e * (w / 2 - 0.09), 0.09, b * (d / 2 - 0.02)], 0.09, 0.035, paint.rubber(), steel, { axle: "z" });
    k.box([gx, t + 0.02, 0.02], [gw - 0.05, 0.05, d - 0.26], paint.embers());
    const x = -w / 2 + 0.23; const base = t + 0.02; for (const [a, b] of [[-1, 0], [1, 0], [0, 1]] as const) k.slats(b ? [x - 0.1, base, d * 0.22] : [x + a * 0.11, base, -d * 0.2], b ? [x - 0.1, base + 0.3, d * 0.22] : [x + a * 0.11, base + 0.3, -d * 0.2], b ? [0.05, 0, 0] : [0, 0, d * 0.1], 5, [0.01, 0.01], iron); k.fire([x, base, 0], 0.1, 0.3, { logs: 3, flames: 5 });
    const y = t + 0.34;
    const pz = 0;
    for (const e of [-1, 1]) { const x = gx + e * (gw / 2 + 0.02); k.beam([x, t, pz], [x, h - 0.03, pz], [0.035, 0.035], iron); for (const b of [-1, 1]) k.chain([x - e * 0.03, y, b * (d / 2 - 0.14)], [x - e * 0.03, h - 0.05, pz], paint.chains()); }
    k.beam([gx - gw / 2 - 0.02, h - 0.022, pz], [gx + gw / 2 + 0.02, h - 0.022, pz], [0.04, 0.04], iron);
    grate(k, [gx, y, 0.01], [gw - 0.05, d - 0.26], steel, true); k.beam([gx - gw / 2 + 0.03, y - 0.01, d / 2 - 0.1], [gx + gw / 2 - 0.03, y - 0.01, d / 2 - 0.1], [0.03, 0.02], iron);
    const c = gx + gw / 2 + 0.02;
    k.within([c + 0.055, t + 0.55, pz], [0, 0, PI / 2], () => { k.tube(Array.from({ length: 16 }, (_, i): At => [sin((i / 16) * PI * 2) * 0.13, 0, cos((i / 16) * PI * 2) * 0.13]), 0.01, steel, { sides: 5, closed: true }); for (let i = 0; i < 3; i++) { const a = (i / 3) * PI; k.pole([sin(a) * 0.13, 0, cos(a) * 0.13], [-sin(a) * 0.13, 0, -cos(a) * 0.13], 0.007, steel, { sides: 5 }); } k.pole([0, -0.02, 0], [0, 0.06, 0], 0.016, iron); });
  }),

  /** A small grill on one leg, or a small cast-iron one on a side table. */
  pedestal: define({ kind: "electric" as "electric" | "hibachi" | "column", colour: "#8d3a2b" }, (k, { w, d, h }, s) => {
    const [body, steel, dark] = [paint.metal(s.colour), paint.steel(), paint.metal("#45494d")];
    if (s.kind === "electric") {
      const r = w / 2 - 0.055;
      const y = h - 0.24;
      k.lathe([0, 0, 0], [[w * 0.36, 0], [w * 0.36, 0.02], [w * 0.1, 0.05], [0.028, 0.08]], dark, { sides: 22 }); k.pole([0, 0.06, 0], [0, y - 0.09, 0], 0.025, dark, { sides: 12 });
      k.lathe([0, y - 0.1, 0], [[0, 0], [r * 0.6, 0.01], [r * 0.95, 0.06], [r, 0.1]], dark, { sides: 24, stretch: [1, (d / 2 - 0.02) / r] }); k.lathe([0, y, 0], [[r * 1.02, 0], [r * 1.02, 0.02], [r * 0.93, 0.1], [r * 0.68, 0.17], [r * 0.3, 0.195], [0, 0.2]], body, { sides: 24, stretch: [1, (d / 2 - 0.02) / r] });
      grip(k, [-0.07, y + 0.18, 0], [0.07, y + 0.18, 0], [0, 0.048, 0], 0.012, paint.wood(paint.WOOD.oak)); knob(k, [0, y - 0.055, d / 2 - 0.05], 0.03, paint.plastic("#d8d4c8"));
      for (const e of [-1, 1]) grip(k, [e * r * 0.97, y - 0.03, -0.06], [e * r * 0.97, y - 0.03, 0.06], [e * 0.045, 0, 0], 0.01, dark);
      k.disc([0, 0.38, 0], w * 0.27, 0.015, dark, { sides: 20 }); k.rope([0.02, 0.12, -0.02], [0.1, 0.005, -w * 0.36], paint.rubber(), { radius: 0.006, sag: 0.03, parts: 5 });
    } else if (s.kind === "column") {
      const r = w / 2 - 0.002;
      const y = h - 0.17;
      k.lathe([0, 0, 0], [[r * 0.72, 0], [r * 0.72, 0.03], [r * 0.5, 0.06], [r * 0.46, y * 0.4], [r * 0.52, y * 0.7], [r * 0.98, y], [r, y + 0.05], [r * 0.92, y + 0.05], [r * 0.6, y - 0.08], [0, y - 0.08]], body, { sides: 26 });
      k.disc([0, y - 0.05, 0], r * 0.72, 0.03, paint.embers(), { sides: 16 }); roundGrate(k, [0, y + 0.055, 0], r * 0.93);
      k.sheet((u, v) => { const a = (u - 0.5) * 1.6; return [sin(a) * r * 0.505, 0.16 + v * 0.24, cos(a) * r * 0.505]; }, steel, { parts: [6, 1], thickness: 0.01 }); knob(k, [0, 0.28, r * 0.5], 0.02, dark);
      k.sheet((u, v) => { const a = PI + (u - 0.5) * 2.6; return [sin(a) * r * 0.97, y + 0.05 + v * 0.115, cos(a) * r * 0.97]; }, dark, { parts: [12, 1], thickness: 0.008 });
    } else {
      const wood = paint.wood(paint.WOOD.larch);
      const iron = paint.castIron("#56524e");
      const t = h - 0.27;
      k.deck([0, t - 0.035, 0], [w, d], { board: 0.1, thick: 0.035 }, wood); k.legs([0, 0, 0], [w, t - 0.035, d], 0.055, wood, { inset: 0.03 }); k.deck([0, 0.18, 0], [w - 0.09, d - 0.09], { board: 0.08, gap: 0.02, thick: 0.02 }, wood); for (const b of [-1, 1]) k.beam([-w / 2 + 0.06, t - 0.075, b * (d / 2 - 0.055)], [w / 2 - 0.06, t - 0.075, b * (d / 2 - 0.055)], [0.022, 0.07], wood);
      const [gw, gd] = [w * 0.66, d * 0.52];
      for (const b of [-1, 1]) k.box([0, t + 0.05, (b * gd) / 2], [gw, 0.13, 0.018], iron); for (const e of [-1, 1]) { k.box([(e * gw) / 2, t + 0.05, 0], [0.018, 0.13, gd], iron); k.box([e * gw * 0.4, t, 0], [0.03, 0.05, gd], iron); }
      k.box([0, t + 0.05, 0], [gw, 0.015, gd], iron); k.box([0, t + 0.1, 0], [gw - 0.03, 0.03, gd - 0.03], paint.embers());
      for (const e of [-1, 1]) { grate(k, [e * gw * 0.25, t + 0.19, 0], [gw * 0.47, gd - 0.01], iron); k.tube([[e * gw * 0.25, t + 0.19, gd / 2], [e * gw * 0.25, t + 0.21, gd / 2 + 0.05]], 0.007, iron, { sides: 5 }); k.pole([e * gw * 0.25, t + 0.21, gd / 2 + 0.05], [e * gw * 0.25, h - 0.012, gd / 2 + 0.12], 0.012, wood); }
      k.box([-gw * 0.25, t + 0.07, gd / 2 + 0.012], [gw * 0.32, 0.06, 0.012], paint.steel()); logs(k, [0, 0.2, 0], [w * 0.55, 0.12, d * 0.6], 0.045);
    }
  }),

  /** A table with a grill in its middle and seats along both sides. */
  "grill-table": define({ round: false as boolean, wood: "#a8713f" }, (k, { w, d, h }, s) => {
    const [wood, iron, steel] = [paint.wood(s.wood), paint.metal("#454a4e"), paint.steel()];
    const t = h - 0.03;
    if (s.round) {
      const r = w / 2 - 0.42;
      const hole = r * 0.45;
      for (let i = 0; i < 8; i++) { const [a, b] = [(i / 8) * PI * 2 + 0.012, ((i + 1) / 8) * PI * 2 - 0.012]; k.slab([[sin(a) * hole, t, cos(a) * hole], [sin(b) * hole, t, cos(b) * hole], [sin(b) * r, t, cos(b) * r], [sin(a) * r, t, cos(a) * r]], 0.035, wood); }
      k.lathe([0, 0, 0], [[r * 0.45, 0], [r * 0.45, 0.03], [r * 0.32, 0.05], [r * 0.32, t - 0.22], [hole * 0.98, t - 0.14], [hole, t + 0.012], [hole * 0.92, t + 0.012], [hole * 0.7, t - 0.1], [0, t - 0.1]], iron, { sides: 24 });
      k.disc([0, t - 0.08, 0], hole * 0.75, 0.03, paint.embers(), { sides: 14 }); roundGrate(k, [0, t + 0.02, 0], hole * 0.93);
      k.around(8, w / 2 - 0.17, ([x, , z], turn) => { k.disc([x, 0.42, z], 0.17, 0.035, wood, { sides: 16 }); k.pole([x, 0.04, z], [x, 0.42, z], 0.025, iron); k.disc([x, 0, z], 0.1, 0.012, iron, { sides: 12 }); k.within([0, 0, 0], turn, () => k.beam([0, 0.06, r * 0.3], [0, 0.06, w / 2 - 0.17], [0.04, 0.03], iron)); });
      return;
    }
    const deep = d - 0.72;
    const [gw, gd] = [w * 0.36, deep * 0.44];
    for (const b of [-1, 1]) k.deck([0, t - 0.04, b * (gd / 2 + (deep - gd) / 4)], [w, (deep - gd) / 2], { board: 0.1, thick: 0.04 }, wood);
    for (const e of [-1, 1]) k.deck([e * (gw / 2 + (w - gw) / 4), t - 0.04, 0], [(w - gw) / 2, gd - 0.008], { board: 0.1, thick: 0.04 }, wood);
    k.box([0, t - 0.2, 0], [gw - 0.01, 0.12, gd - 0.01], iron); k.box([0, t - 0.08, 0], [gw - 0.05, 0.03, gd - 0.05], paint.embers()); grate(k, [0, t + 0.02, 0], [gw - 0.01, gd - 0.01], steel);
    for (const e of [-1, 1]) { const x = e * (w / 2 - 0.25); for (const b of [-1, 1]) k.beam([x, 0, b * d * 0.36], [x, t - 0.04, b * deep * 0.28], [0.045, 0.09], wood); k.beam([x + e * 0.045, 0.38, -d / 2 + 0.03], [x + e * 0.045, 0.38, d / 2 - 0.03], [0.04, 0.09], wood); k.beam([x + e * 0.045, t - 0.09, -deep * 0.45], [x + e * 0.045, t - 0.09, deep * 0.45], [0.04, 0.09], wood); }
    for (const b of [-1, 1]) k.deck([0, 0.425, b * (d / 2 - 0.14)], [w, 0.28], { board: 0.135, thick: 0.035 }, wood);
    k.beam([-w / 2 + 0.25, 0.3, 0], [w / 2 - 0.25, 0.3, 0], [0.04, 0.09], wood);
  }),

  /** A tall clay jar in which bread and meat are baked over coals. */
  "clay-oven": define({ clay: "#c07b50" }, (k, { w, h }, s) => {
    const r = w / 2 - 0.04;
    const clay = paint.stone(s.clay);
    const low = 0.12;
    const tall = h - low - 0.15;
    k.lathe([0, low, 0], [[r * 0.62, 0], [r * 0.68, 0.02], [r * 0.92, tall * 0.3], [r, tall * 0.55], [r * 0.88, tall * 0.8], [r * 0.6, tall * 0.96], [r * 0.64, tall], [r * 0.5, tall], [r * 0.48, tall * 0.9]], clay, { sides: 24 });
    for (const q of [0.3, 0.55, 0.78]) { const a = q < 0.4 ? 0.92 : q < 0.6 ? 1 : 0.895; k.lathe([0, low + tall * q - 0.012, 0], [[r * a * 0.99, 0], [r * a * 1.02, 0.006], [r * a * 1.02, 0.018], [r * a * 0.99, 0.024]], paint.steel("#aeb4b8"), { sides: 24 }); }
    k.lathe([0, h - 0.152, 0], [[r * 0.6, 0], [r * 0.6, 0.02], [r * 0.4, 0.07], [0.05, 0.09], [0.035, 0.12], [0.05, 0.14], [0, 0.152]], clay, { sides: 18 });
    k.box([0, low + 0.05, r * 0.72], [r * 0.5, 0.12, 0.05], paint.castIron(), { turn: [0.25, 0, 0] });
    const iron = paint.metal("#454a4e");
    k.around(4, r * 0.85, ([x, , z]) => { k.tube([[x, 0.05, z], [x * 1.1, low + tall * 0.3, z * 1.1], [x * 1.26, low + tall * 0.55, z * 1.26]], 0.011, iron, { sides: 6 }); castor(k, [x, 0, z]); });
    k.tube(Array.from({ length: 16 }, (_, i): At => [sin((i / 16) * PI * 2) * r * 0.85, low - 0.01, cos((i / 16) * PI * 2) * r * 0.85]), 0.011, iron, { sides: 5, closed: true }); for (const e of [-1, 1]) k.beam([-r * 0.6, low - 0.01, -e * r * 0.6], [r * 0.6, low - 0.01, e * r * 0.6], [0.03, 0.012], iron);
    for (const e of [-1, 1]) grip(k, [e * r * 0.98, low + tall * 0.55, -0.08], [e * r * 0.98, low + tall * 0.55, 0.08], [e * 0.03, 0, 0], 0.01, paint.wood(paint.WOOD.oak));
  }),
};
