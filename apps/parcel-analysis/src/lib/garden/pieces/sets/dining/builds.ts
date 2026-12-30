import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const SEAT = 0.45;
const TURN = Math.PI * 2;

/** From its back to its front edge. Every chair here is drawn around 0, looks to +z and is this deep. */
const CHAIR = 0.56;
const BACK = -CHAIR / 2;

/** The line of a seat and a leaning back, from the front edge of the seat up to the top: height and depth. */
const line = (v: number, seat: number, high: number): [number, number] => {
  const p = [[seat - 0.03, 0.25], [seat, 0.2], [seat - 0.02, 0], [seat - 0.005, -0.12], [seat + 0.08, -0.18], [high, BACK]] as const;
  const t = v * (p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(t));
  return [p[i]![0] + (p[i + 1]![0] - p[i]![0]) * (t - i), p[i]![1] + (p[i + 1]![1] - p[i]![1]) * (t - i)];
};

function foldingChair(k: Kit, wood: Paint, metal = false) {
  const [x, t] = [0.21, metal ? 0.012 : 0.026];
  const size: [number, number] = metal ? [0.014, 0.024] : [0.024, 0.04];
  for (const e of [-1, 1]) {
    k.beam([e * x, 0, 0.27], [e * x, 0.88, BACK + 0.014], size, wood);
    k.beam([e * (x - 0.03), 0, BACK + 0.03], [e * (x - 0.03), SEAT - 0.02, 0.17], size, wood);
  }
  k.beam([-x, 0.12, 0.2], [x, 0.12, 0.2], size, wood);
  k.beam([-x + 0.03, 0.12, -0.14], [x - 0.03, 0.12, -0.14], size, wood);
  for (let i = 0; i < 5; i++) k.box([0, SEAT - 0.012, 0.2 - i * 0.082], [x * 2 - 0.035, t, 0.066], wood);
  for (let i = 0; i < 3; i++) { const y = 0.62 + i * 0.093; k.box([0, y, 0.27 - ((y + 0.03) / 0.88) * 0.536 + 0.02], [x * 2 + 0.01, 0.07, t * 0.8], wood, { turn: [-0.5, 0, 0] }); }
}

function armchair(k: Kit, wood: Paint, soft?: Paint) {
  const x = 0.265;
  for (const e of [-1, 1]) {
    k.box([e * x, 0, 0.225], [0.045, 0.65, 0.045], wood);
    k.beam([e * x, 0, -0.17], [e * x, 0.52, -0.17], [0.045, 0.045], wood);
    k.beam([e * x, 0.5, -0.17], [e * x, 0.93, BACK + 0.022], [0.045, 0.042], wood);
    k.box([e * x, 0.65, 0.022], [0.06, 0.022, 0.5], wood);
    k.beam([e * x, SEAT - 0.05, -0.17], [e * x, SEAT - 0.05, 0.22], [0.022, 0.055], wood);
  }
  k.deck([0, SEAT - 0.02, 0.035], [2 * x - 0.047, 0.42], { board: 0.075, gap: 0.01, thick: 0.02 }, wood);
  k.box([0, SEAT - 0.075, 0.225], [2 * x - 0.047, 0.055, 0.022], wood);
  const at = (y: number) => -0.17 - ((y - 0.5) / 0.43) * 0.088;
  for (const y of [0.52, 0.86]) k.box([0, y, at(y)], [2 * x - 0.047, 0.055, 0.026], wood);
  for (let i = 0; i < 5; i++) k.beam([(i - 2) * 0.09, 0.56, at(0.56)], [(i - 2) * 0.09, 0.87, at(0.87)], [0.045, 0.014], wood);
  if (soft) k.cushion([0, SEAT, 0.03], [2 * x - 0.06, 0.05, 0.42], soft, { puff: 0.1 });
}

function farmChair(k: Kit, wood: Paint) {
  k.box([0, SEAT - 0.035, 0.02], [0.44, 0.035, 0.42], wood, { grain: "x" });
  for (const e of [-1, 1]) {
    k.pole([e * 0.22, 0, 0.27], [e * 0.16, SEAT - 0.03, 0.17], [0.016, 0.021], wood, { sides: 5 });
    k.pole([e * 0.22, 0, -0.22], [e * 0.16, SEAT - 0.03, -0.14], [0.016, 0.021], wood, { sides: 5 });
    k.pole([e * 0.2, 0.16, 0.24], [e * 0.2, 0.16, -0.19], 0.01, wood, { sides: 4, open: true });
  }
  k.pole([-0.2, 0.16, 0.02], [0.2, 0.16, 0.02], 0.01, wood, { sides: 4, open: true });
  for (let i = 0; i < 5; i++) k.pole([(i - 2) * 0.09, SEAT - 0.01, -0.165], [(i - 2) * 0.1, 0.82, BACK + 0.03], 0.0095, wood, { sides: 4, open: true });
  k.slab([[-0.24, 0.81, BACK + 0.022], [0.24, 0.81, BACK + 0.022], [0.25, 0.87, BACK + 0.014], [0.12, 0.905, BACK + 0.014], [-0.12, 0.905, BACK + 0.014], [-0.25, 0.87, BACK + 0.014]], 0.024, wood, { grain: [1, 0, 0] });
}

function rattanChair(k: Kit, weave: Paint, soft: Paint, round = false) {
  const wide = 0.6;
  if (round) {
    const r = CHAIR / 2;
    const rim = (a: number) => 0.6 + 0.26 * Math.max(0, Math.cos(a)) ** 1.2;
    k.sheet((u, v) => { const a = (u - 0.5) * 4.3; const q = r - 0.045 * (1 - v); return [Math.sin(a) * q * 1.07, 0.3 + (rim(a) - 0.3) * v, -Math.cos(a) * q]; }, weave, { parts: [10, 2] });
    k.tube(Array.from({ length: 11 }, (_, i): At => { const a = (i / 10 - 0.5) * 4.3; return [Math.sin(a) * (r - 0.018) * 1.07, rim(a), -Math.cos(a) * (r - 0.018)]; }), 0.018, weave, { sides: 5 });
    k.lathe([0, 0.3, 0.02], [[0.21, 0], [0.24, 0.09], [0, 0.09]], weave, { sides: 10 });
    for (const e of [-1, 1]) for (const z of [-1, 1]) k.pole([e * 0.2, 0, z * 0.19 + 0.01], [e * 0.17, 0.32, z * 0.16 + 0.01], 0.014, weave, { sides: 5, open: true });
  } else {
    const arm = 0.62;
    k.box([0, 0.24, 0.02], [wide - 0.02, SEAT - 0.27, CHAIR - 0.06], weave);
    for (const e of [-1, 1]) {
      k.box([e * (wide / 2 - 0.03), 0.24, 0.005], [0.06, arm - 0.24, CHAIR - 0.02], weave);
      for (const z of [-1, 1]) k.box([e * (wide / 2 - 0.035), 0, z * (CHAIR / 2 - 0.045)], [0.04, 0.26, 0.04], weave);
    }
    k.beam([0, 0.3, -0.19], [0, 0.9, BACK + 0.026], [wide - 0.004, 0.05], weave);
  }
  const wideSeat = round ? 0.38 : 0.44;
  k.cushion([0, SEAT - 0.06, 0.03], [wideSeat, 0.07, wideSeat], soft, { puff: 0.08 });
}

/** Bent pipe and cloth stretched between its sides. */
function slingChair(k: Kit, pipe: Paint, cloth: Paint, high = 0.92) {
  const x = 0.27;
  for (const e of [-1, 1]) {
    k.tube([[e * x, 0, 0.26], [e * x, 0.58, 0.23], [e * x, 0.655, 0.16], [e * x, 0.65, -0.21]], 0.012, pipe, { sides: 5 });
    k.tube([[e * x, 0, -0.25], [e * x, SEAT - 0.02, 0.1]], 0.012, pipe, { sides: 5 });
    k.tube([0, 0.2, 0.6, 0.8, 1].map((v): At => { const [y, z] = line(v, SEAT, high - 0.012); return [e * (x - 0.03), y, z + (v === 1 ? 0.012 : 0)]; }), 0.012, pipe, { sides: 5 });
    k.box([e * x, 0.655, 0], [0.045, 0.016, 0.34], pipe);
  }
  k.sheet((u, v) => { const [y, z] = line(v * 0.985, SEAT, high); return [(u - 0.5) * (2 * x - 0.06), y - 0.02 * Math.sin(u * Math.PI) * (v < 0.6 ? 1 : 0), z + 0.012 - 0.02 * Math.sin(u * Math.PI) * (v > 0.6 ? 1 : 0)]; }, cloth, { parts: [3, 10] });
  k.pole([-x, 0.24, -0.075], [x, 0.24, -0.075], 0.009, pipe, { sides: 4, open: true });
}

/** A moulded shell on thin legs. */
function shellChair(k: Kit, shell: Paint, leg: Paint) {
  k.sheet((u, v) => {
    const [y, z] = line(v, SEAT, 0.84);
    const s = (u - 0.5) * 2;
    const wide = v < 0.55 ? 0.225 + 0.05 * v : 0.255 - 0.1 * Math.max(0, v - 0.75);
    const lift = v < 0.3 ? 0.03 : 0.03 + 0.12 * Math.sin(Math.min(1, (v - 0.3) / 0.45) * Math.PI);
    return [s * wide, y + lift * s * s * (v < 0.72 ? 1 : 0.4), z + 0.012 + 0.09 * s * s * Math.max(0, v - 0.45)];
  }, shell, { parts: [6, 7], thickness: 0.01 });
  for (const e of [-1, 1]) { k.pole([e * 0.23, 0, 0.23], [e * 0.13, SEAT - 0.03, 0.11], [0.011, 0.018], leg, { sides: 5 }); k.pole([e * 0.23, 0, -0.24], [e * 0.13, SEAT - 0.03, -0.09], [0.011, 0.018], leg, { sides: 5 }); }
}

/** A chair of white plastic cast in one piece. */
function plasticChair(k: Kit, p: Paint) {
  k.box([0, SEAT - 0.03, 0.02], [0.44, 0.03, 0.42], p);
  for (const e of [-1, 1]) {
    k.beam([e * 0.27, 0, 0.255], [e * 0.23, SEAT + 0.2, 0.17], [0.03, 0.05], p);
    k.beam([e * 0.27, 0, -0.24], [e * 0.22, SEAT, -0.17], [0.03, 0.05], p);
    k.beam([e * 0.245, SEAT + 0.2, 0.2], [e * 0.245, SEAT + 0.2, -0.2], [0.055, 0.022], p);
    k.beam([e * 0.22, SEAT - 0.02, -0.17], [e * 0.21, 0.82, BACK + 0.024], [0.03, 0.04], p);
  }
  for (let i = 0; i < 5; i++) k.beam([(i - 2) * 0.078, SEAT - 0.02, -0.17], [(i - 2) * 0.078, 0.83, BACK + 0.02], [0.05, 0.016], p);
  k.slab([[-0.225, 0.78, BACK + 0.022], [0.225, 0.78, BACK + 0.022], [0.2, 0.85, BACK + 0.012], [0.1, 0.885, BACK + 0.012], [-0.1, 0.885, BACK + 0.012], [-0.2, 0.85, BACK + 0.012]], 0.022, p);
}

function bistroChair(k: Kit, iron: Paint, seat: Paint, curls = false) {
  k.disc([0, SEAT - 0.02, 0.05], 0.2, 0.02, seat, { sides: 14 });
  k.tube([[-0.19, 0, BACK + 0.01], [-0.17, SEAT - 0.02, -0.12], [-0.17, 0.74, BACK + 0.04], [-0.1, 0.87, BACK + 0.012], [0.1, 0.87, BACK + 0.012], [0.17, 0.74, BACK + 0.04], [0.17, SEAT - 0.02, -0.12], [0.19, 0, BACK + 0.01]], 0.01, iron, { sides: 5 });
  for (const e of [-1, 1]) {
    k.pole([e * 0.17, 0, 0.27], [e * 0.13, SEAT - 0.02, 0.17], 0.01, iron, { sides: 5 });
    if (curls) k.tube(Array.from({ length: 9 }, (_, i): At => { const a = i * 0.7 - 0.6; const r = 0.068 * (1 - i * 0.08); return [e * (0.075 + Math.cos(a) * r), 0.65 + Math.sin(a) * r, BACK + 0.06]; }), 0.007, iron, { sides: 4 });
  }
  if (!curls) for (let i = 0; i < 3; i++) k.box([0, 0.62 + i * 0.075, BACK + 0.075 - i * 0.022], [0.33, 0.045, 0.01], seat, { turn: [-0.25, 0, 0] });
  k.tube(Array.from({ length: 10 }, (_, i): At => { const a = (i / 10) * TURN; return [Math.sin(a) * 0.15, 0.2, 0.05 + Math.cos(a) * 0.15]; }), 0.006, iron, { sides: 4, closed: true });
}

/** Sheet metal with a hole in its narrow back. */
function cafeChair(k: Kit, metal: Paint) {
  k.box([0, SEAT - 0.018, 0.03], [0.37, 0.018, 0.37], metal);
  k.box([0, SEAT - 0.05, 0.03], [0.34, 0.034, 0.34], metal);
  for (const e of [-1, 1]) {
    k.beam([e * 0.215, 0, 0.268], [e * 0.155, SEAT - 0.03, 0.18], [0.05, 0.02], metal);
    k.beam([e * 0.215, 0, -0.24], [e * 0.155, SEAT - 0.03, -0.12], [0.05, 0.02], metal);
  }
  k.tube([[-0.175, SEAT - 0.02, -0.15], [-0.165, 0.76, -0.24], [-0.12, 0.84, BACK + 0.012], [0.12, 0.84, BACK + 0.012], [0.165, 0.76, -0.24], [0.175, SEAT - 0.02, -0.15]], 0.012, metal, { sides: 5 });
  k.beam([0, SEAT, -0.15], [0, 0.835, BACK + 0.014], [0.13, 0.006], metal);
  k.beam([-0.16, 0.2, 0.225], [0.16, 0.2, -0.17], [0.018, 0.012], metal);
  k.beam([0.16, 0.2, 0.225], [-0.16, 0.212, -0.17], [0.018, 0.012], metal);
}

/** A frame of pipe with cords wound around its arms and back. */
function ropeChair(k: Kit, pipe: Paint, cord: Paint, soft: Paint) {
  const r = 0.27;
  const bow = (a: number, y: number): At => [Math.sin(a) * r * 1.04, y, -Math.cos(a) * r];
  const arc = (y: (a: number) => number) => Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - 0.5) * 4; return bow(a, y(a)); });
  const top = (a: number) => 0.68 + 0.13 * Math.max(0, Math.cos(a));
  k.tube(arc(top), 0.012, pipe, { sides: 5 });
  k.tube(arc(() => SEAT - 0.03), 0.01, pipe, { sides: 4 });
  for (let i = 0; i <= 26; i++) { const a = (i / 26 - 0.5) * 3.9; k.pole(bow(a, SEAT - 0.03), bow(a, top(a)), 0.0085, cord, { sides: 3, open: true }); }
  k.box([0, SEAT - 0.045, 0.02], [0.44, 0.02, 0.42], pipe);
  k.cushion([0, SEAT - 0.02, 0.03], [0.45, 0.07, 0.45], soft, { puff: 0.1 });
  for (const e of [-1, 1]) { k.pole([e * 0.22, 0, 0.25], [e * 0.245, 0.66, 0.12], 0.011, pipe, { sides: 5 }); k.pole([e * 0.22, 0, -0.22], [e * 0.17, SEAT - 0.03, -0.17], 0.011, pipe, { sides: 5 }); }
}

function meshChair(k: Kit, metal: Paint) {
  k.sheet((u, v) => { const [y, z] = line(v, SEAT, 0.84); return [(u - 0.5) * 0.44, y, z]; }, paint.wire(metal.colour), { parts: [1, 5], size: [1.1, 2.2] });
  k.tube([[-0.22, SEAT - 0.03, 0.25], [-0.22, SEAT, -0.12], [-0.22, 0.76, BACK + 0.04], [-0.17, 0.84, BACK + 0.012], [0.17, 0.84, BACK + 0.012], [0.22, 0.76, BACK + 0.04], [0.22, SEAT, -0.12], [0.22, SEAT - 0.03, 0.25]], 0.011, metal, { sides: 5, closed: true });
  for (const e of [-1, 1]) k.tube([[e * 0.23, 0, 0.26], [e * 0.24, 0.64, 0.2], [e * 0.24, 0.64, -0.2], [e * 0.23, 0, BACK + 0.012]], 0.011, metal, { sides: 5 });
}

/** A chair of cast aluminium with a pattern of loops. */
function laceChair(k: Kit, metal: Paint) {
  k.disc([0, SEAT - 0.016, 0.02], 0.215, 0.016, metal, { sides: 12 });
  const [cy, r] = [0.68, 0.2];
  const plane = (y: number) => -0.19 - (y - SEAT) * 0.17;
  const loop = (x: number, y: number, a: number, b: number, thick: number, n = 10) => k.tube(Array.from({ length: n }, (_, i): At => { const t = (i / n) * TURN; const py = y + Math.cos(t) * b; return [x + Math.sin(t) * a, py, plane(py)]; }), thick, metal, { sides: 4, closed: true });
  loop(0, cy, 0.22, r, 0.013, 14);
  for (const [x, y] of [[-0.12, 0.05], [0.12, 0.05], [-0.08, -0.1], [0.08, -0.1]] as const) loop(x, cy + y, 0.055, 0.055, 0.007, 5);
  for (const e of [-1, 1]) {
    k.tube([[e * 0.19, 0.69, -0.23], [e * 0.27, 0.66, -0.08], [e * 0.26, 0.64, 0.14], [e * 0.22, SEAT, 0.16], [e * 0.21, 0.2, 0.2], [e * 0.24, 0, 0.27]], 0.011, metal, { sides: 4 });
    k.tube([[e * 0.15, 0.53, -0.2], [e * 0.16, 0.3, -0.16], [e * 0.21, 0, BACK + 0.03]], 0.011, metal, { sides: 4 });
  }
}

function stool(k: Kit, high: number, top: Paint, leg: Paint, r = 0.17, back = false) {
  k.lathe([0, high - 0.035, 0], [[r * 0.92, 0], [r, 0.012], [r, 0.028], [r * 0.93, 0.035], [0, 0.03]], top, { sides: 12 });
  const foot = r * 1.12;
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * foot, 0, z * foot], [x * r * 0.6, high - 0.035, z * r * 0.6], [0.024, 0.024], leg);
  const at = foot + (r * 0.6 - foot) * 0.36;
  for (const e of [-1, 1]) { k.beam([-at, high * 0.36, e * at], [at, high * 0.36, e * at], [0.016, 0.016], leg); k.beam([e * at, high * 0.36, -at], [e * at, high * 0.36, at], [0.016, 0.016], leg); }
  if (back) { k.tube([[-r * 0.8, high - 0.02, -r * 0.5], [-r * 0.85, high + 0.22, -foot + 0.01], [r * 0.85, high + 0.22, -foot + 0.01], [r * 0.8, high - 0.02, -r * 0.5]], 0.011, leg, { sides: 5 }); k.box([0, high + 0.12, -foot + 0.024], [r * 1.7, 0.09, 0.016], top.surface === "metal" ? leg : top); }
}

function stump(k: Kit, r: number, high: number) {
  k.pole([0, 0, 0], [0, high, 0], [r, r * 0.94], paint.bark(), { sides: 11, ends: paint.logEnd() });
}

/** Seats along the sides of a table, all looking to it. `deep` is from the back of a seat to its front. */
function sides(k: Kit, [w, d]: [number, number], { long, ends = 0, only, span = w, deep = CHAIR }: { long: number; ends?: number; only?: "back" | "front"; span?: number; deep?: number }, draw: (i: number) => void) {
  let n = 0;
  for (const e of [1, -1]) if (!only || (only === "front") === e > 0) for (let i = 0; i < long; i++) k.within([((i + 0.5) / long - 0.5) * span, 0, e * (d / 2 - deep / 2)], e > 0 ? Math.PI : 0, () => draw(n++));
  if (ends) for (const e of [1, -1]) k.within([e * (w / 2 - deep / 2), 0, 0], e > 0 ? -Math.PI / 2 : Math.PI / 2, () => draw(n++));
}
/** Seats on a circle that look to its middle. */
const circle = (k: Kit, [w, d]: [number, number], count: number, draw: (i: number) => void, { from = 0, deep = CHAIR }: { from?: number; deep?: number } = {}) =>
  k.around(count, [w / 2 - deep / 2, d / 2 - deep / 2], (at, turn, i) => k.within(at, turn + Math.PI, () => draw(i)), from);

/** Boards that fill an oval or a circle. */
function roundBoards(k: Kit, y: number, [rx, rz]: [number, number], thick: number, wood: Paint, board = 0.09) {
  const n = Math.max(3, Math.round((2 * rz) / board));
  const chord = (z: number) => rx * Math.sqrt(Math.max(0, 1 - (z / rz) ** 2));
  for (let i = 0; i < n; i++) {
    const [a, b] = [-rz + (2 * rz * i) / n + 0.003, -rz + (2 * rz * (i + 1)) / n - 0.003];
    const m = (a + b) / 2;
    k.slab([[-chord(a), y, a], [-chord(m), y, m], [-chord(b), y, b], [chord(b), y, b], [chord(m), y, m], [chord(a), y, a]], thick, wood, { grain: [1, 0, 0] });
  }
}

type Top = "slats" | "planks" | "glass" | "plate";
/** A rectangular table top that ends at the height `high`. */
function top(k: Kit, [w, d]: [number, number], high: number, kind: Top, p: Paint, frame: Paint = p) {
  if (kind === "glass") {
    k.box([0, high - 0.008, 0], [w, 0.008, d], p);
    for (const e of [-1, 1]) { k.box([0, high - 0.045, e * (d / 2 - 0.03)], [w - 0.02, 0.036, 0.04], frame); k.box([e * (w / 2 - 0.03), high - 0.045, 0], [0.04, 0.036, d - 0.1], frame); }
  } else if (kind === "plate") { k.box([0, high - 0.05, 0], [w, 0.05, d], p); k.box([0, high - 0.056, 0], [w - 0.08, 0.02, d - 0.08], p); }
  else if (kind === "planks") {
    k.deck([0, high - 0.042, 0], [w, d], { board: 0.17, gap: 0.006, thick: 0.042 }, p);
    for (const e of [-1, 1]) k.box([e * w * 0.3, high - 0.07, 0], [0.09, 0.03, d - 0.1], p);
  } else {
    const rim = 0.07;
    k.deck([0, high - 0.026, 0], [w - rim * 2 - 0.008, d - rim * 2 - 0.008], { board: 0.075, gap: 0.009, thick: 0.022, along: "x" }, p);
    for (const e of [-1, 1]) { k.box([0, high - 0.028, e * (d / 2 - rim / 2)], [w, 0.028, rim], p); k.box([e * (w / 2 - rim / 2), high - 0.029, 0], [rim, 0.028, d - rim * 2 - 0.004], p); k.box([0, high - 0.095, e * (d / 2 - 0.08)], [w - 0.16, 0.068, 0.024], p); }
  }
}

function parasol(k: Kit, r: number | [number, number], h: number, cloth: string, pole: Paint, { base = true, sides: n = 8 }: { base?: boolean; sides?: number } = {}) {
  const [rx, rz] = typeof r === "number" ? [r, r] : r;
  const square = n === 4;
  const eaves = h - Math.min(0.42, Math.min(rx, rz) * 0.36);
  const grow = 1 / Math.cos(Math.PI / n);
  const stretch: [number, number] = [rx * grow, rz * grow];
  const turn = Math.PI / n;
  const skin = paint.fabric(cloth);
  k.lathe([0, 0, 0], [[1, eaves - 0.09], [1, eaves], [0.55, eaves + (h - eaves) * 0.52], [0.14, h - 0.065]], skin, { sides: n, stretch, turn, facets: true });
  k.lathe([0, 0, 0], [[0.2, h - 0.085], [0.02, h - 0.035]], skin, { sides: n, stretch, turn, facets: true });
  k.lathe([0, h - 0.04, 0], [[0.018, 0], [0.022, 0.015], [0.001, 0.04]], pole, { sides: 6 });
  k.pole([0, 0.04, 0], [0, h - 0.04, 0], 0.021, pole, { sides: 8 });
  for (let i = 0; i < n; i++) { const a = turn + (i / n) * TURN; const [sx, sz] = [Math.sin(a) * stretch[0], Math.cos(a) * stretch[1]]; k.beam([0, h - 0.1, 0], [sx * 0.97, eaves - 0.012, sz * 0.97], [0.014, 0.014], pole); k.beam([0, eaves - 0.2, 0], [sx * 0.5, eaves + (h - eaves) * 0.5, sz * 0.5], [0.012, 0.012], pole); }
  if (base) { k.lathe([0, 0, 0], [[0.24, 0], [0.24, 0.035], [0.2, 0.055], [0.04, 0.06], [0.034, 0.24], [0.02, 0.24]], paint.concrete("#8f8d88"), { sides: square ? 8 : 14 }); }
}

const woodenChair = (k: Kit, kind: "folding" | "arm" | "farm", wood: Paint, soft?: Paint) => () => {
  if (kind === "folding") foldingChair(k, wood);
  else if (kind === "arm") armchair(k, wood, soft);
  else farmChair(k, wood);
};

export const BUILDS = {
  /** A small table for two with light folding or curled chairs. */
  bistro: define({ top: "metal" as "metal" | "slats" | "mosaic", colour: "#5f8a6a", wood: "#b98450" }, (k, { w, d }, s) => {
    const iron = paint.metal(s.colour);
    const high = 0.72;
    const r = Math.min(d / 2, w / 2 - 0.3);
    if (s.top === "slats") {
      const wood = paint.wood(s.wood);
      const [tw, td] = [Math.min(d, w - 0.7), d];
      k.deck([0, high - 0.02, 0], [tw, td], { board: 0.07, gap: 0.01, thick: 0.02 }, wood);
      for (const e of [-1, 1]) {
        k.box([e * tw * 0.34, high - 0.032, 0], [0.02, 0.012, td - 0.04], iron);
        for (const f of [-1, 1]) k.beam([e * tw * 0.4, 0, f * td * 0.42], [e * tw * 0.4, high - 0.03, -f * td * 0.4], [0.02, 0.012], iron);
        k.beam([-tw * 0.4, 0.05, e * td * 0.4], [tw * 0.4, 0.05, e * td * 0.4], [0.012, 0.02], iron);
      }
      for (const e of [-1, 1]) k.within([e * (w / 2 - CHAIR / 2), 0, 0], (-e * Math.PI) / 2, () => { foldingChair(k, wood); });
      return;
    }
    if (s.top === "metal") {
      k.lathe([0, high - 0.03, 0], [[r - 0.012, 0], [r, 0.006], [r, 0.03], [r - 0.014, 0.024], [0, 0.024]], iron, { sides: 24 });
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TURN + 0.5; k.tube([[Math.sin(a) * r * 0.86, 0, Math.cos(a) * r * 0.86], [0.02 * Math.sin(a), high * 0.55, 0.02 * Math.cos(a)], [-Math.sin(a) * r * 0.7, high - 0.03, -Math.cos(a) * r * 0.7]], 0.011, iron, { sides: 6 }); }
      k.pole([0, high * 0.51, 0], [0, high * 0.59, 0], 0.03, iron, { sides: 8 });
    } else {
      const chips = ["#3f7f93", "#d9b45a", "#c8603f", "#e8dfcb", "#5f8f7a"];
      const rows = 4;
      for (let q = 0; q < rows; q++) {
        const [r0, r1] = [(r - 0.02) * (q / rows), (r - 0.02) * ((q + 1) / rows)];
        const n = 6 * (q + 1);
        for (let i = 0; i < n; i++) { const at = (rr: number, j: number): At => [Math.sin((j / n) * TURN) * rr, high, Math.cos((j / n) * TURN) * rr]; const g = q ? 0.06 : 0; k.slab(q ? [at(r0 + 0.004, i + g), at(r1 - 0.003, i + g), at(r1 - 0.003, i + 1 - g), at(r0 + 0.004, i + 1 - g)] : [at(0.001, i), at(r1 - 0.003, i), at(r1 - 0.003, i + 1)], 0, paint.stone(chips[(i + q * 2) % (q === 3 ? 2 : 5)]!)); }
      }
      k.disc([0, high - 0.03, 0], r - 0.006, 0.028, paint.concrete("#d8d2c4"), { sides: 24 });
      k.tube(Array.from({ length: 22 }, (_, i): At => { const a = (i / 22) * TURN; return [Math.sin(a) * (r - 0.012), high - 0.014, Math.cos(a) * (r - 0.012)]; }), 0.013, iron, { sides: 5, closed: true });
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TURN; k.tube(([[0.8, 0], [0.55, 0.12], [0.22, 0.34], [0.3, 0.56], [0.75, 0.69]] as const).map(([q, y]): At => [Math.sin(a) * r * q, y, Math.cos(a) * r * q]), 0.011, iron, { sides: 5, curve: 3 }); }
      k.tube(Array.from({ length: 12 }, (_, i): At => { const a = (i / 12) * TURN; return [Math.sin(a) * r * 0.26, 0.34, Math.cos(a) * r * 0.26]; }), 0.008, iron, { sides: 5, closed: true });
    }
    for (const e of [-1, 1]) k.within([e * (w / 2 - CHAIR / 2), 0, 0], (-e * Math.PI) / 2, () => bistroChair(k, iron, s.top === "metal" ? iron : paint.metal("#4b4f50"), s.top === "mosaic"));
  }),

  /** A slatted wooden table with wooden chairs. */
  timber: define({ form: "long" as "long" | "round" | "oval", chairs: "folding" as "folding" | "arm" | "farm", seats: 6, parasol: false as boolean, wood: "#b07a47", soft: "#d9d2c3" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const high = 0.74;
    const soft = s.parasol ? paint.fabric(s.soft) : undefined;
    const chair = woodenChair(k, s.chairs, wood, soft);
    if (s.form === "round") {
      const r = Math.min(w, d) / 2 - 0.42;
      const [rx, rz] = [w / 2 - 0.42, d / 2 - 0.42];
      roundBoards(k, high, [rx, rz], 0.026, wood, 0.085);
      for (const e of [-1, 1]) k.box([0, high - 0.09, e * r * 0.4], [rx * 1.7, 0.064, 0.03], wood);
      for (let i = 0; i < 4; i++) { const a = (i / 4 + 0.125) * TURN; k.beam([Math.sin(a) * rx * 0.75, 0, Math.cos(a) * rz * 0.75], [Math.sin(a) * rx * 0.6, high - 0.026, Math.cos(a) * rz * 0.6], [0.06, 0.06], wood); }
      for (const e of [-1, 1]) k.beam([-rx * 0.48, 0.14, -e * rz * 0.48], [rx * 0.48, 0.14 + (e > 0 ? 0.001 : 0.041), e * rz * 0.48], [0.05, 0.04], wood);
      circle(k, [w, d], s.seats, chair, { from: s.seats === 6 ? Math.PI / 2 : 0 });
      if (s.parasol) parasol(k, [w / 2, d / 2], h, s.soft, wood);
      return;
    }
    const perSide = s.parasol ? 2 : (s.seats - 2) / 2;
    const ends = s.seats - perSide * 2 > 0 ? 1 : 0;
    const [tw, td] = [w - (ends ? 0.84 : 0), d - 0.84];
    if (s.form === "oval") {
      roundBoards(k, high, [tw / 2, td / 2], 0.028, wood, 0.085);
      for (const e of [-1, 1]) {
        k.box([0, high - 0.095, e * td * 0.3], [tw * 0.74, 0.066, 0.028], wood);
        for (const f of [-1, 1]) k.box([f * tw * 0.33, 0, e * td * 0.27], [0.06, high - 0.03, 0.06], wood);
        k.box([e * tw * 0.33, 0.1, 0], [0.04, 0.05, td * 0.5], wood);
      }
      k.box([0, 0.105, 0], [tw * 0.64, 0.05, 0.05], wood);
      k.box([0, high - 0.004, 0], [0.012, 0.006, td * 0.98], paint.wood("#5c3f28"));
    } else { top(k, [tw, td], high, "slats", wood); k.legs([0, 0, 0], [tw, high - 0.028, td], 0.062, wood, { inset: 0.03 }); }
    sides(k, [w, d], { long: perSide, ends, span: tw * 0.96 }, chair);
    if (s.parasol) parasol(k, [w / 2 * 0.98, d / 2 * 0.98], h, s.soft, wood, { sides: 4 });
  }),

  /** Woven armchairs around a table with a glass top. */
  rattan: define({ form: "long" as "long" | "cube" | "round" | "pair", colour: "#6d5444", soft: "#e4ddce" }, (k, { w, d }, s) => {
    const [weave, soft, glass] = [paint.rattan(s.colour), paint.fabric(s.soft), paint.glass("#b9d3d6")];
    const high = 0.74;
    if (s.form === "cube") {
      const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
      k.box([0, high - 0.012, 0], [w - 0.08, 0.012, d - 0.08], glass);
      for (const e of [-1, 1]) { k.box([0, high - 0.09, e * (z - 0.02)], [w - 0.12, 0.078, 0.05], weave); k.box([e * (x - 0.02), high - 0.09, 0], [0.05, 0.078, d - 0.22], weave); }
      k.box([0, 0, 0], [0.3, high - 0.012, 0.3], weave);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const [cx, cz] = [a * (w / 4 + 0.08), b * (d / 4 + 0.08)];
        const [sx, sz] = [w / 2 - 0.16, d / 2 - 0.16];
        k.box([cx, 0.03, cz], [sx, 0.32, sz], weave);
        k.box([a * (w / 2 - 0.04), 0.03, cz], [0.08, 0.6, sz], weave);
        k.box([cx - a * 0.04, 0.03, b * (d / 2 - 0.04)], [sx - 0.08, 0.6, 0.08], weave);
        k.cushion([cx - a * 0.04, 0.35, cz - b * 0.04], [sx - 0.09, 0.1, sz - 0.09], soft);
      }
      return;
    }
    const chair = (round: boolean) => () => rattanChair(k, weave, soft, round);
    if (s.form === "long") {
      const [tw, td] = [w - 0.84, d - 0.84];
      top(k, [tw, td], high, "glass", glass, weave);
      k.legs([0, 0, 0], [tw, high - 0.04, td], 0.075, weave, { inset: 0.01 });
      for (const e of [-1, 1]) k.box([0, high - 0.12, e * (td / 2 - 0.05)], [tw - 0.1, 0.08, 0.05], weave);
      sides(k, [w, d], { long: 2, ends: 1, span: tw * 0.96 }, chair(false));
      return;
    }
    const pair = s.form === "pair";
    const r = pair ? Math.min(d / 2, w / 2 - 0.46) : Math.min(w, d) / 2 - 0.44;
    k.disc([0, high - 0.008, 0], r, 0.008, glass, { sides: 24 });
    k.tube(Array.from({ length: 20 }, (_, i): At => { const a = (i / 20) * TURN; return [Math.sin(a) * (r - 0.02), high - 0.026, Math.cos(a) * (r - 0.02)]; }), 0.018, weave, { sides: 6, closed: true });
    k.lathe([0, 0, 0], [[r * 0.62, 0], [r * 0.5, 0.12], [r * 0.3, 0.36], [r * 0.5, high - 0.14], [r * 0.8, high - 0.03]], weave, { sides: 16 });
    if (pair) for (const e of [-1, 1]) k.within([e * (w / 2 - CHAIR / 2), 0, 0], (-e * Math.PI) / 2, chair(true)); else circle(k, [w, d], 4, chair(true));
  }),

  /** A table and benches that are one piece of carpentry. */
  picnic: define({ form: "classic" as "classic" | "backs" | "round" | "square" | "roof", wood: "#b98450", top: "#5d6062" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const small = h < 0.66;
    const [high, seat] = small ? [h, h * 0.58] : [0.75, SEAT];
    const thick = small ? 0.028 : 0.04;
    if (s.form === "round") {
      const r = Math.min(w, d) / 2;
      const [sx, sz] = [w / 2 / r, d / 2 / r];
      k.within([0, 0, 0], 0, () => {
        roundBoards(k, high, [r * 0.6, r * 0.6], thick, wood, 0.12);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TURN;
          const at = (q: number, t: number, y: number): At => [Math.sin(t) * q, y, Math.cos(t) * q];
          for (let q = 0; q < 2; q++) for (let j = 0; j < 4; j++) { const [p0, p1] = [r * (0.8 + q * 0.1) + 0.004, r * (0.9 + q * 0.1) - (q ? 0 : 0.004)]; const [t0, t1] = [a - 0.62 + j * 0.31, a - 0.31 + j * 0.31]; k.slab([at(p0, t0, seat), at(p1, t0, seat), at(p1, t1, seat), at(p0, t1, seat)], thick, wood, { grain: [Math.cos((t0 + t1) / 2), 0, -Math.sin((t0 + t1) / 2)] }); }
          for (const e of [-0.42, 0.42]) { k.beam(at(r * 0.92, a + e, 0), at(r * 0.92, a + e, seat - thick), [0.09, 0.04], wood); k.beam(at(r * 0.95, a + e, seat - thick - 0.05), at(r * 0.35, a + e, seat - thick - 0.05), [0.035, 0.09], wood); }
          k.beam(at(r * 0.4, a + Math.PI / 4, 0), at(r * 0.4, a + Math.PI / 4, high - thick), [0.08, 0.08], wood);
        }
        for (const y of [high - thick - 0.05, seat - thick - 0.06]) for (const e of [0, Math.PI / 2]) k.beam([Math.sin(e + Math.PI / 4) * r * 0.45, y + (e ? 0.004 : 0), Math.cos(e + Math.PI / 4) * r * 0.45], [-Math.sin(e + Math.PI / 4) * r * 0.45, y + (e ? 0.004 : 0), -Math.cos(e + Math.PI / 4) * r * 0.45], [0.035, 0.09], wood);
      }, [sx, 1, sz]);
      return;
    }
    if (s.form === "square") {
      const reach = 0.52;
      k.deck([0, high - thick, 0], [w - reach * 2, d - reach * 2], { board: 0.12, gap: 0.008, thick }, wood);
      for (const [ax, along] of [[0, w], [1, d]] as const) for (const e of [-1, 1]) k.within([0, 0, 0], ax ? Math.PI / 2 : 0, () => {
        const out = (ax ? w : d) / 2;
        k.deck([0, seat - thick, e * (out - 0.13)], [along - reach * 1.5, 0.26], { board: 0.125, gap: 0.008, thick }, wood);
        for (const x of [-1, 1]) { k.beam([x * (along / 2 - reach * 0.95), 0, e * (out - 0.13)], [x * (along / 2 - reach * 0.95), seat - thick, e * (out - 0.13)], [0.08, 0.08], wood); if (e > 0) k.beam([x * (along / 2 - reach * 0.95 - 0.06), seat - thick - 0.045 - ax * 0.001, -out + 0.04], [x * (along / 2 - reach * 0.95 - 0.06), seat - thick - 0.045 - ax * 0.001, out - 0.04], [0.035, 0.09], wood); }
      });
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (w / 2 - reach - 0.17), 0, z * (d / 2 - reach - 0.17)], [0.08, high - thick, 0.08], wood);
      return;
    }
    const roofed = s.form === "roof";
    const [tw, td] = [roofed ? w - 0.3 : w, roofed ? d - 0.2 : d];
    const back = s.form === "backs";
    const out = td / 2 - (back ? 0.12 : 0);
    const wide = td * 0.5 - (small ? 0 : 0.04) - (back ? 0.1 : 0);
    k.deck([0, high - thick, 0], [tw, wide], { board: 0.14, gap: 0.01, thick }, wood);
    for (const e of [-1, 1]) {
      k.deck([0, seat - thick, e * (out - (small ? 0.1 : 0.135))], [tw, small ? 0.2 : 0.27], { board: 0.13, gap: 0.01, thick }, wood);
      const x = e * (tw / 2 - Math.min(0.34, tw * 0.2));
      const t = thick;
      for (const f of [-1, 1]) k.beam([x, 0, f * (td / 2 - (back ? 0.2 : 0.1))], [x, high - t, f * wide * 0.28], [t, small ? 0.06 : 0.095], wood);
      k.beam([x + e * t, seat - t - 0.05, -out + 0.02], [x + e * t, seat - t - 0.05, out - 0.02], [t, small ? 0.06 : 0.095], wood);
      k.beam([x + e * t, high - t - 0.04, -wide / 2 + 0.03], [x + e * t, high - t - 0.04, wide / 2 - 0.03], [t, small ? 0.05 : 0.08], wood);
      k.beam([x, seat - t - 0.05, 0], [x - e * tw * 0.22, high - t - 0.01, 0], [0.07, t], wood);
      for (const f of [-1, 1]) for (const y of [seat - t - 0.05]) k.pole([x - e * 0.03, y, f * td * 0.31], [x + e * (t * 1.5 + 0.008), y, f * td * 0.31], 0.012, paint.galvanised(), { sides: 6 });
      if (back) {
        for (const f of [-1, 1]) k.beam([x + e * t * 2, seat - t - 0.1, f * (out - 0.02)], [x + e * t * 2, h - 0.03, f * (td / 2 - 0.045)], [t, 0.08], wood);
        for (let i = 0; i < 2; i++) k.beam([-tw / 2, seat + 0.2 + i * 0.16, e * (out - 0.03 + (0.02 + i * 0.045))], [tw / 2, seat + 0.2 + i * 0.16, e * (out - 0.03 + (0.02 + i * 0.045))], [0.028, 0.13], wood);
      }
    }
    if (roofed) {
      const eaves = h - 0.42;
      for (const e of [-1, 1]) {
        k.box([e * (tw / 2 - 0.12), 0, 0], [0.11, h - 0.12, 0.11], wood);
        k.beam([e * (tw / 2 - 0.12), eaves - 0.45, 0], [e * (tw / 2 - 0.12), eaves + 0.02, d * 0.34], [0.06, 0.06], wood);
        k.beam([e * (tw / 2 - 0.12), eaves - 0.45, 0], [e * (tw / 2 - 0.12), eaves + 0.02, -d * 0.34], [0.06, 0.06], wood);
        k.box([0, eaves - 0.02, e * d * 0.36], [w - 0.12, 0.07, 0.05], wood);
        k.box([e * (tw / 2 - 0.12), eaves - 0.02, 0], [0.05, 0.07, d * 0.78], wood);
      }
      k.box([0, h - 0.14, 0], [w - 0.12, 0.08, 0.05], wood);
      k.roof("gable", { at: [0, eaves + 0.02, 0], size: [w - 0.034, d], rise: h - eaves - 0.055, thickness: 0.035, paint: paint.shingles(s.top), ridge: "x", trim: wood });
    }
  }),

  /** A long table with benches instead of chairs, on one side or on both. */
  benches: define({ base: "trestle" as "trestle" | "loop" | "cross" | "beer" | "posts", chairs: "none" as "none" | "farm" | "shell" | "folding", top: "wood" as "wood" | "concrete", wood: "#b07a47", metal: "#33383d", colour: "#e8e4da" }, (k, { w, d, h }, s) => {
    const beer = s.base === "beer";
    const wood = beer ? paint.wood(s.wood) : s.base === "trestle" ? paint.roughWood(s.wood) : paint.wood(s.wood);
    const metal = paint.metal(s.metal);
    const high = h > 0.8 ? 0.75 : h;
    const chairs = s.chairs !== "none";
    const deep = beer ? 0.25 : 0.34;
    const [front, back] = [chairs ? 0.36 : deep * 0.8, deep * 0.8];
    const td = d - front - back;
    const z = (back - front) / 2;
    const slabOf = (cz: number, long: number, wide: number, y: number, boards: number, thick: number) => k.deck([0, y - thick, cz], [long, wide], { board: wide / boards - 0.006, gap: 0.006, thick }, wood);
    const under = (cz: number, long: number, wide: number, y: number) => {
      const x = long / 2 - (beer ? 0.28 : Math.min(0.3, long * 0.13));
      for (const e of [-1, 1]) {
        const a = e * x;
        const f = wide / 2 - 0.04;
        if (s.base === "loop") { for (const [p, q] of [[[a, 0.008, cz - f], [a, 0.008, cz + f]], [[a, y - 0.008, cz - f], [a, y - 0.008, cz + f]], [[a, 0, cz - f], [a, y, cz - f]], [[a, 0, cz + f], [a, y, cz + f]]] as [At, At][]) k.beam(p, q, [0.08, 0.016], metal); }
        else if (s.base === "cross") { for (const t of [-1, 1]) k.beam([a + t * 0.026, 0, cz + t * f], [a + t * 0.026, y, cz - t * f * 0.9], [0.05, 0.06], metal); k.beam([a, y - 0.006, cz - f], [a, y - 0.006, cz + f], [0.11, 0.012], metal); }
        else if (beer) {
          for (const t of [-1, 1]) k.beam([a, 0, cz + t * f], [a, y - 0.03, cz + t * (f - 0.02)], [0.03, 0.024], metal);
          for (const q of [0.12, 0.6]) k.beam([a, y * q, cz - f], [a, y * q, cz + f], [0.025, 0.02], metal);
          k.beam([a, y * 0.6, cz], [a - e * 0.34, y - 0.01, cz], [0.022, 0.008], metal);
          k.box([0, y - 0.03, cz + e * (wide / 2 - 0.04)], [long - 0.3, 0.03, 0.025], wood);
        } else if (s.base === "posts") {
          for (const t of [-1, 1]) k.box([a, 0, cz + t * (f - 0.03)], [y > 0.6 ? 0.09 : 0.06, y, y > 0.6 ? 0.09 : 0.06], wood);
          k.box([a, y - 0.08, cz], [0.03, 0.075, 2 * f - 0.1], wood);
          k.box([0, y - 0.08, cz + e * (f - 0.03)], [2 * x, 0.075, 0.03], wood);
        } else {
          k.beam([a, y - 0.03, cz - f], [a, y - 0.03, cz + f], [0.08, 0.06], wood);
          for (const t of [-1, 1]) k.beam([a, 0, cz + t * f], [a, y - 0.05, cz + t * f * 0.25], [0.06, 0.09], wood);
          k.beam([a, y * 0.4, cz - f * 0.7], [a, y * 0.4, cz + f * 0.7], [0.045, 0.07], wood);
          k.box([a + e * 0.06, y * 0.4 - 0.06, cz], [0.02, 0.12, 0.03], wood);
        }
      }
      if (s.base === "trestle") k.beam([-x - 0.1, y * 0.4, cz], [x + 0.1, y * 0.4, cz], [0.035, 0.08], wood);
    };
    const thick = beer ? 0.028 : 0.045;
    if (s.top === "concrete") { const cast = paint.concrete("#c4c1ba"); k.box([0, high - 0.05, z], [w, 0.05, td], cast); k.box([0, high - 0.075, z], [w - 0.12, 0.026, td - 0.12], cast); } else slabOf(z, w, td, high, beer ? 2 : 5, thick);
    under(z, w, td, high - (s.top === "concrete" ? 0.075 : thick));
    const bench = (cz: number) => { const long = w * 0.94; slabOf(cz, long, deep, SEAT, 2, thick); under(cz, long, deep, SEAT - thick); };
    bench(-d / 2 + deep / 2);
    if (!chairs) bench(d / 2 - deep / 2);
    else sides(k, [w, d], { long: Math.max(2, Math.round(w / 0.68)), only: "front" }, () => { if (s.chairs === "farm") farmChair(k, paint.wood(s.wood)); else if (s.chairs === "folding") foldingChair(k, metal, true); else shellChair(k, paint.plastic(s.colour), paint.wood("#c9a06c")); });
  }),

  /** A bench around a corner with a table in front of it. */
  corner: define({ body: "wood" as "wood" | "rattan", colour: "#b98450", soft: "#c9cfc6" }, (k, { w, d, h }, s) => {
    const woven = s.body === "rattan";
    const body = woven ? paint.rattan(s.colour) : paint.wood(s.colour);
    const soft = paint.fabric(s.soft);
    const deep = 0.62;
    const seat = SEAT - 0.08;
    const run = (long: number, first: boolean) => {
      const places = Math.max(1, Math.round(long / 0.62));
      if (woven) { k.box([0, 0.03, 0.03], [long, seat - 0.03, deep - 0.06], body); k.box([0, 0.03, -deep / 2 + 0.05], [long, h - 0.05, 0.1], body); }
      else {
        k.deck([0, seat - 0.03, 0.04], [long, deep - 0.1], { board: 0.09, gap: 0.01, thick: 0.03 }, body);
        for (const e of [-1, 1]) { k.box([e * (long / 2 - 0.07), 0, deep / 2 - 0.06], [0.07, seat - 0.03, 0.07], body); k.box([e * (long / 2 - 0.07), 0, -deep / 2 + 0.035], [0.07, h - 0.03, 0.07], body); }
        for (let i = 0; i < 4; i++) k.box([0, seat + 0.08 + (i * (h - seat - 0.11)) / 4, -deep / 2 + 0.085], [long, (h - seat - 0.11) / 4 - 0.02, 0.024], body);
        k.box([0, h - 0.03, -deep / 2 + 0.05], [long, 0.03, 0.1], body);
        k.box([0, seat - 0.1, deep / 2 - 0.05], [long - 0.2, 0.068, 0.028], body);
      }
      for (let i = 0; i < places; i++) {
        const [x, each] = [((i + 0.5) / places - 0.5) * long, long / places];
        k.cushion([x, seat, 0.05], [each - 0.012, 0.09, deep - 0.12], soft);
        if (woven || (first && i % 2 === 0)) k.cushion([x, seat + 0.085, -deep / 2 + 0.17], [each - 0.05, 0.36, 0.11], soft, { turn: [-0.14, 0, 0], puff: 0.04 });
      }
    };
    k.within([0, 0, -d / 2 + deep / 2], 0, () => run(w, true));
    k.within([-w / 2 + deep / 2, 0, deep / 2], Math.PI / 2, () => run(d - deep, false));
    const [tw, td] = [w - deep - 0.02, d - deep - 0.12];
    const high = 0.72;
    k.within([w / 2 - tw / 2, 0, d / 2 - td / 2 - (woven ? 0 : 0.1)], 0, () => {
      if (woven) { top(k, [tw, td], high, "glass", paint.glass("#b9d3d6"), body); k.legs([0, 0, 0], [tw, high - 0.04, td], 0.07, body, { inset: 0.01 }); k.box([0, 0.16, 0], [tw - 0.1, 0.03, td - 0.1], body); }
      else { top(k, [tw, td], high, "planks", body); for (const e of [-1, 1]) { for (const f of [-1, 1]) k.beam([e * tw * 0.36, 0, f * td * 0.4], [e * tw * 0.36, high - 0.07, -f * td * 0.36], [0.05, 0.08], body); } k.beam([-tw * 0.36, high * 0.47, 0], [tw * 0.36, high * 0.47, 0], [0.04, 0.07], body); }
    });
  }),

  /** Light metal frames with cloth: garden chairs that stack. */
  sling: define({ seats: 6, form: "long" as "long" | "round", top: "glass" as "glass" | "slats", parasol: false as boolean, frame: "#4a5055", cloth: "#6f767a", wood: "#9b7350" }, (k, { w, d, h }, s) => {
    const [pipe, cloth] = [paint.metal(s.frame), paint.fabric(s.cloth)];
    const high = 0.73;
    const chair = () => slingChair(k, pipe, cloth);
    if (s.form === "round") {
      const [rx, rz] = [w / 2 - 0.42, d / 2 - 0.42];
      const r = Math.min(rx, rz);
      k.disc([0, high - 0.008, 0], r, 0.008, paint.glass("#aec7cb"), { sides: 24 });
      k.tube(Array.from({ length: 22 }, (_, i): At => { const a = (i / 22) * TURN; return [Math.sin(a) * r, high - 0.014, Math.cos(a) * r]; }), 0.016, pipe, { sides: 6, closed: true });
      for (let i = 0; i < 4; i++) { const a = (i / 4 + 0.125) * TURN; k.tube([[Math.sin(a) * r * 0.85, 0, Math.cos(a) * r * 0.85], [Math.sin(a) * r * 0.7, high * 0.6, Math.cos(a) * r * 0.7], [Math.sin(a) * r * 0.9, high - 0.02, Math.cos(a) * r * 0.9]], 0.015, pipe, { sides: 6, curve: 2 }); }
      circle(k, [w, d], s.seats, chair);
      if (s.parasol) parasol(k, [w / 2, d / 2], h, s.cloth, pipe);
      return;
    }
    const [tw, td] = [w - 0.8, d - 0.8];
    if (s.top === "glass") top(k, [tw, td], high, "glass", paint.glass("#aec7cb"), pipe);
    else { const slat = paint.wood(s.wood); k.deck([0, high - 0.025, 0], [tw - 0.06, td - 0.06], { board: 0.12, gap: 0.006, thick: 0.022, along: "z" }, slat); for (const e of [-1, 1]) { k.box([0, high - 0.05, e * (td / 2 - 0.015)], [tw, 0.05, 0.03], pipe); k.box([e * (tw / 2 - 0.015), high - 0.05, 0], [0.03, 0.05, td - 0.06], pipe); } }
    k.legs([0, 0, 0], [tw, high - 0.045, td], [0.05, 0.05], pipe, { inset: 0.005 });
    sides(k, [w, d], { long: (s.seats - 2) / 2, ends: 1, span: tw * 0.97 }, chair);
  }),

  /** Cast aluminium with an openwork pattern, painted. */
  lace: define({ seats: 4, colour: "#f1efe8" }, (k, { w, d }, s) => {
    const metal = paint.metal(s.colour);
    const high = 0.72;
    const r = Math.min(w, d) / 2 - 0.42;
    const ring = (q: number, y: number, thick: number, n = 20) => k.tube(Array.from({ length: n }, (_, i): At => { const a = (i / n) * TURN; return [Math.sin(a) * r * q, y, Math.cos(a) * r * q]; }), thick, metal, { sides: 4, closed: true });
    ring(0.985, high - 0.014, 0.014); ring(0.62, high - 0.01, 0.008, 14);
    k.disc([0, high - 0.014, 0], r * 0.24, 0.014, metal, { sides: 10 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TURN;
      k.beam([Math.sin(a) * r * 0.22, high - 0.006, Math.cos(a) * r * 0.22], [Math.sin(a) * r * 0.97, high - 0.006, Math.cos(a) * r * 0.97], [0.022, 0.01], metal);
      const c = a + TURN / 20;
      k.disc([Math.sin(c) * r * 0.8, high - 0.013, Math.cos(c) * r * 0.8], r * 0.135, 0.012, metal, { sides: 6 });
    }
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TURN + 0.5; k.tube(([[0.75, 0], [0.62, 0.05], [0.2, 0.2], [0.14, 0.42], [0.5, 0.6], [0.7, high - 0.02]] as const).map(([q, y]): At => [Math.sin(a) * r * q, y, Math.cos(a) * r * q]), 0.014, metal, { sides: 5, curve: 2 }); }
    k.lathe([0, 0.2, 0], [[0.01, 0], [0.07, 0.03], [0.05, 0.1], [0.07, 0.2], [0.01, 0.23]], metal, { sides: 8 });
    circle(k, [w, d], s.seats, () => laceChair(k, metal));
  }),

  /** Slabs of rock as a table, with blocks or benches of the same stone. */
  stone: define({ form: "round" as "round" | "long" | "brick", colour: "#a8a49b" }, (k, { w, d }, s) => {
    const stone = paint.stone(s.colour);
    const high = 0.74;
    const oval = (cx: number, cz: number, [a, b]: [number, number], y: number, thick: number, n = 14, square = 1) => {
      const edge = Array.from({ length: n }, (_, i) => { const t = ((i + 0.5) / n) * TURN; const f = (v: number) => Math.sign(v) * Math.min(1, Math.abs(v) * square); const q = i % 3 === 1 ? 0.975 : 1; return [f(Math.sin(t)) * a * q, f(Math.cos(t)) * b * q] as const; });
      k.slab(edge.map(([x, z]): At => [cx + x, y, cz + z]), thick * 0.45, stone);
      k.slab(edge.map(([x, z]): At => [cx + x * 1.012, y - thick * 0.45, cz + z * 1.012]), thick * 0.55, stone);
    };
    if (s.form === "round") {
      const r = Math.min(w, d) / 2;
      oval(0, 0, [w / 2 - 0.45, d / 2 - 0.45], high, 0.11, 18);
      k.rock([0, -0.03, 0], [r * 0.62, high - 0.05, r * 0.58], stone, true);
      k.lathe([0, 0, 0], [[r * 0.24, 0], [r * 0.2, high - 0.11]], stone, { sides: 9, facets: true });
      k.around(4, [w / 2 - 0.2, d / 2 - 0.2], ([x, , z], turn) => k.within([x, 0, z], turn, () => { k.lathe([0, 0, 0], [[0.17, 0], [0.2, 0.05], [0.185, 0.38], [0.17, SEAT - 0.012], [0, SEAT]], stone, { sides: 9, facets: true, turn: 0.35 }); }));
      return;
    }
    if (s.form === "long") {
      oval(0, 0, [w / 2, d / 2 - 0.42], high, 0.13, 16, 1.32);
      for (const e of [-1, 1]) {
        k.box([e * w * 0.28, 0, 0], [0.24, high - 0.13, (d - 0.84) * 0.62], stone); k.rock([e * w * 0.28, -0.03, 0], [0.38, high - 0.06, (d - 0.84) * 0.8], stone, true);
        oval(0, e * (d / 2 - 0.19), [w * 0.44, 0.185], SEAT, 0.11, 14, 1.32);
        for (const f of [-1, 1]) k.rock([f * w * 0.27, -0.03, e * (d / 2 - 0.19)], [0.32, SEAT - 0.04, 0.32], stone, true);
      }
      return;
    }
    const brick = paint.redBrick();
    const slab = paint.stone(s.colour);
    k.box([0, high - 0.06, 0], [w, 0.06, d - 0.86], slab);
    for (const e of [-1, 1]) {
      k.box([e * (w / 2 - 0.36), 0, 0], [0.25, high - 0.06, (d - 0.86) * 0.7], brick);
      k.box([e * (w / 2 - 0.36), 0, 0], [0.33, 0.075, (d - 0.86) * 0.7 + 0.08], brick);
      k.box([0, SEAT - 0.05, e * (d / 2 - 0.19)], [w * 0.92, 0.05, 0.38], slab);
      for (const f of [-1, 0, 1]) { k.box([f * w * 0.36, 0, e * (d / 2 - 0.19)], [0.25, SEAT - 0.05, 0.27], brick); k.box([f * w * 0.36, 0, e * (d / 2 - 0.19)], [0.3, 0.075, 0.32], brick); }
    }
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.box([e * (w / 2 - 0.36), high - 0.135, f * (d - 0.86) * 0.29], [0.3, 0.075, 0.12], brick);
  }),

  /** Parts of tree trunks. */
  logs: define({ form: "slice" as "slice" | "long", wood: "#cf9f66" }, (k, { w, d }, s) => {
    const [bark, end, inside] = [paint.bark(), paint.logEnd(), paint.roughWood(s.wood)];
    const high = 0.74;
    const half = (y: number, z: number, long: number, r: number, squash: number) => {
      const n = 8;
      const at = (i: number) => { const a = Math.PI / 2 + (Math.PI * i) / n; return [Math.sin(a) * r, y + Math.cos(a) * r * squash] as const; };
      k.sheet((u, v) => { const a = Math.PI * 1.5 - Math.PI * v; const bump = 1 + 0.03 * Math.sin(u * 17 + a * 2); return [(u - 0.5) * long, y + Math.cos(a) * r * squash * bump, z + Math.sin(a) * r * bump]; }, bark, { parts: [10, n] });
      k.slab([[-long / 2, y, z + r], [long / 2, y, z + r], [long / 2, y, z - r], [-long / 2, y, z - r]], 0.012, inside, { grain: [1, 0, 0] });
      for (const e of [-1, 1]) k.slab(Array.from({ length: n + 1 }, (_, i): At => [(e * long) / 2, at(i)[1], z + at(i)[0]]), 0.012, end);
    };
    if (s.form === "slice") {
      const [rx, rz] = [w / 2 - 0.42, d / 2 - 0.42];
      const r = Math.min(rx, rz);
      const bump = (a: number) => 1 + 0.035 * Math.sin(a * 3 + 0.6) + 0.02 * Math.sin(a * 7);
      const ring = (y: number, q: number) => Array.from({ length: 24 }, (_, i): At => { const a = (i / 24) * TURN; return [Math.sin(a) * rx * bump(a) * q, y, Math.cos(a) * rz * bump(a) * q]; });
      const [a, b] = [ring(high, 1), ring(high - 0.11, 0.97)];
      a.forEach((p, i) => { const j = (i + 1) % 24; k.slab([b[i]!, b[j]!, a[j]!, p], 0.004, bark, { grain: [0, 1, 0] }); });
      k.lathe([0, high - 0.012, 0], [[r * 0.965, 0], [r * 0.965, 0.012], [0, 0.012]], end, { sides: 28 });
      k.slab(ring(high - 0.012, 0.985), 0.06, inside);
      stump(k, r * 0.42, high - 0.11);
      circle(k, [w, d], 4, (i) => stump(k, 0.18, SEAT - 0.03 + (i % 2) * 0.03), { deep: 0.36 });
      return;
    }
    const r = d / 2 - 0.5;
    half(high, 0, w, r, 0.5);
    for (const e of [-1, 1]) {
      for (const f of [-1, 1]) k.pole([e * (w / 2 - 0.42), 0, f * r * 0.75], [e * (w / 2 - 0.42), high - r * 0.42, f * r * 0.3], 0.075, bark, { sides: 8, ends: end });
      half(SEAT, e * (d / 2 - 0.18), w * 0.92, 0.175, 0.8);
      for (const f of [-1, 1]) k.pole([f * (w / 2 - 0.42), 0, e * (d / 2 - 0.18)], [f * (w / 2 - 0.42), SEAT - 0.115, e * (d / 2 - 0.18)], [0.115, 0.105], bark, { sides: 9, ends: end });
    }
  }),

  /** Old things that became tables: a cable drum, a barrel, a sewing machine, pallets. */
  reused: define({ from: "drum" as "drum" | "barrel" | "sewing" | "pallets", wood: "#b08a5e", metal: "#33383d", soft: "#7f8f7a" }, (k, { w, d, h }, s) => {
    const [wood, metal] = [paint.roughWood(s.wood), paint.metal(s.metal)];
    if (s.from === "drum") {
      const [rx, rz] = [w / 2 - 0.38, d / 2 - 0.38];
      const high = 0.74;
      roundBoards(k, high, [rx, rz], 0.045, wood, 0.12);
      roundBoards(k, 0.045, [rx * 0.98, rz * 0.98], 0.045, wood, 0.12);
      const r = Math.min(rx, rz);
      k.around(12, r * 0.44, ([x, , z], turn) => k.box([x, 0.045, z], [r * 0.215, high - 0.09, 0.03], wood, { turn: [0, turn, 0] }));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TURN; k.pole([Math.sin(a) * r * 0.36, high - 0.002, Math.cos(a) * r * 0.36], [Math.sin(a) * r * 0.36, high + 0.006, Math.cos(a) * r * 0.36], 0.018, paint.galvanised(), { sides: 6 }); }
      k.lathe([0, high, 0], [[0.07, 0], [0.07, 0.004], [0, 0.004]], metal, { sides: 12 });
      circle(k, [w, d], 4, () => stool(k, SEAT, paint.wood(s.wood), metal, 0.17), { deep: 0.4 });
      return;
    }
    if (s.from === "barrel") {
      const high = h;
      const r = Math.min(d / 2 - 0.02, 0.36);
      const belly = r * 0.86;
      k.lathe([0, 0, 0], [[belly * 0.82, 0], [belly * 0.95, high * 0.22], [belly, high * 0.46], [belly * 0.95, high * 0.72], [belly * 0.82, high - 0.05]], paint.wood(s.wood), { sides: 18, upright: true });
      for (const [y, q] of [[0.03, 0.835], [0.2, 0.945], [0.7, 0.96], [0.9, 0.86]] as const) k.lathe([0, y * high, 0], [[belly * q + 0.006, 0], [belly * (q + (y < 0.5 ? 0.012 : -0.012)) + 0.006, 0.045]], paint.galvanised("#7f8486"), { sides: 18 });
      k.lathe([0, high - 0.045, 0], [[d / 2 - 0.012, 0], [d / 2, 0.012], [d / 2, 0.035], [d / 2 - 0.01, 0.045], [0, 0.045]], paint.wood("#8f6743"), { sides: 24 });
      for (const e of [-1, 1]) k.within([e * (w / 2 - 0.22), 0, 0], (-e * Math.PI) / 2, () => stool(k, 0.72, paint.wood("#8f6743"), metal, 0.18, true));
      return;
    }
    if (s.from === "sewing") {
      const iron = paint.castIron(s.metal);
      const high = 0.74;
      const [tw, td] = [w - 0.76, d];
      k.deck([0, high - 0.045, 0], [tw, td], { board: 0.16, gap: 0.004, thick: 0.045 }, paint.wood(s.wood));
      for (const e of [-1, 1]) {
        const x = e * (tw / 2 - 0.12);
        const f = td / 2 - 0.09;
        for (const t of [-1, 1]) {
          k.tube([[x, 0.02, t * f], [x, 0.12, t * f * 0.8], [x, high * 0.5, t * f * 0.3], [x, high * 0.8, t * f * 0.75], [x, high - 0.05, t * f * 0.9]], 0.013, iron, { sides: 5, curve: 3 });
          k.tube(Array.from({ length: 9 }, (_, i): At => { const a = i * 0.7; const r = 0.07 * (1 - i * 0.08); return [x, high * 0.68 + Math.sin(a) * r, t * (f * 0.2 + Math.cos(a) * r)]; }), 0.008, iron, { sides: 4 });
          k.lathe([x, 0, t * f], [[0.022, 0], [0.022, 0.03], [0.001, 0.035]], iron, { sides: 6 });
        }
        k.beam([x, 0.14, -f * 0.8], [x, 0.14, f * 0.8], [0.014, 0.024], iron);
        k.beam([x, high - 0.06, -f], [x, high - 0.06, f], [0.03, 0.02], iron);
      }
      k.beam([-tw / 2 + 0.12, high * 0.38, -0.04], [tw / 2 - 0.12, high * 0.38, -0.04], [0.014, 0.03], iron);
      k.slats([-0.17, 0.13, -0.1], [-0.17, 0.13, 0.12], [0.034, 0, 0], 11, [0.014, 0.012], iron);
      for (const z of [-0.1, 0.12]) k.beam([-tw / 2 + 0.12, 0.13, z], [tw / 2 - 0.12, 0.13, z], [0.018, 0.018], iron);
      k.within([tw / 2 - 0.17, 0.33, 0], [0, 0, Math.PI / 2], () => { k.tube(Array.from({ length: 16 }, (_, i): At => { const a = (i / 16) * TURN; return [Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15]; }), 0.01, iron, { sides: 4, closed: true }); for (let i = 0; i < 3; i++) { const a = (i / 6) * TURN; k.beam([Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15], [-Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15], [0.012, 0.012], iron); } });
      for (const e of [-1, 1]) k.within([e * (w / 2 - CHAIR / 2), 0, 0], (-e * Math.PI) / 2, () => farmChair(k, paint.wood("#8f6743")));
      return;
    }
    const pallet = (at: At, [x, z]: [number, number]) => k.within(at, 0, () => {
      for (const e of [-1, 0, 1]) { for (const f of [-1, 0, 1]) k.box([e * (x / 2 - 0.05), 0.02, f * (z / 2 - 0.05)], [0.1, 0.08, 0.1], wood); k.box([0, 0, e * (z / 2 - 0.05)], [x, 0.02, 0.1], wood); }
      k.deck([0, 0.1, 0], [x, z], { board: 0.1, gap: 0.03, thick: 0.022 }, wood);
    });
    const td = d - 1.04;
    for (let i = 0; i < 2; i++) pallet([0, 0.5 + i * 0.122, 0], [w * 0.92, td]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (w * 0.46 - 0.06), 0, z * (td / 2 - 0.06)], [0.1, 0.5, 0.1], wood);
    for (const e of [-1, 1]) {
      const z = e * (d / 2 - 0.23);
      for (let i = 0; i < 2; i++) pallet([0, i * 0.122, z], [w, 0.46]);
      const n = Math.max(2, Math.round(w / 0.6));
      for (let i = 0; i < n; i++) k.cushion([((i + 0.5) / n - 0.5) * w, 0.244, z], [w / n - 0.02, 0.13, 0.45], paint.fabric(s.soft));
    }
  }),

  /** High tables with bar stools. */
  bar: define({ form: "square" as "square" | "counter" | "steel", wood: "#a8713f", metal: "#3a3f43" }, (k, { w, d }, s) => {
    const [wood, metal] = [paint.wood(s.wood), paint.metal(s.metal)];
    const high = 1.05;
    const chair = (back: boolean) => () => stool(k, 0.75, s.form === "steel" ? metal : wood, metal, 0.18, back);
    const deep = 0.4;
    if (s.form === "square") {
      const [tw, td] = [w - 0.56, d - 0.56];
      top(k, [tw, td], high, "slats", wood);
      k.legs([0, 0, 0], [tw, high - 0.028, td], 0.06, wood, { inset: 0.01 });
      for (const e of [-1, 1]) { k.box([0, 0.22, e * (td / 2 - 0.04)], [tw - 0.1, 0.06, 0.035], wood); k.box([e * (tw / 2 - 0.04), 0.22, 0], [0.035, 0.06, td - 0.1], wood); }
      circle(k, [w, d], 4, chair(true), { deep });
      return;
    }
    if (s.form === "steel") {
      const r = Math.min(d / 2, w / 2 - 0.3);
      k.lathe([0, high - 0.03, 0], [[r - 0.01, 0], [r, 0.01], [r, 0.026], [r - 0.01, 0.03], [0, 0.03]], metal, { sides: 22 });
      k.pole([0, 0.02, 0], [0, high - 0.03, 0], 0.035, paint.steel(), { sides: 10 });
      k.lathe([0, 0, 0], [[r * 0.72, 0], [r * 0.72, 0.012], [0.05, 0.035], [0.05, 0.08]], metal, { sides: 20 });
      k.tube(Array.from({ length: 14 }, (_, i): At => { const a = (i / 14) * TURN; return [Math.sin(a) * r * 0.5, 0.3, Math.cos(a) * r * 0.5]; }), 0.011, paint.steel(), { sides: 5, closed: true });
      k.beam([-r * 0.5, 0.3, 0], [r * 0.5, 0.3, 0], [0.016, 0.016], paint.steel());
      for (const e of [-1, 1]) k.within([e * (w / 2 - 0.2), 0, 0], (-e * Math.PI) / 2, chair(false));
      return;
    }
    const td = d - 0.32;
    const z = -d / 2 + td / 2;
    k.deck([0, high - 0.04, z], [w, td], { board: 0.14, gap: 0.006, thick: 0.04 }, wood);
    k.wall([-w / 2 + 0.06, 0.06, -d / 2 + 0.05], [w / 2 - 0.06, 0.06, -d / 2 + 0.05], high - 0.12, { board: 0.11, gap: 0.01, thick: 0.022, lie: true }, wood);
    for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.05), 0, -d / 2 + 0.05], [0.07, high - 0.04, 0.07], wood); k.box([e * (w / 2 - 0.05), 0, z + td / 2 - 0.07], [0.07, high - 0.04, 0.07], wood); k.wall([e * (w / 2 - 0.045), 0.06, -d / 2 + 0.09], [e * (w / 2 - 0.045), 0.06, z + td / 2 - 0.11], high - 0.12, { board: 0.11, gap: 0.01, thick: 0.022, lie: true }, wood); }
    k.deck([0, 0.55, z - 0.02], [w - 0.14, td - 0.16], { board: 0.1, gap: 0.01, thick: 0.022 }, wood);
    k.pole([-w / 2 + 0.05, 0.2, z + td / 2 - 0.07], [w / 2 - 0.05, 0.2, z + td / 2 - 0.07], 0.017, paint.steel(), { sides: 7 });
    sides(k, [w, d], { long: Math.max(2, Math.round(w / 0.62)), only: "front", deep }, chair(false));
  }),

  /** Clean modern tables with moulded, woven or sheet metal chairs. */
  modern: define({ base: "legs" as "legs" | "tulip" | "sculpture" | "hairpin", chairs: "shell" as "shell" | "rope" | "cafe" | "mesh", seats: 6, colour: "#efece4", top: "#c4c1ba", frame: "#3a3f43" }, (k, { w, d }, s) => {
    const metal = paint.metal(s.frame);
    const high = 0.74;
    const chair = () => {
      if (s.chairs === "shell") shellChair(k, paint.plastic(s.colour), s.base === "tulip" ? metal : paint.wood("#c9a06c"));
      else if (s.chairs === "rope") ropeChair(k, metal, paint.ropes(s.colour), paint.fabric("#e4ddce"));
      else if (s.chairs === "cafe") cafeChair(k, paint.metal(s.colour));
      else meshChair(k, paint.metal(s.colour));
    };
    if (s.base === "tulip") {
      const r = Math.min(w, d) / 2 - 0.42;
      const white = paint.metal(s.top);
      k.lathe([0, 0, 0], [[r * 0.55, 0], [r * 0.54, 0.014], [r * 0.2, 0.05], [0.05, 0.16], [0.042, 0.42], [0.07, 0.62], [r * 0.4, high - 0.022], [r - 0.03, high - 0.022], [r, high - 0.006], [r - 0.006, high], [0, high]], white, { sides: 26 });
      circle(k, [w, d], s.seats, chair);
      return;
    }
    if (s.chairs === "mesh") {
      const [tw, td] = [w - 0.8, d - 0.8];
      const frame = paint.metal(s.colour);
      k.sheet((u, v) => [(u - 0.5) * tw, high - 0.012, (0.5 - v) * td], paint.wire(s.colour), { parts: [1, 1], size: [tw * 2.2, td * 2.2] });
      const n = Math.round(tw / 0.07);
      k.slats([-tw / 2, high - 0.012, -td / 2], [-tw / 2, high - 0.012, td / 2], [tw / n, 0, 0], n + 1, [0.006, 0.006], frame);
      const c = 0.05;
      k.tube([[-tw / 2 + c, high - 0.012, td / 2], [tw / 2 - c, high - 0.012, td / 2], [tw / 2, high - 0.012, td / 2 - c], [tw / 2, high - 0.012, -td / 2 + c], [tw / 2 - c, high - 0.012, -td / 2], [-tw / 2 + c, high - 0.012, -td / 2], [-tw / 2, high - 0.012, -td / 2 + c], [-tw / 2, high - 0.012, td / 2 - c]], 0.013, frame, { sides: 6, closed: true });
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.tube([[x * tw * 0.42, high - 0.02, z * td * 0.42], [x * tw * 0.36, high * 0.5, z * td * 0.36], [x * tw * 0.44, 0, z * td * 0.44]], 0.014, frame, { sides: 5, curve: 2 });
      circle(k, [w, d], s.seats, chair);
      return;
    }
    const [tw, td] = [w - (s.seats % 4 === 2 ? 0.8 : 0), d - 0.8];
    if (s.base === "hairpin") {
      top(k, [tw, td], high, "planks", paint.wood(s.top));
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const foot: At = [x * (tw / 2 - 0.1), 0, z * (td / 2 - 0.1)]; for (const [p, q] of [[0.14, 0], [0, 0.14], [0.13, 0.13]] as const) k.pole([foot[0] - x * p, high - 0.045, foot[2] - z * q], foot, 0.008, metal, { sides: 5 }); }
    } else {
      const cast = s.base === "sculpture" ? paint.concrete(s.top) : paint.wood(s.top);
      if (s.base === "sculpture") {
        k.box([0, high - 0.05, 0], [tw, 0.05, td], cast); k.box([0, high - 0.08, 0], [tw - 0.1, 0.031, td - 0.1], cast);
        for (const e of [-1, 1]) k.slab([[e * tw * 0.28, 0, td * 0.36], [e * tw * 0.28, 0, -td * 0.36], [e * tw * 0.28, high - 0.08, -td * 0.18], [e * tw * 0.28, high - 0.08, td * 0.18]], 0.13, cast);
      } else {
        k.deck([0, high - 0.03, 0], [tw, td], { board: 0.11, gap: 0.006, thick: 0.03 }, cast);
        for (const x of [-1, 1]) { for (const z of [-1, 1]) k.beam([x * (tw / 2 - 0.09), 0, z * (td / 2 - 0.05)], [x * (tw / 2 - 0.26), high - 0.03, z * (td / 2 - 0.16)], [0.05, 0.03], metal); k.box([x * (tw / 2 - 0.26), high - 0.045, 0], [0.05, 0.014, td - 0.3], metal); }
        k.box([0, high - 0.06, 0], [tw - 0.5, 0.03, 0.03], metal);
      }
    }
    sides(k, [w, d], { long: tw < w ? (s.seats - 2) / 2 : s.seats / 2, ends: tw < w ? 1 : 0, span: tw * 0.97 }, chair);
  }),

  /** White plastic furniture, the cheapest there is. */
  plastic: define({ seats: 4, parasol: true as boolean, colour: "#f3f2ec", cloth: "#4f8a5c" }, (k, { w, d, h }, s) => {
    const p = paint.plastic(s.colour);
    const high = 0.72;
    const r = Math.min(w, d) / 2 - 0.42;
    k.lathe([0, high - 0.035, 0], [[r - 0.012, 0], [r, 0.006], [r, 0.03], [r - 0.012, 0.035], [0, 0.035]], p, { sides: 24 });
    for (let i = 0; i < 4; i++) { const a = (i / 4 + 0.125) * TURN; k.beam([Math.sin(a) * r * 0.9, 0, Math.cos(a) * r * 0.9], [Math.sin(a) * r * 0.72, high - 0.03, Math.cos(a) * r * 0.72], [0.06, 0.05], p); }
    k.tube(Array.from({ length: 16 }, (_, i): At => { const a = (i / 16) * TURN; return [Math.sin(a) * r * 0.76, high - 0.05, Math.cos(a) * r * 0.76]; }), 0.02, p, { sides: 5, closed: true });
    circle(k, [w, d], s.seats, () => plasticChair(k, p));
    if (s.parasol) parasol(k, [w / 2, d / 2], h, s.cloth, paint.metal("#e9e9e6"));
  }),

  /** Low tables for children. */
  small: define({ form: "toadstools" as "toadstools" | "crayons", wood: "#d9b27c" }, (k, { w, d }, s) => {
    if (s.form === "toadstools") {
      const spots = paint.paintedWood("#f7f3e8");
      const mushroom = (r: number, high: number, cap: string) => {
        k.lathe([0, 0, 0], [[r * 0.52, 0], [r * 0.38, high * 0.3], [r * 0.34, high * 0.7]], paint.paintedWood("#efe5cf"), { sides: 10, upright: true });
        k.lathe([0, high * 0.62, 0], [[r * 0.3, high * 0.03], [r * 0.95, 0], [r, high * 0.07], [r * 0.9, high * 0.24], [r * 0.6, high * 0.35], [0, high * 0.38]], paint.paintedWood(cap), { sides: 16 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TURN + 0.3; k.within([Math.sin(a) * r * 0.76, high * 0.92, Math.cos(a) * r * 0.76], [Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55], () => k.disc([0, -0.004, 0], r * (i % 2 ? 0.12 : 0.17), 0.009, spots, { sides: 7 })); }
      };
      const r = Math.min(w, d) / 2 - 0.26;
      mushroom(r, 0.6, "#cf3d33");
      k.disc([0, 0.585, 0], r * 0.7, 0.015, paint.wood(s.wood), { sides: 18 });
      k.around(4, [w / 2 - 0.165, d / 2 - 0.165], ([x, , z], _, i) => k.within([x, 0, z], 0, () => mushroom(0.165, 0.33, ["#e8a033", "#5f9e57", "#4a8fb8", "#d8693f"][i]!)));
      return;
    }
    const colours = ["#d8433b", "#f1cf45", "#3f86b8", "#5fa04e"];
    const wood = paint.wood(s.wood);
    const high = 0.6;
    const crayon = (x: number, z: number, y: number, r: number, c: string) => { k.lathe([x, 0, z], [[0.004, 0], [r * 0.4, 0.045]], paint.paintedWood(c), { sides: 8 }); k.lathe([x, 0.045, z], [[r * 0.4, 0], [r, 0.08]], wood, { sides: 8 }); k.lathe([x, 0.125, z], [[r, 0], [r, y - 0.125]], paint.paintedWood(c), { sides: 8, upright: true }); };
    const td = d - 0.5;
    k.deck([0, high - 0.03, 0], [w, td], { board: 0.12, gap: 0.004, thick: 0.03 }, wood);
    let i = 0;
    for (const x of [-1, 1]) for (const z of [-1, 1]) crayon(x * (w / 2 - 0.1), z * (td / 2 - 0.09), high - 0.03, 0.045, colours[i++]!);
    for (const e of [-1, 1]) { const z = e * (d / 2 - 0.13); k.deck([0, 0.31, z], [w * 0.92, 0.26], { board: 0.128, gap: 0.004, thick: 0.03 }, paint.paintedWood(e > 0 ? "#f1cf45" : "#6fb0cf")); for (const x of [-1, 1]) crayon(x * (w * 0.46 - 0.1), z, 0.31, 0.05, colours[(i++ + 1) % 4]!); }
  }),

  /** A table with plants, ice or a cloth in its middle, to sit long at. */
  feast: define({ middle: "herbs" as "herbs" | "cloth", wood: "#a9764a", cloth: "#eee8db", metal: "#33383d" }, (k, { w, d }, s) => {
    const wood = paint.wood(s.wood);
    const high = 0.75;
    const [tw, td] = [w - 0.8, d - 0.8];
    if (s.middle === "herbs") {
      const trough = 0.2;
      const each = (td - trough) / 2;
      for (const e of [-1, 1]) { k.deck([0, high - 0.036, e * (trough / 2 + each / 2)], [tw, each], { board: 0.12, gap: 0.006, thick: 0.036 }, wood); k.box([e * (tw / 2 - 0.09), high - 0.036, 0], [0.18, 0.036, trough - 0.008], wood); }
      const zinc = paint.galvanised();
      for (const e of [-1, 1]) { k.box([0, high - 0.17, e * (trough / 2 - 0.006)], [tw - 0.37, 0.16, 0.008], zinc); k.box([e * (tw / 2 - 0.19), high - 0.17, 0], [0.008, 0.16, trough - 0.02], zinc); }
      k.box([0, high - 0.17, 0], [tw - 0.38, 0.12, trough - 0.03], paint.soil());
      const n = 4;
      for (let i = 0; i < n; i++) k.plant([((i + 0.5) / n - 0.5) * (tw - 0.5), high - 0.05, 0], "herbs", { spread: 0.26, height: 0.2 });
      for (const x of [-1, 1]) { for (const z of [-1, 1]) k.box([x * (tw / 2 - 0.09), 0, z * (td / 2 - 0.09)], [0.09, high - 0.036, 0.09], wood); k.box([x * (tw / 2 - 0.09), high - 0.12, 0], [0.04, 0.08, td - 0.26], wood); }
      sides(k, [w, d], { long: 3, ends: 1, span: tw * 0.96 }, () => foldingChair(k, paint.metal(s.metal), true));
      return;
    }
    const cloth = paint.fabric(s.cloth);
    k.box([0, high - 0.008, 0], [tw, 0.008, td], cloth);
    const fall = (from: At, to: At, n: number) => k.sheet((u, v) => { const [x, z] = [from[0] + (to[0] - from[0]) * u, from[2] + (to[2] - from[2]) * u]; const wave = 0.018 * Math.sin(u * n * TURN) * (1 - v); const across = Math.abs(from[0] - to[0]) < 0.01; const out = Math.sign(across ? from[0] : from[2]); return [x + (across ? out * wave : 0), high - 0.004 - (1 - v) * (0.24 + 0.012 * Math.sin(u * n * TURN)), z + (across ? 0 : out * wave)]; }, cloth, { parts: [Math.round(n * 4), 2] });
    for (const e of [-1, 1]) { fall([(-e * tw) / 2, 0, (e * td) / 2], [(e * tw) / 2, 0, (e * td) / 2], Math.round(tw * 3)); fall([(e * tw) / 2, 0, (e * td) / 2], [(e * tw) / 2, 0, (-e * td) / 2], 3); }
    k.legs([0, 0, 0], [tw, high - 0.02, td], 0.08, wood, { inset: 0.03 });
    k.box([0, high, 0], [tw, 0.004, 0.32], paint.fabric("#8fa58a"));
    for (const x of [-0.3, 0.3]) { k.lathe([x * tw, high + 0.004, 0], [[0.05, 0], [0.062, 0.05], [0.045, 0.11], [0.05, 0.12], [0.04, 0.12], [0, 0.03]], paint.stone("#d8cdb8"), { sides: 10 }); k.plant([x * tw, high + 0.09, 0], "daisies", { spread: 0.26, height: 0.24 }); }
    sides(k, [w, d], { long: 3, ends: 1, span: tw * 0.96 }, () => farmChair(k, wood));
  }),
};
