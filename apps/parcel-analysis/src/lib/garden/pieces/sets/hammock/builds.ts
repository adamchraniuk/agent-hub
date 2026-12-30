import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const SIDES = [-1, 1] as const;
const TURN = Math.PI * 2;
type Flat = readonly [number, number];

type Bed = "cloth" | "fringe" | "string" | "bar" | "net" | "cords" | "quilt" | "slats";
type Look = { bed: Bed; cloth: string; stripe: string; pillow?: string };

/** A hammock along x between two hooks at `±reach`, `top` high. Its middle hangs at `low`. */
function sling(k: Kit, { bed, cloth, stripe, pillow }: Look, [reach, top]: Flat, wide: number, low: number) {
  const flat = bed === "bar" || bed === "net" || bed === "cords" || bed === "quilt" || bed === "slats";
  const long = reach * (flat ? 0.68 : 0.76);
  const line = (x: number) => low + (top - low) * (x / reach) ** 2;
  const half = (x: number) => (wide / 2) * (flat ? 0.92 + 0.08 * (x / long) ** 2 : 0.1 + 0.9 * (1 - Math.abs(x / long) ** 2.8));
  const rise = (x: number) => (flat ? 0.04 : 0.2 * Math.min(1, wide) * (half(x) / (wide / 2)));
  const at = (x: number, q: number): At => [x, line(x) + rise(x) * q * q, q * half(x)];
  const slope = (x: number) => Math.atan((2 * (top - low) * x) / reach ** 2);
  const cord = paint.ropes("#efe6d2");
  const face = (n: number, m: number, main: Paint, second?: Paint, thickness = 0) => k.sheet((u, v) => at((v - 0.5) * 2 * long, (u - 0.5) * 2), main, { parts: [n, m], stripe: second, thickness });
  const edges = (r = 0.012, colour = cord) => { for (const q of SIDES) k.tube(Array.from({ length: 11 }, (_, i) => at((i / 5 - 1) * long, q)), r, colour, { sides: 5 }); };
  if (bed === "slats") {
    const n = Math.round((2 * long) / 0.13);
    const wood = [paint.wood(cloth), paint.wood(stripe)];
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * 2 * long; k.box([x, line(x), 0], [0.085, 0.022, 2 * half(x)], wood[i % 2]!, { turn: [0, 0, slope(x)] }); }
    for (const q of [-0.8, 0.8]) for (const y of [-0.006, 0.026]) k.tube(Array.from({ length: 11 }, (_, i): At => { const x = (i / 5 - 1) * long; return [x, line(x) + y, q * half(x)]; }), 0.009, cord, { sides: 4 });
  } else if (bed === "cords") {
    const thick = paint.ropes(cloth);
    face(8, 10, paint.net(cloth));
    const [step, run] = [0.24, wide * 0.9];
    const n = Math.ceil((2 * long + run) / step);
    for (const way of SIDES) for (let i = 1; i < n; i++) {
      const from = -long - run + i * step;
      const [a, b] = [Math.max(0, (-long - from) / run), Math.min(1, (long - from) / run)];
      if (b - a < 0.12) continue;
      const parts = Math.max(1, Math.round((b - a) * 3));
      k.tube(Array.from({ length: parts + 1 }, (_, j) => { const t = a + ((b - a) * j) / parts; return at(from + t * run, way * (2 * t - 1)); }), 0.011, thick, { sides: 4 });
    }
    edges(0.02, thick);
  } else if (bed === "net" || bed === "string") { face(10, 14, paint.net(cloth)); if (bed === "string") for (const q of [-0.72, -0.36, 0, 0.36, 0.72]) k.tube(Array.from({ length: 13 }, (_, i) => at((i / 6 - 1) * long, q)), 0.013, paint.ropes(q === 0 || Math.abs(q) > 0.5 ? stripe : cloth), { sides: 4 }); edges(0.014, paint.ropes(bed === "string" ? stripe : "#efe6d2")); }
  else if (bed === "quilt") { face(8, 14, paint.fabric(cloth), paint.fabric(stripe), 0.035); }
  else { face(bed === "bar" ? 11 : 14, 14, paint.fabric(cloth), paint.fabric(stripe)); edges(0.01, paint.ropes(stripe)); }
  if (bed === "fringe") for (const q of SIDES) k.sheet((u, v) => { const x = (u - 0.5) * 2 * long * 0.86; const p = at(x, q); const tooth = Math.abs(Math.sin(u * 9 * Math.PI)); return [x, p[1] - (1 - v) * (0.09 + 0.12 * tooth), p[2] + q * 0.012]; }, paint.fabric("#f0ead8"), { parts: [36, 1] });
  for (const e of SIDES) {
    const n = flat ? 7 : 5;
    const knot: At = [e * (reach - 0.03), top - 0.02, 0];
    for (let i = 0; i < n; i++) { const q = (i / (n - 1) - 0.5) * 2; k.rope(at(e * long, q * 0.96), knot, cord, { radius: 0.006, sides: 4, parts: 1 }); }
    if (flat) { const [x, y] = at(e * long, 1); k.pole([x, y - 0.012, -half(long) - 0.035], [x, y - 0.012, half(long) + 0.035], 0.018, paint.wood("#c08f58"), { sides: 8 }); }
    k.tube(Array.from({ length: 8 }, (_, i): At => { const a = (i / 8) * TURN; return [e * (reach - 0.012) + Math.cos(a) * 0.026, top - 0.012 + Math.sin(a) * 0.026, 0]; }), 0.007, cord, { closed: true, sides: 4 });
  }
  if (pillow) { const x = -long * (flat ? 0.76 : 0.6); k.cushion([x, line(x) + 0.012, 0], [0.3, 0.11, Math.min(0.62, half(x) * 1.5)], paint.fabric(pillow), { turn: [0, 0, slope(x)], puff: 0.1 }); }
}

const LOOK = { bed: "bar" as Bed, cloth: "#efe6d2", stripe: "#4f7f9c", pillow: "#4f7f9c" };
const lookOf = (s: { bed: Bed; cloth: string; stripe: string; pillow: string }): Look => ({ ...s, pillow: s.pillow === s.cloth ? undefined : s.pillow });

type Seat = "cloth" | "macrame" | "pod";

/** A chair of cloth or cords that hangs from `top`. It looks to the front. */
function chair(k: Kit, seat: Seat, [x, top, z]: At, low: number, wide: number, cloth: string, accent: string) {
  const cord = paint.ropes("#efe6d2");
  const [main, second] = [paint.fabric(cloth), paint.fabric(accent)];
  k.within([x, 0, z], 0, () => {
    if (seat === "cloth") {
      const bar = top - 0.3;
      const p: Flat[] = [[0.4, low + 0.13], [0.16, low - 0.2], [-0.5, low - 0.08], [-0.1, bar - 0.1]];
      const curve = (v: number): Flat => { const m = 1 - v; const c = [m ** 3, 3 * m * m * v, 3 * m * v * v, v ** 3]; return [c.reduce((sum, q, i) => sum + q * p[i]![0], 0), c.reduce((sum, q, i) => sum + q * p[i]![1], 0)]; };
      const at = (q: number, v: number): At => { const [c, y] = curve(v); return [q * (wide / 2) * (0.96 - 0.12 * v), y + 0.07 * q * q * (1 - v), c + 0.12 * q * q * Math.sin(v * Math.PI)]; };
      k.sheet((u, v) => at((u - 0.5) * 2, v), main, { parts: [9, 14], stripe: second });
      k.pole([-wide / 2 - 0.03, bar, 0], [wide / 2 + 0.03, bar, 0], 0.018, paint.wood("#c08f58"));
      for (const e of SIDES) { k.rope([e * wide * 0.47, bar, 0], [0, top - 0.02, 0], cord, { radius: 0.009, parts: 1 }); for (const v of [0.02, 0.16, 0.32, 0.55]) k.rope(at(e, v), [e * wide * 0.48, bar, 0], cord, { radius: 0.005, sides: 4, parts: 1 }); }
      for (let i = 0; i < 6; i++) { const q = (i / 5 - 0.5) * 2; k.rope(at(q * 0.95, 1), [q * wide * 0.44, bar, 0], cord, { radius: 0.005, sides: 4, parts: 1 }); }
      const [c, y] = curve(0.36);
      k.cushion([0, y + 0.03, c + 0.02], [wide * 0.62, 0.11, 0.42], second, { turn: [-0.12, 0, 0] });
      k.cushion([0, y + 0.16, -0.16], [wide * 0.55, 0.36, 0.11], main, { turn: [-0.18, 0, 0], puff: 0.05 });
    } else if (seat === "macrame") {
      const r = wide / 2;
      const ring = (y: number, q: number, n = 20) => Array.from({ length: n }, (_, i): At => { const a = (i / n) * TURN; return [Math.sin(a) * q, y, Math.cos(a) * q]; });
      k.tube(ring(low + 0.1, r), 0.018, paint.ropes(cloth), { closed: true });
      const back = Array.from({ length: 13 }, (_, i): At => { const a = Math.PI * (i / 12); return [Math.cos(a) * r, low + 0.1 + Math.sin(a) * r * 1.65, -Math.sin(a) * r * 0.55]; });
      k.tube(back, 0.018, paint.ropes(cloth));
      k.sheet((u, v) => { const a = u * TURN; const q = 1 - 0.99 * v; return [Math.sin(a) * r * q, low + 0.1 - 0.12 * (1 - q * q), Math.cos(a) * r * q]; }, paint.net(cloth), { parts: [18, 5] });
      k.sheet((u, v) => { const a = Math.PI * (0.02 + u * 0.96); const y = Math.sin(a) * r * 1.65 * v; return [Math.cos(a) * r * 0.99, low + 0.1 + y, -Math.sin(a) * r * (1 - 0.45 * v)]; }, paint.net(cloth), { parts: [14, 8] });
      k.sheet((u, v) => { const a = u * TURN; return [Math.sin(a) * r * 1.02, low + 0.1 - (1 - v) * (0.16 + 0.1 * Math.abs(Math.sin(a * 6))), Math.cos(a) * r * 1.02]; }, main, { parts: [36, 1] });
      for (const a of [0.18, 0.32, 0.68, 0.82]) k.rope([Math.sin(a * TURN) * r, low + 0.11, Math.cos(a * TURN) * r], [0, top, 0], cord, { radius: 0.008, parts: 1 });
      for (const i of [3, 6, 9]) k.rope(back[i]!, [0, top, 0], cord, { radius: 0.008, parts: 1 });
      for (const e of SIDES) k.rope([e * r * 0.8, low + 0.11, r * 0.6], [0, top, 0], cord, { radius: 0.008, parts: 1 });
      k.lathe([0, low + 0.01, 0], [[0, 0], [r * 0.72, 0], [r * 0.82, 0.05], [r * 0.72, 0.1], [0, 0.12]], second, { sides: 18 });
      k.cushion([0, low + 0.14, -r * 0.42], [r * 1.05, 0.36, 0.12], second, { turn: [-0.25, 0, 0], puff: 0.05 });
    } else {
      const tall = top - 0.12 - low;
      const rx = wide / 2;
      const shell = (u: number, v: number): At => { const t = 0.012 + v * 0.976; const half = 0.95 * Math.sin(Math.PI * Math.min(1, Math.max(0, (v - 0.2) / 0.66))) ** 0.6; const a = half + u * (TURN - 2 * half); const q = t < 0.3 ? Math.sin((t / 0.3) * Math.PI / 2) ** 0.8 : Math.cos(((t - 0.3) / 0.7) * Math.PI / 2) ** 1.15; return [Math.sin(a) * rx * q, low + tall * t, Math.cos(a) * rx * 0.92 * q]; };
      k.sheet(shell, main, { parts: [16, 14], stripe: second });
      for (const e of [0, 1]) k.tube(Array.from({ length: 13 }, (_, i) => shell(e, 0.18 + (i / 12) * 0.7)), 0.012, second, { sides: 5 });
      k.rope([0, top - 0.14, 0], [0, top, 0], cord, { radius: 0.014 });
      k.lathe([0, low + tall * 0.1, 0], [[0, 0], [rx * 0.7, 0], [rx * 0.82, 0.05], [rx * 0.7, 0.1], [0, 0.12]], second, { sides: 16 });
    }
  });
}

const bow = (k: Kit, points: At[], size: Flat, wood: Paint) => points.slice(1).forEach((p, i) => { const q = points[i]!; const long = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); const e = 0.006 / long; k.beam([q[0] - (p[0] - q[0]) * e, q[1] - (p[1] - q[1]) * e, q[2] - (p[2] - q[2]) * e], [p[0] + (p[0] - q[0]) * e, p[1] + (p[1] - q[1]) * e, p[2] + (p[2] - q[2]) * e], [size[0], size[1]], wood); });

/** A cloth pulled over four corners, with a scalloped edge in front and at the back. */
function awning(k: Kit, [w, d]: Flat, y: number, rise: number, cloth: string, trim: string, flounce = true) {
  k.sheet((u, v) => { const q = 1 - 2 * v; return [(u - 0.5) * w, y + rise * (1 - q * q), (q * d) / 2]; }, paint.fabric(cloth), { parts: [2, 8], thickness: 0.006 });
  if (flounce) for (const z of SIDES) k.sheet((u, v) => [(u - 0.5) * w * z, y - (1 - v) * (0.06 + 0.06 * Math.abs(Math.sin(u * 9 * Math.PI))), z * (d / 2 + 0.003)], paint.fabric(trim), { parts: [36, 1] });
}

function trunk(k: Kit, [x, z]: Flat, h: number, r: number, bark: string) {
  k.lathe([x, 0, z], [[r * 1.7, 0], [r * 1.25, 0.08], [r * 1.05, 0.3], [r * 0.95, h * 0.6], [r * 0.85, h]], paint.bark(bark), { sides: 12 });
  k.lathe([x, h, z], [[r * 0.85, 0], [0, 0.0001]], paint.logEnd(), { sides: 12 });
}

/** The strap around a trunk or a post, with its end to the hammock. */
const strap = (k: Kit, x: number, y: number, r: number, toward: number) => { k.lathe([x, y - 0.03, 0], [[r, 0], [r + 0.006, 0.002], [r + 0.006, 0.058], [r, 0.06]], paint.fabric("#c96a3a"), { sides: 12 }); k.rope([x + toward * r, y, 0], [x + toward * (r + 0.1), y - 0.02, 0], paint.ropes(), { radius: 0.01, parts: 1 }); };

export const BUILDS = {
  /** A bent wooden bow on crosswise feet. */
  "bow-stand": define({ ...LOOK, canopy: false as boolean, wood: "#b57f49" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const top = s.canopy ? h - 0.75 : h;
    const reach = w / 2 + 0.03;
    const y = (t: number) => 0.13 + (top - 0.16) * Math.abs(t) ** 2.3;
    const point = (t: number): At => [t * reach * (1 - 0.05 * Math.abs(t) ** 6), y(t), 0];
    bow(k, Array.from({ length: 17 }, (_, i) => point(i / 8 - 1)), [0.09, 0.07], wood);
    for (const e of SIDES) {
      const x = e * w * 0.24;
      k.beam([x, 0.035, -d / 2], [x, 0.035, d / 2], [0.09, 0.07], wood);
      k.box([x, 0.07, 0], [0.09, y(0.5) - 0.07, 0.07], wood);
      for (const z of SIDES) k.beam([x, 0.06, z * d * 0.32], [x + e * 0.02, y(0.52), z * 0.03], [0.05, 0.05], wood);
    }
    k.beam([-w * 0.24, 0.05, 0], [w * 0.24, 0.05, 0], [0.07, 0.05], wood);
    sling(k, lookOf(s), [reach - 0.12, top - 0.08], d * 0.82, 0.46);
    if (s.canopy) {
      for (const e of SIDES) k.tube([[e * (reach - 0.1), top - 0.1, 0], [e * (reach - 0.11), h - 0.36, 0], [e * w * 0.33, h - 0.085, 0], [0, h - 0.06, 0]], 0.02, paint.metal(), { sides: 6, curve: 3 });
      awning(k, [w * 0.62, d * 0.98], h - 0.2, 0.19, s.stripe, s.cloth);
    }
  }),

  /** A steel tube on the ground with two slanted arms. */
  "steel-stand": define({ ...LOOK, frame: "#3a3e41", wheels: false as boolean, canopy: "none" as "none" | "arch" | "slope" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const top = s.canopy === "none" ? h : 1.25;
    const reach = w / 2 - 0.03;
    for (const e of SIDES) {
      const x = e * w * 0.3;
      if (s.wheels && e > 0) { k.pole([x, 0.1, -d / 2 + 0.05], [x, 0.1, d / 2 - 0.05], 0.022, pipe); for (const z of SIDES) k.wheel([x, 0.1, z * (d / 2 - 0.03)], 0.1, 0.05, paint.rubber(), pipe, { axle: "z", spokes: 0 }); }
      else { k.pole([x, 0.026, -d / 2 + 0.02], [x, 0.026, d / 2 - 0.02], 0.028, pipe, { sides: 9 }); for (const z of SIDES) k.pole([x, 0.028, z * (d / 2 - 0.08)], [x, 0.028, z * d / 2], 0.034, paint.plastic("#33383d"), { sides: 8 }); }
      k.tube([[e * w * 0.12, 0.07, 0], [x, 0.07, 0], [e * w * 0.37, 0.16, 0], [e * (reach - 0.01), top - 0.012, 0]], 0.028, pipe, { sides: 8, curve: 3 });
      k.pole([e * (w * 0.37 + 0.05), 0.24, 0], [e * w * 0.24, 0.07, 0], 0.016, pipe);
    }
    k.pole([-w * 0.13, 0.07, 0], [w * 0.13, 0.07, 0], 0.033, pipe, { sides: 8 });
    sling(k, lookOf(s), [reach - 0.05, top - 0.09], d * 0.8, 0.42);
    if (s.canopy !== "none") {
      const [cw, x] = [w * 0.84, w * 0.3];
      const eaves = h - (s.canopy === "arch" ? 0.24 : 0.2);
      for (const e of SIDES) {
        k.pole([e * x, 0.05, -d / 2 + 0.06], [e * x, eaves + (s.canopy === "arch" ? 0.17 : 0), -d * 0.2], 0.024, pipe);
        if (s.canopy === "arch") k.tube(Array.from({ length: 7 }, (_, i): At => { const q = i / 3 - 1; return [e * x, eaves + 0.2 * (1 - q * q) - 0.01, q * d * 0.48]; }), 0.018, pipe);
        else { k.pole([e * x, h - 0.075, -d / 2 + 0.02], [e * x, h - 0.375, d / 2 - 0.02], 0.02, pipe); k.pole([e * x, h - 0.8, -d * 0.28], [e * x, h - 0.33, d * 0.28], 0.016, pipe); }
      }
      if (s.canopy === "arch") awning(k, [cw, d * 0.99], eaves + 0.012, 0.22, s.stripe, s.cloth);
      else { k.sheet((u, v) => [(u - 0.5) * cw, h - 0.31 + 0.3 * v - 0.03 * Math.sin(v * Math.PI), (0.5 - v) * d * 0.99], paint.fabric(s.stripe), { parts: [4, 6], thickness: 0.006 }); for (const q of SIDES) k.pole([-cw / 2, q < 0 ? h - 0.03 : h - 0.33, q * (d / 2 - 0.02)], [cw / 2, q < 0 ? h - 0.03 : h - 0.33, q * (d / 2 - 0.02)], 0.016, pipe); }
    }
  }),

  /** Two posts in the ground. */
  posts: define({ ...LOOK, make: "square" as "square" | "log" | "steel" | "lean", wood: "#a8713f" }, (k, { w, d, h }, s) => {
    const post = s.make === "steel" ? paint.metal(s.wood) : s.make === "log" ? paint.roughWood(s.wood) : paint.wood(s.wood);
    const thick = s.make === "log" ? 0.16 : s.make === "steel" ? 0.1 : 0.12;
    const x = w / 2 - thick / 2 - (s.make === "steel" ? 0.08 : 0);
    const y = Math.min(1.5, h * 0.76);
    let inner = x - thick / 2;
    for (const e of SIDES) {
      if (s.make === "log") { k.pole([e * x, 0, 0], [e * x, h, 0], [0.08, 0.068], post, { sides: 12, ends: paint.logEnd() }); strap(k, e * x, y, 0.074, -e); k.around(6, [0.1, 0.17], ([a, , b]) => k.rock([e * (x - 0.07) + a, 0, b], [0.16, 0.13, 0.15], paint.stone())); }
      else if (s.make === "steel") { k.box([e * x, 0.012, 0], [thick, h - 0.012, thick], post); k.box([e * x, 0, 0], [0.26, 0.012, 0.26], post); for (const a of SIDES) for (const b of SIDES) k.pole([e * x + a * 0.09, 0.01, b * 0.09], [e * x + a * 0.09, 0.03, b * 0.09], 0.014, paint.galvanised(), { sides: 6 }); }
      else if (s.make === "lean") {
        const foot = w / 2 - 0.34;
        k.beam([e * foot, 0, 0], [e * (w / 2 - 0.06), h, 0], [0.12, 0.12], post);
        k.box([e * foot, 0, 0], [0.5, 0.1, d * 0.6], post);
        k.beam([e * (foot + 0.2), 0.1, 0], [e * (foot + 0.13), h * 0.42, 0], [0.07, 0.07], post);
        inner = foot + (w / 2 - 0.06 - foot) * (y / h) - 0.065;
      } else {
        k.box([e * x, 0, 0], [thick, h - 0.05, thick], post); k.box([e * x, h - 0.05, 0], [thick, 0.05, thick + 0.05], post);
        for (const z of SIDES) k.beam([e * x, 0.03, z * (d * 0.36)], [e * x, h * 0.36, z * 0.05], [0.07, 0.07], post);
        k.box([e * x, 0, 0], [0.1, 0.07, d * 0.86], post);
      }
      if (s.make !== "log") k.pole([e * inner, y, 0], [e * (inner - 0.05), y, 0], 0.008, paint.steel(), { sides: 6 });
    }
    sling(k, lookOf(s), [inner - (s.make === "log" ? 0.08 : 0.03), y], d - (s.bed === "cloth" || s.bed === "fringe" || s.bed === "string" ? 0.03 : 0.075), 0.5);
  }),

  /** Two trunks, or two small trees with a ball crown. */
  trees: define({ ...LOOK, crown: false as boolean, bark: "#7b6450" }, (k, { w, d, h }, s) => {
    const y = 1.45;
    const r = s.crown ? 0.075 : 0.14;
    const x = w / 2 - (s.crown ? 0.46 : r * 1.7);
    for (const e of SIDES) {
      const tall = s.crown ? h - 0.75 : h - (e > 0 ? 0.35 : 0);
      trunk(k, [e * x, 0], tall, r, s.bark); strap(k, e * x, y, r * 1.02, -e);
      if (s.crown) k.plant([e * x, tall - 0.12, 0], "box", { spread: 0.9, height: 0.86 });
      else { k.pole([e * x, h * 0.72, 0], [e * (x - 0.02), h * 0.72 + 0.3, e * 0.36], [0.05, 0.035], paint.bark(s.bark), { sides: 7, ends: paint.logEnd() }); k.plant([e * (x - 0.14), 0, 0.22], "grass", { spread: 0.4, height: 0.34 }); }
    }
    sling(k, lookOf(s), [x - r - 0.1, y], Math.min(1.2, d * 0.97), 0.55);
  }),

  /** Two posts of stone, concrete or wire baskets. */
  pillars: define({ ...LOOK, make: "stone" as "stone" | "concrete" | "gabion" }, (k, { w, d, h }, s) => {
    const t = s.make === "concrete" ? 0.24 : s.make === "gabion" ? 0.42 : 0.4;
    const x = w / 2 - t / 2 - 0.03;
    const y = Math.min(1.4, h - 0.22);
    for (const e of SIDES) k.within([e * x, 0, 0], 0, () => {
      if (s.make === "concrete") { k.box([0, 0, 0], [t, h, d * 0.86], paint.concrete()); k.box([-e * 0.06, 0, 0], [t + 0.12, 0.42, d * 0.5], paint.concrete("#a9a69f")); }
      else if (s.make === "gabion") {
        k.box([0, 0.004, 0], [t - 0.12, h - 0.06, t - 0.12], paint.stone("#cfc8bb"));
        for (let j = 0; j < 5; j++) k.around(6, t * 0.36, ([a, , b], turn) => k.rock([a, 0.01 + (j * (h - 0.06)) / 5, b], [0.2, (h - 0.06) / 5, 0.19], paint.stone(["#cfc8bb", "#e2dbcd", "#b5aea1"][(j + Math.round(turn * 2)) % 3]!)), j * 0.5);
        k.around(4, t / 2, ([a, , b], turn) => k.within([a, 0, b], turn, () => k.sheet((u, v) => [(u - 0.5) * t, v * (h - 0.05), 0], paint.wire(), { parts: [1, 1] })));
        k.box([0, h - 0.05, 0], [t + 0.06, 0.05, t + 0.06], paint.wood("#a8713f"));
      } else { const wall = paint.masonry(); k.box([0, 0, 0], [t, h - 0.07, t], wall); k.box([0, h - 0.07, 0], [t + 0.06, 0.05, t + 0.06], paint.concrete()); k.lathe([0, h - 0.02, 0], [[0.16, 0], [0.12, 0.012], [0, 0.02]], paint.concrete(), { sides: 4, turn: Math.PI / 4 }); k.box([0, 0, 0], [t + 0.05, 0.12, t + 0.05], wall); }
    });
    for (const e of SIDES) k.pole([e * (x - t / 2), y, 0], [e * (x - t / 2 - 0.08), y, 0], 0.01, s.make === "gabion" ? paint.wire() : paint.steel(), { sides: 6 });
    sling(k, lookOf(s), [x - t / 2 - 0.06, y], d - (s.bed === "cloth" ? 0.02 : 0.075), 0.48);
  }),

  /** Four posts and a wooden roof. */
  roofed: define({ ...LOOK, roof: "shingles" as "shingles" | "thatch", wood: "#a8713f", tone: "#6d4038" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const eaves = h - Math.min(0.62, d * 0.42);
    const [x, z] = [w / 2 - 0.22, d / 2 - 0.2];
    for (const a of SIDES) {
      for (const b of SIDES) { k.box([a * x, 0, b * z], [0.1, eaves, 0.1], wood); k.beam([a * x, eaves - 0.36, b * z], [a * (x - 0.34), eaves - 0.04, b * z], [0.05, 0.06], wood); }
      k.box([a * x, 0.0, 0], [0.09, 0.09, 2 * z], wood); k.box([a * x, eaves - 0.11, 0], [0.08, 0.1, 2 * z], wood);
      k.box([a * x, 1.42, 0], [0.09, 0.12, 2 * z], wood);
      if (s.roof === "shingles") k.box([a * x, eaves - 0.02, 0], [0.07, h - eaves - 0.08, 0.07], wood);
    }
    for (const b of SIDES) k.box([0, eaves - 0.02, b * z], [2 * x + 0.3, 0.1, 0.08], wood);
    const roof = s.roof === "thatch" ? paint.thatch() : paint.shingles(s.tone);
    if (s.roof === "thatch") k.roof("hip", { at: [0, eaves + 0.02, 0], size: [w, d], rise: h - eaves - 0.16, paint: roof, thickness: 0.14 });
    else k.roof("gable", { at: [0, eaves + 0.04, 0], size: [w - 0.03, d - 0.07], rise: h - eaves - 0.09, paint: roof, thickness: 0.035, gable: wood, ridge: "x", trim: wood });
    sling(k, lookOf(s), [x - 0.09, 1.48], Math.min(1.15, 2 * z - 0.24), 0.52);
  }),

  /** Four posts with rafters or a black steel frame with cloth. */
  pergola: define({ ...LOOK, make: "wood" as "wood" | "steel", curtains: false as boolean, green: false as boolean, frame: "#a8713f" }, (k, { w, d, h }, s) => {
    const steel = s.make === "steel";
    const body = steel ? paint.metal(s.frame) : paint.wood(s.frame);
    const post = steel ? 0.07 : 0.1;
    const over = steel ? 0 : 0.18;
    const [x, z] = [w / 2 - post / 2 - over, d / 2 - post / 2 - over * 0.8];
    for (const a of SIDES) { for (const b of SIDES) { k.box([a * x, 0, b * z], [post, h - (steel ? 0.08 : 0.1), post], body); if (!steel) k.beam([a * x, h - 0.52, b * z], [a * (x - 0.32), h - 0.2, b * z], [0.05, 0.06], body); } k.box([a * x, 1.42, 0], [post * 0.8, 0.09, 2 * z], body); }
    if (steel) {
      for (const b of SIDES) k.box([0, h - 0.08, b * z], [w, 0.08, post], body); for (const a of SIDES) k.box([a * x, h - 0.08, 0], [post, 0.08, d], body);
      for (const a of SIDES) k.box([a * x, 0, 0], [post, 0.05, 2 * z], body);
      k.sheet((u, v) => [(u - 0.5) * 2 * x, h - 0.07 - 0.05 * Math.abs(Math.sin(u * 4 * Math.PI)), (0.5 - v) * 2 * z], paint.fabric(s.cloth), { parts: [16, 1] });
    } else {
      for (const b of SIDES) k.box([0, h - 0.21, b * z], [w - 0.03, 0.11, 0.05], body);
      const n = Math.max(7, Math.round(w / 0.3));
      k.slats([-w / 2 + 0.025, h - 0.05, -d / 2], [-w / 2 + 0.025, h - 0.05, d / 2], [(w - 0.05) / (n - 1), 0, 0], n, [0.045, 0.1], body);
    }
    if (s.curtains) for (const a of SIDES) k.sheet((u, v) => { const tie = 1 - 0.55 * Math.exp(-(((v - 0.42) / 0.16) ** 2)); return [a * (x - post * 0.2) + 0.03 * Math.sin(u * 5 * TURN), 0.04 + v * (h - 0.14), -z + 0.05 + u * 0.5 * tie]; }, paint.fabric(s.cloth), { parts: [20, 5] });
    if (s.green) for (const a of SIDES) { k.plant([a * x, 0, -z + 0.12], "lavender", { spread: 0.4, height: 0.5 }); }
    sling(k, lookOf(s), [x - post / 2 - 0.03, 1.47], Math.min(1.15, 2 * z - post - 0.1), 0.52);
  }),

  /** A timber or steel frame like a goal, or like the edges of a box. */
  frame: define({ ...LOOK, box: false as boolean, steel: false as boolean, tone: "#c08f58" }, (k, { w, d, h }, s) => {
    const body = s.steel ? paint.metal(s.tone) : paint.wood(s.tone);
    const t = s.steel ? 0.06 : 0.1;
    const x = w / 2 - t / 2;
    const y = s.box ? h - t - 0.07 : Math.min(1.5, h - 0.35);
    if (s.box) {
      for (const a of SIDES) { for (const b of SIDES) k.box([a * x, 0, b * (d / 2 - t / 2)], [t, h, t], body); for (const v of [0, h - t]) k.box([a * x, v, 0], [t, t, d - 2 * t], body); }
      for (const b of SIDES) for (const v of [0, h - t]) if (v || b < 0) k.box([0, v, b * (d / 2 - t / 2)], [w - 2 * t, t, t], body);
    } else {
      for (const a of SIDES) { k.box([a * x, 0.08, 0], [t, h - 0.18, t], body); k.box([a * x, 0, 0], [t, 0.08, d], body); for (const z of SIDES) k.beam([a * x, 0.06, z * d * 0.4], [a * x, h * 0.4, z * 0.04], [0.06, 0.06], body); k.beam([a * (x - 0.02), h - 0.5, 0], [a * (x - 0.4), h - 0.1, 0], [0.06, 0.07], body); }
      k.box([0, h - 0.1, 0], [w, 0.1, t], body);
    }
    sling(k, lookOf(s), [x - t / 2 - 0.02, y], d * 0.9 - 0.09, 0.42);
    if (!s.box) k.sheet((u, v) => { const x2 = (u - 0.5) * w * 0.72; return [x2, h - 0.06 - 0.42 * Math.abs(v - 0.5) * 2 + 0.1 * (1 - Math.abs(2 * v - 1)), (0.5 - v) * d]; }, paint.fabric(s.stripe), { parts: [4, 8] });
  }),

  /** Two crossed pairs of legs with a pole on top. */
  "folding-stand": define({ ...LOOK, make: "wood" as "wood" | "log", wood: "#c79a63" }, (k, { w, d, h }, s) => {
    const log = s.make === "log";
    const wood = log ? paint.roughWood(s.wood) : paint.wood(s.wood);
    const r = log ? 0.055 : 0.03;
    const x = w / 2 - (log ? 0.32 : 0.12);
    const over = 0.12;
    const cross = h - 0.16;
    for (const a of SIDES) {
      for (const b of SIDES) { const f: At = [a * x + b * r * 0.8, 0, b * (d / 2 - r)]; const q = (h - 0.005) / cross; k.pole(f, [f[0], h - 0.005, f[2] * (1 - q)], r, wood, { sides: 9, ends: paint.logEnd() }); }
      k.pole([a * x, h * 0.3, -d * 0.36], [a * x, h * 0.3, d * 0.36], r * 0.75, wood);
      if (log) k.tube(Array.from({ length: 9 }, (_, j): At => { const g = (j / 9) * TURN; return [a * x + Math.sin(g) * 0.1, cross, Math.cos(g) * 0.075]; }), 0.018, paint.ropes(), { closed: true });
    }
    k.pole([-w / 2, cross + r * 1.6 - (log ? 0.02 : 0), 0], [w / 2, cross + r * 1.6 - (log ? 0.02 : 0), 0], r * 1.05, wood, { sides: 10, ends: paint.logEnd() });
    for (const a of SIDES) k.rope([a * (x - over), cross + r, 0], [a * (x - over), cross - 0.12, 0], paint.ropes(), { radius: 0.014 });
    sling(k, lookOf(s), [x - over, cross - 0.1], d * (log ? 0.62 : 0.72), log ? 0.45 : 0.3);
  }),

  /** One hammock above the other. */
  bunk: define({ ...LOOK, wood: "#8a4b2c", second: "#d9a441" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const x = w / 2 - 0.07;
    for (const e of SIDES) {
      for (const z of SIDES) k.beam([e * x, 0, z * (d / 2 - 0.06)], [e * x, h - 0.12, z * 0.12], [0.09, 0.09], wood);
      for (const y of [0.14, 0.95, h - 0.2]) k.box([e * x, y, 0], [0.07, 0.1, 2 * ((d / 2 - 0.06) + (0.12 - d / 2 + 0.06) * (y / (h - 0.12))) + 0.06], wood);
    }
    k.box([0, h - 0.12, 0], [w, 0.12, 0.32], wood);
    sling(k, lookOf(s), [x - 0.06, 1.0], d * 0.7, 0.36);
    sling(k, { bed: s.bed, cloth: s.cloth, stripe: s.second, pillow: s.second }, [x - 0.06, h - 0.16], d * 0.62, 1.22);
    for (let i = 0; i < 6; i++) k.pole([w / 2 - 0.02, 0.36 + i * 0.27, -0.2], [w / 2 - 0.02, 0.36 + i * 0.27, 0.2], 0.016, wood, { sides: 6 });
  }),

  /** Three posts: two hammocks that meet at the middle one. */
  vee: define({ ...LOOK, second: "#c9643f", wood: "#b98a55" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const [bx, bz] = [w / 2 - 0.09, d / 2 - 0.09];
    const y = Math.min(1.5, h - 0.3);
    for (const [x, z] of [[-bx, bz], [bx, bz], [0, -bz]] as const) { k.pole([x, 0, z], [x, h, z], [0.09, 0.075], wood, { sides: 12, ends: paint.logEnd() }); k.within([x, 0, z], 0, () => strap(k, 0, y, 0.083, z > 0 ? -Math.sign(x) : 1)); }
    const long = Math.hypot(bx, 2 * bz);
    for (const e of SIDES) k.within([(e * bx) / 2, 0, 0], e > 0 ? -Math.atan2(2 * bz, bx) : Math.atan2(2 * bz, bx), () => sling(k, { ...lookOf(s), stripe: e > 0 ? s.stripe : s.second, pillow: e > 0 ? s.stripe : s.second }, [long / 2 - 0.12, y], 0.95, 0.52));
    k.lathe([0, 0, bz * 0.72], [[0.24, 0], [0.22, 0.05], [0.22, 0.36]], paint.bark(), { sides: 14 }); k.lathe([0, 0.36, bz * 0.72], [[0.22, 0], [0, 0.0001]], paint.logEnd(), { sides: 14 });
  }),

  /** A tied-up tarp over a hammock, as on a camp. */
  camp: define({ ...LOOK, tarp: "#6f7f5a", gauze: false as boolean, wood: "#a9794c" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const x = w / 2 - 0.08;
    for (const e of SIDES) { k.pole([e * x, 0, 0], [e * x, h, 0], [0.065, 0.055], wood, { sides: 10, ends: paint.logEnd() }); strap(k, e * x, 1.3, 0.062, -e); }
    const ridge = h - 0.12;
    k.rope([-x, ridge, 0], [x, ridge, 0], paint.ropes(), { radius: 0.008, parts: 1 });
    const edge = 1.22;
    const long = x * 0.86;
    if (!s.gauze) k.sheet((u, v) => { const q = 1 - 2 * v; const p = (u - 0.5) * 2; const bite = 1 - 0.1 * (1 - p * p) * Math.abs(q); const out = 1 - 0.12 * (1 - q * q) * Math.abs(p) ** 3; return [p * long * out, ridge + 0.006 - (ridge - edge) * Math.abs(q) * bite, q * (d / 2 - 0.16) * bite]; }, paint.fabric(s.tarp), { parts: [8, 8] });
    if (!s.gauze) for (const a of SIDES) for (const b of SIDES) { k.rope([a * long, edge, b * (d / 2 - 0.16)], [a * (long + 0.1), 0.05, b * (d / 2 - 0.02)], paint.ropes("#efe6d2"), { radius: 0.005, sides: 4, parts: 1 }); k.pole([a * (long + 0.1), 0, b * (d / 2 - 0.012)], [a * (long + 0.1), 0.14, b * (d / 2 - 0.03)], 0.011, wood, { sides: 5 }); }
    if (s.gauze) {
      const net = (t: number, a: number): At => { const q = 0.06 + 0.94 * (1 - Math.abs(t) ** 4); const low = 0.62 + 0.62 * t * t; return [t * x * 0.74, low + (1 - Math.abs(a) ** 1.7) * (ridge - 0.05 - low) * (0.55 + 0.45 * q), Math.sign(a) * Math.abs(a) ** 0.8 * (d / 2 - 0.02) * q]; };
      k.sheet((u, v) => net((v - 0.5) * 2, (u - 0.5) * 2), paint.net("#f0ead8"), { parts: [14, 12] });
      for (const a of SIDES) k.tube(Array.from({ length: 13 }, (_, i) => net(i / 6 - 1, a)), 0.01, paint.fabric("#f0ead8"), { sides: 5 });
      for (const t of [-0.6, 0, 0.6]) { const [px, py] = net(t, 0); k.rope([px, py, 0], [px, ridge, 0], paint.ropes("#efe6d2"), { radius: 0.006, parts: 1 }); }
    }
    sling(k, lookOf(s), [x - 0.16, 1.28], Math.min(1.05, d * 0.6), 0.55);
  }),

  /** A curved lounger that hangs under a round sunshade. */
  "hanging-lounger": define({ shade: "round" as "round" | "roof", frame: "#3a3e41", cloth: "#e6ddca", accent: "#4f7f8c" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const cloth = paint.fabric(s.cloth);
    const [bz, x0] = [d / 2 - 0.04, w / 2];
    const back = -bz;
    for (const e of SIDES) { k.tube([[e * x0 * 0.62, 0.03, bz], [e * x0 * 0.5, 0.03, 0], [e * 0.05, 0.03, back]], 0.03, pipe, { sides: 8, curve: 3 }); }
    k.tube([[0, 0.03, back], [0, h * 0.4, back], [0, h * 0.74, back + 0.07], [0, h - 0.23, back * 0.6], [0, h - 0.08, 0]], 0.036, pipe, { sides: 9, curve: 3 });
    k.pole([-x0 * 0.55, 0.03, back * 0.3], [x0 * 0.55, 0.03, back * 0.3], 0.022, pipe);
    const line = (t: number): Flat => [(t - 0.5) * (w - 0.08), 0.5 + 0.5 * (2 * t - 0.96) ** 2 * (t < 0.5 ? 1.15 : 0.42)];
    const deep = 0.33;
    for (const z of SIDES) k.tube(Array.from({ length: 11 }, (_, i): At => { const [x, y] = line(i / 10); return [x, y, z * deep]; }), 0.02, pipe, { sides: 7 });
    for (const t of [0, 0.25, 0.5, 0.75, 1]) { const [x, y] = line(t); k.pole([x, y, -deep], [x, y, deep], 0.016, pipe); }
    k.sheet((u, v) => { const [x, y] = line(0.01 + 0.98 * u); return [x, y + 0.095 + 0.012 * Math.sin(u * 7 * TURN), (0.5 - v) * 2 * (deep - 0.01)]; }, cloth, { parts: [28, 2], thickness: 0.085 });
    const [px, py] = line(0.12);
    k.cushion([px, py + 0.1, 0], [0.28, 0.1, 0.5], paint.fabric(s.accent), { turn: [0, 0, -0.62] });
    for (const [t, q] of [[0.14, 0], [0.8, 0]] as const) for (const z of SIDES) { const [x, y] = line(t); k.rope([x, y + q, z * deep], [0, h - 0.13, 0], paint.steel(), { radius: 0.007, sides: 4, parts: 1 }); }
    if (s.shade === "round") {
      const [cx, r] = [0, Math.min(0.72, d / 2 - 0.02)];
      k.lathe([cx, h - 0.3, 0.0], [[r, 0], [r * 0.72, 0.13], [r * 0.38, 0.24], [0.02, 0.29], [0, 0.3]], paint.fabric(s.accent), { sides: 16 }); k.lathe([cx, h - 0.31, 0], [[0, 0.29], [0.02, 0.28], [r * 0.38, 0.23], [r * 0.72, 0.12], [r, 0.0]], paint.fabric(s.accent), { sides: 16 });
      k.sheet((u, v) => { const a = u * TURN; return [cx + Math.sin(a) * (r + 0.002), h - 0.3 - (1 - v) * (0.06 + 0.05 * Math.abs(Math.sin(a * 8))), Math.cos(a) * (r + 0.002)]; }, cloth, { parts: [48, 1] });
    } else { awning(k, [w * 0.8, d * 0.96], h - 0.2, 0.19, s.accent, s.cloth); for (const z of [-0.4, 0.4]) k.pole([-w * 0.4, h - 0.2 + 0.18 * (1 - (2 * z / 0.96) ** 2) - 0.035, z * d], [w * 0.4, h - 0.2 + 0.18 * (1 - (2 * z / 0.96) ** 2) - 0.035, z * d], 0.014, pipe); }
  }),

  /** One post, bent over, that carries a chair of cloth. */
  "chair-stand": define({ seat: "cloth" as Seat, make: "ring" as "ring" | "wood", frame: "#3a3e41", cloth: "#efe6d2", accent: "#c9643f" }, (k, { w, d, h }, s) => {
    const [bx, bz] = [w / 2 - 0.03, d / 2 - 0.03];
    if (s.make === "ring") {
      const pipe = paint.metal(s.frame);
      k.tube(Array.from({ length: 24 }, (_, i): At => { const a = (i / 24) * TURN; return [Math.sin(a) * bx, 0.022, Math.cos(a) * bz]; }), 0.028, pipe, { closed: true, sides: 7 });
      k.pole([-bx, 0.03, 0], [bx, 0.03, 0], 0.02, pipe);
      k.tube([[0, 0.02, -bz], [0, h * 0.35, -bz + 0.01], [0, h * 0.75, -bz * 0.88], [0, h - 0.035, -bz * 0.45], [0, h - 0.04, 0.02], [0, h - 0.13, 0.07]], 0.032, pipe, { sides: 9, curve: 4 });
    } else {
      const wood = paint.wood(s.frame);
      for (const e of SIDES) {
        k.beam([e * bx * 0.9, 0.04, bz], [0.05 * e, 0.04, -bz + 0.04], [0.07, 0.08], wood);
        bow(k, Array.from({ length: 11 }, (_, i): At => { const t = i / 10; const a = t * 1.95; return [e * 0.05, 0.05 + (h - 0.095) * Math.sin(Math.min(Math.PI / 2, a * 0.86)) ** 0.95, -bz + 0.05 + (bz + 0.06) * (1 - Math.cos(a * 0.82))]; }), [0.035, 0.08], wood);
      }
      k.box([0, 0, bz * 0.25], [w * 0.72, 0.07, 0.07], wood); k.box([0, 0, bz], [w, 0.07, 0.06], wood);
      for (const t of [0.3, 0.62]) k.box([0, h * t, -bz + 0.05 + (t > 0.5 ? 0.12 : 0.02)], [0.14, 0.06, 0.06], wood);
    }
    k.chain([0, h - 0.09, 0.05], [0, h - 0.24, 0.05], paint.chains(), 0.035);
    chair(k, s.seat, [0, h - 0.24, 0.05], 0.45, Math.min(0.95, w - 0.16), s.cloth, s.accent);
  }),

  /** Three or four slanted poles, tied on top, with a chair between them. */
  "pole-tripod": define({ seat: "cloth" as Seat, poles: 3, tent: false as boolean, wood: "#c08f58", cloth: "#efe6d2", accent: "#4f7f8c" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const top = h - 0.24;
    const feet: Flat[] = s.poles === 3 ? [[0, -d / 2 + 0.04], [w / 2 - 0.04, d / 2 - 0.04], [-w / 2 + 0.04, d / 2 - 0.04]] : [[-w / 2 + 0.04, -d / 2 + 0.04], [w / 2 - 0.04, -d / 2 + 0.04], [w / 2 - 0.04, d / 2 - 0.04], [-w / 2 + 0.04, d / 2 - 0.04]];
    feet.forEach(([x, z], i) => { const [mx, mz] = [0.035 * Math.sin(i * 2.1 + 1), 0.035 * Math.cos(i * 2.1 + 1)]; const q = (h - 0.012) / top; k.pole([x, 0, z], [x + (mx - x) * q, h - 0.012, z + (mz - z) * q], [0.042, 0.032], wood, { sides: 9, ends: paint.logEnd() }); });
    for (let i = 0; i < 4; i++) k.tube(Array.from({ length: 10 }, (_, j): At => { const a = (j / 10) * TURN; return [Math.sin(a) * 0.09, top - 0.04 + i * 0.026, Math.cos(a) * 0.09]; }), 0.013, paint.ropes(), { closed: true, sides: 5 });
    if (s.tent) for (let i = 0; i < 3; i++) { const [p, q] = [feet[(i + 3) % 4]!, feet[i]!]; if (i === 3) continue; k.sheet((u, v) => { const t = 0.03 + v * 0.93; const y = top * t; const f = (1 - t) * 1.03; const mid = 1 - 0.04 * Math.sin(u * Math.PI); return [(p[0] + (q[0] - p[0]) * u) * f * mid, y, (p[1] + (q[1] - p[1]) * u) * f * mid]; }, paint.fabric(i % 2 ? "#efe6d2" : "#e6dcc4"), { parts: [4, 5] }); }
    k.rope([0, top - 0.02, 0], [0, h - 0.62, 0], paint.ropes(), { radius: 0.014 });
    chair(k, s.seat, [0, h - 0.6, s.poles === 3 ? 0.06 : 0], 0.42, Math.min(0.9, w * 0.52), s.cloth, s.accent);
  }),

  /** A mast with an arm to each side and two chairs. */
  "two-chairs": define({ seat: "cloth" as Seat, frame: "#a8713f", cloth: "#efe6d2", accent: "#5f7f6a", second: "#d08a4a" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.frame);
    const arm = w / 2 - 0.55;
    k.box([0, 0.08, -0.1], [0.12, h - 0.2, 0.12], wood);
    k.box([0, h - 0.12, -0.1], [w - 0.5, 0.12, 0.1], wood);
    for (const e of SIDES) { k.beam([0.05 * e, h - 0.75, -0.1], [e * 0.62, h - 0.12, -0.1], [0.07, 0.08], wood); k.beam([0, 0.06, -0.1], [0, h * 0.42, -0.1], [0.05, 0.05], wood); k.beam([e * w * 0.36, 0.06, -0.1], [e * 0.05, h * 0.36, -0.1], [0.07, 0.07], wood); k.chain([e * arm, h - 0.12, -0.1], [e * arm, h - 0.32, -0.02], paint.chains(), 0.035); chair(k, s.seat, [e * arm, h - 0.32, 0], 0.44, 0.92, s.cloth, e < 0 ? s.accent : s.second); }
    k.box([0, 0, -0.1], [w, 0.08, 0.12], wood); k.box([0, 0, 0], [0.12, 0.08, d], wood);
    for (const z of SIDES) k.beam([0, 0.06, z * d * 0.4], [0, h * 0.3, -0.1 + z * 0.05], [0.07, 0.07], wood);
  }),

  /** A half-moon of slats that rocks, or that hangs in a frame. */
  crescent: define({ rocks: true as boolean, wood: "#c08650", cloth: "#5f7f8c" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const line = (t: number): Flat => { const a = (t - 0.5) * (s.rocks ? 2.5 : 2.0); const r = (w / 2 - 0.02) / Math.sin(s.rocks ? 1.25 : 1); return [Math.sin(a) * r, (1 - Math.cos(a)) * r]; };
    const tall = line(1)[1];
    const base = s.rocks ? 0 : 0.36;
    const fit = s.rocks ? (h - 0.05) / tall : Math.min(1, (h - 0.62) / tall);
    const y = (t: number) => base + line(t)[1] * fit;
    const wide = s.rocks ? d : d - 0.3;
    for (const z of SIDES) for (let i = 0; i < 16; i++) { const [a, b] = [i / 16, (i + 1) / 16]; const p = (t: number, up: number): At => { const e = 0.35 + 0.65 * Math.sin(Math.min(1, t * 1.2 + 0.1, (1 - t) * 1.2 + 0.1) * Math.PI / 2); return [line(t)[0], y(t) + up * 0.13 * e * (s.rocks ? 1 : 0.7), z * (wide / 2 - 0.02)]; }; k.slab([p(a, 0), p(b, 0), p(b, 1), p(a, 1)], 0.036, wood); }
    const n = Math.round(w / 0.085);
    for (let i = 0; i < n; i++) { const t = 0.03 + (i / (n - 1)) * 0.94; const [x] = line(t); const [x1] = line(t + 0.01); k.box([x, y(t) + (s.rocks ? 0.09 : 0.06), 0], [0.055, 0.02, wide - 0.075], wood, { turn: [0, 0, Math.atan2(y(t + 0.01) - y(t), x1 - x)] }); }
    const t = 0.15; const [px] = line(t); k.cushion([px + 0.05, y(t) + 0.13, 0], [0.32, 0.11, wide * 0.62], paint.fabric(s.cloth), { turn: [0, 0, s.rocks ? -0.72 : -0.55] });
    if (!s.rocks) {
      const x = w / 2 - 0.2;
      const pipe = paint.metal();
      for (const z of SIDES) { k.box([0, 0, z * (d / 2 - 0.03)], [w * 0.9, 0.05, 0.05], pipe); for (const e of SIDES) { k.box([e * x, 0.05, z * (d / 2 - 0.03)], [0.05, h - 0.1, 0.05], pipe); k.rope([e * (x - 0.02), h - 0.06, z * (d / 2 - 0.03)], [line(0.5 + e * 0.33)[0], y(0.5 + e * 0.33) + 0.06, z * wide * 0.49], paint.steel(), { radius: 0.008, parts: 1 }); } }
      for (const e of SIDES) { k.box([e * x, h - 0.05, 0], [0.05, 0.05, d], pipe); k.box([e * x, 0, 0], [0.05, 0.05, d - 0.1], pipe); }
    }
  }),

  /** A net to lie on in a raised deck. */
  "net-deck": define({ shape: "square" as "square" | "round", wood: "#a8713f", net: "#efe6d2", cloth: "#5f7f8c" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const cord = paint.ropes(s.net);
    if (s.shape === "square") {
      const b = 0.36;
      for (const z of SIDES) k.within([0, 0, z * (d / 2 - b / 2)], 0, () => k.deck([0, h - 0.03, 0], [w, b], { board: 0.115, gap: 0.006, thick: 0.03 }, wood));
      for (const x of SIDES) k.within([x * (w / 2 - b / 2), 0, 0], 0, () => k.deck([0, h - 0.03, 0], [b, d - 2 * b - 0.01], { board: 0.115, gap: 0.006, thick: 0.03, along: "z" }, wood));
      for (const z of SIDES) { k.box([0, h - 0.17, z * (d / 2 - 0.03)], [w - 0.03, 0.14, 0.03], wood); k.box([0, h - 0.17, z * (d / 2 - b + 0.02)], [w - 2 * b + 0.04, 0.14, 0.04], wood); }
      for (const x of SIDES) { k.box([x * (w / 2 - 0.03), h - 0.17, 0], [0.03, 0.14, d - 0.09], wood); k.box([x * (w / 2 - b + 0.02), h - 0.17, 0], [0.04, 0.14, d - 2 * b], wood); }
      for (const x of [-1, 0, 1]) for (const z of SIDES) k.box([x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)], [0.1, h - 0.03, 0.1], wood);
      const [nw, nd] = [w - 2 * b - 0.16, d - 2 * b - 0.16];
      const y = h - 0.09;
      const at = (u: number, v: number): At => [(u - 0.5) * nw, y - 0.1 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), (0.5 - v) * nd];
      k.sheet(at, paint.net(s.net), { parts: [8, 8] });
      k.tube([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], 0.018, cord, { closed: true });
      for (let i = 0; i < 7; i++) { const t = (i + 0.5) / 7; for (const e of SIDES) { k.rope([(t - 0.5) * nw, y, (e * nd) / 2], [(t - 0.5) * nw + 0.05, y + 0.02, e * (nd / 2 + 0.085)], cord, { radius: 0.007, sides: 4, parts: 1 }); k.rope([(e * nw) / 2, y, (t - 0.5) * nd], [e * (nw / 2 + 0.085), y + 0.02, (t - 0.5) * nd + 0.05], cord, { radius: 0.007, sides: 4, parts: 1 }); } }
      k.cushion([-nw * 0.3, y - 0.05, -nd * 0.12], [0.42, 0.13, 0.42], paint.fabric(s.cloth), { turn: [0, 0.3, 0] }); k.cushion([-nw * 0.26, y - 0.06, nd * 0.24], [0.4, 0.13, 0.4], paint.fabric("#d9c9a8"), { turn: [0, -0.2, 0] });

    } else {
      const [r, y] = [w / 2 - 0.05, h * 0.62];
      const pt = (a: number, q: number, up: number): At => [Math.sin(a) * q, up, Math.cos(a) * q * (d / w)];
      k.tube(Array.from({ length: 28 }, (_, i) => pt((i / 28) * TURN, r, y)), 0.045, wood, { closed: true, sides: 8 });
      k.around(6, r * 0.9, ([x, , z], a) => { k.pole([x, 0, (z * d) / w], pt(a, r * 0.995, y), [0.045, 0.04], wood, { sides: 8 }); }, Math.PI / 6);
      k.sheet((u, v) => { const q = 1 - 0.99 * v; const [x, , z] = pt(u * TURN, r * 0.92 * q, 0); return [x, y - 0.2 * (1 - q * q), z]; }, paint.net(s.net), { parts: [24, 5] });
      k.tube(Array.from({ length: 24 }, (_, i) => pt((i / 24) * TURN, r * 0.92, y)), 0.016, cord, { closed: true, sides: 5 });
      for (let i = 0; i < 24; i++) k.rope(pt((i / 24) * TURN, r * 0.92, y), pt(((i + 0.5) / 24) * TURN, r, y), cord, { radius: 0.008, sides: 4, parts: 1 });
      const back = Array.from({ length: 13 }, (_, i): At => { const a = Math.PI * (0.62 + (i / 12) * 0.76); return pt(a, r, y + (h - y - 0.04) * Math.sin((i / 12) * Math.PI) ** 0.5); });
      k.tube(back, 0.035, wood, { sides: 8 });
      k.sheet((u, v) => { const a = Math.PI * (0.64 + u * 0.72); return pt(a, r, y + (h - y - 0.05) * v * Math.sin(Math.min(0.97, Math.max(0.03, u)) * Math.PI) ** 0.5); }, paint.net(s.net), { parts: [12, 3] });
      for (const [a, c] of [[Math.PI * 0.85, s.cloth], [Math.PI * 1.12, "#d9c9a8"]] as const) { const p = pt(a, r * 0.66, y - 0.09); k.cushion(p, [0.46, 0.38, 0.14], paint.fabric(c), { turn: [0.3, a, 0], puff: 0.05 }); }
    }
  }),

  /** A woven half-shell on two bent arms. */
  "wicker-boat": define({ weave: "#a07a50", frame: "#3a3e41", cloth: "#efe6d2", accent: "#7c8f76" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const cane = paint.rattan(s.weave);
    const x = w / 2 - 0.03;
    const low = 0.3;
    const half = w * 0.36;
    for (const e of SIDES) { k.tube([[e * x * 0.55, 0.03, d / 2 - 0.03], [e * x * 0.62, 0.03, 0], [e * x * 0.55, 0.03, -d / 2 + 0.03]], 0.03, pipe, { sides: 8, curve: 3 }); k.tube([[0, 0.05, 0], [e * x * 0.62, 0.05, 0], [e * x * 0.97, 0.3, 0], [e * x, h * 0.7, 0], [e * x * 0.9, h - 0.045, 0], [e * x * 0.76, h - 0.04, 0]], 0.03, pipe, { sides: 8, curve: 3 }); }
    const at = (t: number, g: number): At => { const q = (1 - Math.abs(t) ** 2.4) ** 0.6; const y = low + 0.42 * Math.abs(t) ** 2.2; return [t * half, y + 0.42 * (1 - Math.sin(g * Math.PI) ** 0.8) * (0.35 + 0.65 * q), -Math.cos(g * Math.PI) * (d / 2 - 0.022) * q]; };
    k.sheet((u, v) => at((u - 0.5) * 1.98, 0.004 + v * 0.992), cane, { parts: [18, 12] });
    for (const g of [0.004, 0.996]) k.tube(Array.from({ length: 17 }, (_, i) => at((i / 8 - 1) * 0.99, g)), 0.022, cane, { sides: 6 });
    for (const e of SIDES) for (const g of [0.004, 0.996]) k.rope(at(e * 0.7, g), [e * x * 0.76, h - 0.05, 0], paint.ropes(), { radius: 0.01, parts: 1 });
    k.sheet((u, v) => { const t = (u - 0.5) * 1.5; const q = (1 - Math.abs(t) ** 2.4) ** 0.6; return [t * half, low + 0.42 * Math.abs(t) ** 2.2 + 0.19, (0.5 - v) * 2 * (d / 2 - 0.15) * q * 0.72]; }, paint.fabric(s.cloth), { parts: [14, 3], thickness: 0.08 });
    k.cushion([-half * 0.62, low + 0.28, 0], [0.26, 0.12, d * 0.44], paint.fabric(s.accent), { turn: [0, 0, -0.6] }); k.cushion([-half * 0.44, low + 0.22, 0.05], [0.24, 0.1, 0.34], paint.fabric("#d9b98a"), { turn: [0, 0.2, -0.4] });
  }),

  /** Posts that stand in two large planters. */
  planters: define({ ...LOOK, box: "wood" as "wood" | "corten", plant: "lavender" as "lavender" | "grass", wood: "#9d8f7c" }, (k, { w, d, h }, s) => {
    const tub = Math.min(0.6, w * 0.16);
    const tall = 0.5;
    const x = w / 2 - tub / 2;
    const wood = paint.wood(s.wood);
    const y = Math.min(1.45, h - 0.2);
    for (const e of SIDES) k.within([e * x, 0, 0], 0, () => {
      const z = d / 2;
      if (s.box === "wood") { for (const b of SIDES) { k.wall([-tub / 2, 0, b * (z - 0.015)], [tub / 2, 0, b * (z - 0.015)], tall - 0.03, { lie: true, board: 0.11, gap: 0.008, thick: 0.03 }, wood); k.wall([b * (tub / 2 - 0.015), 0, -z + 0.03], [b * (tub / 2 - 0.015), 0, z - 0.03], tall - 0.03, { lie: true, board: 0.11, gap: 0.008, thick: 0.03 }, wood); k.box([0, tall - 0.03, b * (z - 0.05)], [tub, 0.03, 0.1], wood); k.box([b * (tub / 2 - 0.05), tall - 0.03, 0], [0.1, 0.03, d - 0.2], wood); } }
      else { const body = paint.rustedSteel(); const t = 0.02; for (const b of SIDES) { k.box([0, 0, b * (z - t / 2)], [tub, tall, t], body); k.box([b * (tub / 2 - t / 2), 0, 0], [t, tall, d - 2 * t], body); } }
      k.box([0, tall - 0.14, 0], [tub - 0.05, 0.08, d - 0.05], paint.soil());
      k.box([-e * (tub / 2 - 0.12), 0.02, 0], [0.1, h - 0.02, 0.1], s.box === "wood" ? wood : paint.metal());
      for (const b of SIDES) k.plant([e * 0.06, tall - 0.08, b * (z - 0.28)], s.plant === "grass" || b * e < 0 ? s.plant : "trailing", { spread: 0.46, height: 0.42 });
    });
    const inner = x - tub / 2 + 0.07;
    for (const e of SIDES) k.pole([e * inner, y, 0], [e * (inner - 0.06), y, 0], 0.009, paint.metal(), { sides: 6 });
    sling(k, lookOf(s), [inner - 0.04, y], d * 0.88, 0.5);
  }),

  /** A lattice wall behind and two short sides. */
  lattice: define({ ...LOOK, wood: "#efece4" }, (k, { w, d, h }, s) => {
    const wood = paint.paintedWood(s.wood);
    const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
    for (const a of SIDES) for (const b of SIDES) { k.box([a * x, 0, b * z], [0.09, h - 0.03, 0.09], wood); k.box([a * x, h - 0.03, b * z], [0.1, 0.03, 0.1], wood); }
    const panel = (long: number, cross: number) => {
      for (const y of [0.18, h - 0.14]) k.box([0, y, 0], [long, 0.07, 0.04], wood);
      const [low, tall] = [0.25, h - 0.39];
      const cut = (c: number, e: 1 | -1) => { const pts: At[] = []; for (const [px, py] of [[-long / 2, (-long / 2) * e + c], [long / 2, (long / 2) * e + c]] as const) { let [qx, qy] = [px, py]; if (qy < 0) { qx = (0 - c) / e; qy = 0; } if (qy > tall) { qx = (tall - c) / e; qy = tall; } pts.push([qx, low + qy, e * 0.007]); } return pts; };
      for (const e of SIDES) for (let i = 0; i < cross; i++) { const c = ((i + 0.5) / cross) * (tall + long) - long / 2; const [a, b] = cut(c, e); if (Math.hypot(a![0] - b![0], a![1] - b![1]) > 0.1) k.beam(a!, b!, [0.03, 0.012], wood); }
    };
    k.within([0, 0, -z], 0, () => panel(2 * x - 0.09, 17));
    for (const a of SIDES) k.within([a * x, 0, 0], Math.PI / 2, () => { for (const y of [0.18, h - 0.14, 1.36]) k.box([0, y, 0], [2 * z - 0.09, 0.08, 0.05], wood); });
    for (const a of SIDES) k.plant([a * (x - 0.28), 0, -z + 0.2], "hosta", { spread: 0.46, height: 0.4 });
    sling(k, lookOf(s), [x - 0.07, 1.4], Math.min(1.1, 2 * z - 0.3), 0.5);
  }),

  /** A net pulled out between three posts. */
  triangle: define({ wood: "#a9794c", net: "#4f7f8c", cloth: "#efe6d2" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const [x, z] = [w / 2 - 0.08, d / 2 - 0.08];
    const y = 0.72;
    const feet: At[] = [[-x, 0, z], [x, 0, z], [0, 0, -z]];
    for (const [a, , b] of feet) { k.pole([a, 0, b], [a, h, b], [0.08, 0.065], wood, { sides: 11, ends: paint.logEnd() }); k.within([a, 0, b], 0, () => k.lathe([0, y - 0.03, 0], [[0.074, 0], [0.084, 0.004], [0.084, 0.066], [0.074, 0.07]], paint.fabric("#c96a3a"), { sides: 11 })); }
    const mid: Flat = [0, z - (2 * z) * 0.36];
    const point = (i: number, t: number): Flat => { const [p, q] = [feet[i % 3]!, feet[(i + 1) % 3]!]; const pull = 0.3 * Math.sin(t * Math.PI); const f = 0.86; const [a, b] = [p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t]; return [mid[0] + (a - mid[0]) * f * (1 - pull), mid[1] + (b - mid[1]) * f * (1 - pull)]; };
    for (let i = 0; i < 3; i++) {
      k.sheet((u, v) => { const [a, b] = point(i, u); const q = 1 - 0.98 * v; return [mid[0] + (a - mid[0]) * q, y - 0.16 * (1 - q * q), mid[1] + (b - mid[1]) * q]; }, paint.net(s.net), { parts: [8, 6] });
      k.tube(Array.from({ length: 9 }, (_, j): At => { const [a, b] = point(i, j / 8); return [a, y, b]; }), 0.022, paint.fabric("#c96a3a"), { sides: 6 });
      const [a, b] = point(i, 0); k.rope([a, y, b], [feet[i]![0] * 0.98, y, feet[i]![2] * 0.98], paint.ropes(), { radius: 0.014, parts: 1 });
    }
    k.cushion([-0.25, y - 0.13, 0.2], [0.46, 0.13, 0.46], paint.fabric(s.cloth), { turn: [0, 0.4, 0] }); k.cushion([0.35, y - 0.12, 0.28], [0.42, 0.13, 0.42], paint.fabric("#d9a441"), { turn: [0, -0.3, 0] });

    k.lathe([x * 0.2, 0, z * 0.95], [[0.19, 0], [0.17, 0.05], [0.17, 0.34]], paint.bark(), { sides: 12 }); k.lathe([x * 0.2, 0.34, z * 0.95], [[0.17, 0], [0, 0.0001]], paint.logEnd(), { sides: 12 });
  }),

  /** Two posts on a low wooden deck with a step. */
  platform: define({ ...LOOK, wood: "#8f8a80", post: "#33383d" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const deep = d - 0.32;
    const z0 = -d / 2 + deep / 2;
    k.within([0, 0, z0], 0, () => { k.deck([0, 0.17, 0], [w, deep], { board: 0.14, gap: 0.008, thick: 0.03, along: "z" }, wood); for (const b of SIDES) k.box([0, 0, b * (deep / 2 - 0.03)], [w - 0.04, 0.17, 0.04], wood); for (const a of SIDES) k.box([a * (w / 2 - 0.03), 0, 0], [0.04, 0.17, deep - 0.1], wood); });
    k.box([0, 0, d / 2 - 0.17], [w * 0.4, 0.09, 0.34], wood);
    const x = w / 2 - 0.14;
    const y = Math.min(1.6, h - 0.15);
    const pipe = paint.metal(s.post);
    for (const e of SIDES) { k.box([e * x, 0.2, z0], [0.09, h - 0.2, 0.09], pipe); k.box([e * x, 0.2, z0], [0.2, 0.012, 0.2], pipe); }
    k.within([0, 0, z0], 0, () => sling(k, lookOf(s), [x - 0.07, y], Math.min(1.15, deep - 0.12), 0.68));
    k.lathe([w * 0.36, 0.2, z0 - deep * 0.3], [[0.13, 0], [0.17, 0.32], [0.18, 0.34], [0.15, 0.34], [0.14, 0.28], [0, 0.28]], paint.concrete(), { sides: 16 }); k.plant([w * 0.36, 0.48, z0 - deep * 0.3], "grass", { spread: 0.46, height: 0.5 });
    k.box([-w * 0.12, 0.2, z0 + deep * 0.36], [0.3, 0.3, 0.26], wood);
  }),
};
