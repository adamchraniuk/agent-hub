import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const SEAT = 0.45;
const seatOf = (h: number) => Math.min(SEAT, h * 0.6);

/** Draws a leaning back in its own frame: y goes up along it, its front face is z = 0. Its top reaches the height and the back edge of the bench. Returns where it leaves the seat. */
function backrest(k: Kit, [d, h]: [number, number], { seat = seatOf(h), lean = 0.2, thick = 0.04 }: { seat?: number; lean?: number; thick?: number }, draw: (long: number) => void): number {
  const long = (h - seat) / Math.cos(lean);
  const z = -d / 2 + long * Math.sin(lean) + thick * Math.cos(lean);
  k.within([0, seat, z], [-lean, 0, 0], () => draw(long));
  return z;
}

/** A flat bar that rolls up at its end, in the plane of depth and height. */
function scroll(k: Kit, x: number, [y, z]: [number, number], r: number, from: number, way: 1 | -1, iron: Paint, thick = 0.011) {
  k.tube(Array.from({ length: 11 }, (_, i): At => { const [a, q] = [from + way * i * 0.62, r * (1 - i * 0.075)]; return [x, y + Math.sin(a) * q, z + Math.cos(a) * q]; }), thick, iron, { sides: 5 });
}

/** A piece of a ring that lies flat, from the angle `a` to `b`. The angle 0 looks to the back. */
function ringPart(k: Kit, middle: number, [r0, r1]: [number, number], [a, b]: [number, number], top: number, thick: number, p: Paint) {
  const at = (r: number, t: number): At => [Math.sin(t) * r, top, middle - Math.cos(t) * r];
  const t = (a + b) / 2;
  k.slab([at(r0, a), at(r1, a), at(r1, b), at(r0, b)], thick, p, { grain: [Math.cos(t), 0, Math.sin(t)] });
}

/** The arc whose ring of the width `deep` fills exactly `w` × `d`: the outer radius and half its angle. */
function arcOf(w: number, d: number, deep: number) {
  let [low, high] = [0.02, 1.5];
  for (let i = 0; i < 30; i++) { const t = (low + high) / 2; if ((w / 2) * Math.tan(t / 2) + deep * Math.cos(t) < d) low = t; else high = t; }
  return { r: w / 2 / Math.sin(low), half: low };
}

/** Loose stones in a cage of wire. */
function gabion(k: Kit, at: At, [w, h, d]: At, colour: string) {
  const grain = 0.13;
  const [nx, ny, nz] = [w, h, d].map((l) => Math.max(1, Math.round(l / grain))) as [number, number, number];
  k.box(at, [w - 0.1, h - 0.04, d - 0.1], paint.stone(colour));
  const stone = (x: number, y: number, z: number, [a, b, c]: At) => k.rock([at[0] + x, at[1] + y, at[2] + z], [a * k.random(1, 1.25), b * k.random(1, 1.15), c], paint.stone(colour));
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) stone(((i + 0.5) / nx - 0.5) * (w - 0.04), (j * h) / ny, s * (d / 2 - 0.055), [w / nx, h / ny, 0.09]);
    for (let i = 1; i < nz - 1; i++) for (const s of [-1, 1]) stone(s * (w / 2 - 0.055), (j * h) / ny, ((i + 0.5) / nz - 0.5) * d, [0.09, h / ny, d / nz]);
  }
  k.box(at, [w, h, d], paint.wire("#c5cacc"));
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.pole([at[0] + x * (w / 2 - 0.004), at[1], at[2] + z * (d / 2 - 0.004)], [at[0] + x * (w / 2 - 0.004), at[1] + h, at[2] + z * (d / 2 - 0.004)], 0.004, paint.galvanised(), { sides: 4, open: true });
}

/** A box of boards, steel or concrete with soil and plants. */
function plantBox(k: Kit, at: At, [w, h, d]: At, kind: "wood" | "corten" | "concrete", colour: string, plants: () => void) {
  if (kind === "wood") {
    const board = paint.wood(colour);
    for (const s of [-1, 1]) {
      k.wall([at[0] - w / 2 + 0.03, 0.03, at[2] + s * (d / 2 - 0.022)], [at[0] + w / 2 - 0.03, 0.03, at[2] + s * (d / 2 - 0.022)], h - 0.06, { lie: true, board: 0.1, gap: 0.006 }, board);
      k.wall([at[0] + s * (w / 2 - 0.022), 0.03, at[2] - d / 2 + 0.03], [at[0] + s * (w / 2 - 0.022), 0.03, at[2] + d / 2 - 0.03], h - 0.06, { lie: true, board: 0.1, gap: 0.006 }, board);
      for (const z of [-1, 1]) k.box([at[0] + s * (w / 2 - 0.028), 0, at[2] + z * (d / 2 - 0.028)], [0.056, h - 0.03, 0.056], board);
      k.box([at[0], h - 0.03, at[2] + s * (d / 2 - 0.035)], [w, 0.03, 0.07], board);
      k.box([at[0] + s * (w / 2 - 0.035), h - 0.031, at[2]], [0.07, 0.03, d - 0.142], board);
    }
  } else {
    const [wall, thick] = kind === "corten" ? [paint.rustedSteel(colour), 0.012] : [paint.concrete(colour), 0.05];
    for (const s of [-1, 1]) {
      k.box([at[0], 0, at[2] + s * (d / 2 - thick / 2)], [w, h, thick], wall);
      k.box([at[0] + s * (w / 2 - thick / 2), 0, at[2]], [thick, h, d - thick * 2], wall);
      if (kind === "corten") k.box([at[0], h - 0.012, at[2] + s * (d / 2 - 0.021)], [w - 0.026, 0.01, 0.04], wall);
    }
  }
  k.box([at[0], 0.02, at[2]], [w - 0.06, h - 0.07, d - 0.06], paint.soil());
  plants();
}

export const BUILDS = {
  /** Wooden slats between two cast sides that roll up into scrolls. */
  "cast-iron": define({ back: "slats" as "slats" | "none" | "rose", iron: "#3c3f3d", wood: "#a5672f" }, (k, { w, d, h }, s) => {
    const iron = paint.castIron(s.iron);
    const wood = paint.wood(s.wood);
    const seat = s.back === "none" ? h - 0.06 : seatOf(h) - 0.02;
    const x = w / 2 - 0.09;
    const front = d / 2 - 0.03;
    const place = (long: number) => {
      if (s.back === "slats") for (let i = 0; i < 6; i++) k.box([0, 0.075 + (i * (long - 0.09)) / 6, -0.028 - 0.012 * Math.sin((i / 5) * Math.PI)], [w, (long - 0.09) / 6 - 0.014, 0.024], wood);
      else {
        for (const y of [0.06, long - 0.05]) k.box([0, y, -0.03], [w, 0.05, 0.026], wood);
        const mid = (0.11 + long - 0.05) / 2;
        const r = (long - 0.16) / 2;
        const ring = (cx: number, q: number, thick: number) => k.tube(Array.from({ length: 14 }, (_, i): At => { const a = (i / 14) * Math.PI * 2; return [cx + Math.sin(a) * q, mid + Math.cos(a) * q, -0.018]; }), thick, iron, { sides: 5, closed: true });
        const count = Math.max(1, Math.round((w - 0.3) / (r * 2)));
        for (let c = 0; c < count; c++) {
          const cx = (c - (count - 1) / 2) * r * 2;
          ring(cx, r * 0.97, 0.009);
          if (c % 2 === 0) { ring(cx, r * 0.42, 0.008); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.beam([cx + Math.sin(a) * r * 0.42, mid + Math.cos(a) * r * 0.42, -0.018], [cx + Math.sin(a) * r, mid + Math.cos(a) * r, -0.018], [0.012, 0.012], iron); } }
          else for (const t of [-1, 1]) k.beam([cx - t * r * 0.68, mid - r * 0.68, -0.018 + t * 0.004], [cx + t * r * 0.68, mid + r * 0.68, -0.018 + t * 0.004], [0.014, 0.012], iron);
        }
      }
    };
    const rear = s.back === "none" ? -front : backrest(k, [d, h], { seat, lean: 0.24, thick: 0.052 }, (long) => { place(long); for (const t of [-1, 1]) k.box([t * x, 0, -0.054], [0.034, long * 0.985, 0.022], iron); });
    for (const t of [-1, 1]) {
      const a = t * x;
      k.tube([[a, 0.012, front], [a, seat * 0.3, front - 0.05], [a, seat * 0.7, front + 0.005], [a, seat - 0.012, front - 0.05]], 0.018, iron, { sides: 6, curve: 3 });
      k.tube([[a, 0.012, s.back === "none" ? -front : -d / 2 + 0.045], [a, seat * 0.35, rear + 0.05], [a, seat * 0.7, rear - 0.01], [a, seat - 0.012, rear + 0.04]], 0.018, iron, { sides: 6, curve: 3 });
      k.beam([a, seat - 0.014, front - 0.01], [a, seat - 0.014, rear - 0.02], [0.034, 0.026], iron);
      k.tube([[a, seat * 0.62, front - 0.03], [a, seat * 0.36, 0], [a, seat * 0.62, rear + 0.03]], 0.012, iron, { sides: 5, curve: 4 });
      scroll(k, a, [seat * 0.74, front - 0.11], 0.055, 0, 1, iron);
      scroll(k, a, [seat * 0.74, rear + 0.11], 0.055, Math.PI, -1, iron);
      for (const z of [front, s.back === "none" ? -front : -d / 2 + 0.045]) k.box([a, 0, z], [0.05, 0.016, 0.06], iron);
      if (s.back !== "none") {
        k.tube([[a, seat + 0.2, rear - 0.07], [a, seat + 0.225, rear + 0.12], [a, seat + 0.215, front - 0.08], [a, seat + 0.16, front - 0.02], [a, seat + 0.13, front - 0.06]], 0.017, iron, { sides: 6, curve: 3 });
        k.tube([[a, seat, front - 0.06], [a, seat + 0.1, front - 0.12], [a, seat + 0.215, front - 0.09]], 0.013, iron, { sides: 5, curve: 3 });
        scroll(k, a, [seat + 0.1, rear + 0.14], 0.07, -0.5, 1, iron);
      }
    }
    const deep = d / 2 - rear;
    for (let i = 0; i < 7; i++) k.box([0, seat - 0.004 - 0.014 * Math.sin((i / 6) * Math.PI), d / 2 - ((i + 0.5) * deep) / 7], [w, 0.026, deep / 7 - 0.012], wood);
    if (s.back === "none") { for (const t of [-1, 1]) k.beam([-w / 2, h - 0.014, t * (d / 2 - 0.02)], [w / 2, h - 0.014, t * (d / 2 - 0.02)], [0.04, 0.028], wood); for (const t of [-1, 1]) scroll(k, t * x, [seat - 0.1, 0], 0.05, Math.PI / 2, 1, iron); }
  }),

  /** A joined wooden bench with four posts, arms and a framed back. */
  joined: define({ back: "vertical" as "vertical" | "arched" | "cross" | "lattice" | "lutyens", wood: "#b08152", painted: false as boolean }, (k, { w, d, h }, s) => {
    const wood = s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
    const seat = seatOf(h);
    const t = 0.058;
    const x = w / 2 - t / 2;
    const arm = seat + 0.21;
    const front = d / 2 - t / 2 - 0.012;
    const wavy = s.back === "arched" || s.back === "lutyens";
    const rear = backrest(k, [d, h], { lean: 0.18, thick: t }, (long) => {
      const shoulder = wavy ? long * 0.74 : long;
      const top = (u: number) => {
        const q = Math.abs(u * 2);
        if (s.back === "arched") return shoulder + (long - shoulder) * Math.cos((q * Math.PI) / 2);
        return q < 0.3 ? long - 0.05 * long * (1 - Math.cos(q * 10)) * 0.5 : q < 0.62 ? shoulder + (long - shoulder) * 0.62 * (1 - ((q - 0.3) / 0.32) ** 2) : shoulder;
      };
      for (const e of [-1, 1]) k.box([e * x, -0.02, -t / 2], [t, shoulder + (wavy ? 0.01 : 0), t], wood);
      const inner = w - t * 2;
      const rail = 0.075;
      k.box([0, 0.05, -t / 2], [inner, 0.05, 0.034], wood);
      if (wavy) {
        const n = 20;
        const edge = Array.from({ length: n + 1 }, (_, i) => i / n - 0.5);
        k.slab([...edge.map((u): At => [u * inner, top(u), -t / 2]), ...edge.toReversed().map((u): At => [u * inner, top(u) - rail, -t / 2])], 0.036, wood, { grain: [1, 0, 0] });
      } else k.box([0, long - rail, -t / 2], [inner, rail, 0.036], wood);
      const [low, high] = [0.1, long - rail];
      if (s.back === "vertical" || wavy) {
        const count = Math.round(inner / 0.1);
        for (let i = 0; i < count; i++) { const u = (i + 0.5) / count - 0.5; k.box([u * inner, low, -t / 2], [0.045, (wavy ? top(u) - rail * 0.8 : high) - low, 0.018], wood); }
      } else if (s.back === "cross") {
        const count = Math.max(2, Math.round(w / 0.62));
        for (let i = 0; i < count; i++) {
          const [a, b] = [-inner / 2 + (i * inner) / count, -inner / 2 + ((i + 1) * inner) / count];
          if (i) k.box([a, low, -t / 2], [0.05, high - low, 0.036], wood);
          k.beam([a + 0.02, low, -t / 2 + 0.008], [b - 0.02, high, -t / 2 + 0.008], [0.016, 0.042], wood);
          k.beam([b - 0.02, low, -t / 2 - 0.008], [a + 0.02, high, -t / 2 - 0.008], [0.016, 0.042], wood);
          k.box([(a + b) / 2, (low + high) / 2 - 0.035, -t / 2], [0.07, 0.07, 0.04], wood);
        }
      } else {
        const tall = high - low;
        const count = Math.round(inner / 0.13);
        const run = tall * 0.9;
        for (const way of [-1, 1]) for (let i = -8; i < count; i++) {
          const a = -inner / 2 + (i + 0.5) * (inner / count);
          const clip = (px: number) => Math.max(-inner / 2, Math.min(inner / 2, px));
          const [p, q] = [clip(a), clip(a + run)];
          if (q - p < 0.03) continue;
          const y = (px: number) => low + ((px - a) / run) * tall;
          k.beam([way * p, y(p), -t / 2 + way * 0.006], [way * q, y(q), -t / 2 + way * 0.006], [0.012, 0.024], wood);
        }
      }
    });
    for (const e of [-1, 1]) {
      k.box([e * x, 0, rear - t / 2], [t, seat + 0.012, t], wood);
      k.box([e * x, 0, front], [t, arm - 0.03, t], wood);
      k.beam([e * x, arm - 0.014, rear - 0.045], [e * x, arm - 0.014, d / 2 - (s.back === "lutyens" ? 0.05 : 0)], [0.075, 0.03], wood);
      if (s.back === "lutyens") k.pole([e * x - 0.037, arm - 0.03, d / 2 - 0.046], [e * x + 0.037, arm - 0.03, d / 2 - 0.046], 0.046, wood, { sides: 12, ends: paint.logEnd() });
      k.beam([e * x, seat - 0.055, rear], [e * x, seat - 0.055, front], [0.034, 0.07], wood);
      k.beam([e * x, 0.13, rear], [e * x, 0.13, front], [0.028, 0.045], wood);
    }
    k.beam([-x, seat - 0.055, front], [x, seat - 0.055, front], [0.03, 0.075], wood);
    k.beam([-x, seat - 0.055, rear - 0.02], [x, seat - 0.055, rear - 0.02], [0.03, 0.075], wood);
    k.beam([-x, 0.13, (front + rear) / 2], [x, 0.13, (front + rear) / 2], [0.028, 0.045], wood);
    k.deck([0, seat - 0.018, (d / 2 + rear) / 2 - 0.004], [w - t * 2 - 0.004, d / 2 - rear - 0.02], { board: 0.06, gap: 0.012, thick: 0.024 }, wood);
  }),

  /** A seat of planks on two bent, crossed, thin or cast legs. */
  "plank-seat": define({ legs: "loop" as "loop" | "cross" | "hairpin" | "concrete" | "trestle", planks: 3, back: false as boolean, wood: "#a8713f", leg: "#33383d" }, (k, { w, d, h }, s) => {
    const thick = s.planks > 4 ? 0.032 : 0.055;
    const seat = s.back ? seatOf(h) : h;
    const under = seat - thick;
    const wood = s.legs === "trestle" ? paint.roughWood(s.wood) : paint.wood(s.wood);
    const x = w / 2 - Math.min(0.26, w * 0.17);
    const lean = 0.24;
    let rear = -d / 2;
    if (s.back) rear = backrest(k, [d, h], { seat, lean, thick: 0.05 }, (long) => {
      const rows = s.planks > 4 ? 4 : 2;
      const free = long - 0.13;
      for (let i = 0; i < rows; i++) k.box([0, 0.13 + (i * free) / rows, -0.022], [w, free / rows - 0.02, thick * 0.8], wood);
      for (const e of [-1, 1]) if (s.legs === "concrete") k.slab([[e * x, -0.06, -0.05], [e * x, -0.06, -0.14], [e * x, long - 0.03, -0.05], [e * x, long - 0.03, -0.044]], 0.08, paint.concrete(s.leg)); else k.box([e * x, -0.09, -0.047], [0.06, long + 0.05, 0.01], paint.metal(s.leg));
    });
    const [front, deep] = [d / 2, d / 2 - rear];
    const mid = (front + rear) / 2;
    k.deck([0, under, mid], [w, deep], { board: deep / s.planks - 0.012, gap: 0.012, thick }, wood);
    const metal = paint.metal(s.leg);
    for (const e of [-1, 1]) {
      const a = e * x;
      const [f, b] = [front - 0.05, s.back ? -d / 2 + 0.03 : rear + 0.05];
      if (s.legs === "loop") {
        for (const [p, q] of [[[a, 0.006, f], [a, 0.006, b]], [[a, 0, f - 0.006], [a, under, f - 0.006]], [[a, 0, b + 0.006], [a, under, (s.back ? rear : b) + 0.006]], [[a, under - 0.006, f], [a, under - 0.006, rear + 0.02]]] as [At, At][]) k.beam(p, q, p[1] === q[1] ? [0.08, 0.012] : [0.08, 0.012], metal, 0);
        
      } else if (s.legs === "cross") {
        for (const way of [-1, 1]) k.beam([a + way * 0.021, 0, mid + way * (deep / 2 - 0.05)], [a + way * 0.021, under - 0.008, mid - way * (deep / 2 - 0.07)], [0.04, 0.05], metal);
        k.beam([a, under - 0.005, f - 0.02], [a, under - 0.005, rear + 0.07], [0.09, 0.01], metal);
        k.pole([a - 0.05, under / 2, mid], [a + 0.05, under / 2, mid], 0.014, paint.steel(), { sides: 8 });
      } else if (s.legs === "hairpin") {
        for (const z of [f - 0.02, rear + 0.07]) {
          const out = z > mid ? 1 : -1;
          const foot: At = [a + e * 0.07, 0.01, z + out * 0.035];
          for (const [p, q] of [[-0.07, 0], [0.05, -out * 0.1], [0.05, out * 0.02]] as const) k.pole([a + e * p, under, z + q], foot, 0.008, metal, { sides: 6 });
          k.lathe([foot[0], 0, foot[2]], [[0.014, 0], [0.014, 0.02], [0, 0.026]], metal, { sides: 6 });
          k.box([a, under - 0.005, z - out * 0.03], [0.16, 0.005, 0.15], metal);
        }
      } else if (s.legs === "concrete") {
        const cast = paint.concrete(s.leg);
        k.slab([[a, 0, f], [a, 0, b - 0.02], [a, 0.07, b], [a, under * 0.55, mid - 0.09], [a, under, rear - 0.02], [a, under, f + 0.02], [a, under - 0.06, f + 0.01], [a, under * 0.55, mid + 0.09], [a, 0.07, f - 0.02]], 0.085, cast);
      } else {
        k.beam([a, under - 0.03, rear + 0.03], [a, under - 0.03, f + 0.02], [0.07, 0.06], wood);
        for (const way of [-1, 1]) k.beam([a, 0, mid + way * (deep / 2 - 0.04)], [a, under - 0.06, mid + way * deep * 0.12], [0.06, 0.09], wood);
        k.beam([a, under * 0.42, mid - deep * 0.36], [a, under * 0.42, mid + deep * 0.36], [0.045, 0.07], wood);
      }
    }
    if (s.legs === "trestle") { k.beam([-x - 0.12, under * 0.42, mid], [x + 0.12, under * 0.42, mid], [0.035, 0.08], wood); for (const e of [-1, 1]) k.beam([e * (x + 0.05), under * 0.42 - 0.07, mid], [e * (x + 0.05), under * 0.42 + 0.07, mid], [0.03, 0.02], wood); }
    for (const e of [-1, 1]) for (let i = 0; i < s.planks; i++) k.pole([e * x, seat - 0.002, rear + ((i + 0.5) * deep) / s.planks], [e * x, seat + 0.002, rear + ((i + 0.5) * deep) / s.planks], 0.009, paint.steel(), { sides: 5 });
    if (s.planks < 5) for (const e of [-1, 0, 1]) k.beam([e * x * 0.55, under - 0.012, rear + 0.05], [e * x * 0.55, under - 0.012, front - 0.05], [0.07, 0.022], wood);
  }),

  /** Half a trunk on stumps, or a trunk with the seat cut out of it. */
  trunk: define({ form: "half" as "half" | "back" | "carved", wood: "#cf9f66" }, (k, { w, d, h }, s) => {
    const [bark, inside, end] = [paint.bark(), paint.roughWood(s.wood), paint.logEnd()];
    const half = (y: number, z: number, long: number, r: number, turn: number, from: number, to: number) => k.within([0, y, z], [turn, 0, 0], () => {
      const n = 10;
      const rim = Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = from + ((to - from) * i) / n; return [Math.sin(a) * r, Math.cos(a) * r]; });
      const shape = (e: number, grow: number) => rim.map(([p, q]): At => [e, q * grow, p * grow]);
      k.sheet((u, v) => { const a = to + (from - to) * v; const bump = 1 + 0.035 * Math.sin(u * 17 + a * 2) + 0.02 * Math.sin(u * 41); return [(u - 0.5) * long, Math.cos(a) * r * bump, Math.sin(a) * r * bump]; }, bark, { parts: [14, n] });
      k.slab([[-long / 2, rim[0]![1], rim[0]![0]], [long / 2, rim[0]![1], rim[0]![0]], [long / 2, rim[n]![1], rim[n]![0]], [-long / 2, rim[n]![1], rim[n]![0]]], 0.012, inside, { grain: [1, 0, 0] });
      for (const e of [-1, 1]) k.slab(shape((e * long) / 2, 0.985), 0.012, end);
    });
    if (s.form === "carved") {
      const rz = d / 2 / 1.02;
      const ry = h / (1 + Math.cos(Math.asin((d * 0.2) / rz)));
      const seat = Math.min(0.42, h * 0.52);
      const back = -d * 0.2;
      const n = 14;
      const end0 = w / 2;
      const start = Math.acos((seat - ry) / ry);
      const stop = Math.PI * 2 - Math.asin(-back / rz);
      const skin = (a: number): [number, number] => [ry + Math.cos(a) * ry, Math.sin(a) * rz];
      const rim = Array.from({ length: n + 1 }, (_, i) => start + ((stop - start) * i) / n);
      k.sheet((u, v) => { const [y, z] = skin(stop + (start - stop) * v); return [(u - 0.5) * w, y, z * (1 + 0.02 * Math.sin(u * 19 + v * 5))]; }, bark, { parts: [16, n] });
      for (const e of [-1, 1]) k.slab([...rim.map((a): At => [e * end0, ...skin(a)]), [e * end0, seat, back]], 0.012, end);
      const front = skin(start)[1];
      k.slab([[-end0, seat, front], [end0, seat, front], [end0, seat, back], [-end0, seat, back]], 0.015, inside, { grain: [1, 0, 0] });
      k.slab([[-end0, seat, back], [end0, seat, back], [end0, skin(stop)[0], back], [-end0, skin(stop)[0], back]], 0.015, inside, { grain: [1, 0, 0] });
      for (const e of [-0.32, 0.32]) for (const z of [-1, 1]) k.rock([e * w, 0, z * d * 0.27], [0.34, 0.16, 0.2], paint.stone());
      return;
    }
    const seat = s.form === "back" ? seatOf(h) : h;
    const deep = s.form === "back" ? d * 0.74 : d;
    const r = deep / 2 / 1.05;
    const z = d / 2 - deep / 2;
    half(seat, z, w, r, 0, Math.PI / 2, Math.PI * 1.5);
    for (const e of [-1, 1]) {
      const x = e * (w / 2 - 0.27);
      const thick = Math.min(0.15, r * 0.62);
      k.pole([x, 0, z], [x, seat - r * 0.84, z], [thick * 1.12, thick], bark, { sides: 11, ends: end });
      if (s.form === "back") k.pole([x, 0, -d / 2 + 0.2], [x, h - 0.12, -d / 2 + 0.05], [0.05, 0.036], bark, { sides: 8, ends: end });
    }
    if (s.form === "back") {
      const slab = Math.min(0.13, (h - seat) * 0.36);
      half(h - slab, -d / 2 + slab * 1.06, w * 0.96, slab, Math.PI / 2 - 0.16, Math.PI / 2, Math.PI * 1.5);
    }
  }),

  /** A ring around the trunk of a tree, with or without a back that leans on it. */
  "round-tree": define({ sides: 6, back: true as boolean, half: false as boolean, wood: "#b98450", leg: "#33383d" }, (k, { w, d, h }, s) => {
    const seat = s.back ? seatOf(h) : h;
    const smooth = s.sides > 8;
    const wood = paint.wood(s.wood);
    const outer = s.half ? Math.min(w / 2, d) : Math.min(w, d) / 2;
    const deep = Math.min(0.42, outer * 0.58);
    const flat = Math.cos(Math.PI / s.sides);
    const [sx, sz] = [w / 2 / outer, (s.half ? d : d / 2) / outer / (s.sides === 6 ? flat : 1)];
    const parts = s.half ? s.sides / 2 : s.sides;
    k.within([0, 0, s.half ? -d / 2 : 0], 0, () => {
      const turn = s.half ? Math.PI / 2 : 0;
      const step = (Math.PI * 2) / s.sides;
      const grow = s.sides === 4 ? 1 / flat : 1;
      const rows = 4;
      const [r1, r0] = [outer * grow, (outer - deep) * grow];
      const at = (r: number, a: number, y: number): At => [Math.sin(a) * r, y, Math.cos(a) * r];
      for (let i = 0; i < parts; i++) {
        const [a, b] = [i * step - turn + (s.half ? 0 : step / 2), (i + 1) * step - turn + (s.half ? 0 : step / 2)];
        const m = (a + b) / 2;
        const trim = smooth ? 0.004 : 0.002;
        for (let q = 0; q < rows; q++) {
          const [p0, p1] = [r0 + ((r1 - r0) * q) / rows + 0.005, r0 + ((r1 - r0) * (q + 1)) / rows - 0.005 + (q === rows - 1 ? 0.005 : 0)];
          k.slab([at(p0, a + trim, seat), at(p1, a + trim, seat), at(p1, b - trim, seat), at(p0, b - trim, seat)], 0.032, wood, { grain: [Math.cos(m), 0, -Math.sin(m)] });
        }
        if (smooth && i % 2) continue;
        const legs = smooth ? [m] : [a];
        for (const t of legs) {
          const metal = smooth ? paint.metal(s.leg) : wood;
          const size: [number, number] = smooth ? [0.03, 0.03] : [0.06, 0.06];
          k.beam(at(r1 * 0.93, t, 0), at(r1 * 0.93, t, seat - 0.032), size, metal);
          k.beam(at(r0 * 1.12, t, 0), at(r0 * 1.12, t, seat - 0.032), size, metal);
          k.beam(at(r1 * 0.95, t, seat - 0.057), at(r0 * 1.04, t, seat - 0.057), [size[0] * 0.8, 0.05], metal);
          if (smooth) k.beam(at(r1 * 0.93, t, 0.02), at(r0 * 1.12, t, 0.02), [0.03, 0.012], metal);
        }
        if (s.back) {
          const lean = 0.09;
          const high = h - seat;
          for (let q = 0; q < 3; q++) {
            const [y0, y1] = [seat + 0.09 + (q * (high - 0.13)) / 3, seat + 0.09 + ((q + 1) * (high - 0.13)) / 3 - 0.018];
            const r = (y: number) => r0 * 1.03 - lean * ((y - seat) / high);
            k.slab([at(r(y0), a + 0.004, y0), at(r(y0), b - 0.004, y0), at(r(y1), b - 0.004, y1), at(r(y1), a + 0.004, y1)], 0.022, wood);
          }
          k.beam(at(r0 * 1.0, a, seat - 0.05), at(r0 * 1.0 - lean - 0.01, a, h - 0.03), [0.05, 0.05], wood);
          const cap = r0 * 1.03 - lean;
          k.slab([at(cap - 0.07, a, h), at(cap + 0.03, a, h), at(cap + 0.03, b, h), at(cap - 0.07, b, h)], 0.028, wood, { grain: [Math.cos(m), 0, -Math.sin(m)] });
        }
      }
      if (s.half) for (const e of [-1, 1]) for (const r of [r1 * 0.93, r0 * 1.12]) k.box([e * r, 0, 0.03], [0.03, seat - 0.033, 0.03], paint.metal(s.leg));
    }, [sx, 1, sz]);
  }),

  /** A part of a ring that looks to its middle. */
  curved: define({ base: "concrete" as "concrete" | "gabion" | "steel", back: false as boolean, wood: "#b98450", colour: "#c4c1ba" }, (k, { w, d, h }, s) => {
    const seat = s.back ? seatOf(h) : h;
    const deep = Math.min(s.back ? 0.5 : 0.46, d * 0.7);
    const { r, half } = arcOf(w, d, deep);
    const middle = r - d / 2;
    const n = Math.max(8, Math.round((half * 2 * r) / (s.base === "gabion" ? 0.4 : 0.11)));
    const wood = paint.wood(s.wood);
    const at = (q: number, t: number, y: number): At => [Math.sin(t) * q, y, middle - Math.cos(t) * q];
    const inner = r - deep;
    if (s.base === "gabion") {
      const parts = Math.max(3, Math.round((half * 2 * r) / 0.62));
      for (let i = 0; i < parts; i++) {
        const t = -half + ((i + 0.5) * 2 * half) / parts;
        const [x, , z] = at(r - deep / 2, t, 0);
        k.within([x, 0, z], -t, () => {
          const long = ((2 * half) / parts) * (r - deep / 2);
          k.box([0, 0, 0], [long - 0.03, seat - 0.05, deep - 0.16], paint.stone(s.colour));
          const m = Math.round(long / 0.15);
          for (let a = 0; a < m; a++) for (let b = 0; b < 3; b++) for (const e of [-1, 1]) k.rock([((a + 0.5) / m - 0.5) * (long - 0.02), (b * (seat - 0.05)) / 3, e * (deep / 2 - 0.085)], [(long / m) * k.random(1.02, 1.2), ((seat - 0.05) / 3) * k.random(1, 1.12), 0.1], paint.stone(s.colour));
          for (const e of [-1, 1]) k.box([0, 0, e * (deep / 2 - 0.022)], [long, seat - 0.045, 0.003], paint.wire());
        });
      }
      for (let q = 0; q < 3; q++) for (let i = 0; i < 16; i++) { const [a, b] = [-half + (i * half) / 8, -half + ((i + 1) * half) / 8]; ringPart(k, middle, [inner + (q * deep) / 3 + (q ? 0.005 : 0), inner + ((q + 1) * deep) / 3 - (q < 2 ? 0.005 : 0)], [a, b], seat, 0.045, wood); }
      return;
    }
    for (let i = 0; i < n; i++) {
      const [a, b] = [-half + (i * 2 * half) / n, -half + ((i + 1) * 2 * half) / n];
      const gap = 0.007 / r;
      const m = (a + b) / 2;
      const [p, q] = [inner, r - (s.back ? 0.07 : 0)];
      k.slab([at(p, a + gap, seat), at(q, a + gap, seat), at(q, b - gap, seat), at(p, b - gap, seat)], 0.036, wood, { grain: [Math.sin(m), 0, -Math.cos(m)] });
      if (s.back) k.within(at(r - 0.075, m, seat + 0.06), [0, -m, 0], () => k.box([0, 0, 0], [(2 * half * r) / n - 0.022, h - seat - 0.06, 0.024], wood, { turn: [-0.12, 0, 0], grain: "y" }));
    }
    if (s.base === "concrete") for (let i = 0; i < 14; i++) { const [a, b] = [-half * 0.97 + (i * 2 * half * 0.97) / 14, -half * 0.97 + ((i + 1) * 2 * half * 0.97) / 14]; ringPart(k, middle, [inner + 0.05, r - 0.05], [a, b], seat - 0.036, seat - 0.036, paint.concrete(s.colour)); }
    else {
      const metal = paint.metal(s.colour);
      for (let i = 0; i < 5; i++) {
        const t = -half * 0.9 + (i * half * 1.8) / 4;
        k.beam(at(inner + 0.05, t, 0.006), at(r - 0.03, t, 0.006), [0.06, 0.012], metal);
        k.beam(at(inner + 0.05, t, 0), at(inner + 0.05, t, seat - 0.037), [0.05, 0.03], metal);
        k.beam(at(r - 0.09, t, 0), at(r - 0.09, t, seat - 0.037), [0.05, 0.03], metal);
        if (s.back) k.beam(at(r - 0.095, t, seat - 0.04), at(r - 0.02, t, h - 0.05), [0.04, 0.012], metal);
      }
      const rail = (q: number, y: number, thick: number) => k.tube(Array.from({ length: 13 }, (_, i) => at(q, -half + (i * half) / 6, y)), thick, metal, { sides: 5 });
      rail(inner + 0.05, seat - 0.055, 0.016); rail(r - 0.09, seat - 0.055, 0.016);
      if (s.back) { rail(r - 0.105, seat + 0.14, 0.01); rail(r - 0.055, h - 0.07, 0.01); }
    }
  }),

  /** A heavy base of stone, brick, gravel cages or beams under a seat. */
  mass: define({ base: "granite" as "granite" | "gabion" | "brick" | "cast" | "sleepers", back: false as boolean, colour: "#aaa69e", wood: "#a8713f" }, (k, { w, d, h }, s) => {
    const seat = s.back ? seatOf(h) : h;
    const wood = paint.wood(s.wood);
    if (s.base === "granite") {
      const stone = paint.stone(s.colour);
      const slab = 0.12;
      const deep = s.back ? d - 0.1 : d;
      const z = (d - deep) / 2;
      const n = 12;
      const edge = Array.from({ length: n }, (_, i): At => { const a = ((i + 0.5) / n) * Math.PI * 2; const p = (v: number) => Math.sign(v) * Math.min(1, Math.abs(v) * 1.28); const out = i % 3 ? 1 : 0.985; return [p(Math.cos(a)) * (w / 2) * out, seat, z - p(Math.sin(a)) * (deep / 2) * out]; });
      k.slab(edge, slab, stone);
      k.slab(edge.map(([x, , pz]): At => [x * 0.985, seat - slab * 0.35, z + (pz - z) * 0.97]), slab * 0.6, stone);
      for (const e of [-1, 1]) { k.rock([e * w * 0.31, -0.04, z], [0.4, seat - slab + 0.1, deep * 0.94], stone, true); k.box([e * w * 0.31, 0, z], [0.22, seat - slab, deep * 0.7], stone); }
      if (s.back) backrest(k, [d, h], { seat: seat - 0.02, lean: 0.1, thick: 0.1 }, (long) => k.slab(([[-0.47, 0], [0.47, 0], [0.5, 0.45], [0.43, 0.86], [0.2, 0.97], [-0.08, 1], [-0.33, 0.93], [-0.46, 0.74], [-0.5, 0.35]] as const).map(([p, q]): At => [p * w * 0.96, q * long, -0.05]), 0.1, stone));
      return;
    }
    if (s.base === "gabion") {
      const wide = Math.min(0.62, w * 0.34);
      for (const e of [-1, 1]) gabion(k, [e * (w / 2 - wide / 2), 0, 0], [wide, seat - 0.05, d], s.colour);
      k.deck([0, seat - 0.05, 0], [w - 0.06, d - 0.03], { board: 0.1, gap: 0.01, thick: 0.05 }, wood);
      for (const z of [-1, 1]) k.beam([-w / 2 + wide, seat - 0.075, z * d * 0.28], [w / 2 - wide, seat - 0.075, z * d * 0.28], [0.05, 0.05], wood);
      return;
    }
    if (s.base === "brick") {
      const brick = paint.redBrick();
      const deep = s.back ? d - 0.1 : d;
      const z = (d - deep) / 2;
      const pier = 0.26;
      for (const e of [-1, 1]) {
        k.box([e * (w / 2 - pier / 2), 0, z], [pier, seat + 0.14, deep], brick);
        k.box([e * (w / 2 - pier / 2), seat + 0.14, z], [pier, 0.045, deep], paint.concrete(s.colour));
        k.box([e * (w / 2 - pier / 2) , seat + 0.185, z], [pier - 0.05, 0.012, deep - 0.05], paint.concrete(s.colour));
      }
      if (s.back) { k.box([0, 0, -d / 2 + 0.06], [w, h - 0.05, 0.12], brick); k.box([0, h - 0.05, -d / 2 + 0.08], [w, 0.05, 0.16], paint.concrete(s.colour)); }
      const back = s.back ? -d / 2 + 0.125 : -d / 2 + 0.03;
      k.deck([0, seat - 0.04, (d / 2 - 0.03 + back) / 2], [w - pier * 2 - 0.004, d / 2 - 0.03 - back], { board: 0.09, gap: 0.01, thick: 0.04 }, wood);
      for (const e of [-1, 0, 1]) k.box([e * (w / 2 - pier - 0.05), seat - 0.09, (d / 2 - 0.06 + back) / 2], [0.06, 0.05, d / 2 - 0.1 - back], wood);
      if (s.back) for (let i = 0; i < 14; i++) k.box([((i + 0.5) / 14 - 0.5) * (w - 0.02), h - 0.125, -d / 2 + 0.075], [(w - 0.02) / 14 - 0.012, 0.075, 0.12], paint.stone("#b0583f"));
      return;
    }
    if (s.base === "cast") {
      const cast = paint.concrete(s.colour);
      const t = 0.09;
      const deep = s.back ? d - 0.02 : d;
      const c = 0.035;
      const ring = ([x0, x1, y0, y1]: readonly number[], z: number): At[] => [[x0! + c, y0!, z], [x1! - c, y0!, z], [x1!, y0! + c, z], [x1!, y1! - c, z], [x1! - c, y1!, z], [x0! + c, y1!, z], [x0!, y1! - c, z], [x0!, y0! + c, z]];
      const [out, hole] = [ring([-w / 2, w / 2, 0, seat], 0), ring([-w / 2 + t, w / 2 - t, t * 0.7, seat - t], 0)];
      const z = (d - deep) / 2;
      const flat = (p: At, side: number): At => [p[0], p[1], z + side * (deep / 2)];
      out.forEach((p, i) => { const j = (i + 1) % 8; const [q, a, b] = [out[j]!, hole[i]!, hole[j]!]; k.within([0, 0, z], 0, () => k.slab([p, q, b, a], deep, cast)); void flat; });
      const inlay = s.back ? 0.72 : 0.94;
      k.deck([s.back ? -w * (1 - inlay) * 0.4 : 0, seat - 0.022, z], [w * inlay - 0.1, deep - 0.08], { board: 0.05, gap: 0.012, thick: 0.03, along: "z" }, wood);
      if (s.back) k.within([-w * 0.1, 0, 0], 0, () => { backrest(k, [d, h], { seat, lean: 0.16, thick: 0.05 }, (long) => { for (let i = 0; i < 3; i++) k.box([0, 0.1 + (i * (long - 0.1)) / 3, -0.02], [w * 0.62, (long - 0.1) / 3 - 0.014, 0.03], wood); for (const e of [-1, 1]) k.box([e * w * 0.22, -0.02, -0.044], [0.05, long, 0.012], paint.metal()); }); });
      return;
    }
    const beam = paint.roughWood(s.wood);
    const rows = 3;
    const high = seat / rows;
    const deep = s.back ? d - 0.12 : d;
    const z = (d - deep) / 2;
    const thick = deep / 2;
    for (const row of [0, 1]) for (const e of [-1, 1]) for (const m of row ? [0] : [-1, 1]) {
      if (row) k.box([e * (w / 2 - 0.26), high, z], [0.24, high - 0.004, deep - 0.02], beam, { grain: "z" });
      else k.box([e * (w / 2 - 0.3), 0, z + m * (deep / 4)], [0.5, high - 0.004, thick - 0.03], beam);
    }
    for (const m of [-1, 1]) k.box([0, high * 2, z + m * (deep / 4)], [w - (m > 0 ? 0 : 0.05), high, thick - 0.008], beam);
    if (s.back) for (let i = 0; i < 2; i++) k.box([i * 0.03, seat - high * 0.5 + (i * (h - seat + high * 0.5)) / 2, -d / 2 + 0.065], [w * (0.94 - i * 0.07), (h - seat + high * 0.5) / 2 - 0.005, 0.13], beam);
    for (const e of [-1, 1]) for (const m of [-1, 1]) { k.box([e * (w / 2 - 0.26), seat, z + m * (deep / 4)], [0.07, 0.006, 0.07], paint.rustedSteel()); k.pole([e * (w / 2 - 0.26), seat, z + m * (deep / 4)], [e * (w / 2 - 0.26), seat + 0.014, z + m * (deep / 4)], 0.018, paint.rustedSteel(), { sides: 6 }); }
  }),

  /** Boxes with plants that carry the seat. */
  planters: define({ layout: "both" as "both" | "corner" | "trellis", box: "wood" as "wood" | "corten" | "concrete", wood: "#b98450", colour: "#b98450", plant: "lavender" as "lavender" | "grass" | "box" }, (k, { w, d, h }, s) => {
    const seat = SEAT;
    const wood = paint.wood(s.wood);
    const wide = Math.min(0.5, w * 0.27);
    const tall = 0.55;
    const plantAt = (x: number, z: number, high: number) => k.plant([x, tall - 0.06, z], s.plant, { spread: Math.min(0.5, wide * 1.02), height: high });
    const bench = (x0: number, x1: number, z0: number, z1: number, along: "x" | "z") => {
      k.deck([(x0 + x1) / 2, seat - 0.036, (z0 + z1) / 2], [x1 - x0, z1 - z0], { board: 0.085, gap: 0.01, thick: 0.036, along }, wood);
      const [sx, sz] = [x1 - x0, z1 - z0];
      for (const t of [0.12, 0.88]) k.beam(along === "x" ? [x0, seat - 0.075, z0 + sz * t] : [x0 + sx * t, seat - 0.075, z0], along === "x" ? [x1, seat - 0.075, z0 + sz * t] : [x0 + sx * t, seat - 0.075, z1], [0.04, 0.075], wood);
    };
    if (s.layout === "corner") {
      const arm = Math.min(0.46, d * 0.36);
      plantBox(k, [-w / 2 + wide / 2, 0, -d / 2 + wide / 2], [wide, tall, wide], s.box, s.colour, () => plantAt(-w / 2 + wide / 2, -d / 2 + wide / 2, h - tall + 0.06));
      bench(-w / 2 + wide + 0.002, w / 2, -d / 2 + 0.02, -d / 2 + 0.02 + arm, "x");
      bench(-w / 2 + 0.02, -w / 2 + 0.02 + arm, -d / 2 + wide + 0.002, d / 2, "z");
      for (const [x, z, a, b] of [[w / 2 - 0.09, -d / 2 + 0.02 + arm / 2, 0.06, arm - 0.03], [-w / 2 + 0.02 + arm / 2, d / 2 - 0.09, arm - 0.03, 0.06]] as const) k.box([x, 0, z], [a, seat - 0.037, b], wood);
      return;
    }
    const deep = s.layout === "trellis" ? d - 0.04 : d;
    const z = (d - deep) / 2;
    for (const e of [-1, 1]) plantBox(k, [e * (w / 2 - wide / 2), 0, z], [wide, tall, deep], s.box, s.colour, () => { for (const t of deep > 0.62 ? [-1, 1] : [0]) plantAt(e * (w / 2 - wide / 2), z + t * deep * 0.22, s.layout === "trellis" ? 0.42 : h - tall + 0.06); });
    bench(-w / 2 + wide + 0.002, w / 2 - wide - 0.002, z - deep / 2 + 0.04, z + deep / 2 - 0.03, "x");
    if (s.layout === "trellis") {
      const back = -d / 2 + 0.02;
      for (const x of [-w / 2 + 0.025, -w / 2 + wide, w / 2 - wide, w / 2 - 0.025]) k.box([x, 0, back], [0.045, h - 0.03, 0.036], wood);
      k.box([0, h - 0.03, back], [w, 0.03, 0.04], wood);
      const [low, high] = [tall + 0.03, h - 0.04];
      const rows = Math.round((high - low) / 0.16);
      for (let i = 0; i <= rows; i++) k.box([0, low + (i * (high - low - 0.022)) / rows, back + 0.012], [w - 0.03, 0.022, 0.012], wood);
      const cols = Math.round(w / 0.16);
      for (let i = 1; i < cols; i++) k.box([(i / cols - 0.5) * w, low - (Math.abs(i / cols - 0.5) * w < w / 2 - wide ? 0.05 : 0), back - 0.002], [0.022, high - low, 0.012], wood);
      for (const e of [-1, 1]) k.plant([e * (w / 2 - wide / 2), tall - 0.05, back + 0.13], "trailing", { spread: 0.3, height: h - tall - 0.25 });
    }
  }),

  /** A box with a lid to sit on. */
  chest: define({ body: "boards" as "boards" | "plastic" | "rattan", back: false as boolean, colour: "#b98450", soft: "#d8cfbe" }, (k, { w, d, h }, s) => {
    const seat = s.back ? seatOf(h) : h;
    const deep = s.back ? d - 0.07 : d;
    const z = (d - deep) / 2;
    const lid = s.body === "rattan" ? seat - 0.1 : seat;
    if (s.body === "boards") {
      const wood = paint.paintedWood(s.colour);
      const top = paint.wood("#a8713f");
      k.box([0, 0.05, z], [w - 0.1, lid - 0.09, deep - 0.1], wood);
      for (const e of [-1, 1]) {
        k.wall([-w / 2 + 0.07, 0.06, z + e * (deep / 2 - 0.04)], [w / 2 - 0.07, 0.06, z + e * (deep / 2 - 0.04)], lid - 0.1, { board: 0.09, thick: 0.02 }, wood);
        k.wall([e * (w / 2 - 0.04), 0.06, z - deep / 2 + 0.07], [e * (w / 2 - 0.04), 0.06, z + deep / 2 - 0.07], lid - 0.1, { board: 0.09, thick: 0.02 }, wood);
        for (const f of [-1, 1]) k.box([e * (w / 2 - 0.045), 0, z + f * (deep / 2 - 0.045)], [0.07, s.back ? seat + 0.22 : lid - 0.04, 0.07], wood);
        for (const y of [0.05, lid - 0.105]) k.box([0, y, z + e * (deep / 2 - 0.026)], [w - 0.16, 0.06, 0.016], wood);
        k.box([e * w * 0.3, lid - 0.06, z + deep / 2 - 0.012], [0.03, 0.05, 0.02], paint.galvanised());
        if (s.back) k.box([e * (w / 2 - 0.045), seat + 0.22, z], [0.09, 0.028, deep], top);
      }
      k.deck([0, lid - 0.038, z], [s.back ? w - 0.17 : w, deep], { board: 0.13, gap: 0.004, thick: 0.034 }, top);
      if (s.back) {
        k.wall([-w / 2 + 0.08, seat, -d / 2 + 0.05], [w / 2 - 0.08, seat, -d / 2 + 0.05], h - seat - 0.03, { board: 0.09, thick: 0.02 }, wood);
        for (const e of [-1, 1]) k.box([e * (w / 2 - 0.045), seat, -d / 2 + 0.05], [0.075, h - seat - 0.03, 0.06], wood);
        k.box([0, h - 0.03, -d / 2 + 0.05], [w, 0.03, 0.1], top);
      }
      return;
    }
    if (s.body === "plastic") {
      const [body, cover] = [paint.plastic(s.colour), paint.plastic(s.soft)];
      k.box([0, 0, z], [w - 0.09, lid - 0.07, deep - 0.09], body);
      for (let i = 0; i < 4; i++) for (const e of [-1, 1]) { const y = 0.02 + (i * (lid - 0.1)) / 4; k.box([0, y, z + e * (deep / 2 - 0.036)], [w - 0.14, (lid - 0.1) / 4 - 0.012, 0.018], body); k.box([e * (w / 2 - 0.036), y, z], [0.018, (lid - 0.1) / 4 - 0.012, deep - 0.14], body); }
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - 0.05), 0, z + b * (deep / 2 - 0.05)], [0.075, lid - 0.075, 0.075], cover);
      const plate = (grow: number, y: number, t: number) => { const c = 0.05; const [x, q] = [w / 2 - grow, deep / 2 - grow]; k.slab([[x - c, y, q], [x, y, q - c], [x, y, -q + c], [x - c, y, -q], [-x + c, y, -q], [-x, y, -q + c], [-x, y, q - c], [-x + c, y, q]].map(([a, b, e]): At => [a!, b!, z + e!]), t, cover); };
      plate(0, lid - 0.02, 0.055); plate(0.025, lid, 0.022);
      for (let i = 0; i < 5; i++) k.box([0, lid - 0.001, z + ((i + 0.5) / 5 - 0.5) * (deep - 0.12)], [w - 0.12, 0.006, 0.05], cover);
      k.box([0, lid - 0.1, z + deep / 2 - 0.03], [0.2, 0.045, 0.045], cover);
      if (s.back) {
        for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.05), 0, -d / 2 + 0.035], [0.08, h - 0.02, 0.07], cover); k.box([e * (w / 2 - 0.035), lid + 0.19, z - 0.02], [0.07, 0.035, deep - 0.06], cover); k.box([e * (w / 2 - 0.035), lid - 0.02, z + deep / 2 - 0.09], [0.055, 0.22, 0.055], cover); }
        for (let i = 0; i < 3; i++) k.box([0, lid + 0.08 + (i * (h - lid - 0.1)) / 3, -d / 2 + 0.035], [w - 0.17, (h - lid - 0.1) / 3 - 0.012, 0.03], body);
        k.box([0, h - 0.03, -d / 2 + 0.04], [w, 0.03, 0.08], cover);
      }
      return;
    }
    const weave = paint.rattan(s.colour);
    k.box([0, 0.03, z], [w, lid - 0.055, deep], weave);
    k.box([0, lid - 0.022, z], [w - 0.012, 0.022, deep - 0.012], weave);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - 0.05), 0, z + b * (deep / 2 - 0.05)], [0.05, 0.03, 0.05], paint.metal());
    for (const e of [-1, 1]) k.tube([[e * (w / 2 - 0.012), lid * 0.62, z - 0.08], [e * (w / 2 - 0.004), lid * 0.55, z - 0.05], [e * (w / 2 - 0.004), lid * 0.55, z + 0.05], [e * (w / 2 - 0.012), lid * 0.62, z + 0.08]], 0.009, weave, { sides: 5, curve: 2 });
    const places = Math.max(2, Math.round(w / 0.6));
    const each = (w - 0.03) / places;
    for (let i = 0; i < places; i++) k.cushion([(i + 0.5) * each - (w - 0.03) / 2, lid, z], [each - 0.008, 0.095, deep - 0.03], paint.fabric(s.soft), { puff: 0.04 });
  }),

  /** Two seats joined into one: looking opposite ways, or with a small table between them. */
  "love-seat": define({ form: "opposite" as "opposite" | "table", colour: "#f1efe8", wood: "#b98450" }, (k, { w, d, h }, s) => {
    const seat = seatOf(h);
    if (s.form === "opposite") {
      const iron = paint.metal(s.colour);
      const [x, z] = [w / 2 - 0.016, d / 2 - 0.016];
      const path = ([[-1, 0.62], [-1, -0.45], [-0.8, -0.93], [-0.5, -1], [-0.2, -0.75], [0, 0], [0.2, 0.75], [0.5, 1], [0.8, 0.93], [1, 0.45], [1, -0.62]] as const).map(([a, b]) => [a * x, b * z] as const);
      const high = (i: number) => (i === 0 || i === 10 ? seat + 0.2 : i === 1 || i === 9 ? seat + 0.24 : i === 5 ? h - 0.1 : h - 0.016);
      k.tube(path.map(([a, b], i): At => [a, high(i), b]), 0.015, iron, { sides: 6, curve: 4 });
      k.tube(path.map(([a, b]): At => [a, seat + 0.05, b * 0.97]), 0.01, iron, { sides: 5, curve: 3 });
      const between = (t: number): At => { const p = t * 10; const i = Math.min(9, Math.floor(p)); const q = p - i; const e = q * q * (3 - 2 * q); const [a, b] = [path[i]!, path[i + 1]!]; return [a[0] + (b[0] - a[0]) * q, high(i) + (high(i + 1) - high(i)) * e, a[1] + (b[1] - a[1]) * q]; };
      for (let i = 0; i <= 40; i++) { const [a, y, b] = between(i / 40); k.pole([a, seat - 0.01, b * 0.96], [a, y, b], 0.006, iron, { sides: 4, open: true }); }
      for (const e of [-1, 1]) k.within([0, 0, 0], e > 0 ? 0 : Math.PI, () => {
        const c = -w / 4;
        k.slab([[c - w / 4 + 0.03, seat, -z * 0.45], [c - w * 0.15, seat, -z * 0.88], [c + w * 0.08, seat, -z * 0.86], [c + w / 4 - 0.02, seat, 0], [c + w / 4 - 0.02, seat, z * 0.6], [c + w * 0.14, seat, z * 0.9], [c - w * 0.16, seat, z * 0.9], [c - w / 4 + 0.03, seat, z * 0.6]], 0.02, iron);
        k.cushion([c, seat, z * 0.05], [w * 0.4, 0.06, d * 0.72], paint.fabric("#7f9a86"), { puff: 0.1 });
        for (const [a, b] of [[c - w * 0.2, z * 0.72], [c + w * 0.17, z * 0.72], [c - w * 0.2, -z * 0.62]] as const) k.tube([[a, seat - 0.01, b], [a * 0.99, seat * 0.5, b * 0.94], [a * 1.02, 0, b * 1.02]], 0.013, iron, { sides: 6, curve: 3 });
        k.tube([[c - w * 0.2, seat * 0.3, z * 0.7], [c, seat * 0.42, 0], [c - w * 0.2, seat * 0.3, -z * 0.6]], 0.008, iron, { sides: 5, curve: 3 });
      });
      return;
    }
    const wood = paint.wood(s.wood);
    const table = Math.min(0.42, w * 0.26);
    const chair = (w - table) / 2;
    const t = 0.05;
    const rear = backrest(k, [d, h], { lean: 0.22, thick: 0.05 }, (long) => {
      for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6 - 0.5; const arch = long - (2 * u) ** 2 * 0.1; k.box([e * (w / 2 - chair / 2) + u * (chair - 0.1), 0.02, -0.02], [(chair - 0.1) / 6 - 0.014, arch, 0.022], wood, { grain: "y" }); }
      for (const e of [-1, 1]) for (const y of [0.1, long * 0.72]) k.box([e * (w / 2 - chair / 2), y, -0.042], [chair - 0.05, 0.05, 0.022], wood);
    });
    const arm = seat + 0.2;
    for (const e of [-1, 1]) for (const x of [w / 2 - t / 2, w / 2 - chair + t / 2]) {
      k.box([e * x, 0, d / 2 - 0.06], [t, arm, 0.07], wood);
      k.beam([e * x, 0, -d / 2 + 0.05], [e * x, arm, rear - 0.05], [t, 0.07], wood);
      k.beam([e * x, seat - 0.05, d / 2 - 0.06], [e * x, seat - 0.05, rear - 0.05], [0.03, 0.08], wood);
      if (x > w / 2 - 0.1) k.box([e * (x - 0.02), arm, (d / 2 + rear - 0.08) / 2], [0.09, 0.024, d / 2 - rear + 0.08], wood);
    }
    for (const e of [-1, 1]) k.deck([e * (w / 2 - chair / 2), seat - 0.022, (d / 2 + rear) / 2], [chair - 0.005, d / 2 - rear - 0.01], { board: 0.07, gap: 0.012, thick: 0.022 }, wood);
    k.deck([0, arm, (d / 2 + rear - 0.08) / 2], [table + 0.1, d / 2 - rear + 0.08], { board: 0.08, gap: 0.01, thick: 0.024 }, wood);
    k.lathe([0, arm + 0.024, 0.04], [[0.035, 0], [0.038, 0.09], [0.034, 0.09], [0.03, 0.02], [0, 0.02]], paint.glass(), { sides: 10 });
    k.deck([0, 0.18, (d / 2 + rear) / 2], [table + 0.06, d * 0.55], { board: 0.08, gap: 0.01, thick: 0.02 }, wood);
  }),

  /** Two or more pallets with cushions. */
  pallets: define({ wood: "#c9a271", soft: "#5f7f86", accent: "#e3c77c" }, (k, { w, d, h }, s) => {
    const wood = paint.roughWood(s.wood);
    const pallet = (at: At, [x, z]: [number, number]) => k.within(at, 0, () => {
      for (const e of [-1, 0, 1]) { for (const f of [-1, 0, 1]) k.box([e * (x / 2 - 0.05), 0.022, f * (z / 2 - 0.05)], [0.1, 0.078, 0.1], wood); k.box([0, 0, e * (z / 2 - 0.05)], [x, 0.022, 0.1], wood); k.box([e * (x / 2 - 0.05), 0.1, 0], [0.1, 0.02, z], wood); }
      k.deck([0, 0.12, 0], [x, z], { board: 0.1, gap: 0.035, thick: 0.022 }, wood);
    });
    const deep = d - 0.1;
    const z = 0.05;
    pallet([0, 0, z], [w, deep]);
    pallet([0, 0.142, z], [w, deep]);
    const lean = 0.12;
    const long = (h - 0.16) / Math.cos(lean);
    k.within([0, 0.16, -d / 2 + 0.022 + long * Math.sin(lean)], [-lean, 0, 0], () => {
      for (const x of [-1, 0, 1]) k.box([x * (w / 2 - 0.05), 0, -0.02], [0.1, long, 0.03], wood);
      for (let i = 0; i < 5; i++) k.box([0, 0.14 + (i * (long - 0.14)) / 5, 0.006], [w, (long - 0.14) / 5 - 0.035, 0.022], wood);
    });
    const places = Math.max(1, Math.round(w / 0.62));
    const each = w / places;
    for (let i = 0; i < places; i++) {
      const x = (i + 0.5) * each - w / 2;
      k.cushion([x, 0.284, z + 0.03], [each - 0.015, 0.14, deep - 0.09], paint.fabric(s.soft));
      k.cushion([x, 0.42, -d / 2 + 0.2], [each * 0.86, 0.36, 0.12], paint.fabric(i % 2 ? s.accent : s.soft), { turn: [-0.22, 0, 0], puff: 0.05 });
    }
  }),

  /** Two seats on curved runners. */
  rocker: define({ wood: "#a5672f", runner: "#33383d" }, (k, { w, d, h }, s) => {
    const [wood, metal] = [paint.wood(s.wood), paint.metal(s.runner)];
    const x = w / 2 - 0.05;
    const seat = seatOf(h);
    const arc = (z: number) => 0.022 + 0.17 * (z / (d / 2)) ** 2;
    const lean = 0.34;
    const long = (h - seat) / Math.cos(lean);
    const rear = -d * 0.34 + long * Math.sin(lean) * 0.55;
    const front = d * 0.3;
    for (const e of [-1, 1]) {
      const a = e * x;
      k.tube(Array.from({ length: 12 }, (_, i): At => { const z = (i / 11 - 0.5) * (d - 0.03); return [a, arc(z), z]; }), 0.02, metal, { sides: 7 });
      k.box([a, 0, 0], [0.03, 0.02, 0.08], metal);
      k.tube([[a, arc(front), front], [a, seat * 0.7, front + 0.02], [a, seat + 0.18, front + 0.01], [a, seat + 0.23, front - 0.06], [a, seat + 0.22, rear - 0.05]], 0.017, metal, { sides: 6, curve: 3 });
      k.tube([[a, arc(-d * 0.3), -d * 0.3], [a, seat * 0.6, rear - 0.04], [a, seat, rear], [a, seat + long * 0.5 * Math.cos(lean), rear - long * 0.5 * Math.sin(lean)], [a, h - 0.02, rear - long * Math.sin(lean)]], 0.017, metal, { sides: 6, curve: 3 });
      k.pole([a, seat - 0.02, front + 0.01], [a, seat - 0.02, rear], 0.015, metal);
      k.box([a, seat + 0.238, (front + rear) / 2 - 0.03], [0.07, 0.022, front - rear + 0.1], wood);
    }
    for (const z of [front, -d * 0.3]) k.pole([-x, arc(z) + 0.05, z], [x, arc(z) + 0.05, z], 0.013, metal);
    const deep = front - rear;
    for (let i = 0; i < 8; i++) { const q = (i + 0.5) / 8; k.box([0, seat - 0.004 - 0.03 * Math.sin(q * Math.PI), front + 0.02 - q * deep], [w - 0.13, 0.024, deep / 8 - 0.01], wood, { turn: [(q - 0.5) * 0.35, 0, 0] }); }
    k.within([0, seat, rear], [-lean, 0, 0], () => { for (let i = 0; i < 8; i++) k.box([0, 0.05 + (i * (long - 0.05)) / 8, 0.01 - 0.03 * Math.sin(((i + 0.5) / 8) * Math.PI)], [w - 0.13, (long - 0.05) / 8 - 0.012, 0.022], wood); for (const e of [-0.5, 0, 0.5]) k.box([e * x, 0.03, -0.03], [0.05, long - 0.04, 0.018], wood); });
  }),

  /** Bent steel: a pipe frame with wire mesh, or rods bent into a seat and a back in one line. */
  steel: define({ form: "mesh" as "mesh" | "rods" | "folded", colour: "#d9a441" }, (k, { w, d, h }, s) => {
    const seat = seatOf(h);
    if (s.form === "folded") {
      const plate = paint.rustedSteel(s.colour);
      const t = 0.014;
      const back = -d / 2 + 0.13;
      k.box([0, seat - t, (d / 2 + back) / 2], [w, t, d / 2 - back], plate);
      k.box([0, seat - 0.07, d / 2 - t / 2], [w, 0.07 - t, t], plate);
      k.slab([[-w / 2, seat - 0.002, back], [w / 2, seat - 0.002, back], [w / 2, h, -d / 2 + 0.012], [-w / 2, h, -d / 2 + 0.012]], t, plate);
      for (const e of [-1, 1]) {
        k.slab([[e * (w / 2 - 0.007), 0, d / 2 - 0.04], [e * (w / 2 - 0.007), 0, -d / 2 + 0.05], [e * (w / 2 - 0.007), seat, back - 0.05], [e * (w / 2 - 0.007), h - 0.02, -d / 2 + 0.01], [e * (w / 2 - 0.007), seat + 0.02, back + 0.03], [e * (w / 2 - 0.007), seat - t, d / 2 - 0.012]], t, plate);
        k.box([e * w * 0.2, 0, back + 0.02], [t, seat - t, 0.22], plate);
      }
      const oak = paint.wood();
      k.deck([0, seat, (d / 2 + back) / 2 + 0.02], [w * 0.92, d / 2 - back - 0.09], { board: 0.07, gap: 0.012, thick: 0.024 }, oak);
      for (const e of [-1, 0, 1]) for (const z of [0.06, 0.3]) k.pole([e * w * 0.42, seat + 0.02, d / 2 - z], [e * w * 0.42, seat + 0.027, d / 2 - z], 0.01, paint.steel(), { sides: 6 });
      return;
    }
    const metal = paint.metal(s.colour);
    if (s.form === "rods") {
      const line = ([[seat - 0.12, d / 2 - 0.02], [seat - 0.02, d / 2 - 0.012], [seat - 0.004, d / 2 - 0.09], [seat - 0.035, 0.02], [seat - 0.02, -d * 0.22], [seat + 0.12, -d * 0.31], [h - 0.09, -d / 2 + 0.06], [h - 0.008, -d / 2 + 0.03], [h - 0.05, -d / 2 + 0.008]] as const);
      const n = Math.round(w / 0.055);
      for (let i = 0; i <= n; i++) k.tube(line.map(([y, z]): At => [(i / n - 0.5) * (w - 0.014), y, z]), 0.0068, metal, { sides: 4 });
      for (const [y, z] of [[seat - 0.022, d * 0.32], [seat - 0.045, -d * 0.1], [seat + 0.2, -d * 0.355]] as const) k.pole([-w / 2 + 0.005, y, z], [w / 2 - 0.005, y, z], 0.01, metal, { sides: 5 });
      for (const e of [-1, 1]) { const x = e * w * 0.34; k.tube([[x, 0.02, d / 2 - 0.05], [x, seat * 0.6, d * 0.2], [x, seat - 0.05, d * 0.06], [x, seat * 0.6, -d * 0.12], [x, 0.02, -d / 2 + 0.05]], 0.02, metal, { sides: 6, curve: 2 }); for (const z of [-1, 1]) k.box([x, 0, z * (d / 2 - 0.05)], [0.08, 0.014, 0.08], metal); }
      return;
    }
    const r = 0.018;
    const x = w / 2 - r;
    for (const e of [-1, 1]) k.tube([[e * x, 0.02, d / 2 - 0.06], [e * x, seat * 0.6, d / 2 - 0.03], [e * x, seat + 0.18, d / 2 - 0.04], [e * x, seat + 0.23, d / 2 - 0.12], [e * x, seat + 0.23, -d * 0.2], [e * x, seat, -d * 0.24], [e * x, 0.02, -d / 2 + 0.03]], r, metal, { sides: 7, curve: 3 });
    for (const e of [-1, 1]) for (const z of [d / 2 - 0.06, -d / 2 + 0.03]) k.box([e * x, 0, z], [r * 2, 0.022, 0.05], metal);
    k.tube([[-x + 0.04, seat, d / 2 - 0.04], [-x + 0.04, seat - 0.01, -d * 0.2], [-x + 0.04, seat + 0.15, -d * 0.31], [-x + 0.05, h - 0.1, -d / 2 + 0.03], [-x + 0.13, h - 0.028, -d / 2 + r], [0, h - r, -d / 2 + r], [x - 0.13, h - 0.028, -d / 2 + r], [x - 0.05, h - 0.1, -d / 2 + 0.03], [x - 0.04, seat + 0.15, -d * 0.31], [x - 0.04, seat - 0.01, -d * 0.2], [x - 0.04, seat, d / 2 - 0.04]], r * 0.85, metal, { sides: 6, curve: 3 });
    k.pole([-x + 0.04, seat, d / 2 - 0.04], [x - 0.04, seat, d / 2 - 0.04], r * 0.8, metal);
    const inner = w - 0.12;
    const n = Math.round(inner / 0.06);
    const line = (v: number): [number, number] => v < 0.5 ? [seat - 0.012 * Math.sin(v * 2 * Math.PI), d / 2 - 0.04 - v * 2 * (d * 0.73 - 0.04)] : [seat + 0.03 + (v - 0.5) * 2 * (h - seat - 0.05), -d * 0.24 - (v - 0.5) * 2 * (d * 0.24 - 0.02)];
    k.sheet((u, v) => { const [y, z] = line(v); return [(u - 0.5) * inner, y, z]; }, paint.wire(s.colour), { parts: [1, 14], size: [inner * 1.4, (d + h - seat) * 1.4] });
    for (let i = 1; i < n; i++) k.tube([0, 0.25, 0.47, 0.53, 1].map((v): At => { const [y, z] = line(v); return [(i / n - 0.5) * inner, y, z]; }), 0.003, metal, { sides: 3 });
    for (let i = 0; i < 16; i++) { const [y, z] = line((i + 0.5) / 16); const half = inner / 2 - (i > 13 ? (i - 13) * 0.045 : 0); k.pole([-half, y, z], [half, y, z], 0.003, metal, { sides: 3, open: true }); }
    for (const e of [-1, 1]) k.pole([e * x, 0.2, d / 2 - 0.045], [e * x, 0.2, -d / 2 + 0.11], r * 0.6, metal);
  }),

  /** A bench inside a small open arbour. */
  arbour: define({ roof: "gable" as "gable" | "arch" | "beams", wood: "#a9764a", top: "#5d6062" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const over = s.roof === "arch" ? 0 : 0.12;
    const [x, z] = [w / 2 - over - 0.035, d / 2 - 0.09];
    const eaves = s.roof === "beams" ? h - 0.12 : h - (s.roof === "gable" ? 0.42 : 0.38);
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) k.box([a * x, 0, b * z], [0.07, eaves, 0.07], wood);
      for (const y of [0.1, seatOf(1.4) + 0.24, eaves - 0.07]) k.beam([a * x, y, -z], [a * x, y, z], [0.04, 0.06], wood);
      for (let i = 1; i < 5; i++) k.box([a * x, seatOf(1.4) + 0.26, -z + (i * 2 * z) / 5], [0.016, eaves - SEAT - 0.32, 0.03], wood);
      for (let i = 1; i < 5; i++) k.beam([a * x, SEAT + 0.24 + (i * (eaves - SEAT - 0.3)) / 5, -z], [a * x, SEAT + 0.24 + (i * (eaves - SEAT - 0.3)) / 5, z], [0.014, 0.026], wood);
      for (let i = 0; i < 4; i++) k.box([a * x, 0.12, -z + ((i + 0.5) * 2 * z) / 4], [0.02, SEAT + 0.1, z * 0.42], wood);
    }
    k.beam([-x, eaves - 0.04, -z], [x, eaves - 0.04, -z], [0.04, 0.08], wood);
    k.beam([-x, eaves - 0.04, z], [x, eaves - 0.04, z], [0.04, 0.08], wood);
    k.deck([0, SEAT - 0.028, 0.01], [2 * x - 0.075, 2 * z + 0.02], { board: 0.09, gap: 0.01, thick: 0.028 }, wood);
    k.beam([-x, SEAT - 0.07, z], [x, SEAT - 0.07, z], [0.035, 0.08], wood);
    const back = 0.98;
    k.wall([-x + 0.04, SEAT + 0.08, -z + 0.02], [x - 0.04, SEAT + 0.08, -z + 0.02], back - SEAT - 0.08, { board: 0.09, gap: 0.012, thick: 0.02 }, wood);
    k.beam([-x, back, -z + 0.02], [x, back, -z + 0.02], [0.05, 0.04], wood);
    const n = Math.round((2 * x) / 0.16);
    for (let i = 1; i < n; i++) k.box([-x + (i * 2 * x) / n, back, -z], [0.026, eaves - back - 0.06, 0.014], wood);
    const m = Math.round((eaves - back) / 0.16);
    for (let i = 1; i < m; i++) k.box([0, back + (i * (eaves - back - 0.05)) / m, -z + 0.013], [2 * x - 0.06, 0.026, 0.012], wood);
    if (s.roof === "gable") k.roof("gable", { at: [0, eaves - 0.01, 0], size: [w - 0.05, d - 0.034], rise: h - eaves - 0.03, thickness: 0.035, paint: paint.shingles(s.top), gable: wood, ridge: "z", trim: wood });
    else if (s.roof === "arch") {
      const bow = (r: number, a: number): [number, number] => [-Math.cos(a) * (x + r), eaves - 0.03 + Math.sin(a) * (h - eaves + r - 0.0)];
      for (const b of [-1, 1]) for (let i = 0; i < 10; i++) { const [p, q] = [bow(0, (i * Math.PI) / 10), bow(0, ((i + 1) * Math.PI) / 10)]; k.beam([p[0], p[1], b * z], [q[0], q[1], b * z], [0.05, 0.05], wood); }
      for (let i = 1; i < 12; i++) { const [a, y] = bow(0.02, (i * Math.PI) / 12); k.beam([a, y, -d / 2], [a, y, d / 2], [0.045, 0.024], wood, Math.PI / 2 - (i * Math.PI) / 12); }
    } else {
      for (const b of [-1, 1]) k.box([0, eaves, b * z], [w, 0.09, 0.045], wood);
      for (let i = 0; i < 7; i++) k.box([(i / 6 - 0.5) * (w - 0.14), eaves + 0.05, 0], [0.04, 0.07, d], wood);
      k.plant([-x + 0.02, 0, -z - 0.02], "trailing", { spread: 0.36, height: eaves * 0.94 });
      k.plant([x - 0.02, 0, -z - 0.02], "trailing", { spread: 0.36, height: eaves * 0.8 });
    }
  }),

  /** Upright ribs whose outline changes from one to the next, so that the bench flows like a wave. */
  ribs: define({ waves: 1, wood: "#c99a62" }, (k, { w, d, h }, s) => {
    const n = Math.round(w / 0.056);
    const wood = paint.wood(s.wood);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = (u - 0.5) * (w - 0.028);
      const lift = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * s.waves);
      const seat = 0.4 + 0.05 * Math.sin(u * Math.PI * 2 * s.waves);
      const top = seat + 0.02 + (h - seat - 0.02) * lift;
      const b = -d / 2;
      const rear = b + 0.13 + 0.1 * lift;
      k.slab([[x, 0, d / 2 - 0.1], [x, seat * 0.6, d / 2 - 0.02], [x, seat, d / 2], [x, seat - 0.02, 0.06], [x, seat + 0.01 * lift, rear + 0.07], [x, (seat + top) / 2 + 0.02, rear - 0.03], [x, top, b + 0.05], [x, top - 0.03 * lift, b], [x, seat * 0.7, b + 0.09], [x, 0, b + 0.05]], 0.028, wood, { grain: [0, 0, 1] });
    }
    for (const [y, z] of [[0.16, d * 0.2], [0.16, -d * 0.25]] as const) k.pole([-w / 2 + 0.01, y, z], [w / 2 - 0.01, y, z], 0.016, paint.steel(), { sides: 6 });
  }),

  /** For children: a back of crayons, or a caterpillar to sit on. */
  playful: define({ form: "crayons" as "crayons" | "caterpillar", wood: "#d9b27c" }, (k, { w, d, h }, s) => {
    const colours = ["#d8433b", "#ee9a2e", "#f1cf45", "#5fa04e", "#3f86b8", "#7a5aa6"];
    const wood = paint.wood(s.wood);
    const seat = Math.min(0.34, h * 0.55);
    if (s.form === "crayons") {
      const n = Math.max(6, Math.round(w / 0.115));
      const r = w / n / 2;
      for (let i = 0; i < n; i++) {
        const [x, tall] = [(i + 0.5) * 2 * r - w / 2, h - (i % 3 === 1 ? 0 : i % 3 === 2 ? 0.05 : 0.09)];
        const [c, z] = [colours[i % 6]!, -d / 2 + r];
        k.lathe([x, 0, z], [[r * 0.97, 0], [r * 0.97, tall - 0.14]], paint.paintedWood(c), { sides: 8, upright: true });
        k.lathe([x, tall - 0.14, z], [[r * 0.97, 0], [r * 0.4, 0.095]], wood, { sides: 8 });
        k.lathe([x, tall - 0.045, z], [[r * 0.4, 0], [0.001, 0.045]], paint.paintedWood(c), { sides: 8 });
      }
      const from = -d / 2 + 2 * r;
      k.deck([0, seat - 0.036, (d / 2 + from) / 2], [w, d / 2 - from], { board: 0.1, gap: 0.008, thick: 0.036 }, wood);
      for (const e of [-1, 1]) { k.lathe([e * (w / 2 - 0.14), 0, d / 2 - 0.09], [[0.045, 0], [0.045, seat - 0.036]], paint.paintedWood(e < 0 ? colours[4]! : colours[0]!), { sides: 10, upright: true }); k.beam([e * (w / 2 - 0.14), seat - 0.07, d / 2 - 0.04], [e * (w / 2 - 0.14), seat - 0.07, from], [0.04, 0.068], wood); }
      return;
    }
    const n = Math.max(4, Math.round(w / 0.36));
    const head = Math.min(d / 2 - 0.022, 0.22);
    const free = w - head * 2;
    const body = Math.min(d / 2, 0.21);
    const ball = (x: number, y: number, r: number, squash: number, c: string, sides = 16) => k.lathe([x, y - r * squash, 0], Array.from({ length: 9 }, (_, i): [number, number] => { const a = (i / 8) * Math.PI; return [Math.max(0.001, Math.sin(a) * r), (1 - Math.cos(a)) * r * squash]; }), paint.plastic(c), { sides });
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + body * 0.9 + (i * (free - body * 0.9)) / (n - 1) + 0.02;
      const y = 0.02 + body * 0.86;
      ball(x, y, body, 0.86, i % 2 ? "#8cc152" : "#6ba83c");
      for (const e of [-1, 1]) k.box([x, 0, e * body * 0.62], [0.09, 0.07, 0.1], paint.plastic("#ee9a2e"));
    }
    const top = 0.02 + body * 1.72;
    k.deck([-head * 0.75, top - 0.02, 0], [w - head * 2.5, Math.min(0.32, d * 0.72)], { board: 0.1, gap: 0.008, thick: 0.034 }, wood);
    const hx = w / 2 - head;
    const hy = h - 0.13 - head;
    ball(hx, hy, head, 1, "#f1cf45", 18);
    k.lathe([hx, 0, 0], [[head * 0.62, 0], [head * 0.55, hy - head * 0.8]], paint.plastic("#6ba83c"), { sides: 12 });
    k.within([hx, hy, 0], Math.PI / 5, () => {
      for (const e of [-1, 1]) {
        k.lathe([e * head * 0.36, head * 0.16, head * 0.8], [[0.001, 0], [0.045, 0.02], [0.055, 0.05], [0.04, 0.09], [0.001, 0.105]], paint.plastic("#ffffff"), { sides: 8, stretch: [1, 0.7] });
        k.lathe([e * head * 0.36, head * 0.27, head * 0.93], [[0.001, 0], [0.024, 0.015], [0.024, 0.035], [0.001, 0.05]], paint.plastic("#33383d"), { sides: 8, stretch: [1, 0.7] });
        k.tube([[e * 0.07, head * 0.92, 0], [e * 0.09, head + 0.06, 0], [e * 0.13, head + 0.1, 0.01]], 0.009, paint.plastic("#33383d"), { sides: 5, curve: 2 });
        k.lathe([e * 0.13, head + 0.08, 0.01], [[0.001, 0], [0.026, 0.02], [0.02, 0.045], [0.001, 0.05]], paint.plastic("#d8433b"), { sides: 8 });
      }
      k.tube(Array.from({ length: 7 }, (_, i): At => { const a = (i / 6 - 0.5) * 1.3; return [Math.sin(a) * head * 0.8, -head * 0.22 - Math.cos(a) * head * 0.16, Math.cos(a) * head * 0.93]; }), 0.012, paint.plastic("#d8433b"), { sides: 5 });
    });
  }),

  /** Two wagon wheels as the sides of a bench. */
  wheels: define({ wood: "#8a5a35", iron: "#4a4744" }, (k, { w, d, h }, s) => {
    const [wood, iron] = [paint.roughWood(s.wood), paint.castIron(s.iron)];
    const r = Math.min(h * 0.47, d / 2);
    const x = w / 2 - 0.045;
    const seat = seatOf(h);
    for (const e of [-1, 1]) k.within([e * x, r, 0], [0, 0, Math.PI / 2], () => {
      const t = 0.028;
      k.lathe([0, 0, 0], [[r * 0.86, -t], [r - 0.008, -t], [r - 0.008, t], [r * 0.86, t], [r * 0.86, -t]], wood, { sides: 24, sharp: true });
      k.lathe([0, 0, 0], [[r - 0.008, -t], [r, -t], [r, t], [r - 0.008, t]], iron, { sides: 24, sharp: true });
      for (let i = 0; i < 10; i++) { const a = ((i + 0.5) / 10) * Math.PI * 2; k.pole([Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05], [Math.sin(a) * r * 0.88, 0, Math.cos(a) * r * 0.88], [0.021, 0.015], wood, { sides: 6, open: true }); }
      k.lathe([0, 0, 0], [[0.001, -0.045], [0.05, -0.045], [0.066, -0.02], [0.066, 0.02], [0.05, 0.045], [0.001, 0.045]], wood, { sides: 12 });
    });
    const inner = w - 0.15;
    const rear = -d * 0.2;
    k.deck([0, seat - 0.036, (d * 0.44 + rear) / 2], [inner, d * 0.44 - rear], { board: 0.14, gap: 0.012, thick: 0.036 }, wood);
    for (const e of [-1, 1]) k.beam([e * (inner / 2 - 0.04), seat - 0.07, d * 0.42], [e * (inner / 2 - 0.04), seat - 0.07, rear], [0.05, 0.07], wood);
    for (const z of [d * 0.36, rear + 0.06]) k.pole([-x, seat - 0.075, z], [x, seat - 0.075, z], 0.02, iron);
    const lean = 0.16;
    const long = (h - seat) / Math.cos(lean);
    k.within([0, seat, rear], [-lean, 0, 0], () => { for (const e of [-1, 0, 1]) k.box([e * (inner / 2 - 0.07), -0.1, -0.035], [0.07, long + 0.05, 0.035], wood); for (let i = 0; i < 3; i++) k.box([0, 0.09 + (i * (long - 0.09)) / 3, 0], [inner, (long - 0.09) / 3 - 0.02, 0.032], wood); });
  }),

  /** A bench with a wheel on one side and handles on the other, to be pushed to the sun. */
  barrow: define({ wood: "#b98450", wheel: "#33383d" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const r = 0.22;
    const seat = 0.44;
    const left = -w / 2 + r * 1.55;
    const right = w / 2 - 0.34;
    const front = d / 2 - 0.035;
    k.wheel([-w / 2 + r, r, 0.02], r, 0.07, paint.rubber(), paint.metal(s.wheel), { axle: "z", spokes: 8 });
    const rear = backrest(k, [d, h], { seat, lean: 0.2, thick: 0.045 }, (long) => {
      const wide = right - left;
      const c = (left + right) / 2;
      for (const x of [left + 0.03, right - 0.03]) k.box([x, -0.05, -0.022], [0.055, long + 0.03, 0.045], wood);
      k.box([c, long - 0.085, -0.022], [wide - 0.1, 0.07, 0.032], wood);
      k.box([c, 0.07, -0.022], [wide - 0.1, 0.05, 0.032], wood);
      const n = Math.round(wide / 0.11);
      for (let i = 0; i < n; i++) k.box([left + 0.07 + ((i + 0.5) * (wide - 0.14)) / n, 0.1, -0.022], [0.055, long - 0.17, 0.018], wood);
    });
    for (const z of [front, rear - 0.02]) {
      k.beam([-w / 2 + r - 0.03, r, z * 0.45 + 0.01], [left + 0.06, seat - 0.06, z], [0.04, 0.06], wood);
      k.beam([left, seat - 0.055, z], [right + 0.02, seat - 0.05, z], [0.04, 0.075], wood);
      k.beam([right, seat - 0.05, z], [w / 2 - 0.12, seat + 0.09, z], [0.038, 0.055], wood);
      k.pole([w / 2 - 0.14, seat + 0.084, z], [w / 2, seat + 0.13, z], 0.018, wood, { sides: 8 });
    }
    k.pole([-w / 2 + r, r, front * 0.5], [-w / 2 + r, r, rear * 0.5], 0.012, paint.steel(), { sides: 6 });
    for (const z of [front, rear - 0.02]) k.box([right - 0.03, 0, z], [0.055, z === front ? seat + 0.2 : seat, 0.05], wood);
    k.box([left + 0.03, seat - 0.05, front], [0.05, 0.25, 0.05], wood);
    for (const x of [left + 0.03, right - 0.03]) k.beam([x, seat + 0.21, front + 0.035], [x, seat + 0.21, rear - 0.04], [0.075, 0.026], wood);
    k.beam([right - 0.03, 0.14, front], [right - 0.03, 0.14, rear], [0.03, 0.05], wood);
    k.deck([(left + right) / 2, seat - 0.018, (d / 2 + rear) / 2 + 0.004], [right - left - 0.115, d / 2 - rear - 0.01], { board: 0.07, gap: 0.012, thick: 0.024 }, wood);
  }),

  /** A bench over a stack of firewood. */
  firewood: define({ frame: "#33383d", wood: "#b07a47" }, (k, { w, d, h }, s) => {
    const metal = paint.metal(s.frame);
    const t = 0.04;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      k.box([a * (w / 2 - t / 2), 0, b * (d / 2 - t / 2)], [t, h - 0.045, t], metal);
      for (const y of [0.05, h - 0.065]) { if (a > 0) k.beam([-w / 2 + t, y, b * (d / 2 - t / 2)], [w / 2 - t, y, b * (d / 2 - t / 2)], [t, t], metal); if (b > 0) k.beam([a * (w / 2 - t / 2), y, -d / 2 + t], [a * (w / 2 - t / 2), y, d / 2 - t], [t, t], metal); }
    }
    k.deck([0, h - 0.045, 0], [w, d], { board: 0.13, gap: 0.008, thick: 0.045 }, paint.wood(s.wood));
    const open = [0.08, h - 0.1] as const;
    const wide = w - t * 2 - 0.02;
    const across = Math.round(wide / 0.115);
    const r = wide / across / 2;
    const rows = Math.floor((open[1] - open[0]) / (r * 1.76));
    for (let j = 0; j < rows; j++) for (let i = 0; i < across - (j % 2); i++) {
      const q = r * k.random(0.86, 1);
      k.pole([-wide / 2 + r + i * 2 * r + (j % 2) * r, open[0] + r + j * r * 1.76, -d / 2 + k.random(0.02, 0.05)], [-wide / 2 + r + i * 2 * r + (j % 2) * r, open[0] + r + j * r * 1.76, d / 2 - k.random(0.02, 0.05)], q, paint.bark("#8a6f56"), { sides: 7, ends: paint.logEnd(["#d9b27c", "#e2c190", "#cc9f66"][(i + j) % 3]) });
    }
  }),

  /** A mountain farmhouse bench: thick planks, wedged legs that spread, a back cut to a pattern. */
  highland: define({ wood: "#c08650" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const seat = seatOf(h);
    const thick = 0.055;
    const lean = 0.16;
    const rear = backrest(k, [d, h], { seat, lean, thick: 0.04 }, (long) => {
      const n = 24;
      const edge = Array.from({ length: n + 1 }, (_, i) => i / n - 0.5);
      const high = (u: number) => long - 0.13 * (1 - Math.cos(Math.min(1, Math.abs(u) * 2) * Math.PI)) * 0.5 - (Math.abs(u) > 0.4 ? 0.04 : 0) - 0.02 * Math.abs(Math.sin(u * Math.PI * 6)) * (Math.abs(u) > 0.02 ? 1 : 0);
      k.slab([...edge.map((u): At => [u * w, high(u), -0.02]), ...edge.toReversed().map((u): At => [u * w, 0.13 + 0.05 * Math.abs(Math.cos(u * Math.PI * 4)), -0.02])], 0.038, wood, { grain: [1, 0, 0] });
      const dark = paint.wood("#6b4128");
      for (const e of [-1, 0, 1]) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const c: At = [e * w * 0.27, long * 0.55, 0.002]; const at = (r: number, b: number): At => [c[0] + Math.sin(b) * r, c[1] + Math.cos(b) * r, c[2]]; k.slab([at(0.004, a), at(0.036, a - 0.36), at(0.07, a), at(0.036, a + 0.36)], 0.006, dark); }
      for (const e of [-1, 1]) for (const x of [0.43, 0.14]) k.box([e * w * x, -0.03, -0.02], [0.05, 0.2, 0.032], wood);
    });
    k.box([0, seat - thick, (d / 2 + rear - 0.05) / 2], [w, thick, d / 2 - rear + 0.05], wood);
    for (const e of [-1, 1]) {
      for (const [z, out] of [[d / 2 - 0.12, 0.07], [rear + 0.05, -0.12]] as const) {
        k.beam([e * (w / 2 - 0.05), 0, z + out], [e * (w / 2 - 0.2), seat - 0.01, z], [0.062, 0.062], wood);
        k.box([e * (w / 2 - 0.2), seat - 0.005, z], [0.05, 0.009, 0.05], paint.logEnd());
      }
      k.beam([e * (w / 2 - 0.2), seat - thick - 0.015, d / 2 - 0.05], [e * (w / 2 - 0.2), seat - thick - 0.015, rear], [0.09, 0.03], wood);
      const arm = seat + 0.22;
      k.beam([e * (w / 2 - 0.06), arm, d / 2 - 0.06], [e * (w / 2 - 0.06), arm, rear - 0.05], [0.07, 0.035], wood);
      k.pole([e * (w / 2 - 0.06), seat - 0.01, d / 2 - 0.1], [e * (w / 2 - 0.06), arm, d / 2 - 0.1], [0.024, 0.017], wood);
      k.pole([e * (w / 2 - 0.06), seat - 0.01, d * 0.08], [e * (w / 2 - 0.06), arm, d * 0.08], [0.024, 0.017], wood);
    }
    k.pole([-w / 2 + 0.16, seat * 0.35, 0], [w / 2 - 0.16, seat * 0.35, 0], 0.018, wood);
  }),
};
