import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

/** A heap between walls. `full` is the height of its middle. */
function heap(k: Kit, x: number, [w, d]: [number, number], full: number, colour = "#ffffff") {
  const bumps = [k.random(0, 6), k.random(0, 6)] as const;
  k.box([x, 0.01, 0], [w - 0.05, full * 0.64, d - 0.05], paint.compost(colour));
  k.sheet((u, v) => { const hill = Math.sin(Math.PI * (0.12 + u * 0.76)) * Math.sin(Math.PI * (0.16 + v * 0.7)); return [x + (u - 0.5) * w, full * (0.62 + 0.38 * hill) + 0.025 * Math.sin(u * 9 + bumps[0]) * Math.sin(v * 8 + bumps[1]), (0.5 - v) * d]; }, paint.compost(colour), { parts: [7, 7] });
}

/** A heap in a bay without a front: it runs out to the ground. */
function spill(k: Kit, x: number, [w, d]: [number, number], full: number, colour = "#ffffff") {
  k.sheet((u, v) => { const run = Math.min(1, v / 0.62); return [x + (u - 0.5) * w, full * Math.sin((run * Math.PI) / 2) ** 0.85 * (0.9 + 0.1 * Math.sin(Math.PI * u)) + 0.02 * run * Math.sin(u * 11 + v * 7), (0.5 - v) * d]; }, paint.compost(colour), { parts: [7, 9] });
}

type Spot = readonly [x: number, z: number];
/** A round heap inside a ring. */
const mound = (k: Kit, r: number, y: number, rise: number, colour = "#ffffff", at: Spot = [0, 0], stretch: [number, number] = [1, 1]) => k.lathe([at[0], 0, at[1]], [[r, y - 0.05], [r, y], [r * 0.7, y + rise * 0.55], [r * 0.35, y + rise * 0.9], [0, y + rise]], paint.compost(colour), { sides: 14, stretch });
/** Straw, prunings and peels on top. */
function scraps(k: Kit, [x, z]: Spot, [w, d]: [number, number], y: number, count = 12) {
  const [straw, peel] = [paint.wood("#d8c07f"), ["#c98a3a", "#7f9a45", "#b5523a", "#d9b84e"]];
  for (let i = 0; i < count; i++) {
    const [px, pz, a, l] = [x + k.random(-0.5, 0.5) * w, z + k.random(-0.5, 0.5) * d, k.random(0, 6), k.random(0.07, 0.15)];
    if (i % 3) k.beam([px - Math.sin(a) * l, y + 0.01, pz - Math.cos(a) * l], [px + Math.sin(a) * l, y + k.random(0.02, 0.06), pz + Math.cos(a) * l], [0.007, 0.007], straw);
    else k.box([px, y, pz], [0.06, 0.02, 0.045], paint.wood(peel[Math.floor(i / 3) % 4]), { turn: [k.random(-0.4, 0.4), a, 0] });
  }
}
/** A bent handle that lies along x. */
const grip = (k: Kit, at: At, wide: number, high: number, cover: Paint, r = 0.011) => k.tube([[at[0] - wide / 2, at[1], at[2]], [at[0] - wide * 0.4, at[1] + high - r, at[2]], [at[0] + wide * 0.4, at[1] + high - r, at[2]], [at[0] + wide / 2, at[1], at[2]]], r, cover, { sides: 6, curve: 2 });
const ringAt = (r: number, y: number, count: number, [sx, sz]: [number, number] = [1, 1]): At[] => Array.from({ length: count }, (_, i) => { const a = (i / count) * Math.PI * 2; return [Math.sin(a) * r * sx, y, Math.cos(a) * r * sz]; });

export const BUILDS = {
  /** Bays side by side between walls of boards with gaps. The boards of the front slide out from above. */
  "slatted-bays": define({ bays: 3, wood: "#b98a5a", posts: "#94683f", lid: false as boolean }, (k, { w, d, h }, s) => {
    const post = 0.07;
    const board = paint.roughWood(s.wood);
    const upright = paint.roughWood(s.posts);
    const step = (w - post) / s.bays;
    const rows = Math.max(4, Math.round((h - 0.08) / 0.128));
    const lift = (h - 0.08) / rows;
    for (let i = 0; i <= s.bays; i++) {
      const x = -w / 2 + post / 2 + i * step;
      for (const z of [-1, 1]) k.box([x, 0, z * (d / 2 - post / 2)], [post, h, post], upright);
      for (let r = 0; r < rows; r++) k.beam([x, 0.05 + (r + 0.42) * lift, -d / 2 + post], [x, 0.05 + (r + 0.42) * lift, d / 2 - post], [0.022, 0.095], board);
      for (const side of [-1, 1]) if (x * side < w / 2 - post) k.box([x + side * (post / 2 + 0.034), 0, d / 2 - post - 0.012], [0.026, h - 0.04, 0.024], upright);
    }
    for (let i = 0; i < s.bays; i++) {
      const x = -w / 2 + post / 2 + (i + 0.5) * step;
      const inside = step - post;
      for (let r = 0; r < rows; r++) k.beam([x - step / 2, 0.05 + (r + 0.42) * lift, -d / 2 + 0.011], [x + step / 2, 0.05 + (r + 0.42) * lift, -d / 2 + 0.011], [0.022, 0.095], board);
      const open = [rows, Math.ceil(rows * 0.6), Math.ceil(rows * 0.3)][i % 3]!;
      for (let r = 0; r < open; r++) k.beam([x - inside / 2 + 0.006, 0.05 + (r + 0.42) * lift, d / 2 - post / 2], [x + inside / 2 - 0.006, 0.05 + (r + 0.42) * lift, d / 2 - post / 2], [0.022, 0.095], board);
      heap(k, x, [step - 0.03, d - post - 0.03], h * [0.8, 0.62, 0.36][i % 3]!, ["#ffffff", "#c9b8a4", "#8d7762"][i % 3]!);
      if (s.lid && i === 0) k.deck([x, h - 0.022, 0], [step, d - 0.02], { board: 0.13, thick: 0.022 }, board);
    }
    const straw = paint.wood("#c9b27a");
    for (let i = 0; i < 14; i++) {
      const [x, z, a] = [-w / 2 + step * k.random(0.3, 0.75), k.random(-0.25, 0.2) * d, k.random(0, 6)];
      k.beam([x, h * 0.78, z], [x + Math.sin(a) * 0.17, h * 0.78 + k.random(0.02, 0.07), z + Math.cos(a) * 0.17], [0.006, 0.006], straw);
    }
  }),

  /** A closed plastic bin, narrower at the top, with a round lid and a hatch at the bottom. */
  "thermo-bin": define({ body: "#33483a", lid: "#25352b", ribs: 5 }, (k, { w, d, h }, s) => {
    const [body, lid] = [paint.plastic(s.body), paint.plastic(s.lid)];
    const top = h * 0.86;
    const narrow = 0.74;
    const wide = (y: number) => 1 - (1 - narrow) * (y / top);
    const [x, z] = [w / 2 - 0.004, d / 2 - 0.004];
    const cut = 0.14;
    const ring = (y: number, more = 0) => {
      const [a, b] = [x * wide(y) + more, z * wide(y) + more];
      const [p, q] = [a - x * cut, b - z * cut];
      return [[p, b], [a, q], [a, -q], [p, -b], [-p, -b], [-a, -q], [-a, q], [-p, b]].map(([u, v]) => [u!, y, v!] as const);
    };
    const levels = Array.from({ length: s.ribs + 1 }, (_, i) => (i / s.ribs) * top);
    levels.slice(1).forEach((y, i) => {
      const low = levels[i]!;
      const [a, b] = [ring(low), ring(y)];
      a.forEach((p, m) => { const n = (m + 1) % 8; k.slab([a[n]!, p, b[m]!, b[n]!], 0.006, body); });
      k.tube(ring(y - 0.012), 0.012, body, { sides: 6, closed: true });
    });
    k.slab([...ring(top, 0.012)], 0.02, body);
    const over = Math.min(x, z) * narrow * 0.9;
    const oval: [number, number] = [x / Math.min(x, z), z / Math.min(x, z)];
    k.lathe([0, top, 0], [[over, 0], [over, 0.03], [over * 0.94, 0.045], [over * 0.86, (h - top) * 0.62], [over * 0.3, (h - top) * 0.8], [0, (h - top) * 0.8]], lid, { sides: 20, stretch: oval });
    k.tube([[-0.085, top + (h - top) * 0.72, 0], [-0.07, h - 0.011, 0], [0.07, h - 0.011, 0], [0.085, top + (h - top) * 0.72, 0]], 0.011, lid, { sides: 6, curve: 3 });
    for (const side of [-1, 1]) k.box([side * over * 0.8 * oval[0], top + 0.012, 0], [0.05, 0.035, 0.09], body);
    const lean = Math.atan2(z * (1 - narrow), top);
    k.within([0, 0.03, z * wide(0.03) + 0.002], [-lean, 0, 0], () => {
      const [hw, hh] = [w * 0.44, h * 0.29];
      k.box([0, 0, 0.006], [hw, hh, 0.02], lid);
      k.box([0, hh * 0.1, 0.018], [hw * 0.84, hh * 0.62, 0.008], body);
      k.box([0, hh - 0.036, 0.024], [hw * 0.4, 0.022, 0.03], lid);
      for (const e of [-1, 1]) k.box([e * hw * 0.47, hh * 0.35, 0.02], [0.02, hh * 0.3, 0.016], body);
    });
    for (const face of [1, 2, 3]) k.within([0, 0, 0], (face * Math.PI) / 2, () => {
      const [half, out] = face === 2 ? [x, z] : [z, x];
      for (let r = 0; r < 3; r++) for (const c of [-1, 0, 1]) { const y = top * (0.29 + r * 0.2); k.box([c * half * 0.36, y, out * wide(y + 0.01) + 0.001], [half * 0.22, 0.018, 0.012], paint.rubber()); }
    });
  }),

  /** A drum on an axle that is turned by hand, in a frame of pipe. */
  tumbler: define({ drum: "#2f3335", hatch: "#6d9a3c", frame: "#8d9498", panels: 8 }, (k, { w, d, h }, s) => {
    const [drum, hatch, pipe] = [paint.plastic(s.drum), paint.plastic(s.hatch), paint.metal(s.frame)];
    const r = Math.min(d / 2 - 0.03, h * 0.36);
    const y = h - r - 0.012;
    const long = w - 0.2;
    k.within([0, y, 0], [0, 0, Math.PI / 2], () => {
      const l = long / 2;
      k.lathe([0, 0, 0], [[0, -l], [r * 0.5, -l], [r * 0.92, -l + 0.03], [r, -l + 0.06], [r, -0.022], [r * 0.95, -0.02], [r * 0.95, 0.02], [r, 0.022], [r, l - 0.06], [r * 0.92, l - 0.03], [r * 0.5, l], [0, l]], drum, { sides: s.panels, turn: Math.PI / s.panels, facets: true });
      k.around(s.panels, r, ([a, , c], turn) => { for (const e of [-1, 1]) k.within([a, e * (l * 0.52 + 0.005), c], turn, () => k.box([0, -l * 0.38, -0.004], [0.026, l * 0.76, 0.028], drum)); }, Math.PI / s.panels);
      k.around(s.panels, r * 0.62, ([a, , c]) => { for (const e of [-1, 1]) k.pole([a, e * (l - 0.014), c], [a, e * (l + 0.004), c], 0.024, paint.rubber(), { sides: 8 }); });
    });
    const flat = r * Math.cos(Math.PI / s.panels);
    k.within([-long * 0.24, y, 0], [(-2 * Math.PI) / s.panels, 0, 0], () => {
      const wide = 2 * r * Math.sin(Math.PI / s.panels) * 0.82;
      k.box([0, -wide / 2, flat], [long * 0.38, wide, 0.02], hatch);
      k.box([0, -wide / 2 + 0.03, flat + 0.012], [long * 0.32, wide - 0.06, 0.014], hatch);
      k.tube([[-0.06, 0, flat + 0.02], [-0.05, 0, flat + 0.055], [0.05, 0, flat + 0.055], [0.06, 0, flat + 0.02]], 0.009, drum, { sides: 6, curve: 2 });
    });
    const x = w / 2 - 0.022;
    k.pole([-w / 2, y, 0], [w / 2, y, 0], 0.016, paint.galvanised(), { sides: 8 });
    for (const side of [-1, 1]) {
      const foot = d / 2 - 0.02;
      k.tube([[side * (x - 0.02), 0, foot], [side * (x - 0.02), y - 0.05, 0.04], [side * (x - 0.02), y + 0.02, 0], [side * (x - 0.02), y - 0.05, -0.04], [side * (x - 0.02), 0, -foot]], 0.018, pipe, { sides: 8, curve: 2 });
      k.pole([side * (x - 0.02), y * 0.32, -foot * 0.7], [side * (x - 0.02), y * 0.32, foot * 0.7], 0.014, pipe);
      for (const z of [-1, 1]) k.lathe([side * (x - 0.02), 0, z * (foot - 0.006)], [[0.026, 0], [0.026, 0.05], [0.018, 0.055]], paint.rubber(), { sides: 8 });
    }
    for (const z of [-1, 1]) k.pole([-x + 0.02, y * 0.32, z * (d / 2) * 0.67], [x - 0.02, y * 0.32, z * (d / 2) * 0.67], 0.014, pipe);
  }),

  /** Old pallets that stand on edge. */
  pallets: define({ bays: 1, front: false as boolean, wood: "#b39a78" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const thick = 0.13;
    const pallet = (long: number, tall: number) => {
      for (const e of [-1, 0, 1]) for (const y of [0.01, tall / 2 - 0.05, tall - 0.11]) k.box([e * (long / 2 - 0.06), y, 0], [0.11, 0.1, thick - 0.045], wood);
      for (const [z, n] of [[thick / 2 - 0.011, 6], [-thick / 2 + 0.011, 4]] as const) for (let i = 0; i < n; i++) k.box([0, 0.006 + ((tall - 0.105) * i) / (n - 1), z], [long - 0.004, 0.095, 0.021], wood);
      for (const e of [-1, 0, 1]) k.box([e * (long / 2 - 0.055), 0, thick / 2 - 0.033], [0.1, tall, 0.02], wood);
    };
    const step = (w - thick) / s.bays;
    const front = s.front ? thick + 0.01 : 0;
    const zm = -front / 2;
    for (let i = 0; i <= s.bays; i++) k.within([-w / 2 + thick / 2 + i * step, 0, zm], Math.PI / 2, () => pallet(d - front, h));
    for (let i = 0; i < s.bays; i++) {
      const x = -w / 2 + thick / 2 + (i + 0.5) * step;
      k.within([x, 0, -d / 2 + thick / 2], Math.PI, () => pallet(step - thick - 0.01, h));
      if (s.front && i === 0) k.within([x, 0, d / 2 - thick / 2], 0, () => pallet(step + thick * 0.8, h * 0.62));
      const full = h * [0.72, 0.4][i % 2]!;
      (s.front && i === 0 ? heap : spill)(k, x, [step - thick - 0.01, d - thick * 2], full, i % 2 ? "#a08a74" : "#ffffff");
      if (!(i % 2)) scraps(k, [x, -d * 0.12], [step * 0.5, d * 0.25], full * 0.98);
      if (i === 0) for (const e of [-1, 1]) k.tube([[x + (e * step) / 2 - 0.045, h * 0.8, -d / 2 + thick * 1.6], [x + (e * step) / 2, h * 0.8 + 0.02, -d / 2 + thick * 0.4], [x + (e * step) / 2 + 0.045, h * 0.8, -d / 2 + thick * 1.6]], 0.01, paint.ropes("#5f7fa0"), { sides: 5 });
    }
  }),

  /** Welded wire: a ring around stakes, or flat panels. */
  "wire-cage": define({ form: "round" as "round" | "square" | "stakes", wire: "#7f8a84", leaves: true as boolean }, (k, { w, d, h }, s) => {
    const steel = paint.metal(s.wire);
    const [x, z] = [w / 2 - 0.02, d / 2 - 0.02];
    const net = paint.wire(s.wire);
    const fill = s.leaves ? "#ffd9a0" : "#d5c4ae";
    if (s.form === "round") {
      const ratio: [number, number] = [1, z / x];
      k.sheet((u, v) => { const a = u * Math.PI * 2; return [Math.sin(a) * (x - 0.004), 0.02 + v * (h - 0.03), Math.cos(a) * (z - 0.004)]; }, net, { parts: [24, 1] });
      for (const y of [0.02, h * 0.34, h * 0.67, h - 0.008]) k.tube(ringAt(x, y, 24, ratio), 0.007, steel, { sides: 4, closed: true });
      for (const [px, , pz] of ringAt(x, 0, 6, ratio)) k.pole([px, 0, pz], [px, h, pz], 0.013, steel, { sides: 5 });
      mound(k, x - 0.02, h * 0.66, h * 0.16, fill, [0, 0], ratio);
      k.lathe([0, 0, 0], [[x - 0.02, 0], [x - 0.02, h * 0.62]], paint.compost(fill), { sides: 14, stretch: ratio });
    } else if (s.form === "square") {
      for (const [turn, long, out] of [[0, x, z], [Math.PI / 2, z, x], [Math.PI, x, z], [-Math.PI / 2, z, x]] as const) k.within([0, 0, 0], turn, () => {
        const low = turn === 0 ? h * 0.72 : h;
        k.sheet((u, v) => [(u - 0.5) * 2 * long, 0.03 + v * (low - 0.05), out - 0.004], net, { parts: [1, 1] });
        const n = Math.round((2 * long) / 0.12);
        for (let i = 1; i < n; i++) k.pole([(i / n - 0.5) * 2 * long, 0.02, out], [(i / n - 0.5) * 2 * long, low - 0.01, out], 0.004, steel, { sides: 4, open: true });
        for (const y of [0.02, low * 0.35, low * 0.68, low - 0.012]) k.pole([-long, y, out], [long, y, out], 0.007, steel, { sides: 5 });
      });
      for (const px of [-x, x]) for (const pz of [-z, z]) { k.pole([px, 0, pz], [px, h - 0.02, pz], 0.011, steel, { sides: 6 }); k.lathe([px, h - 0.03, pz], [[0.018, 0], [0.018, 0.02], [0, 0.03]], steel, { sides: 6 }); }
      heap(k, 0, [2 * x - 0.04, 2 * z - 0.04], h * 0.68, fill);
    } else {
      const wood = paint.roughWood("#a98a63");
      for (const px of [-x + 0.02, x - 0.02]) for (const pz of [-z + 0.02, z - 0.02]) { k.pole([px, 0, pz], [px, h - 0.05, pz], 0.036, wood, { sides: 8, open: true }); k.pole([px, h - 0.05, pz], [px, h, pz], [0.036, 0.018], wood, { sides: 8 }); }
      for (const [a, b] of [[[-x, -z], [x, -z]], [[-x, -z], [-x, z]], [[x, -z], [x, z]]] as [Spot, Spot][]) { k.sheet((u, v) => [a[0] + (b[0] - a[0]) * u, 0.02 + v * (h * 0.86), a[1] + (b[1] - a[1]) * u], net, { parts: [1, 1] }); for (const y of [0.05, h * 0.86]) k.beam([a[0], y, a[1]], [b[0], y, b[1]], [0.03, 0.05], wood); }
      k.beam([-x, 0.12, z], [x, 0.12, z], [0.025, 0.2], wood);
      heap(k, 0, [2 * x - 0.08, 2 * z - 0.08], h * 0.62, fill);
    }
    scraps(k, [0, 0], [w * 0.5, d * 0.5], h * (s.form === "round" ? 0.79 : 0.62), 14);
  }),

  /** Round poles laid across each other like the corner of a log house. */
  "log-crib": define({ bays: 1, wood: "#a97e52" }, (k, { w, d, h }, s) => {
    const log = paint.roughWood(s.wood);
    const ends = paint.logEnd();
    const rows = Math.max(3, Math.round(h / 0.17));
    const step = h / (rows + 0.5);
    const r = step * 0.5;
    const [x, z] = [w / 2 - 0.1, d / 2 - 0.1];
    for (let i = 0; i < rows; i++) {
      const y = r * 0.93 * Math.cos(Math.PI / 7) + i * step;
      for (const e of [-1, 1]) if (!(e > 0 && i > rows * 0.55)) k.pole([-w / 2, y, e * z], [w / 2, y, e * z], r * 0.93, log, { sides: 7, ends });
      for (let b = 0; b <= s.bays; b++) { const px = -x + (2 * x * b) / s.bays; k.pole([px, y + step / 2, -d / 2], [px, y + step / 2, d / 2], r * 0.93, log, { sides: 7, ends }); }
    }
    for (let b = 0; b < s.bays; b++) { const wide = (2 * x) / s.bays; const c = -x + (b + 0.5) * wide; const full = h * [0.74, 0.5][b % 2]!; heap(k, c, [wide - r, 2 * z - r], full, b % 2 ? "#a08a74" : "#ffffff"); if (!b) scraps(k, [c, -0.05], [wide * 0.5, z], full * 0.98); }
  }),

  /** Boards with notches that hook into each other at the corners. */
  "notched-boards": define({ top: "open" as "open" | "flat" | "raised", planed: true as boolean, wood: "#c99a63", sides: 4 }, (k, { w, d, h }, s) => {
    const wood = s.planed ? paint.wood(s.wood) : paint.roughWood(s.wood);
    const lid = s.top === "open" ? 0 : 0.05;
    const tall = s.top === "raised" ? h * 0.64 : h - lid;
    const rows = Math.max(4, Math.round(tall / 0.15));
    const step = tall / (rows + 0.29);
    if (s.sides === 6) {
      const r = Math.min(w / 2, d / 2 / 0.866) - 0.02;
      for (let i = 0; i < rows; i++) for (let f = 0; f < 6; f++) { const turn = (f * Math.PI) / 3; k.within([0, 0.0 + i * step + (f % 2) * step * 0.5, 0], turn, () => k.box([0, 0, r * 0.866 - 0.012], [r * 1.12, step * 0.8, 0.024], wood)); }
      mound(k, r * 0.86, h * 0.7, h * 0.1);
      return scraps(k, [0, 0], [r * 0.7, r * 0.7], h * 0.79);
    }
    const [x, z] = [w / 2 - 0.09, d / 2 - 0.09];
    for (let i = 0; i < rows; i++) for (const e of [-1, 1]) { k.box([0, i * step, e * z], [w - (lid ? 0.03 : 0), step * 0.78, 0.024], wood); k.box([e * x, (i + 0.5) * step, 0], [0.024, step * 0.78, d - (lid ? 0.03 : 0)], wood); }
    k.within([0, 0.02, z + 0.02], 0, () => { k.box([0, 0, 0], [w * 0.42, h * 0.26, 0.02], wood, { grain: "x" }); for (const e of [-1, 1]) k.box([e * w * 0.17, 0, 0.016], [0.05, h * 0.26, 0.016], wood); k.box([0, h * 0.18, 0.02], [0.12, 0.022, 0.025], paint.metal()); });
    heap(k, 0, [2 * x, 2 * z], tall * 0.84);
    if (s.top === "open") scraps(k, [0, 0], [w * 0.5, d * 0.5], tall * 0.82, 14);
    else {
      const board = () => { k.deck([0, 0, 0], [w, d], { board: 0.14, thick: 0.024 }, wood); for (const e of [-1, 1]) k.box([e * w * 0.3, 0.024, 0], [0.08, 0.022, d * 0.9], wood); };
      if (s.top === "flat") { k.within([0, tall, 0], 0, board); grip(k, [0, tall + 0.022, d * 0.3], 0.16, 0.028, paint.metal(), 0.007); }
      else { const lean = Math.asin(Math.min(0.95, (h - tall - 0.03) / (d * 0.9))); k.within([0, tall + ((d * 0.9) / 2) * Math.sin(lean), -d / 2 + 0.03 + ((d * 0.9) / 2) * Math.cos(lean) - 0.02], [-0, 0, 0], () => k.within([0, 0, 0], [lean * -1, 0, 0], () => { k.deck([0, 0, 0], [w, d * 0.9], { board: 0.14, thick: 0.024 }, wood); for (const e of [-1, 1]) k.box([e * w * 0.3, -0.022, 0], [0.08, 0.022, d * 0.8], wood); })); k.beam([w * 0.42, tall * 0.96, d * 0.1], [w * 0.42, tall + (h - tall) * 0.62, d * 0.12], [0.03, 0.03], wood); scraps(k, [0, 0], [w * 0.5, d * 0.4], tall * 0.82); }
    }
  }),

  /** Bays of bricks, blocks or field stones, with air holes. */
  masonry: define({ wall: "brick" as "brick" | "stone" | "block" | "timber", bays: 2, gate: true as boolean, thick: 0.12 }, (k, { w, d, h }, s) => {
    const cover = { brick: paint.redBrick(), stone: paint.masonry(), block: paint.concrete(), timber: paint.roughWood("#8a6d50") }[s.wall];
    const wood = paint.roughWood("#a98256");
    const t = s.thick;
    const row = s.wall === "brick" ? 0.075 : 0.2;
    const cap = s.wall === "brick" || s.wall === "stone" ? paint.stone("#b8b0a2") : cover;
    const top = h - 0.05;
    /** Thick beams that pass each other in turns at the corners. */
    const beams = () => {
      const n = Math.max(3, Math.round(h / 0.17));
      const each = h / n;
      const [end, dark] = [paint.roughWood("#c2a27a"), paint.roughWood("#3f3126")];
      const put = (long: number, i: number) => { k.box([0, i * each, 0], [long, each - (i < n - 1 ? 0.016 : 0), t], cover, { grain: "x" }); for (const e of [-1, 1]) k.box([e * (long / 2), i * each + 0.012, 0], [0.004, each - 0.036, t - 0.024], end); };
      const gap = (w - t) / s.bays;
      k.box([0, 0, -d / 2 + t / 2], [w - 0.04, h - 0.03, t - 0.04], dark);
      for (let b = 0; b <= s.bays; b++) k.box([-w / 2 + t / 2 + b * gap, 0, 0], [t - 0.04, h - 0.03, d - 0.04], dark);
      for (let i = 0; i < n; i++) {
        const through = i % 2 === 0;
        const back = through ? w - 0.004 : w - 2 * t - 0.012;
        const split = [0.38, 0.62, 0.62, 0.38][i % 4]!;
        for (const [c, part] of [[split / 2 - 0.5, split], [split / 2, 1 - split]] as const) k.within([c * back, 0, -d / 2 + t / 2], 0, () => put(part * back - 0.006, i));
        for (let b = 0; b <= s.bays; b++) { const long = through || (b > 0 && b < s.bays) ? d - t - 0.012 : d - 0.004; k.within([-w / 2 + t / 2 + b * gap, 0, (d - long) / 2 - 0.002], Math.PI / 2, () => put(long, i)); }
      }
    };
    const wall = (long: number, tall: number) => {
      if (s.wall === "stone") { k.box([0, 0, 0], [long, tall, t], cover); return; }
      const n = Math.max(2, Math.round(tall / row));
      const size = s.wall === "brick" ? 0.25 : 0.4;
      const honey = s.wall === "brick";
      let solid = 0;
      if (honey) { solid = Math.ceil(n * 0.3); k.box([0, 0, 0], [long, (tall * solid) / n, t], cover); k.box([0, (tall * (n - 1)) / n, 0], [long, tall / n, t], cover); }
      for (let i = solid; i < n - (honey ? 1 : 0); i++) {
        const m = Math.max(1, Math.round(long / (size * (honey ? 1.36 : 1))));
        const each = long / m;
        for (let j = 0; j < m + (i % 2 && m > 1 ? 1 : 0); j++) { const c = (j + (i % 2 && m > 1 ? 0 : 0.5)) * each - long / 2; const [a, b] = [Math.max(-long / 2, c - (each * (honey ? 0.74 : 0.985)) / 2), Math.min(long / 2, c + (each * (honey ? 0.74 : 0.985)) / 2)]; if (b - a > 0.02) k.box([(a + b) / 2, (i * tall) / n, 0], [b - a, tall / n - 0.004, t * (honey ? 0.97 : 1)], cover, { grain: "x" }); }
      }
    };
    const step = (w - t) / s.bays;
    if (s.wall === "timber") beams();
    else k.within([0, 0, -d / 2 + t / 2], 0, () => wall(w, top));
    if (s.wall !== "timber") for (let i = 0; i <= s.bays; i++) k.within([-w / 2 + t / 2 + i * step, 0, t / 2], Math.PI / 2, () => wall(d - t, i && i < s.bays ? top * 0.9 : top));
    if (s.wall !== "timber") k.box([0, top, -d / 2 + t / 2], [w, 0.05, t + 0.02], cap);
    if (s.wall !== "timber") for (const e of [-1, 1]) k.box([e * (w / 2 - t / 2), top, t / 2 + 0.005], [t, 0.05, d - t - 0.01], cap);
    for (let i = 0; i < s.bays; i++) {
      const x = -w / 2 + t / 2 + (i + 0.5) * step;
      const full = top * [0.78, 0.55, 0.32][i % 3]!;
      (s.gate ? heap : spill)(k, x, [step - t, d - t - 0.06], full, ["#ffffff", "#c9b8a4", "#8d7762"][i % 3]!);
      if (!i) scraps(k, [x, s.gate ? 0 : -d * 0.1], [step * 0.5, d * (s.gate ? 0.4 : 0.22)], full * 0.98);
      if (s.gate) { const n = Math.max(2, Math.round((full * 0.9) / 0.15)); for (let j = 0; j < n; j++) k.box([x, 0.02 + j * 0.15, d / 2 - 0.06], [step - t - 0.01, 0.125, 0.025], wood); for (const e of [-1, 1]) k.box([x + e * (step / 2 - t / 2 - 0.02), 0, d / 2 - 0.03], [0.035, top * 0.88, 0.03], wood); }
    }
  }),

  /** A round closed bin: a cone, a hive of rings or a bell. */
  "round-bin": define({ form: "cone" as "cone" | "hive" | "ribbed", body: "#3a5a3f", lid: "#2f4a34" }, (k, { w, d, h }, s) => {
    const [body, lid] = [paint.plastic(s.body), paint.plastic(s.lid)];
    const r = (w / 2 - 0.004) / (s.form === "ribbed" ? 1.07 : 1);
    const stretch: [number, number] = [1, d / w];
    const top = h * 0.88;
    const profile: [number, number][] = s.form === "cone" ? [[r, 0], [r, 0.05], [r * 0.95, 0.07], [r * 0.64, top]]
      : s.form === "hive" ? Array.from({ length: 6 }, (_, i): [number, number][] => { const at = (t: number) => r * Math.sqrt(Math.max(0.12, 1 - 0.8 * t ** 2.2)); const [a, b] = [i / 6, (i + 1) / 6]; return [[at(a) * 0.96, a * top], [at((a + b) / 2), ((a + b) / 2) * top], [at(b) * 0.96, b * top - 0.004]]; }).flat()
      : [[r * 0.88, 0], [r * 0.9, top * 0.06], [r * 0.94, top * 0.5], [r * 0.98, top * 0.94], [r, top * 0.95], [r, top]];
    k.lathe([0, 0, 0], profile, body, { sides: 24, stretch });
    const neck = profile[profile.length - 1]![0];
    if (s.form === "ribbed") {
      for (let i = 0; i < 24; i++) { if ([5, 6, 17, 18].includes(i)) continue; const a = ((i + 0.5) / 24) * Math.PI * 2; k.beam([Math.sin(a) * r * 0.885, 0.02, Math.cos(a) * r * 0.885 * stretch[1]], [Math.sin(a) * r * 0.965, top * 0.94, Math.cos(a) * r * 0.965 * stretch[1]], [0.03, 0.03], body); }
      for (const e of [-1, 1]) {
        const y = top * 0.72;
        k.box([e * r * 0.948, y - 0.035, 0], [0.018, 0.07, 0.165], lid);
        k.tube([[e * r * 0.95, y, -0.065], [e * (r * 1.03), y, -0.058], [e * (r * 1.045), y, 0], [e * (r * 1.03), y, 0.058], [e * r * 0.95, y, 0.065]], 0.011, lid, { sides: 8, curve: 2 });
      }
    }
    const high = h - 0.045 - top;
    k.lathe([0, top, 0], [[neck * 1.05, -0.03], [neck * 1.07, 0.012], [neck * 0.9, high * 0.6], [neck * 0.3, high], [0, high]], lid, { sides: 20, stretch });
    grip(k, [0, h - 0.055, 0], Math.min(0.17, neck), 0.055, lid);
    if (s.form !== "ribbed") {
      const lean = s.form === "cone" ? -Math.atan2(r * 0.31, top) : 0;
      k.within([0, 0.05, (s.form === "cone" ? r * 0.93 : r * 0.985) * stretch[1]], [lean, 0, 0], () => { const [hw, hh] = [w * 0.42, h * 0.27]; k.box([0, 0, -0.045], [hw, hh, 0.1], lid); k.box([0, 0.035, 0.004], [hw * 0.8, hh - 0.08, 0.012], body); k.box([0, hh - 0.04, 0.006], [hw * 0.4, 0.02, 0.03], lid); });
      if (s.form === "cone") for (const y of [0.45, 0.6, 0.75]) k.around(10, 1, ([x, , z], turn) => { const q = r * (0.95 - 0.31 * ((y * top - 0.07) / (top - 0.07))); k.box([x * q, y * top, z * q * stretch[1]], [0.075, 0.016, 0.012], paint.rubber(), { turn: [0, turn, 0] }); }, Math.PI / 10);
    }
  }),

  /** Plastic panels with slots that clip together. */
  "clip-panels": define({ lid: true as boolean, body: "#2f3634", bays: 1 }, (k, { w, d, h }, s) => {
    const body = paint.plastic(s.body);
    const top = s.lid ? h - 0.06 : h;
    const [x, z] = [w / 2 - 0.03, d / 2 - 0.03];
    const rows = Math.round(top / 0.085);
    for (const px of Array.from({ length: s.bays + 1 }, (_, i) => -x + (2 * x * i) / s.bays)) for (const pz of [-z, z]) k.pole([px, 0, pz], [px, top, pz], 0.028, body, { sides: 8 });
    const panel = (a: Spot, b: Spot, tall: number) => { for (let i = 0; i < rows; i++) { const y = 0.03 + (i * (top - 0.04)) / rows; if (y > tall) break; k.beam([a[0], y + 0.025, a[1]], [b[0], y + 0.025, b[1]], [0.018, 0.055], body); } const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)); for (let i = 1; i < n; i++) { const t = i / n; k.box([a[0] + (b[0] - a[0]) * t, 0.02, a[1] + (b[1] - a[1]) * t], [0.03, Math.min(tall, top) - 0.04, 0.03], body); } };
    panel([-x, -z], [x, -z], top);
    for (let i = 0; i <= s.bays; i++) panel([-x + (2 * x * i) / s.bays, -z], [-x + (2 * x * i) / s.bays, z], top);
    for (let i = 0; i < s.bays; i++) { const wide = (2 * x) / s.bays; const c = -x + (i + 0.5) * wide; panel([c - wide / 2, z], [c + wide / 2, z], i % 2 ? top * 0.5 : top); const full = top * (i % 2 ? 0.48 : 0.8); heap(k, c, [wide - 0.03, 2 * z - 0.03], full, i % 2 ? "#a08a74" : "#ffffff"); if (!s.lid && !i) scraps(k, [c, 0], [wide * 0.5, d * 0.5], full * 0.98); }
    if (s.lid) for (const e of [-1, 1]) { k.box([(e * w) / 4, top, 0], [w / 2 - 0.006, 0.03, d], body); k.box([(e * w) / 4, top + 0.03, 0], [w * 0.36, 0.012, d * 0.8], body); grip(k, [(e * w) / 4, top + 0.036, d * 0.24], 0.12, 0.024, paint.plastic("#7da044"), 0.007); }
  }),

  /** Trays on top of each other for worms, with a tap below. */
  "worm-tower": define({ round: true as boolean, trays: 4, body: "#8a5a3c", lid: "#3a4a3f" }, (k, { w, d, h }, s) => {
    const [body, lid] = [paint.plastic(s.body), paint.plastic(s.lid)];
    const r = w / 2 - 0.004;
    const legs = Math.min(0.24, h * 0.28);
    const roof = 0.12;
    const each = (h - legs - roof) / s.trays;
    const sides = s.round ? 22 : 4;
    const turn = s.round ? 0 : Math.PI / 4;
    const q = s.round ? 1 : Math.SQRT2;
    const stretch: [number, number] = [1, d / w];
    const deep = (d / w) * r;
    for (let i = 0; i < s.trays; i++) { const y = legs + i * each; k.lathe([0, y, 0], [[r * 0.8 * q, 0], [r * 0.9 * q, each * 0.72], [r * 0.95 * q, each * 0.74], [r * 0.95 * q, each * 0.98], [r * 0.7 * q, each]], i ? body : lid, { sides, turn, stretch, facets: !s.round }); if (i) for (const e of [-1, 1]) k.box([e * r * 0.92, y + each * 0.5, 0], [0.06, 0.035, 0.12], lid); if (i) for (const c of [-0.12, 0, 0.12]) k.pole([c, y + each * 0.4, deep * 0.8], [c, y + each * 0.4, deep * 0.865], 0.012, paint.rubber(), { sides: 6 }); }
    k.lathe([0, h - roof, 0], [[r * q, -0.02], [r * q, 0.02], [r * 0.85 * q, 0.06], [r * 0.2 * q, roof - 0.035], [0, roof - 0.035]], lid, { sides, turn, stretch, facets: !s.round });
    grip(k, [0, h - 0.045, 0], 0.14, 0.045, body);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * r * 0.62, 0, z * deep * 0.62], [x * r * 0.54, legs + 0.02, z * deep * 0.54], [0.05, 0.05], lid);
    k.pole([0, legs + 0.05, deep * 0.78], [0, legs + 0.05, deep * 0.94], 0.016, lid); k.pole([0, legs + 0.05, deep * 0.92], [0, legs - 0.01, deep * 0.92], 0.012, lid); k.box([0, legs + 0.065, deep * 0.9], [0.07, 0.014, 0.018], paint.plastic("#c8442f"));
  }),

  /** Painted wooden tiers like an old beehive. */
  "bee-hive": define({ tiers: 4, wall: "#e6e2d4", roof: "#7d8f86", legs: true as boolean, flat: false as boolean }, (k, { w, d, h }, s) => {
    const [wall, roof] = [paint.paintedWood(s.wall), paint.paintedWood(s.roof)];
    const low = s.legs ? 0.16 : 0;
    const rise = s.flat ? 0.07 : 0.22;
    const body = h - low - rise;
    const each = body / s.tiers;
    const [x, z] = s.flat ? [w / 2 - 0.07, d / 2 - 0.07] : [w / 2 - 0.04, d / 2 - 0.05];
    for (let i = 0; i < s.tiers; i++) {
      const [y, q] = [low + i * each, 1 - 0.07 * i * (s.flat ? 0.4 : 1)];
      const [a, b] = [x * q, z * q];
      const flare = 0.035;
      for (const [turn, long, out] of [[0, a, b], [Math.PI / 2, b, a], [Math.PI, a, b], [-Math.PI / 2, b, a]] as const) k.within([0, 0, 0], turn, () => k.slab([[-long - flare, y, out + flare], [long + flare, y, out + flare], [long, y + each - 0.004, out], [-long, y + each - 0.004, out]], 0.022, wall));
      for (const e of [-1, 1]) k.box([e * (a + 0.016), y + each * 0.45, 0], [0.035, 0.03, 0.18], roof);
    }
    k.box([0, low, z + 0.026], [w * 0.4, each * 0.78, 0.03], roof); k.box([0, low + each * 0.5, z + 0.04], [0.12, 0.025, 0.03], paint.metal());
    if (s.legs) { for (const px of [-1, 1]) for (const pz of [-1, 1]) k.beam([px * x * 0.98, 0, pz * z * 0.98], [px * x * 0.86, low + 0.02, pz * z * 0.86], [0.06, 0.06], roof); k.box([0, low - 0.04, 0], [2 * x, 0.045, 2 * z], roof); }
    const top = low + body;
    const [ra, rb] = s.flat ? [w, d] : [w * 0.86, d * 0.86];
    if (s.flat) { k.box([0, top, 0], [ra, 0.055, rb], roof); k.box([0, top + 0.055, 0], [ra * 0.9, 0.015, rb * 0.9], roof); }
    else { k.roof("gable", { at: [0, top, 0], size: [ra, rb], rise: rise - 0.045, paint: roof, thickness: 0.025, gable: wall, ridge: "z" }); k.box([0, h - 0.035, 0], [0.06, 0.035, rb], roof); }
  }),

  /** A box with a sloping lid on hinges and boards at the front that lift out. */
  "lidded-chest": define({ bays: 1, open: false as boolean, felt: false as boolean, wood: "#b98a5a", painted: false as boolean }, (k, { w, d, h }, s) => {
    const wood = s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
    const lift = s.open ? 0.62 : 1;
    const back = h * lift - 0.05;
    const front = back * 0.8;
    const [x, z] = [w / 2 - 0.05, d / 2 - 0.07];
    const post = 0.065;
    const step = (2 * x) / s.bays;
    const slope = (pz: number) => front + ((back - front) * (z - pz)) / (2 * z);
    for (let i = 0; i <= s.bays; i++) {
      const px = -x + i * step;
      for (const pz of [-z, z]) k.box([px, 0, pz], [post, slope(pz) - 0.01, post], wood);
      const n = Math.round(front / 0.13);
      for (let j = 0; j < n; j++) k.box([px, 0.04 + (j * (front - 0.05)) / n, 0], [0.022, front / n - 0.018, 2 * z - post], wood);
      k.slab([[px, front, z - 0.03], [px, front, -z + 0.03], [px, back - 0.012, -z + 0.03]], 0.022, wood);
    }
    const nb = Math.round(back / 0.13);
    for (let j = 0; j < nb; j++) k.box([0, 0.04 + (j * (back - 0.06)) / nb, -z - 0.012], [2 * x, back / nb - 0.018, 0.022], wood);
    for (let i = 0; i < s.bays; i++) {
      const c = -x + (i + 0.5) * step;
      const n = Math.round(front / 0.13);
      for (let j = 0; j < n; j++) k.box([c, 0.04 + (j * (front - 0.05)) / n, z - 0.004], [step - post - 0.004, front / n - 0.018, 0.024], wood);
      for (const e of [-1, 1]) k.box([c + e * (step / 2 - post / 2 - 0.016), 0.02, z + 0.02], [0.034, front - 0.04, 0.02], wood);
      const up = s.open && i === 0;
      const long = Math.hypot(d - 0.03, (back - front) * (d / (2 * z)));
      const lean = up ? Math.asin(Math.min(0.96, (h - back - 0.03) / long)) : -Math.atan2(back - front, 2 * z);
      k.within([c, back + 0.012, -d / 2 + 0.018], [-lean, 0, 0], () => {
        const wide = step + (s.bays > 1 ? -0.01 : 0.09);
        k.within([0, 0, long / 2], 0, () => {
          k.deck([0, 0, 0], [wide, long], { board: 0.13, thick: 0.024 }, wood);
          for (const e of [-1, 1]) k.box([e * wide * 0.34, -0.022, 0], [0.07, 0.022, long * 0.82], wood);
          if (s.felt) k.box([0, 0.024, 0], [wide, 0.006, long], paint.felt("#59605c"));
        });
        for (const e of [-1, 1]) k.box([e * wide * 0.34, 0.025, 0.12], [0.04, 0.008, 0.24], paint.metal());
        grip(k, [0, 0.026, long - 0.09], 0.16, 0.035, paint.metal(), 0.008);
      });
      heap(k, c, [step - 0.03, 2 * z - 0.03], front * 0.82);
      if (up) { scraps(k, [c, 0], [step * 0.5, d * 0.4], front * 0.8); k.beam([c + step * 0.42, front * 0.95, 0], [c + step * 0.42, back + (h - back) * 0.45, -z + 0.03 + long * 0.45 * Math.cos(lean)], [0.025, 0.025], wood); }
    }
  }),

  /** Woven willow or hazel between stakes. */
  wattle: define({ round: true as boolean, wood: "#94724e", bays: 1 }, (k, { w, d, h }, s) => {
    const rod = paint.roughWood(s.wood);
    const [x, z] = [w / 2 - 0.035, d / 2 - 0.035];
    const rows = Math.round((h * 0.88) / (s.round ? 0.062 : 0.07));
    const y = (i: number) => 0.035 + (i * h * 0.88) / rows;
    if (s.round) {
      const n = 11;
      for (const [px, , pz] of ringAt(1, 0, n)) k.pole([px * x, 0, pz * z], [px * x, h - k.random(0, 0.05), pz * z], 0.018, rod, { sides: 5, ends: paint.logEnd() });
      for (let i = 0; i < rows; i++) k.tube(Array.from({ length: n * 2 }, (_, j): At => { const a = (j / (n * 2)) * Math.PI * 2; const o = 1 + ((j % 2 ? 0 : (Math.floor(j / 2) + i) % 2 ? 1 : -1) * 0.022) / x; return [Math.sin(a) * x * o, y(i), Math.cos(a) * z * o]; }), 0.021, rod, { sides: 4, closed: true });
      mound(k, x * 0.97, h * 0.72, h * 0.14, "#ffffff", [0, 0], [1, z / x]);
      return scraps(k, [0, 0], [x, z], h * 0.83, 14);
    }
    const hurdle = (a: Spot, b: Spot, tall: number) => { const long = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(2, Math.round(long / 0.32)); const flat = a[1] === b[1]; const at = (t: number, o: number): Spot => [a[0] + (b[0] - a[0]) * t + (flat ? 0 : o), a[1] + (b[1] - a[1]) * t + (flat ? o : 0)]; for (let i = 0; i <= n; i++) { const [px, pz] = at(i / n, 0); k.pole([px, 0, pz], [px, tall, pz], 0.018, rod, { sides: 5 }); } for (let i = 0; y(i) < tall * 0.92 && i < rows; i++) k.tube(Array.from({ length: n + 1 }, (_, j): At => { const [px, pz] = at(j / n, (j + i) % 2 ? 0.02 : -0.02); return [px, y(i), pz]; }), 0.022, rod, { sides: 4 }); };
    hurdle([-x, -z], [x, -z], h);
    for (let i = 0; i <= s.bays; i++) hurdle([-x + (2 * x * i) / s.bays, -z], [-x + (2 * x * i) / s.bays, z], h);
    for (let i = 0; i < s.bays; i++) { const wide = (2 * x) / s.bays; const c = -x + (i + 0.5) * wide; hurdle([c - wide / 2, z], [c + wide / 2, z], h * 0.45); const full = h * (i ? 0.48 : 0.72); heap(k, c, [wide - 0.04, 2 * z - 0.04], full, i ? "#a08a74" : "#ffffff"); scraps(k, [c, 0], [wide * 0.5, z], full * 0.98, 8); }
  }),

  /** Baskets of wire full of stones. */
  gabion: define({ bays: 2, stone: "#aaa59b" }, (k, { w, d, h }, s) => {
    const t = 0.24;
    const steel = paint.galvanised();
    const net = paint.wire("#c3c9cc");
    const basket = (x: number, z: number, a: number, b: number, tall: number) => {
      k.box([x, 0.01, z], [a - 0.05, tall - 0.03, b - 0.05], paint.gravel("#a9a49a"));
      const n = Math.round((a + b) * 9);
      for (let i = 0; i < n; i++) { const t2 = ((i * 0.618) % 1) * 2 * (a + b); const y = k.random(0, tall - 0.14); const [px, pz, sx, sz] = t2 < a ? [t2 - a / 2, b / 2 - 0.05, 0.19, 0.1] : t2 < a + b ? [a / 2 - 0.05, t2 - a - b / 2, 0.1, 0.19] : t2 < 2 * a + b ? [t2 - a - b - a / 2, -b / 2 + 0.05, 0.19, 0.1] : [-a / 2 + 0.05, t2 - 2 * a - b - b / 2, 0.1, 0.19]; k.rock([x + Math.max(-a / 2 + 0.09, Math.min(a / 2 - 0.09, px)), y, z + Math.max(-b / 2 + 0.09, Math.min(b / 2 - 0.09, pz))], [sx, 0.13, sz], paint.stone(s.stone)); }
      for (const [turn, long, out] of [[0, a / 2, b / 2], [Math.PI / 2, b / 2, a / 2], [Math.PI, a / 2, b / 2], [-Math.PI / 2, b / 2, a / 2]] as const) k.within([x, 0, z], turn, () => { k.sheet((u, v) => [(u - 0.5) * 2 * long, 0.005 + v * (tall - 0.01), out - 0.004], net, { parts: [1, 1] }); for (const y of [0.008, tall - 0.008]) k.pole([-long, y, out - 0.006], [long, y, out - 0.006], 0.006, steel, { sides: 4 }); k.pole([long - 0.006, 0, out - 0.006], [long - 0.006, tall, out - 0.006], 0.006, steel, { sides: 4 }); });
    };
    basket(0, -d / 2 + t / 2, w, t, h);
    const step = (w - t) / s.bays;
    for (let i = 0; i <= s.bays; i++) basket(-w / 2 + t / 2 + i * step, t / 2, t, d - t, h);
    for (let i = 0; i < s.bays; i++) { const x = -w / 2 + t / 2 + (i + 0.5) * step; const full = h * (i ? 0.45 : 0.76); heap(k, x, [step - t, d - t], full, i ? "#a08a74" : "#ffffff"); scraps(k, [x, 0.1], [step * 0.4, d * 0.4], full * 0.98, 8); for (let j = 0; j < (i ? 2 : 4); j++) k.box([x, 0.01 + j * 0.15, d / 2 - 0.05], [step - t, 0.13, 0.03], paint.wood("#a98256")); }
  }),

  /** Sheet steel: a corrugated ring or a box. */
  "steel-bin": define({ form: "ring" as "ring" | "box", rust: false as boolean, lid: false as boolean }, (k, { w, d, h }, s) => {
    const sheet = s.rust ? paint.rustedSteel() : paint.corrugated("#b7bdc0");
    const edge = s.rust ? paint.rustedSteel("#8f5230") : paint.galvanised();
    if (s.form === "ring") {
      const r = w / 2 - 0.012;
      const stretch: [number, number] = [1, d / w];
      const top = s.lid ? h - 0.14 : h - 0.012;
      k.lathe([0, 0, 0], [[r - 0.008, 0], [r - 0.008, top], [r - 0.016, top], [r - 0.016, 0.1]], sheet, { sides: 28, stretch });
      for (const y of [0.012, top * 0.5, top]) k.tube(ringAt(r - 0.002, y, 28, stretch), 0.012, edge, { sides: 5, closed: true });
      for (const y of [0.16, 0.34, 0.68, 0.84]) k.around(9, r - 0.004, ([x, , z], turn) => k.box([x, y * top, z * stretch[1]], [0.07, 0.022, 0.014], paint.rubber(), { turn: [0, turn, 0] }), (y * 7) % 1);
      if (s.lid) { k.lathe([0, top, 0], [[r, 0], [r, 0.02], [r * 0.2, 0.095], [0, 0.1]], edge, { sides: 24, stretch }); grip(k, [0, top + 0.09, 0], 0.17, 0.05, edge); }
      else { mound(k, r - 0.02, top * 0.8, top * 0.12, "#ffffff", [0, 0], stretch); scraps(k, [0, 0], [r, r * stretch[1]], top * 0.9, 14); }
      return;
    }
    const [x, z] = [w / 2 - 0.02, d / 2 - 0.02];
    const plate = (a: Spot, b: Spot, y0: number, y1: number) => { const flat = a[1] === b[1]; const long = Math.hypot(b[0] - a[0], b[1] - a[1]); k.box([(a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2], flat ? [long, y1 - y0, 0.008] : [0.008, y1 - y0, long], sheet); for (const y of [y0, y1 - 0.03]) k.box([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], flat ? [long, 0.03, 0.03] : [0.03, 0.03, long], edge); const n = Math.round(long / 0.2); for (let i = 0; i < n; i++) for (const t of [0.3, 0.55, 0.8]) { const q = (i + 0.5) / n; k.box([a[0] + (b[0] - a[0]) * q, y0 + (y1 - y0) * t, a[1] + (b[1] - a[1]) * q], flat ? [0.1, 0.014, 0.014] : [0.014, 0.014, 0.1], paint.rubber()); } };
    plate([-x, -z], [x, -z], 0, h);
    for (const px of [-x, x]) { plate([px, -z], [px, z], 0, h); for (const pz of [-z, z]) k.box([px, 0, pz], [0.04, h, 0.04], edge); }
    plate([-x, z], [x, z], 0, h * 0.74);
    heap(k, 0, [2 * x - 0.02, 2 * z - 0.02], h * 0.8);
    scraps(k, [0, 0], [x, d * 0.5], h * 0.784);
  }),

  /** A barrel that tips over its middle, end over end, in a wooden or a steel frame. */
  "tipping-barrel": define({ timber: true as boolean, barrel: "#3f6b8a", frame: "#b07c49", tilt: 0.35 }, (k, { w, d, h }, s) => {
    const body = paint.plastic(s.barrel);
    const frame = s.timber ? paint.wood(s.frame) : paint.metal(s.frame);
    const x = w / 2 - 0.05;
    const r = Math.min(x - 0.09, d * 0.36);
    const half = Math.min(h * 0.36, r * 1.5);
    const c = Math.cos(s.tilt);
    const y = h - (half * c + r * 0.86 * Math.sin(s.tilt)) - 0.02;
    k.within([0, y, 0], [s.tilt, 0, 0], () => {
      k.lathe([0, 0, 0], [[r * 0.82, -half], [r * 0.9, -half + 0.03], [r * 0.99, -half * 0.45], [r, -half * 0.36], [r * 0.97, -half * 0.33], [r, 0], [r * 0.97, half * 0.33], [r, half * 0.36], [r * 0.99, half * 0.45], [r * 0.9, half - 0.03], [r * 0.86, half]], body, { sides: 20 });
      k.lathe([0, -half - 0.001, 0], [[0, 0], [r * 0.82, 0.001]], body, { sides: 20 });
      k.disc([0, half - 0.012, 0], r * 0.9, 0.035, paint.plastic("#2f3336"), { sides: 20 });
      k.tube(ringAt(r * 0.91, half - 0.014, 20), 0.014, paint.galvanised(), { sides: 5, closed: true });
      for (const e of [-1, 1]) k.around(5, r * 0.55, ([px, , pz]) => k.pole([px, e * half + (e > 0 ? 0.012 : 0.004), pz], [px, e * (half + 0.012) + (e > 0 ? 0.014 : 0), pz], 0.018, paint.rubber(), { sides: 7 }));
    });
    k.pole([-w / 2, y, 0], [w / 2, y, 0], 0.017, paint.galvanised(), { sides: 8 });
    for (const e of [-1, 1]) {
      const foot = d / 2 - 0.04;
      for (const f of [-1, 1]) if (s.timber) k.beam([e * x - f * e * 0.012, 0, f * foot], [e * x - f * e * 0.012, y + 0.09, -f * 0.05], [0.045, 0.07], frame); else k.pole([e * x, 0.018, f * foot], [e * x, y, 0], 0.018, frame, { sides: 7 });
      if (s.timber) k.box([e * (x - 0.04), y * 0.3, 0], [0.03, 0.08, foot * 1.45], frame); else k.pole([e * x, 0.018, -foot - 0.038], [e * x, 0.018, foot + 0.038], 0.018, frame, { sides: 7 });
    }
    if (s.timber) k.box([0, y * 0.12, -d / 2 + 0.09], [2 * x, 0.08, 0.035], frame); else for (const f of [-1, 1]) k.pole([-x, 0.018, f * (d / 2 - 0.05)], [x, 0.018, f * (d / 2 - 0.05)], 0.016, frame, { sides: 6 });
  }),

  /** A ball that rolls on a low stand. */
  "rolling-ball": define({ body: "#3b4245", stand: "#6d9a3c" }, (k, { w, d, h }, s) => {
    const [body, stand] = [paint.plastic(s.body), paint.plastic(s.stand)];
    const base = 0.16;
    const r = Math.min(w / 2 - 0.005, (h - base * 0.55) / 2);
    const y = h - r - 0.012;
    const flat = 12;
    k.within([0, y, 0], [0.5, 0, 0], () => {
      k.lathe([0, 0, 0], Array.from({ length: 11 }, (_, i): [number, number] => { const a = (i / 10 - 0.5) * Math.PI; return [Math.cos(a) * r * (i % 2 ? 1 : 0.985), Math.sin(a) * r]; }), body, { sides: flat, facets: true });
      k.around(flat, 1, ([x, , z]) => k.tube(Array.from({ length: 7 }, (_, i): At => { const a = (i / 6 - 0.5) * 2.2; return [x * Math.cos(a) * (r - 0.003), Math.sin(a) * r, z * Math.cos(a) * (r - 0.003)]; }), 0.014, body, { sides: 4 }));
      k.lathe([0, r * 0.86, 0], [[r * 0.52, -0.02], [r * 0.52, 0.03], [r * 0.4, r * 0.1], [0, r * 0.12]], stand, { sides: 14 });
      k.around(8, r * 0.86, ([x, , z], turn) => k.box([x, r * 0.42, z], [0.06, 0.02, 0.05], paint.rubber(), { turn: [0, turn, 0] }));
    });
    const q = Math.min(w, d) / 2 - 0.01;
    k.lathe([0, 0, 0], [[q * 0.94, 0], [q * 0.98, base * 0.3], [q * 0.86, base], [q * 0.74, base], [q * 0.7, base * 0.3]], stand, { sides: 18, stretch: [w / 2 / q, d / 2 / q] });
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.wheel([e * q * 0.55, base * 0.9, f * q * 0.55], 0.05, 0.04, paint.rubber(), stand);
  }),

  /** Bales of straw around a hot heap. */
  bales: define({ rows: 2, straw: "#e0c078" }, (k, { w, d, h }, s) => {
    const straw = paint.thatch(s.straw);
    const t = Math.min(0.4, w * 0.24);
    const lift = h / s.rows;
    const bale = (x: number, y: number, z: number, long: number, along: "x" | "z") => k.within([x, y, z], (along === "x" ? 0 : Math.PI / 2) + k.random(-0.02, 0.02), () => {
      const n = 4;
      for (let i = 0; i < n; i++) k.box([((i + 0.5) / n - 0.5) * long, 0.0, k.random(-0.008, 0.008)], [long / n - 0.004, lift - k.random(0.004, 0.02), t - k.random(0.01, 0.03)], straw, { grain: "y" });
      for (const e of [-0.22, 0.22]) k.box([e * long, 0.002, 0], [0.012, lift - 0.004, t - 0.004], paint.ropes("#c4643a"));
    });
    for (let r = 0; r < s.rows; r++) {
      const y = r * lift;
      const o = r % 2 ? 0 : t;
      const back = w - 2 * (r % 2 ? t : 0);
      for (const e of [-1, 1]) bale((e * back) / 4, y, -d / 2 + t / 2, back / 2 - 0.01, "x");
      const deep = d - (r % 2 ? 0 : t);
      for (const e of [-1, 1]) bale(e * (w / 2 - t / 2), y, o / 2, deep - 0.01, "z");
      if (!r) bale(0, 0, d / 2 - t / 2 - 0.02, w - 2 * t - 0.02, "x");
    }
    heap(k, 0, [w - 2 * t + 0.02, d - t], h * 0.84); scraps(k, [0, 0], [w * 0.3, d * 0.3], h * 0.82, 18);
  }),

  /** A sack of tough cloth. */
  sack: define({ square: false as boolean, cloth: "#5f7a55", band: "#33413a", leaves: true as boolean }, (k, { w, d, h }, s) => {
    const [cloth, band] = [paint.fabric(s.cloth), paint.fabric(s.band)];
    const n = s.square ? 4 : 2;
    const top = h - 0.02;
    const outline = (a: number, v: number): Spot => { const bulge = 0.93 + 0.055 * Math.sin(v * Math.PI) + 0.012 * Math.sin(a * 9 + v * 7); const [sx, cz] = [Math.sin(a), Math.cos(a)]; const e = 2 / n; return [Math.sign(sx) * Math.abs(sx) ** e * (w / 2 - 0.01) * bulge, Math.sign(cz) * Math.abs(cz) ** e * (d / 2 - 0.01) * bulge]; };
    k.sheet((u, v) => { const [x, z] = outline(u * Math.PI * 2, v); return [x, v * top, z]; }, cloth, { parts: [32, 6] });
    for (const v of [0.985, 0.5]) k.tube(Array.from({ length: 32 }, (_, i): At => { const [x, z] = outline((i / 32) * Math.PI * 2, v); return [x, v * top + 0.004, z]; }), 0.014, band, { sides: 5, closed: true });
    const loops = s.square ? [0.785, 2.356, 3.927, 5.498] : [Math.PI / 2, (3 * Math.PI) / 2];
    for (const a of loops) {
      const pts = [-0.16, -0.1, 0, 0.1, 0.16].map((t, i): At => { const [x, z] = outline(a + t, 0.95); const up = [top * 0.72, top * 0.96, h - 0.012, top * 0.96, top * 0.72][i]!; const q = s.square ? 1.01 : 1.02; return [x * q, up, z * q]; });
      k.tube(pts, 0.015, band, { sides: 5, curve: 2 });
    }
    const y = top * 0.86;
    k.sheet((u, v) => { const [x, z] = outline(u * Math.PI * 2, 0.86); return [x * (1 - v), y + 0.1 * top * Math.sin((v * Math.PI) / 2) + 0.02 * Math.sin(u * 25) * Math.sin(v * 3), z * (1 - v)]; }, paint.compost(s.leaves ? "#ffd394" : "#c9b8a4"), { parts: [20, 4] });
    scraps(k, [0, 0], [w * 0.4, d * 0.4], y + 0.09 * top, 14);
  }),

  /** A raised bed with a basket for scraps in its middle and a notch to reach it. */
  keyhole: define({ wall: "stone" as "stone" | "wood", plants: 5 }, (k, { w, d, h }, s) => {
    const r = w / 2 - 0.02;
    const ratio = d / w;
    const bed = h * 0.6;
    const gap = 0.36;
    const turn = Math.PI * 2;
    const [thick, inner] = [0.17, 0.22];
    const wall = s.wall === "stone" ? paint.stone("#aaa294") : paint.roughWood("#a17c55");
    if (s.wall === "stone") {
      const rows = Math.max(2, Math.round(bed / 0.13));
      for (let row = 0; row < rows; row++) { const n = Math.round(r * 5.5 / 0.28); for (let i = 0; i < n; i++) { const a = gap + ((i + (row % 2 ? 0.1 : 0.5)) / n) * (turn - 2 * gap); k.box([Math.sin(a) * (r - thick / 2), (row * bed) / rows, Math.cos(a) * (r - thick / 2) * ratio], [0.26 * k.random(0.9, 1), (bed / rows) * k.random(0.92, 0.99), thick * k.random(0.85, 0.98)], wall, { turn: [0, a, 0] }); } }
    } else { const n = Math.round((r * 5.6) / 0.115); for (let i = 0; i < n; i++) { const a = gap + ((i + 0.5) / n) * (turn - 2 * gap); k.pole([Math.sin(a) * (r - 0.045), 0, Math.cos(a) * (r - 0.045) * ratio], [Math.sin(a) * (r - 0.045), bed * k.random(0.94, 1.03), Math.cos(a) * (r - 0.045) * ratio], 0.054, wall, { sides: 7, ends: paint.logEnd() }); } }
    for (const e of [-1, 1]) { const n = 3; for (let i = 0; i < n; i++) { const q = inner + 0.06 + ((r - inner - 0.12) * (i + 0.5)) / n; k.box([e * Math.sin(gap) * q, 0, Math.cos(gap) * q * ratio], [thick * 0.7, bed * 0.97, (r - inner) / n], wall, { turn: [0, e * gap, 0] }); } }
    k.box([0, 0, r * ratio - 0.17], [0.4, 0.045, 0.34], wall);
    k.sheet((u, v) => { const a = gap + u * (turn - 2 * gap); const q = inner + (r - 0.1 - inner) * v; return [Math.sin(a) * q, bed * 0.88 + (1 - v) * h * 0.1, Math.cos(a) * q * ratio]; }, paint.soil("#7d5c41"), { parts: [20, 2] });
    for (const [px, , pz] of ringAt(inner, 0, 10)) k.pole([px, 0, pz], [px, h - 0.02, pz], 0.013, paint.roughWood("#8a6a48"), { sides: 5 });
    for (const y of [bed * 0.35, bed * 1.2, h - 0.05]) k.tube(ringAt(inner + 0.012, y, 14), 0.013, paint.roughWood("#8a6a48"), { sides: 4, closed: true });
    mound(k, inner * 0.95, h * 0.8, h * 0.06);
    for (let i = 0; i < s.plants; i++) { const a = gap + 0.35 + (i / Math.max(1, s.plants - 1)) * (turn - 2 * gap - 0.7); const q = (inner + r) / 2 + 0.02; const kind = (["herbs", "hosta", "daisies"] as const)[i % 3]!; k.plant([Math.sin(a) * q, bed * 0.9, Math.cos(a) * q * ratio], kind, { spread: Math.min(0.45, (r - inner) * 0.95), height: h * 0.32 }); }
  }),

  /** Rings of concrete, as for a well. */
  "concrete-rings": define({ rings: 2 }, (k, { w, d, h }, s) => {
    const grey = paint.concrete();
    const r = w / 2 - 0.004;
    const stretch: [number, number] = [1, d / w];
    const each = (h - 0.05) / s.rings;
    for (let i = 0; i < s.rings; i++) {
      k.lathe([0, i * each, 0], [[r * 0.98, 0], [r, 0.02], [r, each - 0.02], [r * 0.98, each - 0.006], [r - 0.08, each - 0.006], [r - 0.08, 0]], grey, { sides: 24, stretch });
      k.around(8, r, ([x, , z], turn) => k.within([x, (i + 0.5) * each, z * stretch[1]], turn, () => k.pole([0, 0, -0.03], [0, 0, 0.002], 0.028, paint.rubber(), { sides: 8 })), i * 0.39 + 0.39);
    }
    k.lathe([0, 0, 0], [[r * 0.8, h * 0.7], [r * 0.4, h * 0.78], [0, h * 0.8]], paint.compost(), { sides: 14, stretch });
    const wood = paint.roughWood("#a98256");
    const top = h - 0.056;
    for (let i = 0; i < 4; i++) { const x = -r * 0.8 + i * 0.145; const half = Math.sqrt(Math.max(0.05, r * r * 0.96 - x * x)) * stretch[1]; k.box([x, top, 0], [0.135, 0.03, 2 * half], wood); }
    k.box([-r * 0.8 + 0.22, top + 0.03, 0], [0.5, 0.026, 0.08], wood);
    scraps(k, [r * 0.4, 0], [r * 0.5, r], h * 0.76, 8);
    k.box([0, 0.02, r * stretch[1] - 0.015], [0.3, 0.26, 0.04], wood); k.box([0, 0.2, r * stretch[1] + 0.008], [0.1, 0.025, 0.012], paint.rubber());
  }),

  /** A screen of boards with a planted trough as its lid. */
  "planted-lid": define({ wood: "#8f6a48", trim: "#5d4a3a", bays: 2 }, (k, { w, d, h }, s) => {
    const [wood, trim] = [paint.wood(s.wood), paint.wood(s.trim)];
    const top = h * 0.68;
    const [x, z] = [w / 2 - 0.04, d / 2 - 0.05];
    for (const px of [-x, 0, x]) for (const pz of [-z, z]) k.box([px, 0, pz], [0.07, top, 0.07], trim);
    const rows = Math.round(top / 0.1);
    for (let i = 0; i < rows; i++) { const y = 0.03 + (i * (top - 0.04)) / rows; k.box([0, y, -z], [2 * x, 0.08, 0.02], wood); for (const e of [-1, 1]) k.box([e * x, y, 0], [0.02, 0.08, 2 * z], wood); }
    for (const e of [-1, 1]) { k.wall([(e * x) / 2 - x / 2 + 0.05, 0.03, z + 0.012], [(e * x) / 2 + x / 2 - 0.05, 0.03, z + 0.012], top - 0.06, { board: 0.09, gap: 0.008, thick: 0.02 }, wood); for (const y of [0.12, top - 0.2]) k.box([(e * x) / 2, y, z + 0.03], [x - 0.12, 0.07, 0.016], trim); k.box([e * 0.1, top * 0.5, z + 0.042], [0.025, 0.13, 0.02], paint.metal()); }
    k.box([0, 0.01, 0], [2 * x - 0.04, top * 0.6, 2 * z - 0.06], paint.compost());
    const trough = 0.17;
    k.box([0, top, 0], [w - 0.02, 0.03, d - 0.02], trim);
    for (const e of [-1, 1]) { k.box([0, top, e * (d / 2 - 0.013)], [w, trough, 0.025], wood); k.box([e * (w / 2 - 0.013), top, 0], [0.025, trough, d - 0.05], wood); }
    k.box([0, top + 0.03, 0], [w - 0.05, trough - 0.06, d - 0.05], paint.soil());
    const n = Math.max(3, Math.min(6, Math.round(w / 0.32)));
    for (let i = 0; i < n; i++) k.plant([((i + 0.5) / n - 0.5) * (w - 0.1), top + trough - 0.04, i % 2 ? -d * 0.12 : d * 0.1], (["lavender", "daisies", "grass"] as const)[i % 3]!, { spread: Math.min(0.36, d * 0.5), height: h - top - trough + 0.02 });
  }),

  /** An oil drum on a stand, turned with a crank. */
  "steel-drum": define({ drum: "#4f7466", frame: "#a47a4e" }, (k, { w, d, h }, s) => {
    const [drum, frame] = [paint.metal(s.drum), paint.wood(s.frame)];
    const r = Math.min(h * 0.32, d * 0.42);
    const y = h - r - 0.045;
    const long = w - 0.42;
    const cx = -0.05;
    k.within([cx, y, 0], [0, 0, Math.PI / 2], () => {
      const l = long / 2;
      k.lathe([0, 0, 0], [[0, -l + 0.015], [r * 0.93, -l + 0.015], [r * 0.95, -l], [r, -l + 0.004], [r * 0.985, -l + 0.03], [r * 0.985, -l * 0.36], [r * 1.02, -l * 0.33], [r * 0.985, -l * 0.3], [r * 0.985, l * 0.3], [r * 1.02, l * 0.33], [r * 0.985, l * 0.36], [r * 0.985, l - 0.03], [r, l - 0.004], [r * 0.95, l], [r * 0.93, l - 0.015], [0, l - 0.015]], drum, { sides: 22 });
      for (const q of [-0.68, 0, 0.68]) k.around(8, r * 0.985, ([x, , z]) => k.pole([x * 0.98, q * l, z * 0.98], [x * 1.004, q * l, z * 1.004], 0.015, paint.rubber(), { sides: 6 }), 0.2);
    });
    k.within([cx, y, 0], [-0.75, 0, 0], () => { k.sheet((u, v) => { const a = (v - 0.5) * 0.95; return [(u - 0.5) * long * 0.52, -Math.sin(-a) * r * 1.03, Math.cos(a) * r * 1.03]; }, drum, { parts: [1, 5], thickness: 0.01 }); for (const e of [-1, 1]) k.box([e * long * 0.17, r * 0.4, r * 0.93], [0.05, 0.1, 0.03], paint.galvanised()); k.box([0, -r * 0.4, r * 0.97], [0.1, 0.03, 0.05], paint.galvanised()); });
    k.pole([-w / 2 + 0.02, y, 0], [w / 2 - 0.06, y, 0], 0.018, paint.galvanised(), { sides: 8 });
    k.beam([w / 2 - 0.06, y, 0], [w / 2 - 0.06, y - 0.2, 0.06], [0.03, 0.012], paint.galvanised()); k.pole([w / 2 - 0.1, y - 0.2, 0.06], [w / 2, y - 0.2, 0.06], 0.02, frame, { sides: 7 });
    for (const px of [cx - long / 2 - 0.09, cx + long / 2 + 0.09]) { for (const f of [-1, 1]) k.beam([px + f * 0.02, 0, f * (d / 2 - 0.04)], [px + f * 0.02, y + 0.12, -f * 0.07], [0.04, 0.08], frame); k.box([px, y * 0.28, 0], [0.09, 0.07, d * 0.66], frame); }
    k.box([cx, y * 0.28 + 0.07, 0], [long + 0.2, 0.035, 0.1], frame);
  }),

  /** Two bays under a small roof that keeps the rain off. */
  "roofed-bays": define({ bays: 2, wood: "#a9794a", posts: "#7d5836" }, (k, { w, d, h }, s) => {
    const [wood, post] = [paint.wood(s.wood), paint.wood(s.posts)];
    const [x, z] = [w / 2 - 0.14, d / 2 - 0.16];
    const [front, back] = [h - 0.03, h * 0.83];
    const at = (pz: number) => back + ((front - back) * (pz + d / 2)) / d;
    k.slab([[-w / 2, front, d / 2], [w / 2, front, d / 2], [w / 2, back, -d / 2], [-w / 2, back, -d / 2]], 0.025, paint.corrugated("#8d9699"));
    k.beam([-w / 2, front + 0.012, d / 2 - 0.015], [w / 2, front + 0.012, d / 2 - 0.015], [0.03, 0.036], paint.galvanised());
    const step = (2 * x) / s.bays;
    const wall = h * 0.5;
    const rows = Math.max(4, Math.round(wall / 0.13));
    const y = (i: number) => 0.05 + (i * (wall - 0.05)) / rows;
    for (let b = 0; b <= s.bays; b++) {
      const px = -x + b * step;
      for (const pz of [-z, z]) k.box([px, 0, pz], [0.08, at(pz) - 0.1, 0.08], post);
      k.beam([px, at(-d / 2 + 0.03) - 0.065, -d / 2 + 0.03], [px, at(d / 2 - 0.03) - 0.065, d / 2 - 0.03], [0.06, 0.08], post);
      for (let i = 0; i < rows; i++) k.box([px, y(i), 0], [0.022, 0.1, 2 * z - 0.08], wood);
    }
    for (const pz of [-z, z]) k.box([0, at(pz) - 0.19, pz], [2 * x + 0.16, 0.09, 0.05], post);
    for (const e of [-1, 1]) k.beam([e * x, at(z) - 0.5, z], [e * (x - 0.3), at(z) - 0.15, z], [0.05, 0.06], post);
    for (let i = 0; i < rows; i++) k.box([0, y(i), -z - 0.05], [2 * x + 0.08, 0.1, 0.022], wood);
    for (let b = 0; b < s.bays; b++) {
      const c = -x + (b + 0.5) * step;
      const boards = Math.max(2, Math.round(rows * (b % 2 ? 0.5 : 0.85)));
      for (let i = 0; i < boards; i++) k.box([c, y(i), z], [step - 0.09, 0.1, 0.024], wood);
      const full = wall * (b % 2 ? 0.52 : 0.92);
      heap(k, c, [step - 0.03, 2 * z - 0.03], full, b % 2 ? "#a08a74" : "#ffffff");
      scraps(k, [c, 0], [step * 0.5, d * 0.4], full * 0.98, b % 2 ? 4 : 12);
    }
    const fork = paint.metal("#4a5054");
    const fx = x - step * 0.3;
    k.pole([fx, wall * 0.42, z * 0.35], [fx, h * 0.76, -z * 0.35], 0.015, post, { sides: 7 });
    k.box([fx, h * 0.76 - 0.01, -z * 0.36], [0.12, 0.028, 0.028], fork);
  }),
};
