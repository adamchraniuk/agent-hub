import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const TURN = Math.PI * 2;

/** A place on the line of a lounger as seen from its side: height and depth. Lines go from the head to the feet. */
type Spot = readonly [y: number, z: number];
interface Point { y: number; z: number; /** The turn around x that lays a board along the line. */ lean: number }

/** The point at `t` from 0 to 1 of the length of a line of straight pieces. */
function along(line: readonly Spot[]): (t: number) => Point {
  const long = line.slice(1).map(([y, z], i) => Math.hypot(y - line[i]![0], z - line[i]![1]));
  const all = long.reduce((a, b) => a + b, 0);
  return (t) => {
    let left = Math.min(1, Math.max(0, t)) * all;
    let i = 0;
    while (i < long.length - 1 && left > long[i]!) left -= long[i++]!;
    const [[y0, z0], [y1, z1]] = [line[i]!, line[i + 1]!];
    const q = left / long[i]!;
    return { y: y0 + (y1 - y0) * q, z: z0 + (z1 - z0) * q, lean: -Math.atan2(y1 - y0, z1 - z0) };
  };
}
/** The same line with its corners rounded. */
function rounded(line: readonly Spot[], parts = 5): Spot[] {
  const at = (i: number) => line[Math.min(line.length - 1, Math.max(0, i))]!;
  const out: Spot[] = [];
  for (let i = 0; i + 1 < line.length; i++) for (let j = 0; j < parts; j++) {
    const t = j / parts;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const mix = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
    out.push([mix(0), mix(1)]);
  }
  return [...out, line[line.length - 1]!];
}
const lengthOf = (line: readonly Spot[]) => line.slice(1).reduce((sum, [y, z], i) => sum + Math.hypot(y - line[i]![0], z - line[i]![1]), 0);

/** Slats across the line, each lying on it. */
function crossSlats(k: Kit, line: readonly Spot[], wide: number, { board = 0.07, gap = 0.014, thick = 0.02 }: { board?: number; gap?: number; thick?: number }, p: Paint) {
  const n = Math.round(lengthOf(line) / (board + gap));
  const at = along(line);
  for (let i = 0; i < n; i++) { const { y, z, lean } = at((i + 0.5) / n); k.box([0, y, z], [wide, thick, board], p, { turn: [lean, 0, 0] }); }
}
/** A rail or pipe on each side, along the line. */
function edges(k: Kit, line: readonly Spot[], x: number, r: number, p: Paint, drop = 0) {
  for (const e of [-1, 1]) k.tube(line.map(([y, z]): At => [e * x, y - drop, z]), r, p, { sides: 6 });
}
/** Cloth or weave along the line, hanging a little between its sides. */
function skin(k: Kit, line: readonly Spot[], wide: number, p: Paint, { sag = 0.02, parts = 16, stripe, thickness }: { sag?: number; parts?: number; stripe?: Paint; thickness?: number } = {}) {
  const at = along(line);
  k.sheet((u, v) => { const { y, z, lean } = at(v); const low = sag * Math.sin(u * Math.PI); return [(0.5 - u) * wide, y - low * Math.cos(lean), z - low * Math.sin(lean)]; }, p, { parts: [stripe ? 7 : 3, parts], stripe, thickness });
}
/** A cushion on each straight piece of the line. */
function pads(k: Kit, line: readonly Spot[], wide: number, thick: number, p: Paint, puff = 0.04) {
  line.slice(1).forEach(([y1, z1], i) => {
    const [y0, z0] = line[i]!;
    k.cushion([0, (y0 + y1) / 2, (z0 + z1) / 2], [wide, thick, Math.hypot(y1 - y0, z1 - z0) - 0.008], p, { turn: [-Math.atan2(y1 - y0, z1 - z0), 0, 0], puff });
  });
}
function pillow(k: Kit, line: readonly Spot[], wide: number, up: number, p: Paint) {
  const { y, z, lean } = along(line)(0.13);
  k.cushion([0, y + up * Math.cos(lean), z + up * Math.sin(lean)], [wide, 0.09, 0.24], p, { turn: [lean, 0, 0], puff: 0.12 });
}
/** A half-round sunshade over the head. */
function hood(k: Kit, wide: number, [y, z]: Spot, r: number, cloth: Paint, pipe: Paint, from = 0.5, to = 2.1) {
  k.sheet((u, v) => { const a = from + v * (to - from); return [(0.5 - u) * wide, y + Math.sin(a) * r, z - Math.cos(a) * r]; }, cloth, { parts: [4, 9] });
  for (const e of [-1, 1]) {
    k.tube(Array.from({ length: 8 }, (_, i): At => { const a = from + (i / 7) * (to - from); return [(e * wide) / 2, y + Math.sin(a) * r, z - Math.cos(a) * r]; }), 0.008, pipe, { sides: 5 });
    for (const a of [from, (from + to) / 2, to]) k.pole([(e * wide) / 2, y, z], [(e * wide) / 2, y + Math.sin(a) * r, z - Math.cos(a) * r], 0.007, pipe, { sides: 5 });
  }
}
function parasol(k: Kit, x: number, z: number, r: number, h: number, cloth: Paint, pole: Paint) {
  k.within([x, 0, z], 0, () => {
    const eaves = h - r * 0.4;
    const grow = 1 / Math.cos(Math.PI / 8);
    k.lathe([0, 0, 0], [[r * grow, eaves - 0.09], [r * grow, eaves], [r * 0.55, eaves + (h - eaves) * 0.55], [0.02, h - 0.03]], cloth, { sides: 8, turn: Math.PI / 8, facets: true });
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TURN; k.beam([0, h - 0.06, 0], [Math.sin(a) * r, eaves - 0.01, Math.cos(a) * r], [0.012, 0.012], pole); }
    k.pole([0, 0.05, 0], [0, h, 0], 0.02, pole);
    k.lathe([0, 0, 0], [[0.22, 0], [0.22, 0.04], [0.18, 0.06], [0.035, 0.065], [0.03, 0.2], [0.02, 0.2]], paint.concrete("#8f8d88"), { sides: 14 });
  });
}

/** The usual line: a raised back and a level bed. `rise` is how high the head is. */
const bed = (d: number, h: number, seat: number, hinge = -0.12): Spot[] => [[h, -d / 2], [seat, d * hinge], [seat, d / 2]];

/** One wooden lounger around 0. */
function woodenBed(k: Kit, [w, d, h]: [number, number, number], { wood, wheels, soft, arms }: { wood: Paint; wheels: boolean; soft: Paint | null; arms: boolean }) {
  const seat = 0.31;
  const lift = soft ? 0.066 : 0.02;
  const t = 0.034;
  const hinge = -d * 0.12;
  for (const e of [-1, 1]) {
    const x = e * (w / 2 - t / 2);
    k.beam([x, seat - 0.05, -d / 2 + 0.16], [x, seat - 0.05, d / 2 - 0.004], [t, 0.085], wood);
    k.box([e * (w / 2 - 0.06), 0, d / 2 - 0.2], [0.05, seat - 0.05, 0.065], wood);
    if (!wheels) k.box([e * (w / 2 - 0.06), 0, -d / 2 + 0.3], [0.05, seat - 0.05, 0.065], wood);
    else { k.box([e * (w / 2 - 0.06), 0.1, -d / 2 + 0.3], [0.045, seat - 0.15, 0.07], wood); k.wheel([e * (w / 2 - 0.018), 0.105, -d / 2 + 0.3], 0.105, 0.035, paint.rubber(), paint.wood("#8f6743")); }
    if (arms) { k.box([e * (w / 2 - 0.03), seat - 0.01, -d * 0.02], [0.045, 0.2, 0.05], wood); k.box([e * (w / 2 - 0.03), seat - 0.01, -d * 0.24], [0.045, 0.2, 0.05], wood); k.box([e * (w / 2 - 0.035), seat + 0.19, -d * 0.13], [0.07, 0.022, d * 0.32], wood); }
  }
  for (const z of [d / 2 - 0.02, -d / 2 + 0.18]) k.box([0, seat - 0.09, z], [w - t * 2, 0.08, 0.03], wood);
  const inner = w - t * 2 - 0.012;
  crossSlats(k, [[seat - 0.02, hinge + 0.01], [seat - 0.02, d / 2 - 0.03]], inner, {}, wood);
  const top = h - lift - 0.012;
  const back: Spot[] = [[top, -d / 2 + 0.025], [seat - 0.02, hinge]];
  crossSlats(k, back, inner - 0.02, {}, wood);
  for (const e of [-1, 1]) {
    k.beam([e * (inner / 2 - 0.05), top - 0.03, -d / 2 + 0.03], [e * (inner / 2 - 0.05), seat - 0.045, hinge], [0.028, 0.04], wood);
    const mid = along(back)(0.35);
    k.beam([e * (inner / 2 - 0.09), mid.y - 0.03, mid.z], [e * (inner / 2 - 0.09), seat - 0.07, -d / 2 + 0.32], [0.022, 0.03], wood);
  }
  if (soft) {
    const line: Spot[] = [[top + 0.022, -d / 2 + 0.035], [seat + 0.004, hinge + 0.02], [seat + 0.004, d * 0.2], [seat + 0.004, d / 2 - 0.01]];
    pads(k, line, inner - 0.03, 0.075, soft);
    pillow(k, line, inner * 0.72, 0.07, soft);
  }
}

/** One lounger of metal pipe and stretched cloth around 0. */
function slingBed(k: Kit, [w, d, h]: [number, number, number], { pipe, cloth, arms, sled }: { pipe: Paint; cloth: Paint; arms: boolean; sled: boolean }) {
  const seat = 0.32;
  const r = 0.017;
  const line: Spot[] = [[h - r, -d / 2 + r], [seat, -d * 0.12], [seat + 0.02, d * 0.12], [seat, d / 2 - r]];
  const x = w / 2 - r - (arms ? 0.035 : sled ? 0.01 : 0);
  edges(k, line, x, r, pipe);
  for (const [y, z] of [line[0]!, line[3]!]) k.pole([-x, y, z], [x, y, z], r, pipe, { sides: 6 });
  skin(k, line, x * 2 - 0.02, cloth);
  for (const e of [-1, 1]) {
    if (sled) k.tube([[e * x, seat, d * 0.38], [e * x, 0.03, d * 0.44], [e * x, 0.015, d * 0.38], [e * x, 0.015, -d * 0.36], [e * x, 0.03, -d * 0.42], [e * x, seat - 0.01, -d * 0.13]], r, pipe, { sides: 6 });
    else { k.tube([[e * x, seat, d * 0.34], [e * (x - 0.01), 0, d * 0.4]], r, pipe, { sides: 6 }); k.tube([[e * x, seat, -d * 0.12], [e * (x - 0.01), 0, -d * 0.3]], r, pipe, { sides: 6 }); }
    if (arms) { k.tube([[e * (w / 2 - 0.025), seat - 0.01, d * 0.04], [e * (w / 2 - 0.025), seat + 0.2, d * 0.03], [e * (w / 2 - 0.025), seat + 0.21, -d * 0.2]], 0.013, pipe, { sides: 6 }); k.box([e * (w / 2 - 0.025), seat + 0.215, -d * 0.09], [0.05, 0.016, d * 0.22], pipe); }
  }
  for (const z of sled ? [d * 0.38, -d * 0.36] : [d * 0.375, -d * 0.23]) k.pole([-x, sled ? 0.015 : 0.12, z], [x, sled ? 0.015 : 0.12, z], r * 0.8, pipe, { sides: 6 });
}

/** One low chair of canvas between two crossed wooden frames. */
function canvasChair(k: Kit, [w, d, h]: [number, number, number], { wood, cloth, stripe, arms }: { wood: Paint; cloth: Paint; stripe?: Paint; arms: boolean }) {
  const [x, z] = [w / 2 - 0.018 - (arms ? 0.03 : 0), d / 2];
  const front = z - 0.03;
  for (const e of [-1, 1]) {
    k.beam([e * x, 0.02, front], [e * x, h - 0.018, -z + 0.03], [0.026, 0.045], wood);
    k.beam([e * (x - 0.03), 0.02, -z * 0.62], [e * (x - 0.03), 0.4, front - 0.06], [0.026, 0.045], wood);
    k.beam([e * (x - 0.058), 0.3, -z * 0.86], [e * (x - 0.03), h * 0.74, -z * 0.42], [0.02, 0.03], wood);
    if (arms) { k.box([e * (w / 2 - 0.03), 0.52, -z * 0.02], [0.06, 0.022, d * 0.5], wood); k.beam([e * (x + 0.002), 0.3, z * 0.38], [e * (w / 2 - 0.03), 0.525, z * 0.4], [0.024, 0.04], wood); }
  }
  for (const [y, q, a] of [[0.02, front, x], [h - 0.018, -z + 0.022, x], [0.4, front - 0.055, x - 0.03], [0.02, -z * 0.62, x - 0.03], [0.3, -z * 0.86, x - 0.06]] as const) k.pole([-a, y, q], [a, y, q], 0.016, wood, { sides: 7 });
  const line = rounded([[h - 0.006, -z + 0.03], [h * 0.66, -z * 0.56], [0.3, -z * 0.12], [0.24, z * 0.3], [0.41, front - 0.05]], 4);
  skin(k, line, 2 * (x - 0.05), cloth, { sag: 0.03, stripe });
}

export const BUILDS = {
  /** A bed of wooden slats with a back that can be set. */
  slatted: define({ wheels: true as boolean, mattress: false as boolean, arms: false as boolean, footrest: false as boolean, wood: "#a8713f", soft: "#e6dfd0" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    if (!s.footrest) return woodenBed(k, [w, d, h], { wood, wheels: s.wheels, soft: s.mattress ? paint.fabric(s.soft) : null, arms: s.arms });
    const seat = 0.38;
    const x = w / 2 - 0.035;
    const line: Spot[] = [[h - 0.012, -d / 2 + 0.01], [seat, -d * 0.12], [seat - 0.005, d * 0.13]];
    crossSlats(k, line, w - 0.15, { board: 0.052, gap: 0.013 }, wood);
    crossSlats(k, [[seat - 0.02, d * 0.15], [seat * 0.72, d / 2 - 0.02]], w - 0.2, { board: 0.052, gap: 0.013 }, wood);
    for (const e of [-1, 1]) {
      k.beam([e * (x - 0.045), h - 0.02, -d / 2 + 0.02], [e * (x - 0.045), seat - 0.02, -d * 0.12], [0.026, 0.045], wood); k.beam([e * (x - 0.045), seat - 0.025, -d * 0.13], [e * (x - 0.045), seat - 0.025, d * 0.14], [0.026, 0.045], wood);
      k.beam([e * (x - 0.07), seat - 0.04, d * 0.13], [e * (x - 0.07), seat * 0.72 - 0.02, d / 2 - 0.02], [0.026, 0.045], wood);
      k.beam([e * (x - 0.07), seat * 0.72 - 0.02, d / 2 - 0.07], [e * (x - 0.07), 0, d / 2 - 0.05], [0.026, 0.04], wood);
      k.beam([e * x, 0, d * 0.17], [e * x, seat + 0.22, -d * 0.1], [0.028, 0.048], wood); k.beam([e * x, 0, -d * 0.24], [e * x, seat + 0.2, d * 0.1], [0.028, 0.048], wood);
      k.box([e * x, seat + 0.21, -d * 0.02], [0.07, 0.024, d * 0.34], wood);
    }
    for (const z of [d * 0.15, -d * 0.22]) k.pole([-x, 0.06, z], [x, 0.06, z], 0.014, wood, { sides: 6 });
    if (s.mattress) pads(k, [[h - 0.03, -d / 2 + 0.03], [seat + 0.02, -d * 0.115], [seat + 0.012, d * 0.14], [seat * 0.72 + 0.012, d / 2 - 0.03]], w - 0.19, 0.05, paint.fabric(s.soft));
  }),

  /** Metal pipe with cloth stretched between its sides. */
  sling: define({ arms: false as boolean, sled: false as boolean, hood: false as boolean, frame: "#e8e8e4", cloth: "#7a858a" }, (k, { w, d, h }, s) => {
    const [pipe, cloth] = [paint.metal(s.frame), paint.fabric(s.cloth)];
    const top = s.hood ? 0.72 : h;
    slingBed(k, [w, d, top], { pipe, cloth, arms: s.arms, sled: s.sled });
    if (s.hood) hood(k, w - 0.03, [top - 0.12, -d * 0.32], h - top + 0.12, cloth, pipe, 0.85, 2.3);
  }),

  /** The folding beach chair of canvas. */
  canvas: define({ arms: false as boolean, footrest: false as boolean, hood: false as boolean, wood: "#c99a62", cloth: "#3f6f8f", stripe: "#f1ece0" }, (k, { w, d, h }, s) => {
    const [wood, cloth, stripe] = [paint.wood(s.wood), paint.fabric(s.cloth), s.stripe === s.cloth ? undefined : paint.fabric(s.stripe)];
    const step = s.footrest ? 0.5 : 0;
    const top = s.hood ? 0.95 : h;
    k.within([0, 0, -step / 2 ], 0, () => canvasChair(k, [w, d - step, top], { wood, cloth, stripe, arms: s.arms }));
    if (s.footrest) {
      const [a, b, x] = [d / 2 - step - 0.08, d / 2 - 0.016, w / 2 - 0.08];
      for (const e of [-1, 1]) { k.beam([e * x, 0.35, a], [e * x, 0.34, b], [0.024, 0.036], wood); k.beam([e * x, 0.34, b - 0.06], [e * x, 0, b - 0.03], [0.024, 0.034], wood); }
      for (const [y, z] of [[0.35, a], [0.34, b]] as const) k.pole([-x, y, z], [x, y, z], 0.015, wood, { sides: 7 });
      skin(k, [[0.365, a], [0.355, b]], 2 * x - 0.04, cloth, { sag: 0.03, parts: 3, stripe });
    }
    if (s.hood) hood(k, w - 0.02, [top - 0.06, -d / 2 + 0.34], h - top + 0.06, cloth, wood, 0.72, 2.45);
  }),

  /** Woven rattan: a box with a mattress, a wave, or a boat with high sides. */
  wicker: define({ form: "flat" as "flat" | "wave" | "boat", colour: "#6d5444", soft: "#e8e1d2" }, (k, { w, d, h }, s) => {
    const [weave, soft] = [paint.rattan(s.colour), paint.fabric(s.soft)];
    if (s.form === "flat") {
      const seat = 0.28;
      k.box([0, 0.04, d * 0.19], [w, seat - 0.04, d * 0.62], weave);
      k.box([0, 0.04, -d * 0.31], [w, seat - 0.12, d * 0.38], weave);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06)], [0.05, 0.04, 0.05], paint.metal());
      const top = h - 0.062;
      k.beam([0, top - 0.02, -d / 2 + 0.04], [0, seat - 0.02, -d * 0.12], [w, 0.04], weave);
      const mid = along([[top, -d / 2], [seat, -d * 0.12]])(0.35);
      for (const e of [-1, 1]) k.beam([e * w * 0.32, mid.y - 0.04, mid.z], [e * w * 0.32, 0.2, -d * 0.44], [0.03, 0.02], paint.metal());
      const line: Spot[] = [[top + 0.004, -d / 2 + 0.05], [seat + 0.004, -d * 0.115], [seat + 0.004, d * 0.2], [seat + 0.004, d / 2 - 0.01]];
      pads(k, line, w - 0.04, 0.085, soft); pillow(k, line, w * 0.66, 0.08, soft);
      return;
    }
    if (s.form === "wave") {
      const line = rounded([[h - 0.02, -d / 2 + 0.012], [h * 0.6, -d * 0.33], [h * 0.34, -d * 0.1], [h * 0.46, d * 0.14], [h * 0.4, d * 0.33], [h * 0.22, d / 2 - 0.02]], 4);
      skin(k, line, w, weave, { sag: 0, parts: 20, thickness: 0.05 });
      const at = along(line);
      for (const e of [-1, 1]) k.sheet((u, v) => { const { y, z } = at(0.02 + 0.96 * u); return [e * (w / 2 - 0.02), v * (y - 0.04), z]; }, weave, { parts: [18, 1] });
      for (const t of [0.03, 0.97]) { const { y, z } = at(t); k.sheet((u, v) => [(u - 0.5) * (w - 0.04), v * (y - 0.04), z], weave, { parts: [1, 1] }); }
      pillow(k, line, w * 0.7, 0.006, soft);
      return;
    }
    const seat = 0.26;
    const rim = (t: number) => seat + 0.16 + (h - seat - 0.17) * Math.max(0, 1 - t * 1.5) ** 1.3;
    const half = (t: number) => (w / 2 - 0.015) * (0.8 + 0.2 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI));
    for (const e of [-1, 1]) {
      k.sheet((u, v) => [e * (half(u) * (0.8 + 0.2 * v)), 0.08 + v * (rim(u) - 0.08), -d / 2 + 0.02 + u * (d - 0.04)], weave, { parts: [14, 3] });
      k.tube(Array.from({ length: 13 }, (_, i): At => { const u = i / 12; return [e * half(u), rim(u), -d / 2 + 0.02 + u * (d - 0.04)]; }), 0.018, weave, { sides: 5 });
    }
    for (const u of [0, 1]) { const z = -d / 2 + 0.02 + u * (d - 0.04); k.sheet((a, v) => [(a - 0.5) * 2 * half(u) * (0.8 + 0.2 * v), 0.08 + v * (rim(u) - 0.08), z], weave, { parts: [1, 2] }); k.pole([-half(u), rim(u), z], [half(u), rim(u), z], 0.018, weave, { sides: 5 }); }
    k.box([0, 0.08, 0], [w * 0.72, seat - 0.09, d - 0.08], weave);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.pole([x * w * 0.3, 0, z * d * 0.4], [x * w * 0.3, 0.09, z * d * 0.4], 0.025, paint.wood("#7d5233"), { sides: 7 });
    const line: Spot[] = [[h - 0.16, -d / 2 + 0.08], [seat, -d * 0.12], [seat, d * 0.2], [seat, d / 2 - 0.05]];
    pads(k, line, w * 0.7, 0.09, soft); pillow(k, line, w * 0.55, 0.08, soft);
  }),

  /** A body that follows the back and the knees like a wave, all in one line. */
  wave: define({ body: "slats" as "slats" | "concrete" | "ribs", colour: "#c08650", leg: "#c4c1ba" }, (k, { w, d, h }, s) => {
    const line = rounded([[h - 0.024, -d / 2 + 0.012], [h * 0.74, -d * 0.36], [h * 0.4, -d * 0.13], [h * 0.4, d * 0.02], [h * 0.62, d * 0.22], [h * 0.46, d * 0.37], [h * 0.26, d / 2 - 0.02]], 5);
    const at = along(line);
    if (s.body === "slats") {
      const wood = paint.wood(s.colour);
      crossSlats(k, line, w, { board: 0.046, gap: 0.012, thick: 0.022 }, wood);
      const under = line.map(([y, z]): Spot => [y - 0.028, z]);
      for (const e of [-1, 1]) {
        k.slab([...under.map(([y, z]): At => [e * (w / 2 - 0.1), y + 0.02, z]), ...under.toReversed().map(([y, z]): At => [e * (w / 2 - 0.1), y - 0.05, z])], 0.03, wood, { grain: [0, 0, 1] });
        for (const t of [0.24, 0.8]) { const { y, z } = at(t); k.beam([e * (w / 2 - 0.1), 0, z - 0.02], [e * (w / 2 - 0.1), y - 0.04, z], [0.05, 0.08], wood); }
      }
      for (const t of [0.24, 0.8]) k.box([0, 0.1, at(t).z - 0.01], [w - 0.2, 0.06, 0.03], wood);
      return;
    }
    if (s.body === "concrete") {
      const cast = paint.concrete(s.leg);
      skin(k, line.map(([y, z]): Spot => [y + 0.022, z * 0.982 + 0.036]), w - 0.02, cast, { sag: 0.025, parts: 26, thickness: 0.09 });
      for (const t of [0.3, 0.74]) { const { y, z } = at(t); k.slab([[0, 0, z - 0.17], [0, 0, z + 0.17], [0, y - 0.06, z + 0.09], [0, y - 0.06, z - 0.09]], w * 0.7, cast); }
      return;
    }
    const wood = paint.wood(s.colour);
    const n = Math.round(w / 0.062);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * (w - 0.03);
      const some = Array.from({ length: 12 }, (_, j) => at(j / 11));
      k.slab([...some.map(({ y, z }): At => [x, y + 0.02, z]), [x, 0, d * 0.42], [x, 0, d * 0.28], [x, h * 0.3, d * 0.2], [x, h * 0.16, 0], [x, 0, -d * 0.12], [x, 0, -d * 0.36]], 0.03, wood, { grain: [0, 0, 1] });
    }
    for (const z of [-d * 0.24, d * 0.34]) k.pole([-w / 2 + 0.004, 0.08, z], [w / 2 - 0.004, 0.08, z], 0.014, paint.steel(), { sides: 6 });
  }),

  /** A folding chair that tips back until the feet are as high as the heart. */
  recliner: define({ padded: false as boolean, frame: "#3f4448", cloth: "#5d6b70", soft: "#c9bfa9" }, (k, { w, d, h }, s) => {
    const [pipe, cloth] = [paint.metal(s.frame), paint.fabric(s.cloth)];
    const x = w / 2 - 0.05;
    const line: Spot[] = [[h - 0.02, -d / 2 + 0.02], [0.44, -d * 0.09], [0.55, d * 0.14], [0.44, d * 0.36], [0.4, d / 2 - 0.02]];
    edges(k, line, x - 0.03, 0.013, pipe);
    for (const [y, z] of [line[0]!, line[4]!]) k.tube([[-x + 0.03, y, z], [0, y + 0.012, z - 0.006 * Math.sign(z)], [x - 0.03, y, z]], 0.013, pipe, { sides: 6 });
    skin(k, line, 2 * x - 0.15, cloth, { sag: 0.03 });
    const at = along(line);
    const cord = paint.ropes("#e8e4d8");
    for (let i = 1; i < 34; i++) { const { y, z } = at(i / 34); for (const e of [-1, 1]) k.pole([e * (x - 0.08), y, z], [e * (x - 0.03), y, z + (i % 2 ? 0.02 : -0.02)], 0.004, cord, { sides: 3, open: true }); }
    for (const e of [-1, 1]) {
      k.tube([[e * x, 0.015, d * 0.3], [e * x, 0.62, -d * 0.14]], 0.014, pipe, { sides: 6 });
      k.tube([[e * x, 0.015, -d * 0.3], [e * x, 0.62, d * 0.1]], 0.014, pipe, { sides: 6 });
      k.box([e * (x + 0.012), 0.62, -d * 0.03], [0.07, 0.026, d * 0.3], paint.plastic("#2f3234"));
      k.lathe([e * (x + 0.02), 0.32, 0], [[0.03, 0], [0.03, 0.02], [0, 0.02]], paint.plastic("#2f3234"), { sides: 8 });
    }
    for (const z of [d * 0.3, -d * 0.3]) { k.pole([-x, 0.015, z], [x, 0.015, z], 0.014, pipe, { sides: 6 }); for (const e of [-1, 1]) k.box([e * (x - 0.03), 0, z], [0.05, 0.032, 0.034], paint.plastic("#2f3234")); }
    if (s.padded) { const soft = paint.fabric(s.soft); pads(k, line.slice(0, 4).map(([y, z]): Spot => [y + 0.012, z + 0.008]), 2 * x - 0.13, 0.06, soft, 0.1); }
    pillow(k, line, 2 * x - 0.22, s.padded ? 0.07 : 0.008, s.padded ? cloth : paint.fabric(s.soft));
  }),

  /** A curved bed that hangs from an arc of steel under its own shade. */
  hanging: define({ frame: "#3a3f43", soft: "#e0d7c4", shade: "#e0d7c4" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const [soft, cloth] = [paint.fabric(s.soft), paint.fabric(s.shade)];
    const top = h - 0.1;
    k.tube([[0, 0.03, d * 0.4], [0, 0.03, -d * 0.3], [0, 0.25, -d * 0.46], [0, top * 0.6, -d / 2 + 0.03], [0, top * 0.92, -d * 0.36], [0, top, -d * 0.14], [0, top - 0.02, 0]], 0.028, pipe, { sides: 8, curve: 4 });
    for (const [z, wide] of [[d * 0.4, w * 0.92], [-d * 0.26, w * 0.98]] as const) k.tube([[-wide / 2, 0.022, z - 0.08], [0, 0.03, z], [wide / 2, 0.022, z - 0.08]], 0.022, pipe, { sides: 7, curve: 3 });
    const line = rounded([[0.98, -d * 0.36], [0.62, -d * 0.2], [0.5, 0], [0.62, d * 0.2], [0.5, d * 0.38], [0.36, d / 2 - 0.02]], 4);
    const wide = w * 0.72;
    edges(k, line, wide / 2, 0.013, pipe);
    for (const e of [0, 1]) { const { y, z } = along(line)(e); k.pole([-wide / 2, y, z], [wide / 2, y, z], 0.013, pipe, { sides: 6 }); }
    skin(k, line, wide - 0.02, soft, { sag: 0, thickness: 0.055, parts: 18 });
    for (const t of [0.17, 0.33, 0.5, 0.67, 0.83]) { const { y, z, lean } = along(line)(t); k.box([0, y + 0.002 * Math.cos(lean), z], [wide - 0.05, 0.006, 0.012], paint.fabric("#b9ad95"), { turn: [lean, 0, 0] }); }
    pillow(k, line, wide * 0.8, 0.004, soft);
    for (const e of [-1, 1]) for (const t of [0.22, 0.72]) { const { y, z } = along(line)(t); k.chain([(e * wide) / 2, y, z], [0, top - 0.1, 0], paint.chains()); }
    k.pole([0, top - 0.12, 0], [0, h - 0.02, 0], 0.012, paint.galvanised(), { sides: 6 });
    k.lathe([0, 0, 0], [[0.98, h - 0.24], [0.98, h - 0.18], [0.5, h - 0.05], [0, h]], cloth, { sides: 10, stretch: [w / 2, d * 0.3], facets: true });
  }),

  /** The covered wicker seat of the Baltic beaches. */
  "beach-basket": define({ stripe: "#3f6f9f", weave: "#e9e3d2", wood: "#a8713f", footrest: true as boolean }, (k, { w, d, h }, s) => {
    const [weave, cloth, line, wood] = [paint.rattan(s.weave), paint.fabric("#f3efe4"), paint.fabric(s.stripe), paint.wood(s.wood)];
    const rest = s.footrest ? 0.52 : 0;
    const z0 = -d / 2;
    const deep = d - rest;
    const seat = 0.42;
    const profile: Spot[] = [[0.02, z0 + 0.1], [seat + 0.12, z0 + 0.03], [h * 0.62, z0], [h * 0.9, z0 + 0.1], [h - 0.012, z0 + 0.3], [h - 0.03, z0 + deep * 0.72]];
    const smooth = rounded(profile, 3);
    skin(k, smooth, w, weave, { sag: 0, parts: 14, thickness: 0.03 });
    const front = z0 + deep;
    for (const e of [-1, 1]) {
      const x = e * (w / 2 - 0.012);
      k.slab([[x, 0.02, z0 + 0.1], [x, 0.02, front - 0.04], [x, seat + 0.24, front - 0.02], [x, seat + 0.3, z0 + deep * 0.66], [x, h * 0.72, z0 + deep * 0.6], [x, h - 0.05, z0 + deep * 0.7], [x, h - 0.03, z0 + 0.3], [x, h * 0.88, z0 + 0.12], [x, h * 0.6, z0 + 0.03], [x, seat, z0 + 0.05]], 0.022, weave);
      k.box([e * (w / 2 - 0.05), seat + 0.24, z0 + deep * 0.8], [0.1, 0.03, deep * 0.42], wood);
      k.tube([[e * (w / 2), seat - 0.06, z0 + deep * 0.34], [e * (w / 2), seat - 0.1, z0 + deep * 0.5], [e * (w / 2), seat - 0.06, z0 + deep * 0.66]], 0.012, paint.ropes(), { sides: 5, curve: 2 });
    }
    k.box([0, 0.02, front - 0.05], [w - 0.03, seat - 0.05, 0.03], weave);
    for (const e of [-1, 1]) { k.box([e * w * 0.24, 0.1, front - 0.03], [w * 0.36, 0.2, 0.02], wood); k.box([e * w * 0.24, 0.19, front - 0.015], [0.1, 0.02, 0.02], paint.steel()); }
    for (const a of [-1, 1]) for (const b of [z0 + 0.16, front - 0.1]) k.box([a * (w / 2 - 0.08), 0, b], [0.08, 0.06, 0.08], wood);
    const inner = w - 0.06;
    const n = 9;
    const back: Spot[] = [[h - 0.07, z0 + deep * 0.6], [h - 0.06, z0 + 0.32], [h * 0.84, z0 + 0.2], [h * 0.6, z0 + 0.17], [seat + 0.08, z0 + 0.22]];
    const at = along(rounded(back, 3));
    k.sheet((u, v) => { const { y, z } = at(v); return [(0.5 - u) * inner, y, z]; }, cloth, { parts: [n, 9], stripe: line });
    for (const e of [-1, 1]) k.cushion([e * inner * 0.25, seat - 0.03, z0 + deep * 0.62], [inner / 2 - 0.01, 0.12, deep * 0.62], line);
    for (const e of [-1, 1]) k.cushion([e * inner * 0.26, seat + 0.42, z0 + 0.235], [inner * 0.4, 0.2, 0.1], cloth, { turn: [-0.06, 0, 0], puff: 0.05 });
    if (s.footrest) for (const e of [-1, 1]) { const x = e * w * 0.24; k.box([x, 0.18, front + rest * 0.45], [w * 0.4, 0.12, rest * 0.9 - 0.02], weave); k.cushion([x, 0.295, front + rest * 0.5 - 0.004], [w * 0.41, 0.09, rest - 0.03], line); for (const f of [-1, 1]) k.box([x + f * w * 0.17, 0, front + rest * 0.82], [0.03, 0.19, 0.03], wood); }
  }),

  /** Pallets with a back of boards and a mattress. */
  pallets: define({ wheels: true as boolean, wood: "#c9a271", soft: "#5f7f86" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const low = s.wheels ? 0.1 : 0;
    const each = d / 2;
    for (const e of [-1, 1]) k.within([0, low, e * each / 2], 0, () => {
      const [x, z] = [w, each - 0.006];
      for (const a of [-1, 0, 1]) { for (const b of [-1, 0, 1]) k.box([a * (x / 2 - 0.05), 0.02, b * (z / 2 - 0.05)], [0.1, 0.08, 0.1], wood); k.box([a * (x / 2 - 0.05), 0, 0], [0.1, 0.02, z], wood); }
      k.deck([0, 0.1, 0], [x, z], { board: 0.1, gap: 0.035, thick: 0.022 }, wood);
    });
    const seat = low + 0.124;
    if (s.wheels) for (const x of [-1, 1]) for (const z of [-1, 1]) { k.wheel([x * (w / 2 - 0.12), 0.0439, z * (d / 2 - 0.12)], 0.045, 0.03, paint.rubber(), paint.metal()); k.box([x * (w / 2 - 0.12), 0.085, z * (d / 2 - 0.12)], [0.08, 0.016, 0.09], paint.galvanised()); }
    const top = h - 0.12;
    crossSlats(k, [[top, -d / 2 + 0.04], [seat + 0.01, -d * 0.1]], w - 0.02, { board: 0.1, gap: 0.03 }, wood);
    for (const e of [-1, 1]) { k.beam([e * w * 0.36, top - 0.02, -d / 2 + 0.045], [e * w * 0.36, seat, -d * 0.1], [0.04, 0.05], wood); k.beam([e * w * 0.36, seat, -d * 0.4], [e * w * 0.36, top - 0.08, -d * 0.44], [0.04, 0.05], wood); }
    const line: Spot[] = [[top + 0.024, -d / 2 + 0.05], [seat + 0.034, -d * 0.095], [seat + 0.004, d * 0.2], [seat + 0.004, d / 2 - 0.01]];
    pads(k, line, w - 0.06, 0.1, paint.fabric(s.soft)); pillow(k, line, w * 0.7, 0.095, paint.fabric("#ece5d6"));
  }),

  /** White plastic from the edge of a hotel pool, or a smooth shell that stands in shallow water. */
  moulded: define({ form: "ribbed" as "ribbed" | "shell", colour: "#f3f2ec", soft: "#3f8fa8" }, (k, { w, d, h }, s) => {
    const p = paint.plastic(s.colour);
    if (s.form === "shell") {
      const line = rounded([[h - 0.01, -d / 2 + 0.03], [h * 0.52, -d * 0.24], [h * 0.36, -d * 0.02], [h * 0.52, d * 0.2], [h * 0.3, d * 0.39], [h * 0.24, d / 2 - 0.01]], 4);
      const at = along(line);
      skin(k, line, w, p, { sag: 0.02, parts: 20, thickness: 0.03 });
      for (const e of [-1, 1]) k.sheet((u, v) => { const { y, z } = at(e > 0 ? 1 - u : u); return [e * (w / 2 - 0.004 - 0.07 * (1 - v)), v * (y - 0.025), z * (0.86 + 0.14 * v)]; }, p, { parts: [18, 2] });
      for (const t of [0, 1]) { const { y, z } = at(t); k.sheet((u, v) => [(t ? u - 0.5 : 0.5 - u) * (w - 0.14 * (1 - v) - 0.01), v * (y - 0.025), z * (0.86 + 0.14 * v)], p, { parts: [1, 2] }); }
      pillow(k, line, w * 0.6, 0.004, paint.fabric(s.soft));
      return;
    }
    const seat = 0.3;
    const line = bed(d - 0.03, h - 0.022, seat);
    const x = w / 2 - 0.03;
    for (const e of [-1, 1]) {
      k.beam([e * x, seat - 0.02, -d * 0.4], [e * x, seat - 0.02, d / 2], [0.06, 0.07], p);
      for (const [z, out] of [[d * 0.4, 0.05], [-d * 0.34, -0.05]] as const) k.beam([e * x, 0, z + out], [e * x, seat - 0.04, z], [0.05, 0.1], p);
      k.beam([e * (x - 0.05), line[0]![0] - 0.01, line[0]![1] + 0.02], [e * (x - 0.05), seat, -d * 0.12], [0.05, 0.04], p);
      k.wheel([e * (w / 2 - 0.02), 0.07, -d * 0.4], 0.07, 0.03, paint.plastic("#5a5f62"), p);
    }
    crossSlats(k, [line[0]!, [seat, -d * 0.125]], w - 0.17, { board: 0.055, gap: 0.016, thick: 0.02 }, p);
    crossSlats(k, [[seat - 0.005, -d * 0.11], [seat - 0.005, d / 2 - 0.05]], w - 0.12, { board: 0.055, gap: 0.016, thick: 0.02 }, p);
    k.box([0, seat - 0.05, d / 2 - 0.03], [w - 0.02, 0.06, 0.06], p);
    k.box([0, h - 0.045, -d / 2 + 0.03], [w - 0.1, 0.045, 0.05], p, { turn: [0.5, 0, 0] });
    k.box([0, 0.12, -d * 0.36], [w - 0.1, 0.05, 0.03], p);
    for (const e of [-1, 1]) k.beam([e * w * 0.24, seat - 0.02, -d * 0.36], [e * w * 0.24, h * 0.72, -d * 0.36], [0.03, 0.02], p);
  }),

  /** An upholstered chaise longue with one arm. */
  chaise: define({ body: "wood" as "wood" | "rattan" | "cloth", colour: "#b98450", soft: "#cfc8ba", accent: "#6f8f8a" }, (k, { w, d, h }, s) => {
    const cloth = paint.fabric(s.soft);
    const base = 0.26;
    const p = s.body === "rattan" ? paint.rattan(s.colour) : s.body === "wood" ? paint.wood(s.colour) : paint.fabric(s.colour);
    const side = s.body === "wood" ? 0.07 : 0.15;
    if (s.body === "cloth") {
      k.cushion([0, 0.03, 0], [w, base - 0.03, d], p, { puff: 0 });
      k.cushion([0, 0.05, -d / 2 + side / 2], [w, h - 0.06, side], p, { puff: 0 });
      k.cushion([-w / 2 + side / 2, 0.05, -d * 0.18], [side, 0.5, d * 0.64], p, { puff: 0 });
      k.box([0, 0, 0], [w - 0.14, 0.04, d - 0.14], paint.metal());
    } else if (s.body === "rattan") {
      k.box([0, 0.03, 0], [w, base - 0.03, d], p);
      k.box([0, 0.03, -d / 2 + side / 2], [w - 0.004, h - 0.05, side], p);
      k.box([-w / 2 + side / 2, 0.03, -d * 0.18], [side, 0.52, d * 0.638], p);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06)], [0.05, 0.03, 0.05], paint.metal());
    } else {
      k.deck([0, base - 0.028, 0], [w, d], { board: 0.09, gap: 0.012, thick: 0.028 }, p);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (w / 2 - 0.04), 0, z * (d / 2 - 0.04)], [0.07, z < 0 ? h - 0.02 : base - 0.028, 0.07], p);
      for (const z of [-1, 1]) k.box([0, base - 0.11, z * (d / 2 - 0.02)], [w - 0.1, 0.08, 0.03], p);
      for (const x of [-1, 1]) k.box([x * (w / 2 - 0.02), base - 0.11, 0], [0.03, 0.08, d - 0.1], p);
      for (let i = 0; i < 3; i++) k.box([0, base + 0.08 + (i * (h - base - 0.1)) / 3, -d / 2 + 0.03], [w - 0.02, (h - base - 0.1) / 3 - 0.03, 0.024], p);
      k.box([-w / 2 + 0.04, base, d * 0.12], [0.06, 0.24, 0.06], p);
      k.box([-w / 2 + 0.045, base + 0.24, -d * 0.18], [0.09, 0.028, d * 0.64], p);
      k.box([-w / 2 + 0.035, base + 0.08, -d * 0.18], [0.024, 0.1, d * 0.6], p);
    }
    const x = side / 2;
    k.cushion([x, base, side / 2], [w - side - 0.01, 0.14, d - side - 0.02], cloth, { puff: 0.03 });
    k.cushion([x, base + 0.13, -d / 2 + side + 0.09], [w - side - 0.03, h - base - 0.13, 0.15], cloth, { turn: [-0.16, 0, 0], puff: 0.03 });
    k.cushion([x + 0.04, base + 0.14, -d / 2 + side + 0.25], [0.42, 0.34, 0.11], paint.fabric(s.accent), { turn: [-0.42, 0.15, 0], puff: 0.05 });
    k.cushion([x, base + 0.13, d * 0.3], [w - side + 0.004, 0.022, d * 0.2], paint.fabric(s.accent), { puff: 0 });
  }),

  /** A lounger on curved runners that rocks. */
  rocker: define({ skin: "slats" as "slats" | "cloth", colour: "#a8713f", cloth: "#d8cfbb" }, (k, { w, d, h }, s) => {
    const p = s.skin === "slats" ? paint.wood(s.colour) : paint.metal(s.colour);
    const line = rounded([[h - 0.03, -d / 2 + 0.02], [h * 0.68, -d * 0.33], [0.32, -d * 0.08], [0.3, d * 0.06], [0.46, d * 0.24], [0.42, d * 0.42], [0.36, d / 2 - 0.02]], 4);
    const x = w / 2 - (s.skin === "slats" ? 0.03 : 0.019);
    const run = (z: number) => 0.02 + 0.2 * (z / (d / 2)) ** 2;
    for (const e of [-1, 1]) {
      const track = Array.from({ length: 13 }, (_, i): Spot => { const z = (i / 12 - 0.5) * d * 0.84; return [run(z), z]; });
      if (s.skin === "slats") {
        k.slab([...track.map(([y, z]): At => [e * x, y + 0.045, z]), ...track.toReversed().map(([y, z]): At => [e * x, y - 0.02, z])], 0.032, p, { grain: [0, 0, 1] });
        const pick = line.filter((_, i) => i % 2 === 0);
        k.slab([...pick.map(([y, z]): At => [e * x, y - 0.012, z]), ...pick.toReversed().map(([y, z]): At => [e * x, y - 0.075, z])], 0.032, p, { grain: [0, 0, 1] });
      } else { k.tube(track.map(([y, z]): At => [e * x, y, z]), 0.018, p, { sides: 7 }); k.box([e * x, 0, 0], [0.03, 0.02, 0.08], p); k.tube(line.map(([y, z]): At => [e * x, y, z]), 0.015, p, { sides: 6 }); }
      const at = along(line);
      for (const [t, z] of [[0.14, -d * 0.36], [0.42, -d * 0.04], [0.82, d * 0.34]] as const) { const q = at(t); if (s.skin === "slats") k.beam([e * x, run(z), z], [e * x, q.y - 0.04, q.z], [0.03, 0.055], p); else k.pole([e * x, run(z), z], [e * x, q.y, q.z], 0.013, p, { sides: 6 }); }
    }
    for (const z of [-d * 0.34, d * 0.34]) k.pole([-x, run(z) + 0.02, z], [x, run(z) + 0.02, z], 0.014, p, { sides: 6 });
    if (s.skin === "slats") crossSlats(k, line, w, { board: 0.05, gap: 0.014, thick: 0.02 }, p);
    else { for (const t of [0, 1]) { const { y, z } = along(line)(t); k.pole([-x, y, z], [x, y, z], 0.015, p, { sides: 6 }); } skin(k, line, 2 * x - 0.02, paint.fabric(s.cloth), { sag: 0.03, parts: 20 }); }
    pillow(k, line, w * 0.62, 0.024, paint.fabric(s.cloth));
  }),

  /** Two loungers with a table or a parasol between them. */
  pair: define({ kind: "wood" as "wood" | "sling" | "canvas", parasol: false as boolean, colour: "#a8713f", cloth: "#e6dfd0", stripe: "#e6dfd0" }, (k, { w, d, h }, s) => {
    const wide = Math.min(0.68, w * 0.38);
    const high = s.parasol ? (s.kind === "canvas" ? 0.92 : 0.8) : h;
    const p = s.kind === "sling" ? paint.metal(s.colour) : paint.wood(s.colour);
    const cloth = paint.fabric(s.cloth);
    const deep = s.parasol ? Math.min(d, s.kind === "canvas" ? 1.3 : 2) : d;
    const gap = s.parasol ? Math.max(0.5, w - 1.35) : w - wide * 2;
    const step = s.parasol ? Math.min(w / 2 - wide / 2, gap * 0.3 + wide / 2) : (gap + wide) / 2;
    for (const e of [-1, 1]) k.within([e * step, 0, (d - deep) / 2], 0, () => {
      if (s.kind === "wood") woodenBed(k, [wide, deep, high], { wood: p, wheels: !s.parasol, soft: cloth, arms: false });
      else if (s.kind === "sling") slingBed(k, [wide, deep, high], { pipe: p, cloth, arms: false, sled: true });
      else canvasChair(k, [wide, deep, high], { wood: p, cloth, stripe: s.stripe === s.cloth ? undefined : paint.fabric(s.stripe), arms: false });
    });
    const table = Math.min(0.42, 2 * step - wide - 0.06);
    const z = s.parasol ? 0.12 : -d * 0.12;
    if (table > 0.14) { k.deck([0, 0.36, z], [table, 0.42], { board: 0.08, gap: 0.01, thick: 0.022 }, p); k.legs([0, 0, z], [table, 0.36, 0.42], 0.034, p, { inset: 0.015 }); k.lathe([table * 0.15, 0.382, z + 0.05], [[0.028, 0], [0.036, 0.11], [0.032, 0.11], [0.024, 0.012], [0, 0.012]], paint.glass("#e8b45a"), { sides: 9 }); }
    if (s.parasol) { const r = Math.min(w, d) / 2; k.within([0, 0, 0], 0, () => parasol(k, 0, -d / 2 + r, r, h, cloth, s.kind === "sling" ? p : paint.wood("#b98450")), [w / 2 / r, 1, 1]); }
  }),

  /** Heavy loungers of parks and wild gardens. */
  park: define({ form: "logs" as "logs" | "gabion" | "steel" | "sleepers", colour: "#c08650", wood: "#b07a47" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    if (s.form === "logs") {
      const [r, n] = [0.045, Math.round(w / 0.092)];
      const line: Spot[] = [[h - r, -d / 2 + 0.03], [0.34, -d * 0.12], [0.44, d * 0.14], [0.3, d / 2 - 0.02]];
      const p = paint.roughWood(s.colour);
      line.slice(1).forEach(([y, z], i) => { const [a, b] = line[i]!; for (let j = 0; j < n; j++) { const x = ((j + 0.5) / n - 0.5) * w; k.pole([x, a, b], [x, y, z], r * 0.98, p, { sides: 7, ends: paint.logEnd() }); } });
      for (const [y, z] of [[0.24, -d * 0.12], [0.34, d * 0.14], [0.2, d * 0.44], [h * 0.62, -d * 0.36]] as const) k.pole([-w / 2 + 0.02, y, z], [w / 2 - 0.02, y, z], 0.05, paint.bark(), { sides: 8, ends: paint.logEnd() });
      for (const e of [-1, 1]) for (const [y, z] of [[0.24, -d * 0.12], [0.34, d * 0.14], [0.2, d * 0.44], [h * 0.62, -d * 0.36]] as const) k.pole([e * (w / 2 - 0.1), 0, z], [e * (w / 2 - 0.1), y, z], 0.05, paint.bark(), { sides: 8 });
      return;
    }
    const line: Spot[] = [[h - 0.024, -d / 2 + 0.02], [0.36, -d * 0.12], [0.42, d * 0.13], [0.24, d / 2 - 0.02]];
    if (s.form === "steel") {
      const plate = paint.rustedSteel(s.colour);
      for (const e of [-1, 1]) k.slab([...line.map(([y, z]): At => [e * (w / 2 - 0.006), y + 0.02, z]), [e * (w / 2 - 0.006), 0, d / 2 - 0.02], [e * (w / 2 - 0.006), 0, d * 0.34], [e * (w / 2 - 0.006), 0.22, d * 0.12], [e * (w / 2 - 0.006), 0.18, -d * 0.1], [e * (w / 2 - 0.006), 0, -d * 0.2], [e * (w / 2 - 0.006), 0, -d * 0.4]], 0.012, plate);
      crossSlats(k, line, w - 0.03, { board: 0.085, gap: 0.012, thick: 0.03 }, wood);
      for (const z of [-d * 0.28, d * 0.4]) k.box([0, 0, z], [w - 0.02, 0.012, 0.16], plate);
      for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const q = along(line)((i + 0.5) / 6); k.pole([e * (w / 2 - 0.02), q.y - 0.03, q.z], [e * (w / 2 + 0.002), q.y - 0.03, q.z], 0.011, paint.steel(), { sides: 6 }); }
      return;
    }
    if (s.form === "sleepers") {
      const p = paint.roughWood(s.colour);
      const n = Math.max(2, Math.round(w / 0.24));
      for (let j = 0; j < n; j++) { const x = ((j + 0.5) / n - 0.5) * w; line.slice(1).forEach(([y, z], i) => { const [a, b] = line[i]!; const lift = i === 0 ? 0.0 : -0.002 * i; k.beam([x, a - 0.045 + lift, b], [x, y - 0.045 + lift, z], [w / n - 0.01, 0.12], p); }); }
      for (const [z, y] of [[-d * 0.34, h * 0.56], [-d * 0.1, 0.28], [d * 0.14, 0.33], [d * 0.42, 0.18]] as const) k.box([0, 0, z], [w - 0.08, y, 0.2], p, { grain: "x" });
      for (const z of [-d * 0.05, d * 0.2]) for (let j = 0; j < n; j++) { const x = ((j + 0.5) / n - 0.5) * w; const q = along(line.slice(1)); const t = q(z < 0 ? 0.15 : 0.6); k.lathe([x, t.y + 0.01, t.z], [[0.022, 0], [0.018, 0.012], [0, 0.014]], paint.rustedSteel(), { sides: 7 }); }
      return;
    }
    const stone = paint.stone(s.colour);
    const cage = (z: number, long: number, high: number) => {
      k.box([0, 0, z], [w - 0.18, high - 0.02, long - 0.12], stone);
      const rows = Math.max(1, Math.round(high / 0.15));
      const m = Math.round(long / 0.16);
      for (const e of [-1, 1]) for (let j = 0; j < rows; j++) for (let i = 0; i < m; i++) k.rock([e * (w / 2 - 0.085), (j * high) / rows, z + ((i + 0.5) / m - 0.5) * (long - 0.02)], [0.11, (high / rows) * 1.08, (long / m) * 1.12], stone);
      const q = Math.round(w / 0.16);
      for (let j = 0; j < rows; j++) for (let i = 0; i < q; i++) k.rock([((i + 0.5) / q - 0.5) * (w - 0.06), (j * high) / rows, z + (z > 0 ? 1 : -1) * (long / 2 - 0.07)], [(w / q) * 1.1, (high / rows) * 1.08, 0.11], stone);
      k.box([0, 0, z], [w - 0.03, high, long], paint.wire());
    };
    cage(-d * 0.24, d * 0.4, 0.3); cage(d * 0.26, d * 0.3, 0.26);
    crossSlats(k, line, w, { board: 0.095, gap: 0.012, thick: 0.034 }, wood);
    for (const e of [-1, 1]) { line.slice(1).forEach(([y, z], i) => { const [a, b] = line[i]!; k.beam([e * w * 0.34, a - 0.03, b], [e * w * 0.34, y - 0.03, z], [0.05, 0.06], wood); }); k.beam([e * w * 0.34, 0.28, -d * 0.4], [e * w * 0.34, h - 0.12, -d * 0.44], [0.05, 0.06], wood); }
  }),

  /** A low chair of wide boards with a stool for the feet. */
  "fan-chair": define({ colour: "#6f8f9a", rocking: false as boolean, soft: "#ece5d6", cushion: false as boolean }, (k, { w, d, h }, s) => {
    const p = paint.paintedWood(s.colour);
    const stool = 0.55;
    const deep = d - stool - 0.03;
    const z = (q: number) => -d / 2 + deep * (1 - q);
    for (const e of [-1, 1]) {
      k.beam([e * w * 0.36, 0.33, z(0.04)], [e * w * 0.36, 0.03, z(0.97)], [0.028, 0.12], p);
      k.box([e * (w * 0.36 + 0.034), 0, z(0.09)], [0.028, 0.53, 0.09], p);
      k.beam([e * (w * 0.36 + 0.034), 0, z(0.72)], [e * (w * 0.36 + 0.034), 0.53, z(0.72)], [0.028, 0.08], p);
      k.slab([[e * (w * 0.36 - 0.02), 0.555, z(0)], [e * w * 0.5, 0.555, z(0)], [e * w * 0.5, 0.555, z(0.35)], [e * w * 0.44, 0.555, z(0.84)], [e * w * 0.37, 0.555, z(0.84)]], 0.024, p, { grain: [0, 0, 1] });
      k.slab([[e * w * 0.3, 0.33, z(0) + 0.03], [e * w * 0.3, 0.37, z(0) + 0.14], [e * w * 0.3, 0.3, d / 2 - 0.02], [e * w * 0.3, 0.2, d / 2 - 0.004], [e * w * 0.3, 0.24, z(0) + 0.16]], 0.028, p, { grain: [0, 0, 1] });
      k.box([e * (w * 0.3 + 0.028), 0, d / 2 - 0.14], [0.028, 0.28, 0.08], p); k.box([e * (w * 0.3 + 0.028), 0, z(0) + 0.16], [0.028, 0.34, 0.08], p);
    }
    crossSlats(k, [[0.38, z(0.02)], [0.18, z(0.68)]], w * 0.72 + 0.03, { board: 0.082, gap: 0.01 }, p);
    crossSlats(k, [[0.35, z(0) + 0.05], [0.375, z(0) + 0.16], [0.3, d / 2 - 0.02]], w * 0.6 + 0.03, { board: 0.075, gap: 0.01 }, p);
    const [low, lean] = [0.16, 0.38];
    const long = (h - low) / Math.cos(lean);
    k.within([0, low, z(1) + long * Math.sin(lean) + 0.02], [-lean, 0, 0], () => {
      for (let i = 0; i < 7; i++) { const u = i - 3; k.beam([u * w * 0.088, 0, 0], [u * w * 0.106, long - u * u * 0.024, 0], [w * 0.098, 0.018], p); }
      for (const y of [0.1, 0.45]) k.box([0, y, -0.02], [w * (y > 0.3 ? 0.78 : 0.68), 0.06, 0.022], p);
      if (s.cushion) k.cushion([0, 0.16, 0.05], [w * 0.62, 0.62, 0.07], paint.fabric(s.soft), { puff: 0.03 });
    });
    if (s.cushion) pads(k, [[0.4, z(0.03)], [0.235, z(0.58)]], w * 0.66, 0.06, paint.fabric(s.soft));
  }),

  /** Curled iron with a mattress. */
  iron: define({ colour: "#3f4a44", soft: "#e9e1cf" }, (k, { w, d, h }, s) => {
    const iron = paint.metal(s.colour);
    const seat = 0.34;
    const x = w / 2 - 0.02;
    const line = rounded([[h - 0.09, -d / 2 + 0.05], [seat + 0.06, -d * 0.17], [seat, -d * 0.06], [seat, d * 0.4], [seat + 0.05, d / 2 - 0.02]], 4);
    edges(k, line, x, 0.013, iron);
    const curl = (y: number, z: number, r: number, way: number) => { for (const e of [-1, 1]) k.tube(Array.from({ length: 9 }, (_, i): At => { const a = i * 0.72; const q = r * (1 - i * 0.09); return [e * x, y + Math.sin(a) * q, z + way * Math.cos(a) * q]; }), 0.008, iron, { sides: 4 }); };
    curl(h - 0.075, -d / 2 + 0.07, 0.06, 1); curl(seat - 0.075, d * 0.24, 0.075, 1); curl(seat - 0.075, d * 0.16, 0.075, -1);
    for (const e of [-1, 1]) {
      for (const z of [d * 0.4, -d * 0.12]) k.tube([[e * x, seat, z - 0.05], [e * x, seat * 0.55, z + 0.02], [e * x, 0, z + 0.05]], 0.013, iron, { sides: 5, curve: 2 });
      k.tube([[e * x, seat + 0.19, -d * 0.24], [e * x, seat + 0.25, -d * 0.12], [e * x, seat + 0.2, d * 0.02], [e * x, seat, d * 0.05]], 0.013, iron, { sides: 5, curve: 2 });
    }
    const at = along(line);
    for (let i = 0; i <= 16; i++) { const { y, z } = at(i / 16); k.pole([-x, y, z], [x, y, z], 0.007, iron, { sides: 4, open: true }); }
    k.tube(Array.from({ length: 9 }, (_, i): At => { const u = i / 8; return [(u - 0.5) * 2 * x, h - 0.075 + 0.062 * Math.sin(u * Math.PI), -d / 2 + 0.03]; }), 0.013, iron, { sides: 5 });
    const soft: Spot[] = [[h - 0.13, -d / 2 + 0.09], [seat + 0.012, -d * 0.1], [seat + 0.012, d * 0.2], [seat + 0.012, d * 0.47]];
    pads(k, soft, w - 0.07, 0.075, paint.fabric(s.soft)); pillow(k, soft, w * 0.62, 0.07, paint.fabric(s.soft));
    for (const t of [0.3, 0.62]) { const { y, z } = along(soft)(t); k.box([0, y + 0.078, z], [w - 0.1, 0.004, 0.02], paint.fabric("#a58f6a")); }
  }),

  /** A folding camp bed of canvas. */
  "camp-bed": define({ wood: "#b98450", cloth: "#7f8560", head: true as boolean }, (k, { w, d, h }, s) => {
    const [wood, cloth] = [paint.wood(s.wood), paint.fabric(s.cloth)];
    const y = h - (s.head ? 0.13 : 0.04);
    const x = w / 2 - 0.02;
    for (const e of [-1, 1]) k.box([e * x, y, 0], [0.04, 0.036, d], wood);
    for (const z of [-d * 0.4, 0, d * 0.4]) {
      for (const e of [-1, 1]) k.beam([-e * (x - 0.05), 0, z + e * 0.016], [e * x, y + 0.005, z + e * 0.016], [0.028, 0.034], wood);
      k.pole([0, y * 0.5, z - 0.04], [0, y * 0.5, z + 0.04], 0.01, paint.steel(), { sides: 6 });
      for (const e of [-1, 1]) k.box([e * (x - 0.05), 0, z + e * -0.016], [0.05, 0.016, 0.04], paint.rubber());
    }
    for (const e of [-1, 1]) k.beam([e * (x - 0.03), 0.06, -d * 0.4], [e * (x - 0.03), 0.06, d * 0.4], [0.02, 0.026], wood);
    k.sheet((u, v) => [(u - 0.5) * (w - 0.004), y + 0.04 - 0.035 * Math.sin(u * Math.PI) ** 0.7, (0.5 - v) * (d - 0.06)], cloth, { parts: [8, 5] });
    for (const e of [-1, 1]) k.sheet((u, v) => [e * (w / 2 - 0.001), y - 0.03 + v * 0.07, (e > 0 ? 0.5 - u : u - 0.5) * (d - 0.06)], cloth, { parts: [6, 1] });
    if (s.head) k.cushion([0, h - 0.125, -d / 2 + 0.2], [w - 0.12, 0.115, 0.3], cloth, { puff: 0.04 });
    for (const z of [-0.2, 0, 0.2]) k.box([0, y + 0.008, z * d], [w - 0.09, 0.003, 0.012], paint.fabric("#d8d0b8"));
  }),

  /** Wide enough for two, with a roof of cloth. */
  double: define({ roof: "tent" as "tent" | "hood" | "none", wood: "#a8713f", soft: "#e9e2d3", cloth: "#d2c4a6" }, (k, { w, d, h }, s) => {
    const [wood, soft, cloth] = [paint.wood(s.wood), paint.fabric(s.soft), paint.fabric(s.cloth)];
    const top = s.roof === "none" ? h : 0.82;
    const seat = 0.3;
    const frame = s.roof === "tent" ? 0.08 : 0;
    const [x, z] = [w / 2 - frame, d / 2];
    for (const e of [-1, 1]) {
      k.box([e * (x - 0.02), seat - 0.1, 0], [0.04, 0.1, d - 0.02], wood);
      k.box([e * (x - 0.05), 0, z - 0.12], [0.07, seat - 0.02, 0.07], wood);
      if (s.roof === "tent") k.box([e * (x - 0.05), 0, -z + 0.12], [0.07, seat - 0.02, 0.07], wood); else k.wheel([e * (x - 0.05), 0.12, -z + 0.25], 0.12, 0.05, paint.rubber(), wood);
    }
    for (const e of [-1, 1]) k.box([0, seat - 0.1, e * (z - 0.03)], [2 * x - 0.08, 0.1, 0.03], wood);
    k.deck([0, seat - 0.022, d * 0.19], [2 * x - 0.09, d * 0.6], { board: 0.08, gap: 0.012, thick: 0.022 }, wood);
    for (const e of [-1, 1]) k.within([e * x * 0.49, 0, 0], 0, () => {
      const up = e < 0 || s.roof !== "none" ? top : seat + 0.36;
      const reach = e < 0 || s.roof !== "none" ? -z + 0.05 : -z + 0.02;
      crossSlats(k, [[up - 0.1, reach], [seat - 0.02, -d * 0.11]], x * 0.9, { board: 0.075 }, wood);
      const line: Spot[] = [[up - 0.075, reach], [seat + 0.004, -d * 0.105], [seat + 0.004, d * 0.2], [seat + 0.004, z - 0.02]];
      pads(k, line, x * 0.95, 0.09, soft); pillow(k, line, x * 0.7, 0.08, cloth);
    });
    if (s.roof === "hood") hood(k, w - 0.02, [0.62, -d * 0.28], h - 0.62, cloth, paint.metal(), 0.95, 2.35);
    if (s.roof === "tent") {
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - 0.035), 0, b * (z - 0.035)], [0.06, h - (b > 0 ? 0.14 : 0.12), 0.06], wood);
      for (const a of [-1, 1]) { k.beam([a * (w / 2 - 0.035), h - 0.16, -z + 0.03], [a * (w / 2 - 0.035), h - 0.18, z - 0.03], [0.05, 0.07], wood); k.box([0, a > 0 ? h - 0.21 : h - 0.19, a * (z - 0.035)], [w - 0.1, 0.07, 0.045], wood); }
      k.sheet((u, v) => [(u - 0.5) * w, h - 0.1 + 0.098 * Math.sin(v * Math.PI), (0.5 - v) * d], cloth, { parts: [4, 8] });
      k.sheet((u, v) => [(u - 0.5) * w, h - 0.2 + v * 0.1 - 0.025 * Math.abs(Math.sin(u * 7 * Math.PI)) * (1 - v), z - 0.002], cloth, { parts: [28, 1] });
    }
  }),

  /** Cords wound around a frame of pipe or wood. */
  strung: define({ form: "retro" as "retro" | "teak", frame: "#e9e8e3", cord: "#d2694a" }, (k, { w, d, h }, s) => {
    const teak = s.form === "teak";
    const p = teak ? paint.wood(s.frame) : paint.metal(s.frame);
    const cord = teak ? paint.ropes(s.cord) : paint.plastic(s.cord);
    const x = w / 2 - 0.02;
    const seat = 0.33;
    const line: Spot[] = teak ? [[h - 0.02, -d / 2 + 0.02], [seat, -d * 0.1], [seat, d / 2 - 0.02]] : [[h - 0.016, -d / 2 + 0.016], [seat, -d * 0.12], [seat + 0.1, d * 0.14], [seat - 0.02, d / 2 - 0.016]];
    if (teak) for (const e of [-1, 1]) { line.slice(1).forEach(([y, z], i) => k.beam([e * x, ...line[i]!] as unknown as At, [e * x, y, z], [0.038, 0.05], p)); for (const z of [d * 0.4, -d * 0.1]) k.beam([e * x, 0, z + 0.03], [e * x, seat, z], [0.038, 0.06], p); k.beam([e * x, 0, -d * 0.36], [e * x, along(line)(0.16).y, along(line)(0.16).z + 0.02], [0.034, 0.045], p); }
    else { edges(k, line, x, 0.014, p); for (const e of [-1, 1]) for (const [z, y] of [[d * 0.38, seat + 0.01], [-d * 0.2, seat + 0.1]] as const) k.tube([[e * x, y, z - 0.05], [e * x, 0.012, z], [e * x, 0.012, z + 0.02]], 0.013, p, { sides: 6 }); for (const z of [d * 0.39, -d * 0.19]) k.pole([-x, 0.013, z], [x, 0.013, z], 0.013, p, { sides: 6 }); }
    for (const t of [0, 1]) { const { y, z } = along(line)(t); if (teak) k.box([0, y - 0.022, z], [2 * x, 0.04, 0.034], p); else k.pole([-x, y, z], [x, y, z], 0.014, p, { sides: 6 }); }
    const n = Math.round(lengthOf(line) / (teak ? 0.034 : 0.026));
    const at = along(line);
    for (let i = 1; i < n; i++) { const { y, z, lean } = at(i / n); const up = teak ? 0.02 : 0.012; k.pole([-x, y + up * Math.cos(lean), z + up * Math.sin(lean)], [x, y + up * Math.cos(lean), z + up * Math.sin(lean)], teak ? 0.009 : 0.0065, cord, { sides: 4, open: true }); }
    if (teak) for (const e of [-0.33, 0, 0.33]) skin(k, line.map(([y, z]): Spot => [y + 0.033, z]), 0.045, cord, { sag: 0, parts: 8 });
    pillow(k, line, w * 0.62, 0.028, paint.fabric(teak ? "#ece5d6" : s.cord));
  }),

  /** Things to lie on right on the grass: an air mattress, or a folding mat. */
  soft: define({ form: "air" as "air" | "mat", colour: "#4f9fb5", other: "#f2efe6" }, (k, { w, d, h }, s) => {
    if (s.form === "mat") {
      const cloth = [paint.fabric(s.colour), paint.fabric(s.other)] as const;
      const line: Spot[] = [[h - 0.057, -d / 2 + 0.07], [0.012, -d * 0.14], [0.012, d * 0.18], [0.012, d / 2 - 0.004]];
      line.slice(1).forEach(([y1, z1], i) => { const [y0, z0] = line[i]!; const n = 3; for (let j = 0; j < n; j++) { const q = (j + 0.5) / n; k.cushion([0, y0 + (y1 - y0) * q, z0 + (z1 - z0) * q], [w, 0.1, Math.hypot(y1 - y0, z1 - z0) / n - 0.002], cloth[(i + j) % 2]!, { turn: [-Math.atan2(y1 - y0, z1 - z0), 0, 0], puff: 0.1 }); } });
      const p = paint.wood("#b98450");
      for (const e of [-1, 1]) { k.beam([e * (w / 2 - 0.05), 0.012, -d * 0.14], [e * (w / 2 - 0.05), h - 0.1, -d / 2 + 0.05], [0.026, 0.03], p); k.beam([e * (w / 2 - 0.05), 0, -d / 2 + 0.03], [e * (w / 2 - 0.05), h * 0.62, -d * 0.38], [0.026, 0.03], p); }
      return;
    }
    const [p, q] = [paint.plastic(s.colour), paint.plastic(s.other)];
    const n = 6;
    const r = w / n / 2;
    const line = rounded([[h - 0.12, -d / 2 + 0.05], [r + 0.07, -d * 0.2], [r, 0], [r + 0.04, d * 0.2], [r, d / 2 - 0.05]], 4);
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; k.tube(line.map(([y, z]): At => [x, y, z]), r * 1.0, i % 2 ? q : p, { sides: 8 }); }
    for (const t of [0, 1]) { const { y, z } = along(line)(t); k.pole([-w / 2, y, z], [w / 2, y, z], r * 1.02, p, { sides: 10 }); }
    k.cushion([0, h - 0.13, -d / 2 + 0.17], [w * 0.8, 0.1, 0.24], q, { turn: [0.6, 0, 0], puff: 0.1 });
    k.lathe([w * 0.32, 0.135, d * 0.02], [[0.05, 0], [0.05, 0.02], [0.03, 0.02], [0.03, 0.0]], p, { sides: 10 });
  }),
};
