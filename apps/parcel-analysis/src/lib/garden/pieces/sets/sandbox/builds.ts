import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const SIDES = [-1, 1] as const;
const TURN = Math.PI * 2;
type Flat = readonly [number, number];

const bumps = (k: Kit) => { const [a, b] = [k.random(0, 6), k.random(0, 6)]; return (x: number, z: number) => 0.018 * Math.sin(x * 6.1 + a) * Math.sin(z * 5.3 + b) + 0.012 * Math.sin(x * 11 + z * 7 + b); };

function sandBed(k: Kit, [x, z]: Flat, [w, d]: Flat, y: number, colour?: string) {
  const up = bumps(k);
  k.sheet((u, v) => { const [a, b] = [(u - 0.5) * w, (0.5 - v) * d]; const middle = Math.sin(u * Math.PI) * Math.sin(v * Math.PI); return [x + a, y + up(a, b) * middle + 0.025 * middle, z + b]; }, paint.sand(colour), { parts: [9, 8] });
}

function sandDisc(k: Kit, at: (t: number) => Flat, y: number, n = 24) {
  const up = bumps(k);
  k.sheet((u, v) => { const [x, z] = at(u); const r = 1 - 0.99 * v; return [x * r, y + (up(x * r, z * r) + 0.025) * (1 - r * r), z * r]; }, paint.sand(), { parts: [n, 5] });
}

function bucket(k: Kit, [x, y, z]: At, colour: string, turn = 0) {
  k.within([x, y - 0.008, z], [0, turn, 0], () => {
    k.lathe([0, 0, 0], [[0, 0], [0.065, 0], [0.09, 0.15], [0.098, 0.15], [0.098, 0.165], [0.084, 0.165], [0.062, 0.02], [0, 0.02]], paint.plastic(colour), { sides: 14 });
    k.tube([[-0.092, 0.15, 0], [-0.07, 0.2, 0.05], [0, 0.215, 0.075], [0.07, 0.2, 0.05], [0.092, 0.15, 0]], 0.006, paint.plastic("#f0ead8"), { sides: 4 });
  });
}

function spade(k: Kit, [x, y, z]: At, colour: string, turn = 0) {
  k.within([x, y - 0.03, z], [0.35, turn, 0], () => {
    k.box([0, 0, 0], [0.09, 0.13, 0.012], paint.plastic(colour));
    k.pole([0, 0.1, 0], [0, 0.34, 0], 0.012, paint.plastic(colour));
    k.pole([-0.04, 0.345, 0], [0.04, 0.345, 0], 0.013, paint.plastic(colour));
  });
}

/** A castle as it falls out of a bucket: a tower with two smaller ones. */
function sandCastle(k: Kit, [x, y, z]: At, size = 1) {
  for (const [a, b, r, h] of [[0, 0, 0.12, 0.24], [0.2, 0.05, 0.08, 0.15], [-0.14, 0.13, 0.07, 0.13]] as const) {
    const [cx, cz, cr, ch] = [x + a * size, z + b * size, r * size, h * size];
    k.lathe([cx, y - 0.03, cz], [[cr, 0], [cr * 0.8, ch], [0, ch]], paint.sand("#d9c08a"), { sides: 14 });
    k.around(5, cr * 0.62, ([p, , q], turn) => k.box([cx + p, y - 0.03 + ch - 0.004, cz + q], [cr * 0.34, cr * 0.32, cr * 0.26], paint.sand("#d9c08a"), { turn: [0, turn, 0] }));
  }
}

/** Toys in the sand. Under a `limit` they stay below it and the spade lies. */
function toys(k: Kit, y: number, [x, z]: Flat, size: number, [a, b]: [string, string] = ["#c9443b", "#3f6f9c"], limit = Infinity) {
  const fit = Math.min(1, (limit - y - 0.025) / 0.215);
  if (fit <= 0.2) return;
  const at = (p: number, q: number, draw: () => void) => k.within([x + size * p, y, z + size * q], 0, draw, fit);
  at(-0.2, -0.12, () => sandCastle(k, [0, 0.02, 0], Math.min(1, size * 0.75)));
  at(0.24, 0.06, () => bucket(k, [0, 0.015, 0], a, 0.5));
  if (limit === Infinity) spade(k, [x + size * 0.02, y + 0.02, z + size * 0.24], b, 0.6);
  else at(0.02, 0.26, () => k.within([0, 0.075, 0], [1.42, 0, 0.9], () => spade(k, [0, 0, 0], b)));
}
/** How high the sand stands in an open pit, so that there is room for toys. */
const level = (h: number) => Math.max(h * 0.3, h - 0.22);

/** Four walls of lying boards with posts inside the corners. */
function boardBox(k: Kit, [w, d]: Flat, h: number, wood: Paint, { board = 0.14, thick = 0.032, post = 0.07 }: { board?: number; thick?: number; post?: number } = {}) {
  for (const s of SIDES) {
    k.wall([-w / 2, 0, s * (d / 2 - thick / 2)], [w / 2, 0, s * (d / 2 - thick / 2)], h, { lie: true, board, gap: 0.006, thick }, wood);
    k.wall([s * (w / 2 - thick / 2), 0, -d / 2 + thick], [s * (w / 2 - thick / 2), 0, d / 2 - thick], h, { lie: true, board, gap: 0.006, thick }, wood);
    for (const z of SIDES) k.box([s * (w / 2 - thick - post / 2), 0, z * (d / 2 - thick - post / 2)], [post, h - 0.006, post], wood);
  }
}

const cornersOf = (n: number, rx: number, rz: number): Flat[] => {
  const all = Array.from({ length: n }, (_, i): Flat => { const a = ((i + 0.5) / n) * TURN; return [Math.sin(a), Math.cos(a)]; });
  const [mx, mz] = [Math.max(...all.map(([x]) => Math.abs(x))), Math.max(...all.map(([, z]) => Math.abs(z)))];
  return all.map(([x, z]) => [(x / mx) * rx, (z / mz) * rz]);
};
const along = (points: readonly Flat[]) => (t: number): Flat => { const s = (((t % 1) + 1) % 1) * points.length; const i = Math.floor(s) % points.length; const [a, b] = [points[i]!, points[(i + 1) % points.length]!]; const f = s - Math.floor(s); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
const oval = (rx: number, rz: number) => (t: number): Flat => [Math.sin(t * TURN) * rx, Math.cos(t * TURN) * rz];

const SEAT = 0.03;

export const BUILDS = {
  /** A square of boards. */
  "board-box": define({ seats: "corners" as "corners" | "edge" | "none", cover: "none" as "none" | "tarp", wood: "#c79a63", accent: "#4f7f9c" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const flat = s.seats === "none" ? 0 : SEAT;
    const rim = s.cover === "tarp" ? h - 0.072 : h;
    const over = s.seats === "edge" ? 0.05 : 0;
    boardBox(k, [w - 2 * over, d - 2 * over], rim - flat, wood);
    if (s.seats === "corners") for (const a of SIDES) for (const b of SIDES) {
      const q = Math.min(0.42, w * 0.3);
      const cut = (from: number, to: number) => { const p = (m: number, side: 0 | 1): At => (side ? [a * (w / 2 - m), h, b * d / 2] : [a * w / 2, h, b * (d / 2 - m)]); k.slab(from < 0.01 ? [[a * w / 2, h, b * d / 2], p(to, 0), p(to, 1)] : [p(from, 0), p(to, 0), p(to, 1), p(from, 1)], SEAT, wood, { grain: [a, 0, -b] }); };
      cut(0, q * 0.49); cut(q * 0.51, q);
    }
    if (s.seats === "edge") {
      const q = 0.19;
      for (const b of SIDES) k.box([0, h - SEAT, b * (d / 2 - q / 2)], [w, SEAT, q], wood);
      for (const a of SIDES) k.box([a * (w / 2 - q / 2), h - SEAT, 0], [q, SEAT, d - 2 * q - 0.008], wood);
      for (const a of SIDES) for (const b of SIDES) for (const c of [0.05, 0.14]) k.pole([a * (w / 2 - c), h - 0.004, b * (d / 2 - 0.095)], [a * (w / 2 - c), h + 0.001, b * (d / 2 - 0.095)], 0.008, paint.galvanised(), { sides: 6 });
    }

    if (s.cover === "tarp") {
      const top = (u: number, v: number): At => { const x = (u - 0.5) * (w - 0.02); const z = (0.5 - v) * (d - 0.02); const edge = Math.min(u, 1 - u, v, 1 - v) * 2; return [x, rim + 0.012 + 0.036 * Math.min(1, edge * 1.6) * (0.8 + 0.2 * Math.sin(u * 13) * Math.sin(v * 11)), z]; };
      k.sheet((u, v) => { const back = v > 0.72 ? (v - 0.72) / 0.28 : 0; const p = top(u, Math.min(v, 0.72)); return [p[0], p[1] + 0.03 * Math.sin(back * Math.PI), p[2] + back * 0.2]; }, paint.fabric(s.accent), { parts: [12, 12] });
      for (const e of SIDES) { k.sheet((u, v) => [e * (w / 2 - 0.001), rim + 0.012 - 0.12 * (1 - v), e * (0.5 - u) * d * 0.72 + d * 0.14], paint.fabric(s.accent), { parts: [6, 1] }); for (let i = 0; i < 5; i++) k.lathe([e * (w / 2 - 0.003), rim - 0.09, d * (0.44 - i * 0.15)], [[0, 0], [0.012, 0.012], [0, 0.024]], paint.galvanised(), { sides: 6 }); }
      k.sheet((u, v) => [(u - 0.5) * w * 0.99, rim + 0.012 - 0.12 * (1 - v), d / 2 - 0.001], paint.fabric(s.accent), { parts: [8, 1] });
    }
    sandBed(k, [0, 0], [w - 2 * over - 0.07, d - 2 * over - 0.07], level(rim));
    if (s.cover === "none") toys(k, level(rim), [0, 0], Math.min(w, d) * 0.6, undefined, h);
  }),

  /** The two halves of the lid fold out to benches. */
  "folding-lid": define({ open: true as boolean, wood: "#b98a55" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = Math.min(0.28, h * 0.6);
    boardBox(k, [w - 0.04, d - 0.04], box, wood);
    if (s.open) {
      const each = (d / 2) / 2;
      for (const e of SIDES) {
        k.within([0, box + 0.001, e * (d / 2 - each / 2)], 0, () => { k.deck([0, 0, 0], [w, each], { board: 0.12, gap: 0.01, thick: 0.024 }, wood); for (const x of SIDES) k.box([x * w * 0.36, 0.024, 0], [0.05, 0.03, each - 0.02], wood); });
        for (let i = 0; i < 3; i++) { const y = box + 0.09 + i * ((h - box - 0.09) / 3); k.beam([-w / 2, y + 0.045, e * (d / 2 - 0.05 + i * 0.012)], [w / 2, y + 0.045, e * (d / 2 - 0.05 + i * 0.012)], [0.022, Math.min(0.12, (h - box - 0.09) / 3 - 0.01)], wood); }
        for (const x of SIDES) { k.beam([x * w * 0.36, box + 0.03, e * (d / 2 - 0.08)], [x * w * 0.36, h - 0.02, e * (d / 2 - 0.045)], [0.05, 0.035], wood); k.box([x * w * 0.36, box + 0.03, e * (d / 2 - 0.16)], [0.06, 0.012, 0.14], paint.galvanised()); }
      }
      sandBed(k, [0, 0], [w - 0.11, d - 0.11], box * 0.6);
      toys(k, box * 0.6, [0, 0], Math.min(w, d) * 0.36);
    } else {
      for (const e of SIDES) {
        k.within([0, box, e * d / 4], 0, () => k.deck([0, 0, 0], [w, d / 2 - 0.006], { board: 0.13, gap: 0.006, thick: 0.026 }, wood));
        for (const x of [-0.38, 0, 0.38]) k.box([x * w, box + 0.026, e * d / 4], [0.07, h - box - 0.026 - (x ? 0.012 : 0), d / 2 - 0.08], wood);
        for (const x of [-0.19, 0.19]) k.tube([[x * w - 0.06, box + 0.026, e * (d / 2 - 0.1)], [x * w - 0.05, h - 0.002, e * (d / 2 - 0.1)], [x * w + 0.05, h - 0.002, e * (d / 2 - 0.1)], [x * w + 0.06, box + 0.026, e * (d / 2 - 0.1)]], 0.009, paint.galvanised(), { sides: 6 });
      }
      for (const x of [-0.3, 0.3]) for (const e of SIDES) k.box([x * w, box + 0.026, e * 0.05], [0.05, 0.006, 0.09], paint.galvanised());
    }
  }),

  /** A square box under a cloth roof on two posts. */
  "cloth-roof": define({ roof: "tilt" as "tilt" | "arch" | "tent", wood: "#c79a63", cloth: "#5f8f9c", trim: "#f0ead8" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = 0.24;
    const four = s.roof === "tent";
    const cloth = paint.fabric(s.cloth);
    const [bw, bd] = [w - 0.04, d - 0.04];
    boardBox(k, [bw, bd], box - SEAT, wood, { board: 0.11 });
    for (const a of SIDES) k.within([a * (bw / 2 - 0.1), 0, 0], 0, () => k.box([0, box - SEAT, 0], [0.22, SEAT, bd], wood));
    const post = 0.06;
    if (four) {
      const eaves = h - Math.min(0.5, w * 0.3);
      for (const a of SIDES) for (const b of SIDES) k.box([a * (bw / 2 - post / 2), 0, b * (bd / 2 - post / 2)], [post, eaves + 0.02, post], wood);
      k.sheet((u, v) => { const t = u * 4; const i = Math.min(3, Math.floor(t)); const c: Flat[] = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]]; const f = t - i; const [p, q] = [c[i]!, c[i + 1]!]; const r = 1 - v * 0.99; return [(p[0] + (q[0] - p[0]) * f) * r * w / 2, eaves + (h - 0.05 - eaves) * v ** 1.25, (p[1] + (q[1] - p[1]) * f) * r * d / 2]; }, cloth, { parts: [16, 4] });
      k.lathe([0, h - 0.08, 0], [[0.04, 0], [0.03, 0.05], [0, 0.08]], paint.fabric(s.trim), { sides: 10 });
      for (const [turn, half, out] of [[0, w / 2, d / 2], [Math.PI / 2, d / 2, w / 2], [Math.PI, w / 2, d / 2], [-Math.PI / 2, d / 2, w / 2]] as const) k.within([0, 0, 0], turn, () => k.sheet((u, v) => [(u - 0.5) * 2 * half, eaves + 0.002 - (1 - v) * (0.07 + 0.07 * Math.abs(Math.sin(u * 5 * Math.PI))), out - 0.001], paint.fabric(s.trim), { parts: [20, 1] }));
    } else {
      const top = h - (s.roof === "arch" ? 0.05 : 0.24);
      for (const a of SIDES) {
        const x = a * (bw / 2 - 0.02);
        k.box([x, 0, 0], [0.045, top, 0.09], wood);
        for (const b of SIDES) k.beam([x, box * 0.5, b * bd * 0.28], [x, h * 0.42, b * 0.03], [0.03, 0.06], wood);
        k.pole([x - a * 0.03, top - 0.12, 0], [x + a * 0.018, top - 0.12, 0], 0.03, paint.plastic("#33383d"), { sides: 8 });
      }
      const lift = (q: number) => (s.roof === "arch" ? h - 0.012 - 0.3 * q * q : h - 0.225 + q * -0.21);
      const reach = d / 2 - 0.01;
      for (const a of SIDES) k.tube(Array.from({ length: 7 }, (_, i): At => { const q = -1 + i / 3; return [a * (w / 2 - 0.03), lift(q) - 0.02, q * reach]; }), 0.016, wood, { sides: 6 });
      for (const q of [-1, 1]) k.pole([-w / 2 + 0.03, lift(q) - 0.02, q * reach], [w / 2 - 0.03, lift(q) - 0.02, q * reach], 0.016, wood);
      k.sheet((u, v) => { const q = 1 - 2 * v; return [(u - 0.5) * w, lift(q), q * reach]; }, cloth, { parts: [2, 10], thickness: 0.005 });
      for (const b of SIDES) k.sheet((u, v) => [(u - 0.5) * w * b, lift(b) - (1 - v) * (0.07 + 0.05 * Math.abs(Math.sin(u * 7 * Math.PI))), b * (reach + 0.004)], paint.fabric(s.trim), { parts: [28, 1] });
    }
    sandBed(k, [0, 0], [bw - 0.07, bd - 0.07], box * 0.6);
    toys(k, box * 0.6, [0, 0], Math.min(w, d) * 0.5);
  }),

  /** A little open house over the sand. */
  house: define({ counter: false as boolean as boolean, roof: "boards" as "boards" | "shingles", wood: "#c08f58", accent: "#b3432f" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const accent = paint.paintedWood(s.accent);
    const [bw, bd] = [w - 0.2, d - 0.2];
    const box = 0.26;
    const eaves = h - 0.5;
    boardBox(k, [bw, bd], box - SEAT, wood);
    for (const b of SIDES) k.box([0, box - SEAT, b * (bd / 2 - 0.08)], [bw, SEAT, 0.2], wood);
    for (const a of SIDES) for (const b of SIDES) k.box([a * (bw / 2 - 0.04), 0, b * (bd / 2 - 0.04)], [0.07, eaves, 0.07], wood);
    for (const b of SIDES) k.beam([-bw / 2, eaves - 0.04, b * (bd / 2 - 0.04)], [bw / 2, eaves - 0.04, b * (bd / 2 - 0.04)], [0.05, 0.08], wood);
    if (s.roof === "shingles") k.roof("gable", { at: [0, eaves - 0.01, 0], size: [w - 0.03, d - 0.07], rise: 0.46, paint: paint.shingles("#6f7f6a"), gable: wood, ridge: "x", trim: accent });
    else for (const b of SIDES) for (let i = 0; i < 5; i++) { const [t, t2] = [i / 5, Math.min(1, (i + 1.2) / 5)]; const p = (q: number, up: number): Flat => [eaves + 0.47 * q + up, b * (d / 2) * (1 - q)]; const [[y, a], [y2, c]] = [p(t, 0.028), p(t2, 0.01)]; k.slab([[-w / 2, y, a], [w / 2, y, a], [w / 2, y2, c], [-w / 2, y2, c]], 0.02, accent); }
    if (s.counter) {
      k.wall([-bw / 2 + 0.08, box, bd / 2 - 0.03], [bw / 2 - 0.08, box, bd / 2 - 0.03], 0.36, { board: 0.1, gap: 0.006 }, accent);
      k.box([0, box + 0.36, bd / 2 + 0.02], [bw + 0.04, 0.03, 0.2], wood);
      k.wall([-bw / 2 + 0.05, box, -bd / 2 + 0.03], [bw / 2 - 0.05, box, -bd / 2 + 0.03], eaves - box - 0.1, { lie: true, board: 0.11, gap: 0.006 }, wood);
      k.box([0, eaves - 0.3, bd / 2 + 0.03], [bw * 0.62, 0.17, 0.02], accent);
      for (const x of [-0.2, 0, 0.2]) k.disc([x * bw * 1.1, eaves - 0.25, bd / 2 + 0.041], 0.035, 0.001, paint.plastic("#e0a63a"), { sides: 8 });
      bucket(k, [-bw * 0.28, box + 0.4, bd / 2 + 0.02], "#e0a63a"); bucket(k, [bw * 0.25, box + 0.4, bd / 2 + 0.02], "#4f8f9c", 1);
      for (const [x, r] of [[-0.05, 0.04], [0.06, 0.035]] as const) k.lathe([x * bw * 2, box + 0.39, bd / 2 + 0.03], [[r, 0], [r * 0.8, 0.07], [0, 0.07]], paint.sand("#d9c08a"), { sides: 10 });
    } else for (const a of SIDES) { k.beam([a * (bw / 2 - 0.04), box + 0.38, -bd / 2 + 0.05], [a * (bw / 2 - 0.04), box + 0.38, bd / 2 - 0.05], [0.04, 0.07], wood); k.wall([a * (bw / 2 - 0.04), box, bd / 2 - 0.09], [a * (bw / 2 - 0.04), box, -bd / 2 + 0.09], 0.35, { board: 0.07, gap: 0.06, thick: 0.018 }, accent); }
    sandBed(k, [0, 0], [bw - 0.07, bd - 0.07], box * 0.6);
    toys(k, box * 0.6, [0, s.counter ? -0.1 : 0], Math.min(w, d) * 0.45);
  }),

  /** Boards around more than four sides, with a seat on each. */
  "many-sided": define({ sides: 6, layers: 2, wide: 0.2, wood: "#b57f49" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const outer = cornersOf(s.sides, w / 2, d / 2);
    const scale = (q: number) => outer.map(([x, z]): Flat => [x * (1 - (2 * q) / w), z * (1 - (2 * q) / d)]);
    const [mid, inner] = [scale(0.05), scale(s.wide)];
    outer.forEach((a, i) => {
      const n = (i + 1) % s.sides;
      const b = outer[n]!;
      const gap = 0.006 / Math.hypot(b[0] - a[0], b[1] - a[1]);
      const at = (p: Flat, q: Flat, t: number): At => [p[0] + (q[0] - p[0]) * t, h, p[1] + (q[1] - p[1]) * t];
      k.slab([at(a, b, gap), at(a, b, 1 - gap), at(inner[i]!, inner[n]!, 1 - gap), at(inner[i]!, inner[n]!, gap)], SEAT, wood, { grain: [b[0] - a[0], 0, b[1] - a[1]] });
      const [p, q] = [mid[i]!, mid[n]!];
      k.wall([p[0], 0, p[1]], [q[0], 0, q[1]], h - SEAT, { lie: true, board: (h - SEAT) / s.layers, gap: 0.006, thick: 0.034 }, wood);
      const post = scale(0.1)[i]!;
      k.box([post[0], 0, post[1]], [0.07, h - SEAT, 0.07], wood, { turn: [0, Math.atan2(post[0], post[1]), 0] });
    });
    sandDisc(k, along(mid), level(h), s.sides * 4);
    toys(k, level(h), [0, 0], Math.min(w, d) * 0.55, ["#e0a63a", "#5f9150"], h);
  }),

  /** A quarter of a circle for a corner. */
  corner: define({ wood: "#a8713f", bench: true as boolean }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const low = Math.min(0.3, h * 0.6);
    const o: Flat = [-w / 2 + 0.03, -d / 2 + 0.03];
    const arc = (t: number, r = 1): Flat => { const a = (t * Math.PI) / 2; return [o[0] + Math.sin(a) * (w - 0.06) * r, o[1] + Math.cos(a) * (d - 0.06) * r]; };
    const n = 9;
    for (let i = 0; i < n; i++) { const [[x, z], [a, b]] = [arc(i / n), arc((i + 1) / n)]; k.wall([x, 0, z], [a, 0, b], low - SEAT, { lie: true, board: 0.13, thick: 0.03 }, wood); const [[c, e], [f, g]] = [arc((i + 0.02) / n, 1.02), arc((i + 0.98) / n, 1.02)]; const [[p, q], [u, v]] = [arc((i + 0.98) / n, 0.9), arc((i + 0.02) / n, 0.9)]; k.slab([[c, low, e], [f, low, g], [p, low, q], [u, low, v]], SEAT, wood, { grain: [f - c, 0, g - e] }); }
    k.wall([-w / 2, 0, -d / 2 + 0.016], [w / 2 - 0.02, 0, -d / 2 + 0.016], h - 0.03, { lie: true, board: 0.11, gap: 0.01, thick: 0.03 }, wood);
    k.wall([-w / 2 + 0.016, 0, d / 2 - 0.02], [-w / 2 + 0.016, 0, -d / 2 + 0.034], h - 0.03, { lie: true, board: 0.11, gap: 0.01, thick: 0.03 }, wood);
    k.box([0, h - 0.03, -d / 2 + 0.05], [w, 0.03, 0.1], wood); k.box([-w / 2 + 0.05, h - 0.03, 0.05], [0.1, 0.03, d - 0.1], wood);
    if (s.bench) { const q = Math.min(w, d) * 0.42; for (const [f, t] of [[0.02, 0.32], [0.34, 0.65], [0.67, 1]] as const) { const p = (m: number, side: 0 | 1): At => (side ? [o[0] + 0.02 + m * q, low + 0.02, o[1] + 0.02] : [o[0] + 0.02, low + 0.02, o[1] + 0.02 + m * q]); k.slab([p(f, 0), p(t, 0), p(t, 1), p(f, 1)], SEAT, wood, { grain: [1, 0, -1] }); } }
    const up = bumps(k);
    k.sheet((u, v) => { const [x, z] = arc(u, 0.98 * (1 - v * 0.985)); return [x, low * 0.6 + up(x, z) * Math.sin(v * Math.PI), z]; }, paint.sand(), { parts: [12, 6] });
    toys(k, low * 0.6, [-w * 0.02, -d * 0.02], Math.min(w, d) * 0.42);
  }),

  /** Short posts side by side around the sand. */
  palisade: define({ shape: "round" as "round" | "bean", wave: 0, wood: "#b98a55" }, (k, { w, d, h }, s) => {
    const r = 0.055;
    const log = paint.roughWood(s.wood);
    const at = (t: number, inset = 0): Flat => {
      const a = t * TURN;
      if (s.shape === "round") return [Math.sin(a) * (w / 2 - r - inset), Math.cos(a) * (d / 2 - r - inset)];
      const dent = 0.42 * Math.exp(-((Math.sin(a) / 0.5) ** 2)) * (Math.cos(a) > 0 ? 1 : 0);
      return [Math.sin(a) * (w / 2 - r - inset), Math.cos(a) * (d / 2 - r - inset) * (1 - dent) * (1 + (s.shape === "bean" && Math.cos(a) > 0 ? 0.36 : 0))];
    };
    const fine = Array.from({ length: 241 }, (_, i) => at(i / 240));
    const long = fine.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - fine[i]![0], z - fine[i]![1]), 0);
    const count = Math.max(24, Math.min(64, Math.round(long / (r * 1.98))));
    let [gone, next, done] = [0, 0, 0];
    for (let i = 1; i <= 240 && done < count; i++) { const [p, q] = [fine[i - 1]!, fine[i]!]; const step = Math.hypot(q[0] - p[0], q[1] - p[1]); while (gone + step >= next && done < count) { const f = (next - gone) / step; const t = done / count; const top = s.wave ? h * (1 - s.wave / 2 + (s.wave / 2) * Math.cos(t * TURN * 3 + Math.PI)) : h * (done % 2 ? 1 : 0.94); k.pole([p[0] + (q[0] - p[0]) * f, 0, p[1] + (q[1] - p[1]) * f], [p[0] + (q[0] - p[0]) * f, top, p[1] + (q[1] - p[1]) * f], r * (count === 64 ? 1.05 : 1), log, { sides: 8, ends: paint.logEnd() }); next += long / count; done++; } gone += step; }
    const sand = level(h * (1 - s.wave));
    sandDisc(k, (t) => at(t, 0.02), sand, 32);
    toys(k, sand, [0, s.shape === "bean" ? -d * 0.14 : 0], Math.min(w, d) * 0.5, ["#4f8f9c", "#d08a2e"], h);
  }),

  /** Lying logs that cross at the corners. */
  logs: define({ layers: 2, stumps: false as boolean as boolean, wood: "#b98a55" }, (k, { w, d, h }, s) => {
    const log = paint.roughWood(s.wood);
    const ends = paint.logEnd();
    const low = s.stumps ? Math.min(0.24, h * 0.7) : h;
    const r = (low - 0.002) / (2 + 1.88 * (s.layers - 1));
    const [x, z] = [w / 2 - 0.16 - (s.stumps ? 0.2 : 0), d / 2 - 0.16 - (s.stumps ? 0.2 : 0)];
    const over = s.stumps ? 0.02 : 0.16;
    for (let i = 0; i < s.layers; i++) for (const e of SIDES) {
      const y = r + i * r * 1.88 - 0.005;
      k.pole([-x - over, y, e * z], [x + over, y, e * z], r, log, { sides: 11, ends });
      k.pole([e * x, y + 0.006, -z - (over - 0.01)], [e * x, y + 0.006, z + (over - 0.01)], r * 0.985, log, { sides: 11, ends });
    }
    if (s.stumps) for (const [a, b, q] of [[-1, 1, 0.17], [1, 1, 0.19], [1, -1, 0.17], [-1, -1, 0.19]] as const) { k.lathe([a * (w / 2 - 0.2), 0, b * (d / 2 - 0.2)], [[0.2, 0], [q, 0.05], [q, h - (q > 0.18 ? 0 : 0.05)]], paint.bark(), { sides: 14 }); k.lathe([a * (w / 2 - 0.2), h - (q > 0.18 ? 0 : 0.05), b * (d / 2 - 0.2)], [[q, 0], [0, 0.0001]], paint.logEnd(), { sides: 14 }); }
    sandBed(k, [0, 0], [2 * x, 2 * z], level(low));
    toys(k, level(low), [0, 0], Math.min(x, z) * 1.2, undefined, h);
  }),

  /** Boulders in a ring. */
  boulders: define({ grasses: 2, stone: "#aaa498" }, (k, { w, d, h }, s) => {
    const count = Math.max(9, Math.round((Math.PI * (w + d)) / 2 / 0.42));
    const at = (t: number, inset: number): Flat => { const q = 1 + 0.05 * Math.sin(t * TURN * 3 + 1); return [Math.sin(t * TURN) * (w / 2 - inset) * Math.min(1, q), Math.cos(t * TURN) * (d / 2 + 0.03 - inset) * Math.min(1, q)]; };
    for (let i = 0; i < count; i++) { const [x, z] = at(i / count, 0.2); const big = i % 3 === 1; k.within([x, 0, z], (i / count) * TURN, () => k.rock([0, 0, 0], [0.5, h * (big ? 0.97 : k.random(0.6, 0.85)), 0.4], paint.stone(i % 2 ? s.stone : "#beb7a9"), true)); }
    sandDisc(k, (t) => at(t, 0.2), h * 0.42, 28);
    if (s.grasses) for (let i = 0; i < s.grasses; i++) { const [x, z] = at(0.4 + i * 0.27, 0.42); k.plant([x, h * 0.38, z], "grass", { spread: 0.36, height: h * 0.5 }); }
    toys(k, h * 0.42, [0, 0.1], Math.min(w, d) * 0.42, undefined, h);
  }),

  /** A round wall of masonry, bricks or one cast ring. */
  "round-wall": define({ wall: "stone" as "stone" | "brick" | "concrete" | "corten", wood: "#a8713f" }, (k, { w, d, h }, s) => {
    const [rx, stretch] = [w / 2, [1, d / w] as [number, number]];
    const deep = s.wall === "corten" ? 0.06 : s.wall === "concrete" ? 0.11 : 0.22;
    if (s.wall === "stone") { k.lathe([0, 0, 0], [[rx - 0.02, 0], [rx - 0.02, h - 0.06], [rx - deep, h - 0.06], [rx - deep, 0]], paint.masonry(), { sides: 32, stretch }); k.stoneRing([0, h - 0.06, 0], [rx - deep / 2 - 0.012, (d / 2) - deep / 2 - 0.012], 0.06, [0.36, 0.06, deep + 0.02], paint.stone("#bdb5a6")); }
    else if (s.wall === "brick") { k.lathe([0, 0, 0], [[rx - 0.02, 0], [rx - 0.02, h - 0.07], [rx - deep, h - 0.07], [rx - deep, 0]], paint.redBrick(), { sides: 36, stretch }); const n = Math.round((Math.PI * w) / 0.125); for (let i = 0; i < n; i++) { const a = (i / n) * TURN; k.within([Math.sin(a) * (rx - deep / 2 - 0.004), h - 0.07, Math.cos(a) * (rx - deep / 2 - 0.004) * stretch[1]], a, () => k.box([0, 0, 0], [0.112, 0.07, deep + 0.006], paint.redBrick("#ead9d2"))); } }
    else if (s.wall === "concrete") {
      k.lathe([0, 0, 0], [[rx - 0.008, 0], [rx, 0.02], [rx, h - 0.045], [rx - 0.012, h - SEAT - 0.002], [rx - deep, h - SEAT - 0.002], [rx - deep, 0]], paint.concrete(), { sides: 36, stretch });
      const n = 22; const half = (u: number, r: number): At => [Math.sin(u) * r, h, Math.cos(u) * r * stretch[1]];
      for (let i = 0; i < n; i++) { const [a, b] = [((i + 0.03) / n - 0.25) * Math.PI * 1.1 + Math.PI * 0.77, ((i + 0.97) / n - 0.25) * Math.PI * 1.1 + Math.PI * 0.77]; k.slab([half(a, rx - 0.001), half(b, rx - 0.001), half(b, rx - 0.3), half(a, rx - 0.3)], SEAT, paint.wood(s.wood), { grain: [Math.sin(a), 0, Math.cos(a)] }); }
    } else {
      k.lathe([0, 0, 0], [[rx - 0.012, 0], [rx - 0.012, h - 0.008], [rx, h - 0.008], [rx, h], [rx - deep, h], [rx - deep, h - 0.008], [rx - 0.02, h - 0.008], [rx - 0.02, 0]], paint.rustedSteel(), { sides: 40, stretch, sharp: false });
      for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TURN; k.within([Math.sin(a) * (rx - 0.04), 0, Math.cos(a) * (rx - 0.04) * stretch[1]], a, () => k.box([0, 0, 0], [0.008, h - 0.01, 0.045], paint.rustedSteel())); }
    }
    sandDisc(k, oval(rx - deep + 0.004, (rx - deep) * stretch[1] + 0.004), level(h), 32);
    if (s.wall === "corten") for (const [x, z, q] of [[-0.55, -0.4, 0.3], [-0.38, -0.56, 0.22]] as const) k.rock([x * rx, level(h) - 0.03, z * rx * stretch[1]], [q, q * 0.75, q * 0.85], paint.stone(), true);
    toys(k, level(h), [0.04, 0.05], Math.min(w, d) * 0.5, undefined, h);
  }),

  /** A square of concrete or steel with a wooden bench on one side. */
  "modern-square": define({ body: "concrete" as "concrete" | "corten" | "gabion", wood: "#a8713f" }, (k, { w, d, h }, s) => {
    const thick = s.body === "corten" ? 0.05 : s.body === "gabion" ? 0.24 : 0.12;
    const low = s.body === "gabion" ? h - SEAT - 0.012 : Math.min(0.3, h * 0.68);
    const body = s.body === "corten" ? paint.rustedSteel() : paint.concrete();
    const wood = paint.wood(s.wood);
    if (s.body === "gabion") {
      const stones = (cx: number, cz: number, long: number, turn: number) => k.within([cx, 0, cz], turn, () => {
        k.box([0, 0.004, 0], [long - 0.05, low - 0.05, thick - 0.06], paint.stone("#cfc8bb"));
        const n = Math.round(long / 0.17);
        for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { k.rock([(-0.5 + (i + 0.5) / n) * (long - 0.1), 0.01 + j * low * 0.45, thick / 2 - 0.055], [0.19, low * 0.5, 0.1], paint.stone(["#cfc8bb", "#e2dbcd", "#b5aea1"][(i + j) % 3]!)); }
        for (const z of SIDES) k.sheet((u, v) => [(u - 0.5) * long, v * low, z * (thick / 2 - 0.002)], paint.wire(), { parts: [1, 1] });
        for (const y of [0.006, low - 0.004]) for (const z of SIDES) k.beam([-long / 2, y, z * (thick / 2 - 0.004)], [long / 2, y, z * (thick / 2 - 0.004)], [0.008, 0.008], paint.wire("#8f969a"));
      });
      for (const b of SIDES) stones(0, b * (d / 2 - thick / 2), w - 0.001, b > 0 ? 0 : Math.PI);
      for (const a of SIDES) stones(a * (w / 2 - thick / 2), 0, d - 2 * thick, a * Math.PI / 2);
      for (const b of SIDES) k.within([0, 0, b * (d / 2 - thick / 2)], 0, () => k.deck([0, h - SEAT, 0], [w, thick], { board: 0.115, gap: 0.008, thick: SEAT }, wood));
      for (const a of SIDES) k.within([a * (w / 2 - thick / 2), 0, 0], 0, () => k.deck([0, h - SEAT, 0], [thick, d - 2 * thick - 0.01], { board: 0.115, gap: 0.008, thick: SEAT, along: "z" }, wood));
    } else {
      for (const b of SIDES) k.box([0, 0, b * (d / 2 - thick / 2)], [w, low, thick], body);
      for (const a of SIDES) k.box([a * (w / 2 - thick / 2), 0, 0], [thick, low, d - 2 * thick], body);
      const deep = 0.42;
      for (const a of SIDES) k.box([a * (w / 2 - 0.16), low, -d / 2 + deep / 2 + 0.01], [0.1, h - low - 0.04, deep - 0.06], body);
      k.within([0, 0, -d / 2 + deep / 2], 0, () => k.deck([0, h - 0.04, 0], [w, deep], { board: 0.09, gap: 0.01, thick: 0.04 }, wood));
      for (const a of [-0.25, 0, 0.25]) k.box([a * w, h - 0.08, -d / 2 + deep / 2], [0.04, 0.04, deep - 0.04], wood);
      k.within([w / 2 - 0.14, 0, 0.14], 0, () => k.deck([0, low, 0], [0.28, d * 0.5], { board: 0.09, gap: 0.01, thick: 0.03, along: "z" }, wood));
    }
    sandBed(k, [0, 0], [w - 2 * thick + 0.01, d - 2 * thick + 0.01], level(low));
    toys(k, level(low), [-0.05, 0.12], Math.min(w, d) * 0.45, ["#4f8f9c", "#e0a63a"], h);
  }),

  /** A hull of boards with a mast. The bow is on the right. */
  ship: define({ sail: "square" as "square" | "flags", cabin: false as boolean as boolean, wood: "#a8713f", cloth: "#f0ead8", accent: "#c9443b" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const side = Math.min(0.5, h * 0.26);
    const hull = (t: number, y: number): Flat => { const q = Math.max(0, (t - 0.45) / 0.55); const wide = (d / 2 - 0.02) * (1 - q ** 2.1) * (0.88 + 0.12 * y); return [-w / 2 + 0.05 + t * (w - 0.1) * (0.94 + 0.06 * y), wide]; };
    const rows = 3;
    for (const z of SIDES) for (let r = 0; r < rows; r++) {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const [t, t2] = [i / n, (i + 1) / n];
        const [y, y2] = [r / rows, (r + 0.97) / rows];
        const lift = (q: number) => 1 + 0.42 * Math.max(0, q - 0.5) ** 2 * 4 * (0.35);
        const p = (a: number, b: number): At => { const [x, q] = hull(a, b); return [x, b * side * lift(a), z * q]; };
        k.slab(z > 0 ? [p(t, y), p(t2, y), p(t2, y2), p(t, y2)] : [p(t2, y), p(t, y), p(t, y2), p(t2, y2)], 0.028, wood);
      }
    }
    k.wall([-w / 2 + 0.05, 0, -d / 2 * 0.88 + 0.04], [-w / 2 + 0.05, 0, d / 2 * 0.88 - 0.04], side + 0.1, { lie: true, board: 0.14, gap: 0.006, thick: 0.03 }, wood);
    k.beam([w / 2 - 0.1, 0, 0], [w / 2 - 0.03, side * 1.35, 0], [0.06, 0.08], wood);
    const up = bumps(k);
    k.sheet((u, v) => { const [x, z] = hull(u * 0.97, 0.5); return [x, side * 0.5 + up(x, z) * 0.7, z * (1 - 2 * v)]; }, paint.sand(), { parts: [12, 6] });
    for (const [t, deep] of [[0.12, 0.22], [0.78, 0.2]] as const) { const [x, z] = hull(t, 1); k.box([x, side - 0.035, 0], [deep, 0.03, 2 * z - 0.05], wood); }
    const mast = s.cabin ? 0.08 : -0.03;
    k.pole([mast * w, 0, 0], [mast * w, h - 0.02, 0], [0.04, 0.028], wood, { sides: 10 });
    k.lathe([mast * w, h - 0.05, 0], [[0.03, 0], [0.036, 0.025], [0, 0.05]], paint.plastic(s.accent), { sides: 10 });
    if (s.sail === "square") {
      const yard = d * 0.46;
      for (const y of [h * 0.88, h * 0.47]) k.pole([mast * w + 0.05, y, -yard], [mast * w + 0.05, y, yard], 0.02, wood);
      k.sheet((u, v) => [mast * w + 0.07 + 0.2 * Math.sin(v * Math.PI) * (0.7 + 0.3 * Math.sin(u * Math.PI)), h * (0.47 + 0.41 * v), (0.5 - u) * 2 * yard * 0.95], paint.fabric(s.cloth), { parts: [10, 8], stripe: paint.fabric(s.accent) });
    } else {
      const flag = (x: number, y: number, long: number) => k.sheet((u, v) => [x + 0.02 + u * long, y + (v - 0.5) * 0.24 * (1 - u * 0.9), 0.04 * Math.sin(u * 5)], paint.fabric(s.accent), { parts: [6, 2] });
      flag(mast * w + 0.02, h - 0.17, 0.42);
      k.rope([mast * w, h - 0.06, 0], [w / 2 - 0.05, side * 1.3, 0], paint.ropes(), { radius: 0.008 });
      k.rope([mast * w, h - 0.06, 0], [-w / 2 + 0.08, side, 0], paint.ropes(), { radius: 0.008 });
      for (let i = 1; i < 6; i++) { const t = i / 6.4; const [x, y] = [mast * w + (w / 2 - 0.05 - mast * w) * t, h - 0.06 + (side * 1.3 - h + 0.06) * t]; k.slab([[x - 0.07, y + 0.07 * (h / w), 0], [x + 0.07, y - 0.07 * (h / w), 0], [x - 0.03, y - 0.19, 0]], 0.004, paint.fabric([s.accent, "#e0a63a", "#4f8f9c"][i % 3])); }
    }
    if (s.cabin) {
      const [cx, cw, top] = [-w / 2 + 0.38, 0.66, side + 0.72];
      for (const a of SIDES) for (const b of SIDES) k.box([cx + a * (cw / 2 - 0.03), side - 0.05, b * d * 0.36], [0.055, top - side + 0.05, 0.055], wood);
      k.within([cx, 0, 0], 0, () => k.deck([0, top, 0], [cw + 0.1, d * 0.86], { board: 0.12, thick: 0.03, along: "z" }, paint.paintedWood(s.accent)));
      for (const b of SIDES) k.wall([cx - cw / 2 + 0.05, side - 0.02, b * d * 0.36], [cx + cw / 2 - 0.05, side - 0.02, b * d * 0.36], 0.34, { board: 0.1, gap: 0.01, thick: 0.018 }, wood);
    }
    const [wx, wy] = [s.cabin ? -w * 0.13 : -w * 0.3, side + 0.32];
    k.pole([wx, side * 0.4, 0], [wx, wy, 0], 0.025, wood);
    k.tube(Array.from({ length: 16 }, (_, i): At => { const a = (i / 16) * TURN; return [wx + 0.045, wy + Math.cos(a) * 0.15, Math.sin(a) * 0.15]; }), 0.014, wood, { closed: true });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; k.pole([wx + 0.045, wy + Math.cos(a) * 0.21, Math.sin(a) * 0.21], [wx + 0.045, wy - Math.cos(a) * 0.21, -Math.sin(a) * 0.21], 0.01, wood, { sides: 6 }); }
    bucket(k, [w * 0.18, side * 0.5, d * 0.12], "#e0a63a"); 
  }),

  /** An old rowing boat full of sand. */
  "rowing-boat": define({ paint: "#4f7f9c", inside: "#e6dfce" }, (k, { w, d, h }, s) => {
    const outer = paint.paintedWood(s.paint);
    const shape = (u: number, v: number): At => {
      const x = 2 * u - 1;
      const wide = (d / 2 - 0.02) * (1 - Math.abs(x) ** 2.6) ** 0.8;
      const a = v * Math.PI;
      const rim = (h - 0.02) * (0.74 + 0.26 * x * x);
      return [x * (w / 2 - 0.02), rim * (1 - Math.sin(a) ** 0.62), -Math.cos(a) * wide];
    };
    k.sheet((u, v) => shape(u, v), outer, { parts: [16, 10], thickness: 0.022 });
    const rim = (z: 1 | -1) => Array.from({ length: 13 }, (_, i): At => { const p = shape(0.004 + (i / 12) * 0.992, z > 0 ? 1 : 0); return [p[0], p[1] + 0.004, p[2]]; });
    for (const z of SIDES) k.tube(rim(z), 0.02, paint.paintedWood(s.inside), { sides: 6 });
    for (const e of SIDES) k.beam([e * (w / 2 - 0.05), h * 0.25, 0], [e * (w / 2 - 0.02), h - 0.02, 0], [0.04, 0.05], paint.paintedWood(s.inside));
    const up = bumps(k);
    k.sheet((u, v) => { const x = (2 * u - 1) * 0.95; const half = (d / 2 - 0.05) * (1 - Math.abs(x) ** 2.6) ** 0.8 * 0.93; return [x * (w / 2 - 0.03), h * 0.5 + up(x * 2, v), half * (1 - 2 * v)]; }, paint.sand(), { parts: [14, 5] });
    for (const x of [-0.45, 0.42]) { const half = (d / 2) * (1 - Math.abs(x) ** 2.6) ** 0.8; k.box([x * w / 2, h * 0.68, 0], [0.2, 0.028, 2 * half * 0.84], paint.paintedWood(s.inside)); }
    k.beam([-w * 0.14, h * 0.86, -d / 2 + 0.03], [w * 0.36, h * 0.6, d * 0.22], [0.035, 0.035], paint.wood());
    k.box([w * 0.36, h * 0.56, d * 0.22], [0.34, 0.018, 0.12], paint.wood(), { turn: [0, -0.55, -0.05] });
    sandCastle(k, [0.02, h * 0.52, 0.02], 0.7); bucket(k, [w * 0.13, h * 0.5, 0.12], "#c9443b");
    for (const e of SIDES) for (const z of SIDES) k.beam([e * w * 0.24, 0, z * d * 0.4], [e * w * 0.24, h * 0.42, z * d * 0.26], [0.05, 0.05], paint.roughWood("#8f7a62"));
  }),

  /** A timber gantry with a pulley and a bucket, and a funnel with a chute. */
  hoist: define({ wood: "#b98a55", accent: "#c9443b" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = 0.26;
    boardBox(k, [w, d], box - SEAT, wood);
    for (const b of SIDES) k.box([0, box - SEAT, b * (d / 2 - 0.08)], [w, SEAT, 0.16], wood);
    for (const a of SIDES) k.box([a * (w / 2 - 0.08), box - SEAT, 0], [0.16, SEAT, d - 0.33], wood);
    sandBed(k, [0, 0], [w - 0.07, d - 0.07], box * 0.6);
    const z = -d * 0.2;
    const x = w / 2 - 0.05;
    for (const a of SIDES) { k.box([a * x, 0, z], [0.09, h - 0.1, 0.09], wood); k.beam([a * (x - 0.02), h - 0.48, z], [a * (x - 0.36), h - 0.08, z], [0.05, 0.07], wood); for (const b of SIDES) k.beam([a * x, box, z + b * 0.42], [a * x, box + 0.6, z + b * 0.03], [0.05, 0.05], wood); }
    k.box([0, h - 0.1, z], [w, 0.1, 0.09], wood);
    const px = -w * 0.14;
    const py = h - 0.26;
    for (const b of SIDES) k.box([px, py - 0.06, z + b * 0.045], [0.05, 0.22, 0.016], paint.metal());
    k.wheel([px, py, z], 0.1, 0.05, paint.plastic(s.accent), paint.metal(), { axle: "z", spokes: 0 });
    const cord = paint.ropes("#efe6d2");
    k.rope([px - 0.1, py, z], [px - 0.1, 0.92, z], cord, { radius: 0.011, parts: 1 });
    k.tube([[px + 0.1, py, z], [w * 0.1, h * 0.62, z + 0.04], [x - 0.05, 0.8, z + 0.05]], 0.011, cord, { curve: 3, sides: 5 });
    k.box([x - 0.06, 0.74, z + 0.05], [0.04, 0.16, 0.03], paint.metal());
    k.within([px - 0.1, 0.52, z], 0, () => {
      k.lathe([0, 0, 0], [[0, 0], [0.12, 0], [0.165, 0.27], [0.18, 0.27], [0.18, 0.29], [0.15, 0.29], [0.11, 0.02], [0, 0.02]], paint.plastic("#e0a63a"), { sides: 16 });
      k.lathe([0, 0.2, 0], [[0.148, 0], [0.08, 0.06], [0, 0.08]], paint.sand(), { sides: 14 });
      k.tube([[-0.17, 0.27, 0], [-0.12, 0.37, 0], [0, 0.41, 0], [0.12, 0.37, 0], [0.17, 0.27, 0]], 0.009, paint.metal(), { sides: 5 });
    });
    const [fx, fz] = [w * 0.25, z + 0.02];
    k.lathe([fx, 0.86, fz], [[0.05, 0], [0.06, 0.08], [0.2, 0.26], [0.215, 0.26], [0.215, 0.28], [0.185, 0.28], [0.045, 0.09], [0.035, 0]], paint.plastic(s.accent), { sides: 16 });
    k.box([w * 0.31, 0.9, z - 0.06], [w * 0.36, 0.05, 0.05], wood);
    k.within([fx, 0.8, fz], [0.62, 0, 0], () => { k.box([0, -0.02, 0.3], [0.2, 0.02, 0.72], wood); for (const e of SIDES) k.box([e * 0.1, -0.02, 0.3], [0.02, 0.09, 0.72], wood); });
    k.box([fx, 0.1, fz + 0.4], [0.2, 0.4, 0.05], wood);
    k.lathe([fx, box * 0.55, Math.min(d / 2 - 0.3, fz + 0.72)], [[0.22, 0], [0.12, 0.09], [0, 0.14]], paint.sand("#dcc692"), { sides: 14 });
    sandCastle(k, [-w * 0.24, box * 0.66, d * 0.22], 0.8);
  }),

  /** Two curved steps of seats at the back, a round of sand in front. */
  amphitheatre: define({ wood: "#a8713f" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const [inner, middle, outer] = [0.6, 0.8, 1] as const;
    const cz = d / 2 - (d / (1 + inner)) * inner;
    const [rx, rz] = [w / 2, d / (1 + inner)];
    const at = (t: number, r: number, y: number): At => [Math.cos(t * Math.PI) * rx * r, y, cz - Math.sin(t * Math.PI) * rz * r];
    const n = 14;
    const low = h * 0.52;
    const step = (from: number, to: number, y: number, foot: number) => {
      for (let i = 0; i < n; i++) {
        const [t, t2] = [(i + 0.012) / n, (i + 0.988) / n];
        const mid = at((i + 0.5) / n, 1, 0);
        k.slab([at(t, to, y), at(t2, to, y), at(t2, from, y), at(t, from, y)], SEAT, wood, { grain: [-(mid[2] - cz), 0, mid[0]] });
        k.wall(at(i / n, from + 0.012, foot), at((i + 1) / n, from + 0.012, foot), y - SEAT - foot, { lie: true, board: 0.13, gap: 0.006, thick: 0.026 }, wood);
      }
    };
    step(inner, middle, low, 0);
    step(middle, outer, h, low - SEAT);
    for (let i = 0; i < n; i++) k.wall(at(i / n, outer - 0.022, 0), at((i + 1) / n, outer - 0.022, 0), h - SEAT, { lie: true, board: 0.18, gap: 0.006, thick: 0.026 }, wood);
    for (const e of SIDES) { k.box([e * rx * 0.7, 0, cz - 0.014], [rx * 0.2, low - SEAT, 0.026], wood); k.box([e * rx * 0.9, 0, cz - 0.014], [rx * 0.19, h - SEAT, 0.026], wood); }
    for (let i = 0; i < 12; i++) { const [t, t2] = [1 + i / 12, 1 + (i + 1) / 12]; const g = 0.0015; k.slab([at(t + g, inner, 0.17), at(t2 - g, inner, 0.17), at(t2 - g, inner - 0.1, 0.17), at(t + g, inner - 0.1, 0.17)], 0.17, wood, { grain: [Math.sin((t + t2) * Math.PI / 2), 0, Math.cos((t + t2) * Math.PI / 2)] }); }
    k.within([0, 0, cz], 0, () => { sandDisc(k, oval(rx * inner, rz * inner - 0.03), 0.11, 28); toys(k, 0.11, [0, 0.08], Math.min(rx, rz) * 0.85); });
  }),

  /** Plastic shells: an open scallop, a turtle, a flower. */
  shell: define({ make: "scallop" as "scallop" | "turtle" | "flower", tone: "#4f8f9c", accent: "#e0a63a" }, (k, { w, d, h }, s) => {
    const body = paint.plastic(s.tone);
    const accent = paint.plastic(s.accent);
    if (s.make === "scallop") {
      const r = w / 2;
      const rim = 0.24;
      const cz = d / 2 - r;
      const lobes = 9;
      const edge = (t: number, q: number): Flat => { const a = (t - 0.5) * TURN; const front = Math.min(1, Math.max(0, (Math.cos(a) + 0.82) / 0.3)); const lobe = 0.9 + 0.1 * Math.abs(Math.cos(((a / TURN) * 1.25) * lobes * Math.PI)) ** 0.8 * front; return [Math.sin(a) * r * lobe * q, Math.cos(a) * r * lobe * q]; };
      k.within([0, 0, cz], 0, () => {
        k.sheet((u, v) => { const [x, z] = edge(u, 0.74 + 0.26 * v ** 0.8); return [x, v * rim, z]; }, body, { parts: [66, 2], thickness: 0.022 });
        sandDisc(k, (t) => edge(t, 0.84), rim * 0.55, 40);
        toys(k, rim * 0.55, [0, 0.06], r * 1.1, ["#4f8f9c", "#e0a63a"]);
      });
      const back = d - 2 * r * 0.96;
      const foot: At = [0, rim - 0.03, cz - r * 0.86];
      const [high, lean] = [h - foot[1], back - r * 0.1];
      const lid = (u: number, v: number): At => {
        const a = (u - 0.5) * Math.PI * 0.86;
        const rib = Math.abs(Math.sin(u * lobes * Math.PI));
        const far = Math.cos(a) * (0.9 + 0.1 * rib ** 0.7) * (0.04 + 0.96 * v);
        const [x, y] = [Math.sin(a) * far * 2 * r, Math.cos(a) * far];
        const out = 0.13 * Math.sin(Math.min(1, v * 1.02) * Math.PI) + 0.045 * rib * v;
        return [x, foot[1] + y * high - out * 0.3, foot[2] - y * lean - out];
      };
      k.sheet(lid, accent, { parts: [54, 4], thickness: 0.014 });
      k.box([0, rim - 0.07, foot[2] - 0.02], [r * 0.72, 0.09, 0.07], body);
    } else if (s.make === "turtle") {
      const head = Math.min(0.32, w * 0.24);
      const cx = -head / 2;
      const [rx, rz] = [(w - head) / 2 - 0.02, d / 2 - 0.04];
      k.within([cx, 0, 0], 0, () => {
        k.lathe([0, 0, 0], [[rx * 0.86, 0], [rx, h * 0.24], [rx * 1.02, h * 0.3], [rx * 0.94, h * 0.32], [rx * 0.82, h * 0.1]], body, { sides: 28, stretch: [1, rz / rx] });
        sandDisc(k, oval(rx * 0.93, rz * 0.93), h * 0.27, 24);
        const lift = 0.44;
        k.within([-rx * 0.98, h * 0.31, 0], [0, 0, lift], () => k.within([rx * 0.98, 0, 0], 0, () => {
          k.lathe([0, 0, 0], [[rx, 0], [rx, h * 0.06], [rx * 0.86, h * 0.24], [rx * 0.5, h * 0.36], [0, h * 0.4]], accent, { sides: 24, stretch: [1, rz / rx] });
          k.lathe([0, 0, 0], [[0, h * 0.3], [rx * 0.8, h * 0.1], [rx * 0.97, 0], [rx, 0]], accent, { sides: 24, stretch: [1, rz / rx] });
          for (let i = 0; i < 7; i++) { const a = (i / 6) * TURN; const q = i ? 0.56 : 0; k.within([Math.sin(a) * rx * q, i ? h * 0.32 : h * 0.398, Math.cos(a) * rz * q], [0, a, 0], () => k.within([0, 0, 0], [i ? 0.42 : 0, 0, 0], () => k.disc([0, 0, 0], rx * 0.21, 0.02, body, { sides: 6 }))); }
        }));
        for (const a of SIDES) for (const b of SIDES) k.lathe([a * rx * 0.74, 0, b * (d / 2 - 0.125)], [[0.1, 0], [0.12, 0.03], [0.11, h * 0.14], [0.06, h * 0.2], [0, h * 0.21]], body, { sides: 12 });
      });
      k.within([w / 2 - head * 0.55, 0, 0], 0, () => { k.lathe([0, h * 0.12, 0], [[0, 0], [head * 0.34, 0.03], [head * 0.44, h * 0.14], [head * 0.38, h * 0.26], [head * 0.2, h * 0.33], [0, h * 0.35]], body, { sides: 14, stretch: [1.2, 1] }); for (const b of SIDES) { k.lathe([head * 0.3, h * 0.33, b * head * 0.24], [[0, 0], [0.035, 0.015], [0.035, 0.045], [0, 0.06]], paint.plastic("#f0ead8"), { sides: 10 }); k.lathe([head * 0.3 + 0.026, h * 0.33 + 0.015, b * head * 0.26], [[0, 0], [0.016, 0.008], [0.016, 0.022], [0, 0.03]], paint.plastic("#33383d"), { sides: 8 }); } k.box([-head * 0.35, h * 0.12, 0], [head * 0.5, h * 0.14, head * 0.5], body); });
      bucket(k, [cx + rx * 0.45, h * 0.28, rz * 0.35], "#c9443b");
    } else {
      const lobes = 6;
      const edge = (t: number, q: number): Flat => { const a = t * TURN; const m = 0.78 + 0.22 * Math.abs(Math.cos((a * lobes) / 2)) ** 0.7; return [Math.sin(a) * (w / 2) * m * q * 1.085, Math.cos(a) * (d / 2) * m * q]; };
      for (let i = 0; i < lobes; i++) { const f = (u: number) => (i - 0.5 + u) / lobes; k.sheet((u, v) => { const [x, z] = edge(f(u), 1 - 0.17 * v); return [x, h, z]; }, i % 2 ? accent : body, { parts: [8, 1], thickness: 0.03 }); k.sheet((u, v) => { const [x, z] = edge(f(u), 0.965); return [x, v * (h - 0.03), z]; }, i % 2 ? accent : body, { parts: [8, 1], thickness: 0.004 }); }
      sandDisc(k, (t) => edge(t, 0.88), h * 0.4, 36);
      toys(k, h * 0.4, [0, 0], Math.min(w, d) * 0.5, undefined, h);
    }
  }),

  /** A box on legs, to stand at. */
  table: define({ make: "sand" as "sand" | "kitchen", wood: "#c79a63", accent: "#5f8f7c" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const kitchen = s.make === "kitchen";
    const top = kitchen ? Math.min(0.55, h * 0.48) : h - 0.13;
    const bd = kitchen ? d - 0.02 : d;
    for (const a of SIDES) for (const b of SIDES) k.box([a * (w / 2 - 0.05), 0, b * (bd / 2 - 0.05)], [0.06, top - 0.02, 0.06], wood);
    for (const b of SIDES) { k.box([0, top - 0.2, b * (bd / 2 - 0.012)], [w, 0.2, 0.024], wood); k.box([0, 0.14, b * (bd / 2 - 0.05)], [w - 0.16, 0.05, 0.03], wood); }
    for (const a of SIDES) k.box([a * (w / 2 - 0.012), top - 0.2, 0], [0.024, 0.2, bd - 0.05], wood);
    k.within([0, 0, 0], 0, () => k.deck([0, 0.19, 0], [w - 0.06, bd - 0.14], { board: 0.09, gap: 0.02, thick: 0.02 }, wood));
    k.box([0, top - 0.19, 0], [w - 0.05, 0.02, bd - 0.05], wood);
    for (const b of SIDES) k.box([0, top, b * (bd / 2 - 0.03)], [w, 0.02, 0.08], wood);
    for (const a of SIDES) k.box([a * (w / 2 - 0.03), top, 0], [0.08, 0.02, bd - 0.14], wood);
    k.box([w * 0.08, top - 0.17, 0], [0.025, 0.168, bd - 0.05], wood);
    sandBed(k, [-w * 0.21, 0], [w * 0.55, bd - 0.05], top - 0.07);
    if (kitchen) {
      for (const [x, z] of [[0.29, 0]] as const) { k.lathe([x * w, top - 0.12, z], [[0.13, 0.002], [0.15, 0.13], [0.17, 0.13], [0.17, 0.138], [0.14, 0.138], [0.12, 0.012], [0, 0.012]], paint.steel(), { sides: 18 }); k.lathe([x * w, top - 0.02, z], [[0.132, 0], [0, 0.0001]], paint.water("#7fb0b8"), { sides: 16 }); }
      for (const e of SIDES) k.box([w * 0.29, top - 0.012, e * (bd / 4 + 0.06)], [w * 0.38, 0.018, bd / 2 - 0.16], wood);
      for (const a of SIDES) k.box([a * (w / 2 - 0.05), top, -bd / 2 + 0.05], [0.05, h - top - 0.03, 0.05], wood);
      k.wall([-w / 2 + 0.08, top + 0.03, -bd / 2 + 0.03], [w / 2 - 0.08, top + 0.03, -bd / 2 + 0.03], h - top - 0.1, { board: 0.1, gap: 0.006, thick: 0.016 }, paint.paintedWood(s.accent));
      k.box([0, top + (h - top) * 0.55, -bd / 2 + 0.12], [w - 0.06, 0.02, 0.15], wood);
      k.box([0, h - 0.03, -bd / 2 + 0.09], [w, 0.03, 0.18], wood);
      k.tube([[w * 0.29, top + 0.02, -bd / 2 + 0.09], [w * 0.29, top + 0.2, -bd / 2 + 0.09], [w * 0.29, top + 0.22, -bd / 2 + 0.16], [w * 0.29, top + 0.16, -bd / 2 + 0.2]], 0.014, paint.steel(), { sides: 8, curve: 2 });
      const shelf = top + (h - top) * 0.55 + 0.02;
      for (const [x, r, c] of [[-0.34, 0.05, "#c9443b"], [-0.2, 0.04, "#e0a63a"], [0.02, 0.055, "#f0ead8"]] as const) k.lathe([x * w, shelf, -bd / 2 + 0.12], [[0, 0], [r * 0.8, 0], [r, r * 1.7], [r * 0.85, r * 1.7], [r * 0.7, 0.01], [0, 0.01]], paint.plastic(c), { sides: 12 });
      for (const x of [-0.3, -0.18, -0.06]) { k.pole([x * w, top + (h - top) * 0.5, -bd / 2 + 0.06], [x * w, top + 0.1, -bd / 2 + 0.06], 0.007, wood, { sides: 5 }); k.lathe([x * w, top + 0.06, -bd / 2 + 0.06], [[0, 0], [0.025, 0.02], [0.02, 0.05], [0, 0.06]], paint.steel(), { sides: 8 }); }
    } else {
      k.sheet((u, v) => [w * 0.29 + (u - 0.5) * (w * 0.37), top - 0.06, (0.5 - v) * (bd - 0.05)], paint.water("#7fb0b8"), { parts: [2, 2] });
      k.within([w * 0.3, top - 0.065, 0.04], 0.7, () => { k.cushion([0, 0, 0], [0.18, 0.05, 0.09], paint.plastic("#c9443b"), { puff: 0 }); k.pole([0, 0.04, 0], [0, 0.08, 0], 0.02, paint.plastic("#f0ead8")); });
      bucket(k, [w * 0.3, 0.21, 0], s.accent);
      toys(k, top - 0.07, [-w * 0.21, 0], w * 0.4, ["#c9443b", "#e0a63a"], h);
    }
    if (kitchen) { sandCastle(k, [-w * 0.3, top - 0.06, 0], 0.4); }
  }),

  /** A lorry or a train of boxes on wheels. */
  vehicle: define({ make: "lorry" as "lorry" | "train" | "tractor", body: "#c9443b", accent: "#e0a63a", wood: "#c79a63" }, (k, { w, d, h }, s) => {
    const [body, accent, wood] = [paint.paintedWood(s.body), paint.paintedWood(s.accent), paint.wood(s.wood)];
    const cab = s.make === "tractor" ? w * 0.42 : Math.min(0.85, w * 0.34);
    const small = s.make === "train";
    const wheel = (x: number, r: number, z: number, wide = 0.09) => { for (const e of SIDES) k.within([x, r, e * z], 0, () => { k.within([0, 0, 0], [Math.PI / 2, 0, 0], () => { k.lathe([0, 0, 0], small ? [[r * 0.6, -wide / 2], [r, -wide / 2], [r, wide / 2], [r * 0.6, wide / 2]] : [[r * 0.55, -wide / 2], [r * 0.93, -wide / 2], [r, -wide * 0.3], [r, wide * 0.3], [r * 0.93, wide / 2], [r * 0.55, wide / 2]], paint.rubber("#444647"), { sides: small ? 12 : 16 }); k.lathe([0, 0, 0], small ? [[0, -wide * 0.7], [r * 0.62, -wide * 0.4], [r * 0.62, wide * 0.4], [0, wide * 0.7]] : [[0, -wide * 0.55], [r * 0.3, -wide * 0.55], [r * 0.56, -wide * 0.35], [r * 0.56, wide * 0.35], [r * 0.3, wide * 0.55], [0, wide * 0.55]], accent, { sides: small ? 10 : 12 }); }); }); };
    const half = d / 2 - (small ? 0.08 : 0.1);
    const [from, to] = [-w / 2, w / 2 - cab];
    const bed = 0.42;
    const box = (a: number, b: number, tone: Paint) => {
      for (const z of SIDES) k.wall([a, 0.06, z * half], [b, 0.06, z * half], bed - 0.06, { lie: true, board: 0.17, gap: 0.006, thick: 0.03 }, tone);
      for (const x of [a + 0.015, b - 0.015]) k.wall([x, 0.06, -half + 0.016], [x, 0.06, half - 0.016], bed - 0.06, { lie: true, board: 0.17, gap: 0.006, thick: 0.03 }, tone);
      for (const z of SIDES) k.box([(a + b) / 2, bed, z * (half - 0.02)], [b - a, 0.026, 0.12], wood);
      sandBed(k, [(a + b) / 2, 0], [b - a - 0.05, 2 * half - 0.02], bed * 0.66);
    };
    if (s.make === "train") {
      const each = (to - from - 0.14) / 2;
      box(from, from + each, accent); box(from + each + 0.14, to, wood);
      k.box([from + each + 0.07, 0.14, 0], [0.2, 0.05, 0.1], paint.metal());
      for (const x of [from + each * 0.25, from + each * 0.75, to - each * 0.25, to - each * 0.75]) wheel(x, 0.14, half + 0.045, 0.06);
      bucket(k, [from + each * 0.5, bed * 0.66, 0.1], "#4f8f9c"); sandCastle(k, [to - each * 0.5, bed * 0.68, 0], 0.8);
    } else {
      box(from, to, s.make === "tractor" ? accent : wood);
      wheel(from + (to - from) * 0.28, s.make === "tractor" ? 0.2 : 0.21, half + 0.05);
      if (s.make === "lorry") { wheel(from + (to - from) * 0.7, 0.21, half + 0.05); for (const z of SIDES) k.box([from + 0.05, bed, z * (half - 0.03)], [0.05, 0.14, 0.05], wood); }
      toys(k, bed * 0.66, [(from + to) / 2, 0], Math.min(to - from, d) * 0.6);
    }
    const cx = to + cab / 2;
    if (s.make === "lorry") {
      k.box([cx + 0.01, 0.12, 0], [cab - 0.02, 0.4, 2 * half], body);
      k.box([to + cab * 0.3, 0.52, 0], [cab * 0.5, 0.04, 2 * half], body);
      for (const a of SIDES) for (const z of SIDES) k.box([to + cab * 0.3 + a * (cab * 0.25 - 0.025), 0.52, z * (half - 0.025)], [0.05, h - 0.56, 0.05], body);
      k.box([to + cab * 0.32, h - 0.04, 0], [cab * 0.62, 0.04, 2 * half + 0.06], body);
      k.wall([to + 0.03, 0.55, -half + 0.05], [to + 0.03, 0.55, half - 0.05], 0.3, { board: 0.12, thick: 0.02 }, body);
      wheel(to + cab * 0.55, 0.21, half + 0.05);
      for (const z of SIDES) k.within([w / 2 - 0.012, 0.36, z * half * 0.62], [0, 0, -Math.PI / 2], () => k.disc([0, 0, 0], 0.07, 0.012, accent, { sides: 14 }));
      k.slats([w / 2 - 0.004, 0.2, -half * 0.34], [w / 2 - 0.004, 0.42, -half * 0.34], [0, 0, half * 0.17], 5, [0.008, 0.02], paint.metal());
      k.box([w / 2 - 0.012, 0.1, 0], [0.024, 0.08, 2 * half + 0.04], paint.metal());
      k.tube(Array.from({ length: 12 }, (_, i): At => { const a = (i / 12) * TURN; return [to + cab * 0.58 - 0.05 + Math.cos(a) * 0.04, 0.6 + Math.cos(a) * 0.1, -0.12 + Math.sin(a) * 0.11]; }), 0.012, paint.rubber(), { closed: true });
    } else if (s.make === "train") {
      k.within([to + cab * 0.02, 0.36, 0], [0, 0, -Math.PI / 2], () => { k.lathe([0, 0, 0], [[0, 0], [half * 0.62, 0], [half * 0.62, cab - 0.05], [half * 0.5, cab - 0.02], [0, cab - 0.02]], body, { sides: 20 }); for (const y of [cab * 0.55, cab * 0.8]) k.lathe([0, 0, 0], [[half * 0.62, y], [half * 0.64, y + 0.005], [half * 0.64, y + 0.03], [half * 0.62, y + 0.035]], accent, { sides: 20 }); });
      k.box([to + cab * 0.5, 0.1, 0], [cab, 0.1, 2 * half - 0.06], paint.metal());
      for (const a of SIDES) for (const z of SIDES) k.box([to + cab * 0.2 + a * cab * 0.16, 0.2, z * (half - 0.03)], [0.05, h - 0.24, 0.05], body);
      for (const z of SIDES) k.box([to + cab * 0.2, 0.2, z * (half - 0.02)], [cab * 0.34, 0.36, 0.03], body);
      k.box([to + cab * 0.2, h - 0.04, 0], [cab * 0.52, 0.04, 2 * half + 0.06], accent);
      k.lathe([to + cab * 0.76, 0.36 + half * 0.55, 0], [[0.05, 0], [0.05, 0.16], [0.085, 0.27], [0.065, 0.27], [0, 0.2]], paint.metal(), { sides: 14 });
      for (const q of [0.3, 0.72]) wheel(to + cab * q, 0.17, half + 0.045, 0.06);
      k.slab([[w / 2 - 0.05, 0.2, half * 0.8], [w / 2 - 0.05, 0.2, -half * 0.8], [w / 2, 0.02, -half * 0.5], [w / 2, 0.02, half * 0.5]], 0.02, accent);
    } else {
      k.cushion([to + cab * 0.62, 0.34, 0], [cab * 0.72, 0.3, half * 0.9], body, { puff: 0 });
      k.box([to + cab * 0.5, 0.24, 0], [cab * 0.95, 0.12, half * 0.7], paint.metal());
      wheel(to + cab * 0.2, 0.34, half + 0.03, 0.14); wheel(w / 2 - 0.2, 0.2, half - 0.02, 0.1);
      for (const a of SIDES) for (const z of SIDES) k.box([to + cab * 0.2 + a * cab * 0.16, 0.36, z * half * 0.62], [0.045, h - 0.4, 0.045], body);
      k.box([to + cab * 0.2, h - 0.04, 0], [cab * 0.5, 0.04, 2 * half * 0.78], body);
      k.box([to + cab * 0.16, 0.4, 0], [cab * 0.26, 0.05, half * 0.8], paint.metal());
      k.lathe([to + cab * 0.74, 0.62, half * 0.2], [[0.02, 0], [0.02, 0.3], [0.028, 0.32], [0.028, 0.42], [0, 0.42]], paint.metal(), { sides: 10 });
      for (const z of SIDES) k.within([w / 2 - 0.035, 0.5, z * half * 0.26], [0, 0, -Math.PI / 2], () => k.disc([0, 0, 0], 0.05, 0.03, accent, { sides: 12 }));
      k.tube(Array.from({ length: 12 }, (_, i): At => { const a = (i / 12) * TURN; return [to + cab * 0.36 + Math.cos(a) * 0.04, 0.68 + Math.cos(a) * 0.08, Math.sin(a) * 0.1]; }), 0.011, paint.rubber(), { closed: true });
    }
  }),

  /** A box with a digger that turns and lifts. */
  digger: define({ steel: "#e0a63a", wood: "#b98a55" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = 0.24;
    boardBox(k, [w, d], box - SEAT, wood);
    for (const b of SIDES) k.box([0, box - SEAT, b * (d / 2 - 0.08)], [w, SEAT, 0.16], wood);
    for (const a of SIDES) k.box([a * (w / 2 - 0.08), box - SEAT, 0], [0.16, SEAT, d - 0.33], wood);
    sandBed(k, [0, 0], [w - 0.07, d - 0.07], box * 0.6);
    const pipe = paint.metal(s.steel);
    const dark = paint.metal("#3a3f42");
    const x = -w * 0.14;
    k.pole([x, 0.05, -d * 0.12], [x, 0.36, -d * 0.12], 0.05, dark, { sides: 10 });
    k.within([x, 0, -d * 0.12], -0.45, () => {
      k.box([0, 0.36, 0], [0.42, 0.05, 0.2], pipe);
      k.cushion([-0.16, 0.44, 0], [0.26, 0.05, 0.28], paint.plastic("#33383d"), { puff: 0.05 });
      k.cushion([-0.31, 0.47, 0], [0.04, 0.24, 0.27], paint.plastic("#33383d"), { puff: 0 });
      k.tube([[0.16, 0.38, 0], [0.3, 0.7, 0], [0.52, h - 0.03, 0], [0.72, h - 0.1, 0]], 0.03, pipe, { sides: 8, curve: 3 });
      k.beam([0.7, h - 0.09, 0], [0.88, 0.42, 0], [0.05, 0.05], pipe);
      k.pole([0.28, 0.6, 0.0], [0.6, h - 0.09, 0.045], 0.014, paint.steel());
      k.pole([0.52, h - 0.05, 0.03], [0.8, 0.62, 0.03], 0.012, paint.steel());
      k.slab([[0.8, 0.45, 0], [0.95, 0.43, 0], [0.97, 0.3, 0], [0.86, 0.2, 0], [0.74, 0.22, 0], [0.78, 0.3, 0]], 0.2, dark);
      for (const z of [-0.07, 0, 0.07]) k.box([0.75, 0.16, z], [0.02, 0.08, 0.03], dark, { turn: [0, 0, 0.4] });
      for (const z of SIDES) { k.pole([0.1, 0.4, z * 0.07], [0.02, 0.76, z * 0.09], 0.01, dark); k.lathe([0.02, 0.74, z * 0.09], [[0, 0], [0.024, 0.012], [0.024, 0.036], [0, 0.048]], paint.plastic("#c9443b"), { sides: 8 }); }
      for (const z of SIDES) k.tube([[0.1, 0.36, z * 0.06], [0.24, 0.24, z * 0.17], [0.32, 0.24, z * 0.19]], 0.013, dark, { curve: 2 });
    });
    k.lathe([w * 0.27, box * 0.55, d * 0.2], [[0.3, 0], [0.16, 0.1], [0.04, 0.17], [0, 0.175]], paint.sand("#dcc692"), { sides: 14 });
  }),

  /** Sunk into the ground or a terrace, with a cover that rolls off on rails. */
  "rolling-lid": define({ wood: "#9d8f7c", half: 0.5 }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const low = h - 0.12;
    const box = w * 0.56;
    k.within([-w / 2 + box / 2, 0, 0], 0, () => { boardBox(k, [box, d - 0.02], low, wood); sandBed(k, [0, 0], [box - 0.07, d - 0.1], low * 0.66); });
    for (const z of SIDES) { k.box([0, low, z * (d / 2 - 0.03)], [w, 0.03, 0.06], wood); k.box([0, low + 0.03, z * (d / 2 - 0.03)], [w, 0.008, 0.012], paint.galvanised()); }
    k.box([w / 2 - 0.03, 0, 0], [0.06, low, 0.06], wood); for (const z of SIDES) k.box([w / 2 - 0.04, 0, z * (d / 2 - 0.04)], [0.07, low, 0.07], wood);
    k.box([w / 2 - 0.04, low - 0.08, 0], [0.05, 0.08, d - 0.14], wood);
    k.box([box * 0.5 - w / 2 - box * 0.4, low - 0.001, 0], [0.24, 0.03, d - 0.13], wood);
    const lid = box * 0.98;
    const x = w / 2 - lid / 2;
    k.within([x, 0, 0], 0, () => k.deck([0, h - 0.028, 0], [lid, d], { board: 0.13, gap: 0.008, thick: 0.028, along: "z" }, wood));
    for (const z of [-1, 0, 1]) k.box([x, h - 0.075, z * (d / 2 - 0.12)], [lid - 0.04, 0.047, 0.04], wood);
    for (const a of SIDES) for (const z of SIDES) k.wheel([x + a * lid * 0.38, low + 0.062, z * (d / 2 - 0.03)], 0.026, 0.024, paint.rubber(), paint.galvanised(), { axle: "z", spokes: 0 });
    k.tube([[x - lid / 2 + 0.05, h - 0.002, -0.1], [x - lid / 2 + 0.05, h, -0.08], [x - lid / 2 + 0.05, h, 0.08], [x - lid / 2 + 0.05, h - 0.002, 0.1]], 0.008, paint.galvanised());
    toys(k, low * 0.66, [-w / 2 + box * 0.42, 0.06], Math.min(box, d) * 0.5, undefined, h);
  }),

  /** Two boxes at two heights joined to a corner. */
  "two-levels": define({ wood: "#c08650", accent: "#5f7f6a" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const low = h * 0.55;
    const deep = d * 0.55;
    const arm = w * 0.45;
    k.within([0, 0, -d / 2 + deep / 2], 0, () => { boardBox(k, [w, deep], low - SEAT, wood); });
    k.within([-w / 2 + arm / 2, 0, 0], 0, () => { boardBox(k, [arm, d], h - SEAT, wood); });
    k.box([w / 2 - (w - arm) / 2, low - SEAT, -d / 2 + 0.09], [w - arm, SEAT, 0.18], wood); k.box([w / 2 - (w - arm) / 2, low - SEAT, -d / 2 + deep - 0.09], [w - arm, SEAT, 0.18], wood); k.box([w / 2 - 0.09, low - SEAT, -d / 2 + deep / 2], [0.18, SEAT, deep - 0.37], wood);
    for (const z of SIDES) k.box([-w / 2 + arm / 2, h - SEAT, z * (d / 2 - 0.09)], [arm, SEAT, 0.18], wood); for (const x of SIDES) k.box([-w / 2 + arm / 2 + x * (arm / 2 - 0.09), h - SEAT, 0], [0.18, SEAT, d - 0.37], wood);
    sandBed(k, [w / 2 - (w - arm) / 2, -d / 2 + deep / 2], [w - arm - 0.04, deep - 0.07], low * 0.62);
    sandBed(k, [-w / 2 + arm / 2, 0], [arm - 0.07, d - 0.07], h * 0.72);
    const [cx, cz] = [w / 2 - 0.3, d / 2 - 0.3];
    k.lathe([cx, 0, cz], [[0.2, 0], [0.18, 0.05], [0.18, 0.3]], paint.bark(), { sides: 14 }); k.lathe([cx, 0.3, cz], [[0.18, 0], [0, 0.0001]], paint.logEnd(), { sides: 14 });
    k.lathe([cx - 0.5, 0, cz + 0.05], [[0.16, 0], [0.15, 0.05], [0.15, 0.2]], paint.bark(), { sides: 12 }); k.lathe([cx - 0.5, 0.2, cz + 0.05], [[0.15, 0], [0, 0.0001]], paint.logEnd(), { sides: 12 });
    k.within([-w / 2 + arm, h * 0.86, -d / 2 + deep / 2], [0, 0, -0.55], () => { k.box([0.18, -0.02, 0], [0.5, 0.02, 0.2], paint.plastic(s.accent)); for (const z of SIDES) k.box([0.18, 0, z * 0.09], [0.5, 0.05, 0.02], paint.plastic(s.accent)); });
    toys(k, low * 0.62, [w * 0.24, -d / 2 + deep / 2], deep * 0.6, undefined, h);
  }),

  /** A pump, a stepped channel and a sand basin below. */
  "water-play": define({ wood: "#a9794c", steel: "#6f777b" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = 0.26;
    const long = w * 0.64;
    k.within([w / 2 - long / 2, 0, 0], 0, () => { boardBox(k, [long, d], box, wood); for (const z of SIDES) k.box([0, box - 0.001, z * (d / 2 - 0.07)], [long, 0.028, 0.14], wood); sandBed(k, [0, 0], [long - 0.07, d - 0.07], box * 0.6); });
    k.within([w * 0.27, 0, 0.05], 0, () => k.sheet((u, v) => { const a = u * TURN; const r = (1 - 0.99 * v); const q = 1 + 0.14 * Math.sin(a * 3); return [Math.sin(a) * 0.34 * r * q, box * 0.78, Math.cos(a) * 0.25 * r * q]; }, paint.water("#7fb0b8"), { parts: [20, 1] }));
    const steps = [[-w / 2 + 0.62, 0.72], [-w / 2 + 1.12, 0.54], [-w / 2 + 1.62, 0.4]] as const;
    steps.forEach(([x, y], i) => {
      const reach = 0.62;
      k.within([x, y, 0.02 * i], [0, i % 2 ? 0.14 : -0.12, -0.07], () => {
        k.box([0, -0.02, 0], [reach, 0.025, 0.24], wood);
        for (const z of SIDES) k.box([0, 0, z * 0.115], [reach, 0.09, 0.025], wood);
        k.box([0, 0.02, 0], [reach - 0.01, 0.006, 0.2], paint.water("#8fbcc4"));
        if (i === 1) k.box([0.1, 0, 0], [0.02, 0.12, 0.22], paint.plastic("#c9443b"));
      });
      for (const z of SIDES) k.beam([x + 0.1, 0, z * 0.24], [x + 0.1, y, z * 0.06], [0.055, 0.055], wood);
    });
    const px = -w / 2 + 0.2;
    k.box([px, 0, 0], [0.4, 0.05, 0.5], paint.stone("#b3aa9a"));
    const iron = paint.metal(s.steel);
    k.lathe([px, 0.05, 0], [[0.09, 0], [0.09, 0.02], [0.05, 0.035], [0.05, h * 0.56], [0.075, h * 0.58], [0.075, h * 0.78], [0.05, h * 0.83], [0.02, h * 0.86], [0, h * 0.86]], iron, { sides: 14 });
    k.tube([[px + 0.05, h * 0.68, 0], [px + 0.2, h * 0.68, 0], [px + 0.25, h * 0.63, 0]], 0.028, iron, { sides: 8, curve: 2 });
    k.tube([[px + 0.02, h * 0.86, 0], [px - 0.02, h * 0.95, 0], [px - 0.1, h - 0.018, 0], [px - 0.17, h * 0.8, 0], [px - 0.18, h * 0.55, 0]], 0.014, iron, { sides: 7, curve: 3 });
    k.pole([px, h * 0.8, 0], [px, h * 0.95, 0], 0.012, iron);
    for (const [x, z, q] of [[-0.02, 0.4, 0.26], [-0.16, 0.42, 0.18], [-0.05, -0.38, 0.24]] as const) k.rock([-w * 0.3 + x, 0, z * d * 0.9], [q, q * 0.7, q * 0.85], paint.stone(), true);
    bucket(k, [w / 2 - 0.35, box * 0.62, d * 0.25], "#e0a63a"); sandCastle(k, [w / 2 - 0.4, box * 0.64, -d * 0.2], 0.8);
  }),

  /** Four corner towers of posts with battlements between them. */
  castle: define({ wood: "#b98a55", flag: "#c9443b" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const t = 0.34;
    const [x, z] = [w / 2 - t / 2, d / 2 - t / 2];
    const wall = 0.34;
    for (const a of SIDES) for (const b of SIDES) {
      const tall = b < 0 ? h - 0.36 : (h - 0.36) * 0.76;
      for (const q of SIDES) { k.wall([a * x - t / 2, 0, b * z + q * (t / 2 - 0.012)], [a * x + t / 2, 0, b * z + q * (t / 2 - 0.012)], tall, { board: 0.11, thick: 0.022 }, wood); k.wall([a * x + q * (t / 2 - 0.012), 0, b * z - t / 2 + 0.022], [a * x + q * (t / 2 - 0.012), 0, b * z + t / 2 - 0.022], tall, { board: 0.14, thick: 0.022 }, wood); }
      k.box([a * x, tall - 0.12, b * z], [t - 0.04, 0.02, t - 0.04], wood);
      for (const p of SIDES) for (const q of SIDES) k.box([a * x + p * (t / 2 - 0.05), tall, b * z + q * (t / 2 - 0.012)], [0.1, 0.08, 0.022], wood);
      for (const q of SIDES) k.box([a * x + q * (t / 2 - 0.012), tall, b * z], [0.022, 0.08, 0.1], wood);
      if (b < 0) { k.pole([a * x, tall - 0.1, b * z], [a * x, h, b * z], 0.012, wood); k.sheet((u, v) => [a * x - a * (0.012 + u * 0.26), h - 0.03 - (1 - v) * 0.16 + u * (0.5 - v) * -0.13, b * z + 0.02 * Math.sin(u * 6)], paint.fabric(s.flag), { parts: [5, 1] }); }
      k.box([a * x, tall * 0.55, b * z + t / 2], [0.07, 0.12, 0.006], paint.wood("#4c3a2e"));
    }
    for (const b of SIDES) {
      const parts = b > 0 ? [[-x + t / 2, -0.3], [0.3, x - t / 2]] : [[-x + t / 2, x - t / 2]];
      for (const [f, g] of parts as [number, number][]) { k.wall([f, 0, b * z], [g, 0, b * z], wall, { board: 0.1, thick: 0.026 }, wood); const n = Math.max(1, Math.round((g - f) / 0.22)); for (let i = 0; i < n; i++) k.box([f + ((i + 0.5) / n) * (g - f), wall, b * z], [0.11, 0.08, 0.026], wood); }
    }
    for (const a of SIDES) { k.wall([a * x, 0, -z + t / 2], [a * x, 0, z - t / 2], wall, { board: 0.1, thick: 0.026 }, wood); const long = 2 * z - t; const n = Math.max(1, Math.round(long / 0.22)); for (let i = 0; i < n; i++) k.box([a * x, wall, -long / 2 + ((i + 0.5) / n) * long], [0.026, 0.08, 0.11], wood); }
    k.box([0, 0, z], [0.6, 0.14, 0.05], wood);
    k.box([0, 0.0, z + t / 2 - 0.12], [0.5, 0.03, 0.24], wood);
    sandBed(k, [0, 0], [2 * x, 2 * z], 0.17);
    toys(k, 0.17, [0, 0], Math.min(w, d) * 0.45);
  }),

  /** Willow rods woven around stakes. */
  willow: define({ rows: 6, cane: "#94683f" }, (k, { w, d, h }, s) => {
    const n = Math.max(14, Math.round((Math.PI * (w + d)) / 2 / 0.3)) & ~1;
    const [rx, rz] = [w / 2 - 0.035, d / 2 - 0.035];
    const bark = paint.bark(s.cane);
    for (let i = 0; i < n; i++) { const a = (i / n) * TURN; k.pole([Math.sin(a) * rx, 0, Math.cos(a) * rz], [Math.sin(a) * rx, h * (i % 3 ? 0.93 : 1), Math.cos(a) * rz], 0.016, bark, { sides: 6, ends: paint.logEnd() }); }
    const r = (h * 0.86) / s.rows / 2;
    for (let row = 0; row < s.rows; row++) k.tube(Array.from({ length: n * 2 }, (_, i): At => { const a = (i / (n * 2)) * TURN; const q = (i % 2 ? 0 : i % 4 ? 1 : -1) * (row % 2 ? 1 : -1) * 0.022; return [Math.sin(a) * (rx + q), 0.012 + r + row * r * 2, Math.cos(a) * (rz + q)]; }), r * 0.96, paint.bark(row % 2 ? s.cane : "#a57a4c"), { closed: true, sides: 4 });
    sandDisc(k, oval(rx - 0.01, rz - 0.01), level(h), 24);
    toys(k, level(h), [0, 0], Math.min(w, d) * 0.5, ["#5f9150", "#c9443b"], h);
  }),

  /** Open shade over a sandpit: rafters, a sail or a parasol. */
  shade: define({ make: "pergola" as "pergola" | "sail" | "parasol" | "tepee", wood: "#a8713f", cloth: "#e6dcc4" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = 0.26;
    const over = s.make === "pergola" ? 0.2 : s.make === "parasol" ? 0.14 : s.make === "tepee" ? 0.1 : 0.12;
    const [bw, bd] = [w - 2 * over, d - 2 * over];
    boardBox(k, [bw, bd], box - SEAT, wood);
    for (const b of SIDES) k.box([0, box - SEAT, b * (bd / 2 - 0.09)], [bw, SEAT, 0.18], wood);
    for (const a of SIDES) k.box([a * (bw / 2 - 0.09), box - SEAT, 0], [0.18, SEAT, bd - 0.37], wood);
    sandBed(k, [0, 0], [bw - 0.07, bd - 0.07], box * 0.6);
    if (s.make !== "parasol") toys(k, box * 0.6, [0, 0], Math.min(w, d) * 0.42);
    if (s.make === "pergola") {
      const [x, z] = [bw / 2 - 0.05, bd / 2 - 0.05];
      for (const a of SIDES) for (const b of SIDES) { k.box([a * x, 0, b * z], [0.09, h - 0.11, 0.09], wood); k.beam([a * x, h - 0.5, b * z], [a * (x - 0.32), h - 0.17, b * z], [0.05, 0.06], wood); }
      for (const b of SIDES) k.box([0, h - 0.21, b * z], [w - 0.04, 0.11, 0.05], wood);
      const n = Math.max(6, Math.round(w / 0.24));
      k.slats([-w / 2 + 0.02, h - 0.05, -d / 2], [-w / 2 + 0.02, h - 0.05, d / 2], [(w - 0.04) / (n - 1), 0, 0], n, [0.04, 0.1], wood);
    } else if (s.make === "sail") {
      const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
      const tops = [[-1, 1, h * 0.8], [1, 1, h - 0.01], [1, -1, h * 0.8], [-1, -1, h - 0.01]] as const;
      for (const [a, b, y] of tops) { k.pole([a * x, 0, b * z], [a * x, y, b * z], 0.045, wood, { sides: 10 }); k.rope([a * (x - 0.03), y - 0.05, b * (z - 0.03)], [a * (x - 0.2), y - 0.09, b * (z - 0.2)], paint.ropes("#f0ead8"), { radius: 0.009 }); }
      k.sheet((u, v) => { const [p, q] = [2 * u - 1, 1 - 2 * v]; const pull = 0.12; const y = h * 0.9 - 0.1 + h * 0.1 * p * q - 0.1 * (1 - p * p) * (1 - q * q); return [p * (x - 0.18) * (1 - pull * (1 - q * q)), y, q * (z - 0.18) * (1 - pull * (1 - p * p))]; }, paint.fabric(s.cloth), { parts: [10, 10] });
    } else if (s.make === "parasol") {
      k.pole([0, 0, 0], [0, h - 0.03, 0], 0.025, wood, { sides: 10 });
      k.disc([0, box * 0.55, 0], 0.2, 0.07, paint.stone(), { sides: 14 });
      const n = 8;
      const at = (u: number, v: number): At => { const a = (u + 0.5 / n) * TURN; const f = (u * n) % 1; const r = (1 - 0.98 * v) * (1 - 0.05 * Math.sin(f * Math.PI)); return [Math.sin(a) * r * w / 2 / Math.cos(Math.PI / n) * 0.975, h - 0.06 - 0.42 * (1 - v) ** 1.35, Math.cos(a) * r * d / 2 / Math.cos(Math.PI / n) * 0.975]; };
      for (let i = 0; i < n; i++) k.sheet((u, v) => at((i + u * 0.9999) / n, v), paint.fabric(i % 2 ? s.cloth : "#c9443b"), { parts: [3, 5] });
      for (let i = 0; i < n; i++) { const p = at(i / n, 0.02); k.pole([p[0], p[1] - 0.012, p[2]], [0, h - 0.08, 0], 0.007, wood, { sides: 4 }); const q = at(i / n, 0.5); k.pole([q[0], q[1] - 0.012, q[2]], [0, h - 0.62, 0], 0.006, wood, { sides: 4 }); }
      k.lathe([0, h - 0.06, 0], [[0.03, 0], [0.03, 0.03], [0, 0.06]], wood, { sides: 8 });
      sandCastle(k, [-bw * 0.24, box * 0.65, bd * 0.12], 1); bucket(k, [bw * 0.22, box * 0.62, bd * 0.2], "#3f6f9c"); spade(k, [bw * 0.1, box * 0.64, bd * 0.3], "#e0a63a", 0.4);
    } else {
      const top = h - 0.22;
      for (const a of SIDES) for (const b of SIDES) { const q = (h - 0.015) / top; const f: At = [a * (w / 2 - 0.03), 0, b * (d / 2 - 0.03)]; const m: At = [a * 0.02 * b, top, b * 0.03]; k.pole(f, [f[0] + (m[0] - f[0]) * q, h - 0.015, f[2] + (m[2] - f[2]) * q], [0.032, 0.024], wood, { sides: 8 }); }
      for (const [turn, x, z] of [[Math.PI, w, d], [Math.PI / 2, d, w], [-Math.PI / 2, d, w]] as const) k.within([0, 0, 0], turn, () => k.sheet((u, v) => { const y = box + 0.04 + (top - box - 0.04) * v; const q = 1 - y / top; return [(u - 0.5) * 2 * (q * x / 2 + 0.03), y, q * z / 2 + 0.05 - 0.02 * Math.sin(u * Math.PI)]; }, paint.fabric(s.cloth), { parts: [4, 5] }));
      for (let i = 0; i < 3; i++) k.tube(Array.from({ length: 9 }, (_, j): At => { const a = (j / 9) * TURN; return [Math.sin(a) * 0.075, top - 0.02 + i * 0.024, Math.cos(a) * 0.075]; }), 0.012, paint.ropes(), { closed: true, sides: 5 });
      for (const a of SIDES) k.sheet((u, v) => { const y = box + 0.04 + (top - box - 0.04) * v; const q = 1 - y / top; return [a * (q * w / 2 + 0.02 - u * 0.3 * Math.max(0, q) * (0.6 + 0.8 * Math.abs(v - 0.4))), y, q * d / 2 + 0.045 + 0.02 * Math.sin(u * 9)]; }, paint.fabric(s.cloth), { parts: [6, 5] });
    }
  }),

  /** Half of an oak barrel. */
  barrel: define({ wood: "#9a6b42" }, (k, { w, d, h }, s) => {
    const r = w / 2;
    const stretch: [number, number] = [1, d / w];
    k.lathe([0, 0, 0], [[0, 0], [r * 0.84, 0], [r * 0.93, h * 0.35], [r * 0.985, h * 0.8], [r * 0.99, h], [r * 0.93, h], [r * 0.9, h * 0.6]], paint.wood(s.wood), { sides: 28, stretch, upright: true });
    for (const [q, wide] of [[0.16, 0.89], [0.5, 0.955], [0.86, 0.995]] as const) k.lathe([0, h * q, 0], [[r * wide - 0.004, 0], [r * wide + 0.003, 0.002], [r * (wide + 0.005) + 0.002, 0.04], [r * wide - 0.004, 0.042]], paint.castIron(), { sides: 28, stretch });
    for (const a of SIDES) k.tube([[a * (r * 0.985), h * 0.74, -0.09], [a * (r - 0.004), h * 0.68, -0.07], [a * (r - 0.004), h * 0.62, 0], [a * (r - 0.004), h * 0.68, 0.07], [a * (r * 0.985), h * 0.74, 0.09]], 0.012, paint.castIron(), { sides: 6, curve: 2 });
    sandDisc(k, oval(r * 0.93, r * 0.93 * stretch[1]), h * 0.62, 24);
    toys(k, h * 0.62, [0, 0], w * 0.6, ["#4f8f9c", "#c9443b"], h);
  }),

  /** A box inside a low picket fence with a gate. */
  fenced: define({ wood: "#efece4", box: "#c79a63" }, (k, { w, d, h }, s) => {
    const white = paint.paintedWood(s.wood);
    const wood = paint.wood(s.box);
    const low = 0.24;
    boardBox(k, [w - 0.24, d - 0.24], low, wood);
    for (const b of SIDES) k.box([0, low, b * (d / 2 - 0.21)], [w - 0.24, 0.028, 0.18], wood);
    sandBed(k, [0, 0], [w - 0.32, d - 0.32], low * 0.62);
    toys(k, low * 0.62, [0, 0], Math.min(w, d) * 0.45);
    const [x, z] = [w / 2 - 0.035, d / 2 - 0.035];
    const fence = (from: Flat, to: Flat, high = 1) => { const long = Math.hypot(to[0] - from[0], to[1] - from[1]); const way = Math.atan2(-(to[1] - from[1]), to[0] - from[0]); k.within([from[0], 0, from[1]], way, () => { for (const q of [0.22, 0.72]) k.box([long / 2, h * q * high, -0.012], [long, 0.06, 0.022], white); const n = Math.round(long / 0.125); for (let i = 0; i < n; i++) { const c = ((i + 0.5) / n) * long; const t = h * high - 0.03; k.slab([[c - 0.035, 0.05, 0.01], [c + 0.035, 0.05, 0.01], [c + 0.035, t - 0.04, 0.01], [c, t, 0.01], [c - 0.035, t - 0.04, 0.01]], 0.018, white, { grain: [0, 1, 0] }); } }); };
    const gate = 0.32;
    fence([-x, z], [-gate, z]); fence([gate, z], [x, z]); fence([x, -z], [-x, -z]); fence([-x, -z], [-x, z]); fence([x, z], [x, -z]);
    k.within([-gate + 0.03, 0, z], 0, () => fence([0.02, 0], [2 * gate - 0.08, 0], 0.92));
    for (const [a, b] of [[-x, z], [x, z], [-x, -z], [x, -z], [-gate, z], [gate, z]] as const) { k.box([a, 0, b], [0.06, h - 0.02, 0.06], white); k.box([a, h - 0.02, b], [0.07, 0.02, 0.07], white); }
    for (const y of [0.24, 0.7]) k.box([-gate + 0.06, h * y, z + 0.024], [0.12, 0.03, 0.008], paint.metal());
  }),
};
