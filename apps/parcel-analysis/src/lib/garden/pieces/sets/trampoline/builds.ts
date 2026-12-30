import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const SIDES = [-1, 1] as const;
const TURN = Math.PI * 2;

/** The outline of a mat. `t` goes from 0 at the middle of the front once around, `inset` metres inside the edge. `n` pieces follow it well. */
interface Rim { at: (t: number, inset?: number) => [x: number, z: number]; n: number }
type Shape = "round" | "rect" | "six" | "eight";

const round = (rx: number, rz: number): Rim => ({ n: 32, at: (t, i = 0) => [Math.sin(t * TURN) * (rx - i), Math.cos(t * TURN) * (rz - i)] });

function many(sides: number, rx: number, rz: number): Rim {
  const corner = (k: number) => { const a = ((k + 0.5) / sides) * TURN; return [Math.sin(a), Math.cos(a)] as const; };
  const all = Array.from({ length: sides }, (_, k) => corner(k));
  const [mx, mz] = [Math.max(...all.map(([x]) => x)), Math.max(...all.map(([, z]) => z))];
  return { n: sides * 4, at: (t, i = 0) => {
    const s = t * sides + 0.5;
    const k = Math.floor(s + 1e-9);
    const [a, b] = [corner(k - 1), corner(k)];
    return [((a[0] + (b[0] - a[0]) * (s - k)) / mx) * (rx - i), ((a[1] + (b[1] - a[1]) * (s - k)) / mz) * (rz - i)];
  } };
}

/** A rectangle with round corners. Each side and each corner takes an eighth of the way, so that 32 pieces give 4 for a corner. */
const rect = (hx: number, hz: number, radius = 0.28): Rim => ({ n: 32, at: (t, i = 0) => {
  const [x, z, r] = [hx - i, hz - i, Math.max(0.02, radius - i)];
  const s = (((t % 1) + 1) % 1) * 8 + 0.5;
  const part = Math.floor(s + 1e-9) % 8;
  const f = s - Math.floor(s + 1e-9);
  const turn = Math.floor(part / 2);
  if (part % 2 === 0) { const [a, b] = [x - r, z - r]; return ([[a * (2 * f - 1), z], [x, b * (1 - 2 * f)], [a * (1 - 2 * f), -z], [-x, b * (2 * f - 1)]] as [number, number][])[turn]!; }
  const a = (turn + f) * (Math.PI / 2);
  const [cx, cz] = ([[x - r, z - r], [x - r, r - z], [r - x, r - z], [r - x, z - r]] as const)[turn]!;
  return [cx + Math.sin(a) * r, cz + Math.cos(a) * r];
} });

const rimOf = (shape: Shape, rx: number, rz: number): Rim => (shape === "rect" ? rect(rx, rz) : shape === "six" ? many(6, rx, rz) : shape === "eight" ? many(8, rx, rz) : round(rx, rz));

function ring(k: Kit, rim: Rim, y: number, inset: number, radius: number, colour: Paint, sides = 6) {
  k.tube(Array.from({ length: rim.n }, (_, i): At => { const [x, z] = rim.at(i / rim.n, inset); return [x, y, z]; }), radius, colour, { closed: true, sides });
}

function mat(k: Kit, rim: Rim, y: number, inset: number, colour = "#3b4044", sag = 0.03, line = true) {
  k.sheet((u, v) => { const [x, z] = rim.at(u, inset); const r = 1 - 0.99 * v; return [x * r, y - sag * (1 - r * r), z * r]; }, paint.fabric(colour), { parts: [rim.n, 2] });
  if (line) ring(k, rim, y + 0.004, inset + 0.05, 0.007, paint.fabric("#d9d6cc"), 3);
}

/** The padding over the springs, of one colour or of two in turn. */
function pad(k: Kit, rim: Rim, y: number, wide: number, colours: string[], from = 0, thick = 0.04) {
  const panels = colours.length > 1 ? 8 : 1;
  const each = rim.n / panels;
  for (let i = 0; i < panels; i++) {
    k.sheet((u, v) => { const [x, z] = rim.at((i + u) / panels, from + v * wide); return [x, y, z]; }, paint.plastic(colours[i % colours.length]), { parts: [Math.max(1, Math.round(each)), 1], thickness: thick });
  }
}

/** Pairs of legs joined by a pipe that lies on the ground. */
function pipeLegs(k: Kit, rim: Rim, y: number, count: number, colour: Paint, inset = 0.05) {
  const s = Math.min(0.09, 0.27 / count);
  for (let i = 0; i < count; i++) {
    const c = (i + 0.5) / count;
    const p = (t: number, h: number): At => { const [x, z] = rim.at(t, inset); return [x, h, z]; };
    k.tube([p(c - s, y), p(c - s, 0.1), p(c - s * 0.75, 0.016), p(c, 0.016), p(c + s * 0.75, 0.016), p(c + s, 0.1), p(c + s, y)], 0.02, colour);
  }
}

interface NetLook { y: number; top: number; inset: number; poles: number; way: "foam" | "curved" | "hoop"; foam: string; frame: Paint; low?: number }

/** A net on poles around a mat. It takes the room between the edge of `rim` and `inset`. */
function safetyNet(k: Kit, rim: Rim, { y, top, inset, poles, way, foam, frame, low = 0.18 }: NetLook) {
  const p = (t: number, i: number, h: number): At => { const [x, z] = rim.at(t, i); return [x, h, z]; };
  const crown = way === "curved" ? inset + 0.12 : inset;
  k.sheet((u, v) => p(u, inset + (crown - inset) * v ** 3, y + (top - 0.07 - y) * v), paint.net(), { parts: [rim.n, way === "curved" ? 4 : 1] });
  ring(k, rim, top - 0.07, crown, way === "hoop" ? 0.013 : 0.009, way === "hoop" ? frame : paint.fabric("#3b4044"), 5);
  const [a0, b0] = [p(0.5, inset, 0), p(0.51, inset, 0)];
  const metre = 0.01 / Math.hypot(b0[0] - a0[0], b0[2] - a0[2]);
  for (const e of SIDES) k.sheet((u, v) => p(0.5 + (e * 0.24 + (u - 0.5) * 0.06) * metre, inset - 0.008, y + 0.05 + (top - 0.16 - y) * v), paint.fabric(foam), { parts: [1, 1] });
  for (let i = 0; i < poles; i++) {
    const t = (i + 0.5) / poles;
    if (way === "curved") k.tube([p(t, 0.05, low), p(t, 0.05, y - 0.02), p(t, 0.022, y + (top - y) * 0.35), p(t, 0.05, y + (top - y) * 0.75), p(t, crown, top - 0.02)], 0.021, frame, { sides: 6, curve: 2 });
    else {
      k.pole(p(t, 0.034, low), p(t, 0.034, y + 0.1), 0.02, frame);
      const [a, b] = [p(t, 0.034, y + 0.06), p(t, 0.034, top - 0.03)];
      k.pole(a, b, way === "foam" ? 0.034 : 0.018, way === "foam" ? paint.plastic(foam) : frame, { sides: 9 });
      k.lathe([b[0], top - 0.045, b[2]], [[0.036, 0], [0.036, 0.025], [0.02, 0.045], [0, 0.045]], paint.plastic("#33383d"), { sides: 8 });
      if (way === "foam") for (const h of [0.12, 0.5]) { const q = y + (top - y) * h; k.beam(p(t, 0.034, q), p(t, inset, q), [0.012, 0.02], paint.fabric("#3b4044")); }
      else k.beam(p(t, 0.034, top - 0.07), p(t, inset, top - 0.07), [0.02, 0.02], frame);
    }
  }
}

function ladder(k: Kit, x: number, y: number, colour: Paint, tread = colour) {
  for (const z of SIDES) k.tube([[x + 0.26, 0, z * 0.19], [x + 0.05, y - 0.02, z * 0.19], [x - 0.02, y, z * 0.19]], 0.015, colour);
  const n = Math.max(2, Math.round(y / 0.26));
  for (let i = 1; i <= n; i++) { const t = i / (n + 0.6); k.box([x + 0.26 - 0.21 * t, y * t - 0.02, 0], [0.09, 0.025, 0.4], tread); }
}

/** Boards at the height `y` around an opening. `half` says how wide the opening is at a depth. */
function deckAround(k: Kit, [w, d]: [number, number], y: number, half: (z: number) => number, wood: Paint, thick = 0.028) {
  const count = Math.round(d / 0.145);
  const each = d / count;
  for (let i = 0; i < count; i++) {
    const z = -d / 2 + (i + 0.5) * each;
    const hole = Math.min(half(z - each / 2), half(z + each / 2));
    if (hole <= 0) k.box([0, y - thick, z], [w, thick, each - 0.006], wood);
    else for (const s of SIDES) k.box([s * (w / 2 + hole) / 2, y - thick, z], [w / 2 - hole, thick, each - 0.006], wood, { grain: "x" });
  }
}

function boardSides(k: Kit, [w, d]: [number, number], height: number, wood: Paint, board = 0.12, thick = 0.028) {
  for (const s of SIDES) {
    k.wall([-w / 2, 0, s * (d / 2 - thick / 2)], [w / 2, 0, s * (d / 2 - thick / 2)], height, { lie: true, board, gap: 0.008, thick }, wood);
    k.wall([s * (w / 2 - thick / 2), 0, -d / 2 + thick], [s * (w / 2 - thick / 2), 0, d / 2 - thick], height, { lie: true, board, gap: 0.008, thick }, wood);
  }
}

export const BUILDS = {
  /** On legs, with a net on poles. */
  "safety-net": define({ shape: "round" as Shape, poles: 8, way: "foam" as "foam" | "curved" | "hoop", steps: false as boolean, skirt: false as boolean, frame: "#aeb5b9", pads: "#3f7f5f", pads2: "", foam: "#3f7f5f" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const room = s.steps ? 0.24 : 0;
    const y = Math.min(0.85, h * 0.33, Math.min(w, d) * 0.3);
    k.within([-room / 2, 0, 0], 0, () => {
      const more = s.shape === "round" && s.way !== "curved" ? 0.07 : 0;
      const rim = rimOf(s.shape, (w - room) / 2 + (s.poles % 4 ? 0 : more), d / 2 + more);
      const legs = s.poles >= 8 || s.shape === "rect" ? 4 : 3;
      if (s.skirt) {
        k.sheet((u, v) => { const [x, z] = rim.at(u, 0.055); return [x, v * (y - 0.02), z]; }, paint.fabric(s.pads), { parts: [rim.n, 1] });
        const pockets = s.shape === "rect" ? 4 : s.poles;
        for (let i = 0; i < pockets; i++) { const [x, z] = rim.at(i / pockets, 0.045); k.within([x, y * 0.32, z], Math.atan2(x, z), () => k.box([0, 0, 0], [0.42, y * 0.32, 0.012], paint.fabric("#d9d6cc"))); }
      } else pipeLegs(k, rim, y - 0.05, legs, pipe, 0.075);
      ring(k, rim, y - 0.05, 0.075, 0.024, pipe);
      pad(k, rim, y, 0.24, s.pads2 ? [s.pads, s.pads2] : [s.pads], 0.075);
      mat(k, rim, y - 0.03, 0.3);
      safetyNet(k, rim, { y, top: h, inset: s.way === "foam" ? 0.13 : 0.2, poles: s.poles, way: s.way, foam: s.foam, frame: pipe });
    });
    if (s.steps) ladder(k, w / 2 - 0.26, y, pipe, paint.plastic(s.foam));
  }),

  /** On legs, without a net. */
  "open-legs": define({ shape: "round" as Shape, springs: false as boolean, steps: false as boolean, frame: "#aeb5b9", pads: "#3f6f9c", pads2: "" }, (k, { w, d, h }, s) => {
    const pipe = paint.galvanised(s.frame);
    const room = s.steps ? 0.24 : 0;
    k.within([-room / 2, 0, 0], 0, () => {
      const rim = rimOf(s.shape, (w - room) / 2, d / 2);
      pipeLegs(k, rim, h - 0.05, s.shape === "round" && w < 2.6 ? 3 : 4, pipe, 0.03);
      ring(k, rim, h - (s.springs ? 0.028 : 0.055), 0.028, 0.027, pipe, 8);
      if (s.springs) for (let i = 0; i < 64; i++) { const [[x, z], [a, b]] = [rim.at(i / 64, 0.04), rim.at(i / 64, 0.25)]; k.pole([x, h - 0.03, z], [a, h - 0.035, b], 0.011, paint.steel("#aeb5b9"), { sides: 4, open: true }); }
      else pad(k, rim, h - 0.012, 0.27, s.pads2 ? [s.pads, s.pads2] : [s.pads]);
      mat(k, rim, h - 0.035, s.springs ? 0.24 : 0.25);
      if (s.springs) ring(k, rim, h - 0.034, 0.25, 0.012, paint.fabric(s.pads), 5);
    });
    if (s.steps) ladder(k, w / 2 - 0.26, h - 0.03, pipe);
  }),

  /** Level with the lawn over a pit. */
  "in-ground": define({ shape: "round" as Shape, net: false as boolean, edge: "pad" as "pad" | "stones" | "tiles", pads: "#4f7f52", foam: "#33383d" }, (k, { w, d, h }, s) => {
    const border = s.edge === "pad" ? 0.012 : 0.24;
    const rim = rimOf(s.shape, w / 2 - border, d / 2 - border);
    const y = s.net ? 0.12 : h;
    if (s.edge === "pad") k.sheet((u, v) => { const [x, z] = rim.at(u, 0.07 * v - 0.012); return [x, v * (y - 0.03), z]; }, paint.plastic(s.pads), { parts: [rim.n, 1], thickness: 0.004 });
    else if (s.edge === "stones") for (let i = 0; i < 34; i++) { const [x, z] = rim.at(i / 34, -0.11); k.rock([x, 0, z], [0.27, h * k.random(0.75, 1.05), 0.24], paint.stone(i % 3 ? "#b3aea4" : "#98938a")); }
    else for (let i = 0; i < rim.n; i++) { const [p, q, a, b] = [rim.at((i + 0.03) / rim.n, -0.23), rim.at((i + 0.97) / rim.n, -0.23), rim.at((i + 0.97) / rim.n, 0.02), rim.at((i + 0.03) / rim.n, 0.02)]; k.slab([p, q, a, b].map(([x, z]): At => [x, y - 0.022, z]), y - 0.022, paint.concrete("#c9c4b8")); }
    pad(k, rim, y - 0.005, 0.3, [s.pads], s.edge === "pad" ? 0.03 : 0, 0.05);
    mat(k, rim, y - 0.03, 0.31);
    for (let i = 0; i < 12; i++) { const [[x, z], [a, b]] = [rim.at(i / 12, 0.09), rim.at(i / 12, 0.27)]; k.beam([x, y - 0.003, z], [a, y - 0.003, b], [0.012, 0.006], paint.plastic("#33383d")); }
    if (s.net) safetyNet(k, rim, { y, top: h, inset: 0.34, poles: s.shape === "rect" ? 8 : 6, way: "curved", foam: s.foam, frame: paint.metal(s.foam), low: 0 });
  }),

  /** On a low bank of earth with boulders and grasses. */
  bank: define({ boulders: 13, pads: "#6b7f52" }, (k, { w, d, h }, s) => {
    const y = h - 0.27;
    const [rx, rz] = [w / 2 - 0.01, d / 2 - 0.01];
    const rim = round(rx - 0.42, rz - 0.42);
    k.sheet((u, v) => { const a = u * TURN; const i = 0.46 * v; return [Math.sin(a) * (rx - i), (y - 0.03) * Math.sin(v * Math.PI * 0.5) + 0.012 * Math.sin(u * 40) * v, Math.cos(a) * (rz - i)]; }, paint.soil("#8a6f50"), { parts: [32, 3] });

    pad(k, rim, y, 0.27, [s.pads]);
    mat(k, rim, y - 0.03, 0.26);
    for (let i = 0; i < s.boulders; i++) { const a = (i / s.boulders) * TURN; const size = k.random(0.24, 0.4); k.rock([Math.sin(a) * (rx - 0.13), 0, Math.cos(a) * (rz - 0.13)], [size, size * 0.75, size * 0.85], paint.stone(i % 2 ? "#a8a39a" : "#bdb5a6"), size > 0.31); }
    for (let i = 0; i < 4; i++) { const a = ((i * 2 + (i > 1 ? 1.5 : 0.5)) / 8) * TURN + 0.25; k.plant([Math.sin(a) * (rx - 0.27), y * 0.55, Math.cos(a) * (rz - 0.27)], "grass", { spread: 0.42, height: h - y * 0.55 }); }
  }),

  /** Let into a wooden terrace of its own. */
  deck: define({ shape: "round" as Shape, bench: false as boolean, rail: false as boolean, wood: "#b57f49", pads: "#3b4447" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const back = s.bench || s.rail ? 0.55 : 0.3;
    const y = s.bench ? h - 0.45 : s.rail ? Math.min(0.36, h * 0.3) : h - 0.012;
    const step = 0.32;
    const [pw, pd] = [w, d - step];
    k.within([0, 0, -step / 2], 0, () => {
      const cz = (back - 0.3) / 2;
      const rz = pd / 2 - 0.28 - cz;
      const rim = rimOf(s.shape, Math.min(w / 2 - 0.3, s.shape === "round" ? rz : 99), rz);
      const [ax] = rim.at(0.25);
      const [, front] = rim.at(0);
      const half = (z: number) => { const q = (z - cz) / front; if (Math.abs(q) >= 1) return 0; return s.shape === "round" ? ax * Math.sqrt(1 - q * q) : ax - 0.06; };

      deckAround(k, [pw, pd], y - 0.004, half, wood);
      boardSides(k, [pw - 0.03, pd - 0.03], y - 0.034, wood);
      k.within([0, 0, cz], 0, () => { pad(k, rim, y + 0.012, 0.24, [s.pads], -0.02, 0.03); mat(k, rim, y - 0.03, 0.2); });
      if (s.bench) {
        for (const x of [-0.42, 0, 0.42]) k.box([x * w, y, -pd / 2 + 0.2], [0.05, 0.4, 0.3], wood);
        k.within([0, 0, -pd / 2 + 0.2], 0, () => k.deck([0, h - 0.05, 0], [w * 0.94, 0.38], { board: 0.09, gap: 0.01, thick: 0.05 }, wood));
      }
      if (s.rail) {
        for (let i = 0; i < 5; i++) k.box([-w / 2 + 0.05 + (i / 4) * (w - 0.1), y - 0.02, -pd / 2 + 0.045], [0.07, h - y - 0.02, 0.07], wood);
        for (const x of SIDES) for (const z of [0.33, 0.68]) k.box([x * (w / 2 - 0.05), y - 0.02, -pd / 2 + pd * z], [0.07, h - y - 0.02, 0.07], wood);
        k.box([0, h - 0.04, -pd / 2 + 0.05], [w, 0.04, 0.1], wood);
        for (const x of SIDES) { k.box([x * (w / 2 - 0.05), h - 0.04, -pd * 0.16 + 0.05], [0.1, 0.04, pd * 0.68 - 0.1], wood); for (let i = 1; i < 4; i++) k.rope([x * (w / 2 - 0.05), y + (h - y) * i * 0.23, -pd / 2 + 0.05], [x * (w / 2 - 0.05), y + (h - y) * i * 0.23, pd * 0.18], paint.ropes(), { radius: 0.012 }); }
        for (let i = 1; i < 4; i++) k.rope([-w / 2 + 0.05, y + (h - y) * i * 0.23, -pd / 2 + 0.05], [w / 2 - 0.05, y + (h - y) * i * 0.23, -pd / 2 + 0.05], paint.ropes(), { radius: 0.012 });
      }
    });
    k.deck([0, y / 2 - 0.028, d / 2 - step / 2 - 0.01], [Math.min(1.4, w * 0.6), step - 0.02], { board: 0.14, thick: 0.028 }, wood);
    k.box([0, 0, d / 2 - 0.04], [Math.min(1.3, w * 0.56), y / 2 - 0.028, 0.028], wood);
  }),

  /** A little one with a bar to hold. */
  "with-handle": define({ shape: "round" as Shape, bar: "arc" as "arc" | "tee" | "ears", frame: "#e8e4da", pads: "#e0a63a", pads2: "#d9694a", foam: "#4f8f9c" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const rim = rimOf(s.shape, w / 2, d / 2);
    const y = Math.min(0.3, h * 0.32);
    ring(k, rim, y - 0.04, 0.03, 0.018, pipe);
    const legs = s.shape === "six" || s.shape === "eight" ? 6 : 6;
    for (let i = 0; i < legs; i++) { const [x, z] = rim.at((i + 0.5) / legs, 0.05); k.pole([x, 0, z], [x, y - 0.03, z], 0.015, pipe); k.lathe([x, 0, z], [[0.026, 0], [0.026, 0.03], [0.018, 0.04]], paint.rubber(), { sides: 8 }); }
    pad(k, rim, y, 0.15, s.pads2 ? [s.pads, s.pads2] : [s.pads], 0, 0.045);
    mat(k, rim, y - 0.02, 0.14, "#3b4044", 0.02);
    const [bx, bz] = rim.at(0.5 - 0.11, 0.05);
    const grip = paint.plastic(s.foam);
    if (s.bar === "arc") {
      k.tube([[bx, 0.02, bz], [bx, h * 0.6, bz], [bx * 0.92, h - 0.1, bz + 0.05], [bx * 0.6, h - 0.03, bz + 0.08], [0, h - 0.03, bz + 0.08], [-bx * 0.6, h - 0.03, bz + 0.08], [-bx * 0.92, h - 0.1, bz + 0.05], [-bx, h * 0.6, bz], [-bx, 0.02, bz]], 0.016, pipe, { sides: 8, curve: 2 });
      k.pole([-bx * 0.6, h - 0.03, bz + 0.08], [bx * 0.6, h - 0.03, bz + 0.08], 0.03, grip, { sides: 10 });
      k.pole([-bx, h * 0.62, bz], [bx, h * 0.62, bz], 0.013, pipe);
    } else if (s.bar === "tee") {
      for (const e of SIDES) k.tube([[e * bx, 0.02, bz], [e * bx * 0.4, h * 0.45, bz + 0.04], [e * 0.05, h * 0.62, bz + 0.06]], 0.016, pipe, { sides: 7, curve: 2 });
      k.pole([0, h * 0.5, bz + 0.05], [0, h - 0.03, bz + 0.09], 0.022, pipe, { sides: 9 });
      k.pole([-0.3, h - 0.03, bz + 0.09], [0.3, h - 0.03, bz + 0.09], 0.017, pipe);
      for (const e of SIDES) k.pole([e * 0.12, h - 0.03, bz + 0.09], [e * 0.31, h - 0.03, bz + 0.09], 0.028, grip, { sides: 10 });
      k.pole([-0.05, h * 0.62, bz + 0.06], [0.05, h * 0.62, bz + 0.06], 0.03, grip);
    } else {
      const face = h - 0.36;
      for (const e of SIDES) k.tube([[e * bx * 0.8, 0.02, bz], [e * bx * 0.8, face - 0.05, bz + 0.03], [e * 0.1, face + 0.03, bz + 0.05]], 0.016, pipe, { sides: 7, curve: 2 });
      k.pole([-bx * 0.95, face - 0.02, bz + 0.05], [bx * 0.95, face - 0.02, bz + 0.05], 0.026, grip, { sides: 10 });
      const flat = (r: number, x: number, up: number, z: number, thick: number, colour: string) => k.slab(Array.from({ length: 16 }, (_, i): At => { const a = (i / 16) * TURN; return [x + Math.sin(a) * r, face + up + Math.cos(a) * r, z]; }), thick, paint.plastic(colour));
      flat(0.15, 0, 0.13, bz + 0.05, 0.05, s.pads);
      for (const e of SIDES) { flat(0.065, e * 0.115, 0.29, bz + 0.047, 0.04, s.pads); flat(0.035, e * 0.115, 0.29, bz + 0.07, 0.012, s.pads2); flat(0.018, e * 0.055, 0.165, bz + 0.077, 0.008, "#33383d"); }
      flat(0.065, 0, 0.085, bz + 0.077, 0.012, "#f0ead8");
      flat(0.022, 0, 0.11, bz + 0.086, 0.01, "#33383d");
    }
  }),

  /** Without springs: bent rods carry the mat from below. */
  springless: define({ shape: "round" as Shape, frame: "#33383d", rods: 24, accent: "#5f9150" }, (k, { w, d, h }, s) => {
    const dark = paint.metal(s.frame);
    const rim = rimOf(s.shape, w / 2, d / 2);
    const y = Math.min(0.85, h * 0.33);
    const base = Math.min(w, d) * 0.14;
    ring(k, rim, 0.18, base, 0.028, dark, 7);
    for (let i = 0; i < s.rods; i++) { const t = (i + 0.5) / s.rods; const p = (inset: number, q: number): At => { const [x, z] = rim.at(t, inset); return [x, q, z]; }; k.tube([p(base, 0.18), p(base * 0.42, y * 0.45), p(0.1, y * 0.8), p(0.16, y - 0.02)], 0.011, paint.plastic(s.accent), { sides: 4 }); }
    for (let i = 0; i < 4; i++) { const p = (t: number, q: number): At => { const [x, z] = rim.at((i + 0.5) / 4 + t, base); return [x, q, z]; }; k.tube([p(-0.05, 0.18), p(-0.05, 0), p(0.05, 0), p(0.05, 0.18)], 0.024, dark); }
    mat(k, rim, y, 0.15, "#3f4549", 0.02);
    ring(k, rim, y, 0.155, 0.02, paint.fabric(s.accent));
    const poles = 8;
    for (let i = 0; i < poles; i++) { const p = (inset: number, q: number): At => { const [x, z] = rim.at((i + (s.shape === "rect" ? 0.5 : 0)) / poles, inset); return [x, q, z]; }; k.tube([p(base, 0.18), p(0.1, y * 0.55), p(0.012, y + 0.3), p(0.012, h * 0.72), p(0.17, h - 0.006)], 0.014, dark, { sides: 4, curve: 2 }); }
    k.sheet((u, v) => { const [x, z] = rim.at(u, 0.16 + 0.03 * v); return [x, y + (h - 0.06 - y) * v, z]; }, paint.net(), { parts: [rim.n, 1] });
    ring(k, rim, h - 0.05, 0.19, 0.016, paint.fabric(s.accent));
  }),

  /** A mat laced with rope into a frame of logs. */
  "log-frame": define({ shape: "six" as "six" | "rect", posts: false as boolean, wood: "#b98a55" }, (k, { w, d, h }, s) => {
    const log = paint.roughWood(s.wood);
    const ends = paint.logEnd();
    const r = 0.075;
    const y = s.posts ? Math.min(0.5, h * 0.35) : h - r;
    const n = s.shape === "six" ? 6 : 4;
    const out = s.shape === "six" ? 0.06 : 0.2;
    const [rx, rz] = [w / 2 - out - (n === 4 ? 0 : 0.045), d / 2 - out - (n === 4 ? 0 : 0.03)];
    const rim = n === 6 ? many(6, rx, rz) : rect(rx, rz, 0.02);
    const corner = (i: number, inset = 0): [number, number] => (n === 6 ? rim.at((i + 0.5) / 6, inset) : ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([a, b]): [number, number] => [a * (rx - inset), b * (rz - inset)])[i % 4]!);
    for (let i = 0; i < n; i++) {
      const [a, b] = [corner(i), corner((i + 1) % n)];
      const lift = i % 2 ? 0 : -0.035;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const more = (n === 6 ? 0.04 : 0.2) / long;
      k.pole([a[0] - (b[0] - a[0]) * more, y + lift, a[1] - (b[1] - a[1]) * more], [b[0] + (b[0] - a[0]) * more, y + lift, b[1] + (b[1] - a[1]) * more], r, log, { sides: 10, ends });
      k.pole([a[0] * 0.985, 0, a[1] * 0.985], [a[0] * 0.985, s.posts ? h - (i === 0 || i === 3 ? 0 : 0) : y, a[1] * 0.985], r * 1.15, log, { sides: 10, ends });
    }
    if (s.posts) { for (let q = 1; q < 4; q++) { const lift = y + (h - y) * q * 0.27; for (let i = 0; i < n - 1; i++) { const [a, b] = [corner(i), corner(i + 1)]; k.rope([a[0], lift, a[1]], [b[0], lift, b[1]], paint.ropes(), { radius: 0.014, sag: 0.04, parts: 4 }); } } }
    const inner = 0.24;
    mat(k, rim, y - 0.01, inner);
    ring(k, rim, y - 0.005, inner, 0.014, paint.ropes(), 5);
    const laces = 48;
    for (let i = 0; i < laces; i++) { const [[x, z], [a, b]] = [rim.at(i / laces, 0.02), rim.at((i + 0.5) / laces, inner)]; k.rope([x, y + r * 0.7, z], [a, y, b], paint.ropes(), { radius: 0.008, sides: 3 }); const [c, e] = rim.at((i + 1) / laces, 0.02); k.rope([a, y, b], [c, y + r * 0.7, e], paint.ropes(), { radius: 0.008, sides: 3 }); }
  }),

  /** A mat in a square case of boards. */
  "timber-box": define({ step: true, fence: false as boolean, wood: "#c08f58", pads: "#d8d0bd" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const y = s.fence ? Math.min(0.45, h * 0.35) : h;
    const room = s.step ? 0.34 : 0;
    const pd = d - room;
    k.within([0, 0, -room / 2], 0, () => {
      boardSides(k, [w - 0.06, pd - 0.06], y - 0.03, wood, 0.14);
      for (const x of SIDES) for (const z of SIDES) k.box([x * (w / 2 - 0.05), 0, z * (pd / 2 - 0.05)], [0.08, y - 0.032, 0.08], wood);
      for (const z of SIDES) k.box([0, y - 0.03, z * (pd / 2 - 0.09)], [w, 0.03, 0.18], wood);
      for (const x of SIDES) k.box([x * (w / 2 - 0.09), y - 0.031, 0], [0.18, 0.03, pd - 0.36], wood);
      k.within([0, 0, 0], 0, () => { const rim = rect(w / 2 - 0.17, pd / 2 - 0.17, 0.05); pad(k, rim, y - 0.036, 0.2, [s.pads], -0.02, 0.05); mat(k, rim, y - 0.05, 0.18); });
      if (s.fence) {
        for (const x of SIDES) for (const z of SIDES) k.box([x * (w / 2 - 0.05), y, z * (pd / 2 - 0.05)], [0.08, h - y, 0.08], wood);
        const pickets = (from: [number, number], to: [number, number]) => { const long = Math.hypot(to[0] - from[0], to[1] - from[1]); const n = Math.round(long / 0.15); for (const q of [0.14, 0.86]) k.beam([from[0], y + (h - y) * q, from[1]], [to[0], y + (h - y) * q, to[1]], [0.03, 0.07], wood); for (let i = 1; i < n; i++) k.box([from[0] + ((to[0] - from[0]) * i) / n, y + 0.04, from[1] + ((to[1] - from[1]) * i) / n], [from[0] === to[0] ? 0.02 : 0.07, h - y - 0.08, from[0] === to[0] ? 0.07 : 0.02], wood); };
        const [x, z] = [w / 2 - 0.05, pd / 2 - 0.05];
        pickets([-x, -z], [x, -z]); pickets([-x, -z], [-x, z]); pickets([x, -z], [x, z]);
      }
    });
    if (s.step) { k.deck([0, y * 0.5 - 0.03, d / 2 - room / 2], [w * 0.5, room], { board: 0.15, thick: 0.03 }, wood); for (const x of SIDES) k.box([x * w * 0.22, 0, d / 2 - room / 2], [0.04, y * 0.5 - 0.03, room - 0.05], wood); }
  }),

  /** Hard-wearing mats of slats in a hard floor, as on a playground. */
  playground: define({ mats: 1, floor: "concrete" as "concrete" | "rubber", shape: "rect" as Shape, tone: "#c9643f" }, (k, { w, d, h }, s) => {
    const rubber = s.floor === "rubber";
    const base = rubber ? paint.plastic(s.tone) : paint.concrete();
    if (s.shape === "rect") k.box([0, 0, 0], [w, h - 0.035, d], rubber ? paint.plastic("#4b5054") : base);
    else k.disc([0, 0, 0], w / 2, h - 0.035, base, { sides: 32 });
    const each = w / s.mats;
    for (let i = 0; i < s.mats; i++) {
      const cx = -w / 2 + each * (i + 0.5);
      const size = Math.min(each, d) - 0.5;
      if (s.shape !== "rect") {
        const rim = round(size / 2 + 0.02, size / 2 + 0.02);
        pad(k, rim, h - 0.001, 0.11, ["#e0a63a"], 0, 0.03);
        for (let q = 0; q < 14; q++) { const z = -size / 2 + 0.1 + ((q + 0.5) / 14) * (size - 0.2); const half = Math.sqrt(Math.max(0, (size / 2 - 0.09) ** 2 - z * z)); k.box([0, h - 0.034, z], [2 * half, 0.018, ((size - 0.2) / 14) * 0.82], paint.rubber("#3a3b3c")); }
        for (let q = 0; q < 24; q++) { const a = ((q + 0.5) / 24) * TURN; k.within([Math.sin(a) * (w / 2 - 0.12), h - 0.037, Math.cos(a) * (w / 2 - 0.12)], a, () => k.box([0, 0, 0], [0.12, 0.006, 0.12], paint.plastic("#e6dcc4"))); }
        continue;
      }
      const long = s.mats > 1 ? size : w - 0.5;
      const deep = s.mats > 1 ? size : d - 0.5;
      const edge = rubber ? paint.plastic([s.tone, "#e0a63a", "#4f8f9c", "#5f9150"][i % 4]) : paint.galvanised();
      for (const z of SIDES) k.box([cx, h - 0.036, z * (deep / 2 + 0.03)], [long + 0.18, 0.036, 0.09], edge);
      for (const x of SIDES) k.box([cx + x * (long / 2 + 0.045), h - 0.036, 0], [0.09, 0.036, deep - 0.03], edge);
      const n = Math.round(long / 0.085);
      for (let q = 0; q < n; q++) k.box([cx - long / 2 + ((q + 0.5) / n) * long, h - 0.034, 0], [(long / n) * 0.8, 0.018, deep - 0.02], paint.rubber("#3a3b3c"));
      for (const z of [-0.3, 0, 0.3]) k.box([cx, h - 0.035, z * deep], [long, 0.012, 0.02], paint.galvanised());
      for (const x of SIDES) for (const z of SIDES) k.pole([cx + x * (long / 2 + 0.045), h - 0.002, z * (deep / 2 + 0.03)], [cx + x * (long / 2 + 0.045), h, z * (deep / 2 + 0.03)], 0.014, paint.steel(), { sides: 6 });
    }
  }),

  /** Blown up with air: a ring, or a castle with towers. */
  inflatable: define({ make: "ring" as "ring" | "castle" | "arch", tone: "#4f8f9c", tone2: "#e0a63a", tone3: "#d9694a" }, (k, { w, d, h }, s) => {
    const [a, b, c] = [paint.plastic(s.tone), paint.plastic(s.tone2), paint.plastic(s.tone3)];
    if (s.make === "ring") {
      const r = h / 5.2;
      for (let i = 0; i < 3; i++) { const inset = r + i * 0.02; k.tube(Array.from({ length: 28 }, (_, j): At => { const t = (j / 28) * TURN; return [Math.sin(t) * (w / 2 - inset), r * 0.94 + i * r * 1.63, Math.cos(t) * (d / 2 - inset)]; }), r, [a, b, a][i]!, { closed: true, sides: 10 }); }
      const rim = round(w / 2 - r, d / 2 - r);
      mat(k, rim, h * 0.62, 0.02, s.tone3, 0.03);
      for (let i = 0; i < 6; i++) { const t = ((i + 0.5) / 6) * TURN; k.within([Math.sin(t) * (w / 2 - 0.03), h * 0.5, Math.cos(t) * (d / 2 - 0.03)], t, () => k.tube([[-0.09, 0, -0.01], [-0.06, -0.03, 0.026], [0.06, -0.03, 0.026], [0.09, 0, -0.01]], 0.011, paint.fabric("#f0ead8"), { sides: 5, curve: 2 })); }
      return;
    }
    const floor = Math.min(0.42, h * 0.18);
    const r = 0.21;
    const step = 0.5;
    const [x, z0, z1] = [w / 2 - r, -d / 2 + r, d / 2 - r - step];
    const lanes = Math.max(5, Math.round((w - 0.2) / 0.3));
    for (let i = 0; i < lanes; i++) { const each = (2 * x) / lanes; k.pole([-x + (i + 0.5) * each, floor - 0.13, z0], [-x + (i + 0.5) * each, floor - 0.13, z1 + 0.05], each * 0.53, i % 2 ? b : a, { sides: 10 }); }
    k.box([0, 0, (z0 + z1) / 2], [2 * x, floor - 0.12, z1 - z0], a);
    k.cushion([0, 0, d / 2 - step / 2 - 0.02], [w * 0.62, floor * 0.62, step], c, { puff: 0.08 });
    const wall = floor + (h - floor) * 0.42;
    const tubes = (from: [number, number], to: [number, number], top: number) => { const long = Math.hypot(to[0] - from[0], to[1] - from[1]); const n = Math.max(3, Math.round(long / 0.27)); for (let i = 0; i < n; i++) { const q = (i + 0.5) / n; const at: At = [from[0] + (to[0] - from[0]) * q, 0, from[1] + (to[1] - from[1]) * q]; const t = long / n / 2 + 0.012; k.lathe(at, [[t, 0.05], [t, top - t], [t * 0.75, top - t * 0.3], [0, top]], i % 2 ? b : a, { sides: 8 }); } };
    tubes([-x, z0], [x, z0], wall + 0.12); tubes([-x, z0], [-x, z1], wall); tubes([x, z0], [x, z1], wall);
    for (const e of SIDES) for (const z of [z0, z1]) {
      const top = s.make === "castle" ? h - 0.42 : z === z1 ? h - 0.55 : wall + 0.3;
      k.lathe([e * x, 0, z], [[r, 0], [r * 1.0, 0.1], [r * 0.92, top * 0.5], [r, top], [r * 0.7, top + 0.03]], c, { sides: 14 });
      if (s.make === "castle") k.lathe([e * x, top + 0.02, z], [[0.1, 0], [r, 0.02], [r * 0.6, 0.2], [0.03, 0.385], [0, 0.4]], b, { sides: 14 });
      else if (z === z0) k.lathe([e * x, top, z], [[r, 0], [r * 0.7, 0.12], [0, 0.17]], b, { sides: 14 });
    }
    if (s.make === "arch") k.tube([[-x, h - 0.62, z1], [-x * 0.9, h - 0.36, z1], [-x * 0.5, h - 0.2, z1], [0, h - 0.17, z1], [x * 0.5, h - 0.2, z1], [x * 0.9, h - 0.36, z1], [x, h - 0.62, z1]], 0.17, b, { sides: 12, curve: 2 });
    k.sheet((u, v) => [(u - 0.5) * 2 * (x - r), floor + 0.1 + v * (wall - floor - 0.05), z1], paint.net(), { parts: [1, 1] });
  }),

  /** A long mat full of air for tumbling. */
  "air-track": define({ make: "track" as "track" | "spot", tone: "#4f8f9c", side: "#e6e2d8" }, (k, { w, d, h }, s) => {
    const [top, side] = [paint.plastic(s.tone), paint.plastic(s.side)];
    const pump = 0.3;
    if (s.make === "track") {
      const long = w - pump - 0.02;
      k.within([-(pump + 0.02) / 2, 0, 0], 0, () => {
        k.cushion([0, 0, 0], [long, h, d], side, { puff: 0.01 });
        k.box([0, h - 0.004, 0], [long - 0.16, 0.005, d - 0.16], top);
        for (const z of SIDES) k.box([0, h, z * (d / 2 - 0.13)], [long - 0.2, 0.003, 0.03], side);
        for (const z of SIDES) k.box([0, h * 0.42, z * (d / 2 - 0.0035)], [long - 0.12, h * 0.16, 0.008], top);
        for (let i = 1; i < 6; i++) k.box([-long / 2 + (i / 6) * long, h, 0], [i === 3 ? 0.05 : 0.02, 0.003, d - 0.3], side);
        for (let i = 0; i < 4; i++) for (const z of SIDES) k.tube([[-long / 2 + ((i + 0.5) / 4) * long - 0.1, h * 0.72, z * (d / 2 - 0.01)], [-long / 2 + ((i + 0.5) / 4) * long, h * 0.62, z * (d / 2)], [-long / 2 + ((i + 0.5) / 4) * long + 0.1, h * 0.72, z * (d / 2 - 0.01)]], 0.01, paint.fabric("#33383d"), { sides: 5, curve: 2 });
      });
      k.cushion([w / 2 - 0.13, 0, 0.1], [0.26, 0.17, 0.26], paint.plastic("#4b5054"), { puff: 0 });
      k.pole([w / 2 - 0.2, 0.09, 0.0], [w / 2 - pump - 0.06, 0.1, -0.15], 0.025, paint.plastic("#4b5054"));
    } else {
      k.lathe([0, 0, 0], [[0, 0], [w / 2 - 0.06, 0], [w / 2 - 0.01, h * 0.2], [w / 2, h * 0.5], [w / 2 - 0.01, h * 0.8], [w / 2 - 0.06, h - 0.012]], side, { sides: 32 });
      k.lathe([0, 0, 0], [[w / 2 - 0.06, h - 0.012], [w / 2 - 0.1, h - 0.004], [0, h]], top, { sides: 32 });
      for (const [r, wide] of [[0.62, 0.03], [0.3, 0.03]] as const) k.lathe([0, h, 0], [[r * w / 2 + wide, -0.002], [r * w / 2 + wide, 0.004], [r * w / 2, 0.004]], side, { sides: 28 });
      k.around(4, w / 2 - 0.005, ([x, , z], turn) => k.within([x, h * 0.6, z], turn, () => k.tube([[-0.1, 0.03, 0], [0, 0, 0.012], [0.1, 0.03, 0]], 0.01, paint.fabric("#33383d"), { sides: 5, curve: 2 })), TURN / 8);
    }
  }),

  /** Two mats next to each other in one frame, with padding between. */
  "twin-bed": define({ net: true, pads: "#4b5054", pads2: "#d9694a", frame: "#8f979b" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const y = s.net ? Math.min(0.8, h * 0.32) : h;
    const rim = rect(w / 2, d / 2, 0.2);
    pipeLegs(k, rim, y - 0.05, 4, pipe, 0.075);
    ring(k, rim, y - 0.05, 0.075, 0.025, pipe, 5);
    for (const e of SIDES) k.within([e * (w / 4 - 0.02), 0, 0], 0, () => { const one = rect(w / 4 - 0.055, d / 2 - 0.075, 0.12); pad(k, one, y - 0.002, 0.24, [e > 0 ? s.pads : s.pads2]); mat(k, one, y - 0.03, 0.23, "#3b4044", 0.03, false); });
    k.box([0, y - 0.03, 0], [0.2, 0.05, d - 0.2], paint.plastic("#e6e2d8"));
    for (const z of SIDES) k.pole([0, 0, z * (d / 2 - 0.1)], [0, y - 0.04, z * (d / 2 - 0.1)], 0.02, pipe);
    if (s.net) safetyNet(k, rim, { y, top: h, inset: 0.13, poles: 8, way: "foam", foam: s.pads, frame: pipe });
  }),

  /** With a roof of cloth over the net. */
  roofed: define({ roof: "tent" as "tent" | "sail", poles: 6, frame: "#e6e2d8", tone: "#c9443b", tone2: "#f0ead8" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const y = Math.min(0.7, h * 0.25);
    const rim = round(w / 2 - 0.05, d / 2 - 0.05);
    const eaves = s.roof === "tent" ? h - Math.min(0.75, w * 0.26) : h - 0.32;
    pipeLegs(k, rim, y - 0.05, 3, pipe, 0.075);
    ring(k, rim, y - 0.05, 0.075, 0.024, pipe);
    pad(k, rim, y, 0.22, s.roof === "tent" ? [s.tone, s.tone2] : [s.tone], 0.06);
    mat(k, rim, y - 0.03, 0.26);
    safetyNet(k, rim, { y, top: eaves + (s.roof === "tent" ? -0.02 : 0.04), inset: 0.13, poles: s.poles, way: "foam", foam: s.tone, frame: pipe });
    if (s.roof === "tent") {
      const at = (u: number, v: number): At => { const a = u * TURN; const r = (w / 2) * (1 - v) + 0.02 * v; return [Math.sin(a) * r, eaves + (h - 0.13 - eaves) * (0.6 * v + 0.4 * v * v), Math.cos(a) * r * (d / w)]; };
      k.sheet(at, paint.fabric(s.tone), { parts: [16, 4], stripe: paint.fabric(s.tone2) });
      k.sheet((u, v) => { const [x, , z] = at(u, 0); return [x, eaves - (1 - v) * (0.08 + 0.07 * Math.abs(Math.sin(u * 16 * Math.PI))), z]; }, paint.fabric(s.tone2), { parts: [64, 1] });
      k.lathe([0, h - 0.16, 0], [[0.03, 0], [0.05, 0.05], [0.03, 0.09], [0.012, 0.11], [0, 0.16]], paint.plastic(s.tone), { sides: 10 });
    } else {
      k.sheet((u, v) => { const a = u * TURN; const r = 1 - 0.98 * v; const wave = Math.cos(a * s.poles); return [Math.sin(a) * r * (w / 2 - 0.02 - 0.06 * (1 - wave)), eaves + 0.05 + 0.24 * (1 - r * r) + 0.03 * wave * r, Math.cos(a) * r * (d / 2 - 0.02 - 0.06 * (1 - wave))]; }, paint.fabric(s.tone), { parts: [32, 3], size: [w, w] });
      k.lathe([0, h - 0.035, 0], [[0.09, 0], [0.08, 0.02], [0, 0.035]], paint.plastic(s.tone2), { sides: 12 });
    }
  }),

  /** Bows that cross over the mat and carry a dome of net. */
  dome: define({ bows: 3, frame: "#e0a63a", pads: "#3f6f9c" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const y = Math.min(0.55, h * 0.25);
    const rim = round(w / 2 + 0.008, d / 2 + 0.025);
    pipeLegs(k, rim, y - 0.05, 3, pipe, 0.05);
    ring(k, rim, y - 0.05, 0.05, 0.024, pipe);
    pad(k, rim, y, 0.24, [s.pads], 0.03);
    mat(k, rim, y - 0.03, 0.26);
    const over = (t: number, q: number, more = 0): At => { const e = q * Math.PI / 2; const [x, z] = rim.at(t, 0.03); return [x * Math.cos(e) ** 0.8, y + (h - 0.022 - more - y) * Math.sin(e), z * Math.cos(e) ** 0.8]; };
    for (let i = 0; i < s.bows; i++) {
      const t = (i + 0.5) / (s.bows * 2);
      k.tube([...Array.from({ length: 8 }, (_, j) => over(t, j / 8)), ...Array.from({ length: 9 }, (_, j) => over(t + 0.5, 1 - j / 8))].map(([x, a, z]): At => [x * 1.0, a - i * 0.012, z]), 0.02, pipe, { sides: 7 });
      for (const e of [t, t + 0.5]) { const [x, , z] = over(e, 0); k.pole([x, y - 0.12, z], [x, y + 0.02, z], 0.022, pipe); }
    }
    for (const q of [0.33, 0.62]) k.tube(Array.from({ length: 24 }, (_, j) => over(j / 24, q)), 0.012, pipe, { closed: true, sides: 5 });
    k.sheet((u, v) => over(u, v * 0.985, 0.03), paint.net("#4b5054"), { parts: [24, 6], size: [w * 3, h * 1.4] });
  }),

  /** With a chute down one side and steps up the back. */
  "with-slide": define({ frame: "#4f7f52", pads: "#e0a63a", chute: "#c9443b" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const out = Math.min(1.45, w * 0.36);
    const size = w - out;
    const y = Math.min(0.8, h * 0.34);
    k.within([-out / 2, 0, 0], 0, () => {
      const rim = round(size / 2, d / 2 + 0.07);
      pipeLegs(k, rim, y - 0.05, 3, pipe, 0.075);
      ring(k, rim, y - 0.05, 0.075, 0.024, pipe);
      pad(k, rim, y, 0.22, [s.pads], 0.06);
      mat(k, rim, y - 0.03, 0.26);
      safetyNet(k, rim, { y, top: h, inset: 0.2, poles: 6, way: "hoop", foam: s.chute, frame: pipe });
    });
    k.within([w / 2 - out - 0.12, 0, 0], Math.PI / 2, () => {
      const long = out + 0.12;
      k.sheet((u, v) => { const q = Math.max(0, (v - 0.12) / 0.88); const up = 0.14 + (y - 0.12) * (1 - Math.min(1, 1.12 * q)) - 0.025 * Math.sin(q * TURN); return [(u - 0.5) * 0.5, up + (u < 0.13 || u > 0.87 ? 0.12 : 0), v * long]; }, paint.plastic(s.chute), { parts: [8, 10], thickness: 0.018 });
      k.box([0, 0, long - 0.2], [0.36, 0.14, 0.05], paint.plastic(s.chute));
      for (const e of SIDES) k.tube([[e * 0.27, y - 0.1, 0.06], [e * 0.27, y + 0.5, 0.06], [e * 0.27, y + 0.55, 0.2], [e * 0.27, y + 0.1, 0.34]], 0.015, pipe, { sides: 6, curve: 2 });
    });
  }),

  /** A woven net to jump and lie on, in an open frame. */
  "net-bed": define({ make: "steel" as "steel" | "posts", tone: "#3a3f42", cord: "#c9643f" }, (k, { w, d, h }, s) => {
    const posts = s.make === "posts";
    const y = posts ? Math.min(0.6, h * 0.5) : h - 0.03;
    const [x, z] = [w / 2 - (posts ? 0.09 : 0.03), d / 2 - (posts ? 0.09 : 0.03)];
    const cord = paint.ropes(s.cord);
    if (posts) {
      const log = paint.roughWood(s.tone);
      for (const a of SIDES) for (const b of SIDES) { k.pole([a * x, 0, b * z], [a * x, h, b * z], 0.085, log, { sides: 11, ends: paint.logEnd() }); for (const q of [-0.03, 0.03]) k.tube(Array.from({ length: 8 }, (_, i): At => { const t = (i / 8) * TURN; return [a * x + Math.sin(t) * 0.095, y + q, b * z + Math.cos(t) * 0.095]; }), 0.016, cord, { closed: true, sides: 5 }); }
      for (const b of [-1]) for (const q of [0.45, 0.85]) k.rope([-x, y + (h - y) * q, b * z], [x, y + (h - y) * q, b * z], cord, { radius: 0.017, sag: 0.05 });
      for (const a of SIDES) k.rope([a * x, y + (h - y) * 0.85, -z], [a * x, y + (h - y) * 0.85, z], cord, { radius: 0.017, sag: 0.05 });
    } else {
      const pipe = paint.metal(s.tone);
      const rim = rect(w / 2 - 0.03, d / 2 - 0.03, 0.22);
      ring(k, rim, y, 0, 0.03, pipe, 9);
      for (const a of SIDES) for (const b of SIDES) { k.pole([a * (x - 0.1), 0, b * (z - 0.1)], [a * (x - 0.06), y, b * (z - 0.06)], 0.025, pipe); k.lathe([a * (x - 0.1), 0, b * (z - 0.1)], [[0.05, 0], [0.05, 0.012], [0.026, 0.02]], pipe, { sides: 10 }); }
    }
    const [ix, iz] = [x - (posts ? 0.1 : 0.12), z - (posts ? 0.1 : 0.12)];
    const at = (p: number, q: number): At => { const pull = posts ? 0.09 : 0; return [p * ix * (1 - pull * (1 - q * q)), y - (posts ? 0.13 : 0.08) * (1 - p * p) * (1 - q * q), q * iz * (1 - pull * (1 - p * p))]; };
    const [nx, nz] = [Math.min(16, Math.round(w / 0.17)), Math.min(12, Math.round(d / 0.17))];
    for (let i = 0; i <= nx; i++) k.tube(Array.from({ length: 6 }, (_, j) => at(-1 + (2 * i) / nx, -1 + (2 * j) / 5)), i % nx ? 0.009 : 0.018, cord, { sides: 4 });
    for (let i = 0; i <= nz; i++) k.tube(Array.from({ length: 6 }, (_, j) => at(-1 + (2 * j) / 5, -1 + (2 * i) / nz)), i % nz ? 0.009 : 0.018, cord, { sides: 4 });
    if (!posts) {
      const lace = (a: At, b: At) => k.beam(a, b, [0.012, 0.012], cord);
      for (let i = 0; i <= nx; i++) for (const b of SIDES) { const p = at(-1 + (2 * i) / nx, b); lace(p, [p[0] * 1.02, y, b * (z + 0.02)]); }
      for (let i = 0; i <= nz; i++) for (const a of SIDES) { const p = at(a, -1 + (2 * i) / nz); lace(p, [a * (x + 0.02), y, p[2] * 1.02]); }
    } else for (const a of SIDES) for (const b of SIDES) k.rope(at(a, b), [a * x, y, b * z], cord, { radius: 0.018 });
  }),

  /** A mat laced over the opening of a tractor tyre. */
  tyre: define({ cord: "#e0a63a" }, (k, { w, d, h }, s) => {
    const r = w / 2;
    const tyre = paint.rubber("#3f4142");
    const oval: [number, number] = [1, d / w];
    k.lathe([0, 0, 0], [[r * 0.5, 0.01], [r * 0.8, 0], [r * 0.95, h * 0.1], [r * 0.965, h * 0.5], [r * 0.95, h * 0.9], [r * 0.8, h * 0.985], [r * 0.58, h * 0.94], [r * 0.5, h * 0.85], [r * 0.52, h * 0.5]], tyre, { sides: 32, stretch: oval });
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TURN; for (const e of SIDES) k.within([Math.sin(a) * r * 0.965, h * 0.5, Math.cos(a) * r * 0.965 * oval[1]], a, () => k.beam([0, e * h * 0.03, 0.001], [e * r * 0.13, e * h * 0.4, -0.006], [0.05, 0.05], tyre)); }
    const rim = round(r * 0.55, r * 0.55 * oval[1]);
    mat(k, rim, h - 0.035, 0.03, "#5a6166");
    for (let i = 0; i < 20; i++) { const [[x, z], [a, b]] = [rim.at(i / 20, 0.05), rim.at((i + 0.5) / 20, -r * 0.2)]; const [c, e] = rim.at((i + 1) / 20, 0.05); k.rope([x, h - 0.03, z], [a, h - 0.004, b], paint.ropes(s.cord), { radius: 0.01, sides: 4 }); k.rope([a, h - 0.004, b], [c, h - 0.03, e], paint.ropes(s.cord), { radius: 0.01, sides: 4 }); }
  }),

  /** On a round wall, laid of stones or bricks. */
  "wall-ring": define({ wall: "stone" as "stone" | "brick", pads: "#8a9a7c" }, (k, { w, d, h }, s) => {
    const deep = 0.24;
    const room = 0.34;
    const [rx, rz] = [w / 2, (d - room) / 2];
    k.within([0, 0, -room / 2], 0, () => {
      const oval: [number, number] = [1, rz / rx];
      if (s.wall === "stone") k.stoneRing([0, 0, 0], [rx - deep / 2 - 0.02, rz - deep / 2 - 0.02], h - 0.05, [0.4, 0.15, deep], paint.stone("#b3aa9a"));
      else { k.lathe([0, 0, 0], [[rx - 0.03, 0], [rx - 0.03, h - 0.08], [rx - deep, h - 0.08]], paint.redBrick(), { sides: 36, stretch: oval }); for (let i = 0; i < 44; i++) { const a = (i / 44) * TURN; k.within([Math.sin(a) * (rx - 0.13), h - 0.08, Math.cos(a) * (rz - 0.13)], a, () => k.box([0, 0, 0], [(TURN * rx) / 44 - 0.03, 0.07, 0.26], paint.redBrick("#e8d8d0"))); } }
      const rim = round(rx - deep + 0.05, rz - deep + 0.05);
      pad(k, rim, h - 0.005, 0.24, [s.pads], -0.03, 0.045);
      mat(k, rim, h - 0.03, 0.2);
    });
    if (s.wall === "stone") for (const x of [-0.32, 0.02, 0.34]) k.rock([x, 0, d / 2 - 0.17], [0.42, h * 0.52, 0.36], paint.stone("#a8a090"), true);
    else k.box([0, 0, d / 2 - 0.19], [0.9, h * 0.5, 0.36], paint.redBrick());
  }),

  /** A long bed with a net, and a basket on a board at one end. */
  court: define({ frame: "#4b5054", pads: "#c9743a", board: "#f0ead8" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const y = Math.min(0.8, h * 0.28);
    const net = h - 0.55;
    const rim = rect(w / 2, d / 2, 0.24);
    pipeLegs(k, rim, y - 0.05, 4, pipe, 0.075);
    ring(k, rim, y - 0.05, 0.075, 0.026, pipe, 5);
    pad(k, rim, y, 0.26, [s.pads], 0.06);
    mat(k, rim, y - 0.03, 0.3);
    safetyNet(k, rim, { y, top: net, inset: 0.13, poles: 8, way: "foam", foam: s.frame, frame: pipe });
    k.within([-w / 2 + 0.12, 0, 0], Math.PI / 2, () => {
      for (const e of SIDES) k.pole([e * 0.2, y + 0.4, 0], [e * 0.2, h - 0.3, 0.03], 0.018, pipe);
      const low = h - 0.62;
      k.box([0, low, 0.06], [0.9, 0.62, 0.03], paint.plastic(s.board));
      for (const [px, py, a, b] of [[0, low + 0.12, 0.36, 0.02], [0, low + 0.36, 0.36, 0.02], [-0.17, low + 0.12, 0.02, 0.26], [0.17, low + 0.12, 0.02, 0.26]] as const) k.box([px, py, 0.078], [a, b, 0.006], paint.plastic(s.pads));
      k.tube(Array.from({ length: 16 }, (_, i): At => { const a = (i / 16) * TURN; return [Math.sin(a) * 0.17, low + 0.08, 0.27 + Math.cos(a) * 0.17]; }), 0.012, paint.metal("#c9443b"), { closed: true });
      k.sheet((u, v) => { const a = u * TURN; const r = 0.1 + 0.07 * v; return [Math.sin(a) * r, low + 0.08 - 0.3 * (1 - v), 0.27 + Math.cos(a) * r]; }, paint.net("#f0ead8"), { parts: [10, 1] });
    });
  }),

  /** Tall masts with elastic ropes that hold a harness. */
  bungee: define({ frame: "#e6e2d8", pads: "#3f6f9c", cord: "#d9694a" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const y = Math.min(0.75, h * 0.24);
    const half = Math.min(w, d) * 0.34;
    const rim = many(8, half, half);
    pipeLegs(k, rim, y - 0.05, 4, pipe, 0.03);
    ring(k, rim, y - 0.05, 0.03, 0.026, pipe);
    pad(k, rim, y, 0.26, [s.pads, "#e6e2d8"]);
    mat(k, rim, y - 0.03, 0.25);
    const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
    for (const a of SIDES) {
      k.beam([a * x, 0.04, -d / 2], [a * x, 0.04, d / 2], [0.08, 0.08], pipe);
      k.tube([[a * x, 0.04, 0], [a * (x + 0.0), h * 0.6, 0], [a * (x - 0.08), h * 0.85, 0], [a * (x - 0.35), h - 0.035, 0]], 0.035, pipe, { sides: 9, curve: 3 });
      for (const b of SIDES) k.pole([a * x, 0.06, b * (z - 0.05)], [a * x, h * 0.55, 0], 0.022, pipe);
      const tip: At = [a * (x - 0.35), h - 0.06, 0];
      k.lathe([tip[0], h - 0.12, 0], [[0, 0], [0.04, 0.02], [0.04, 0.07], [0, 0.09]], paint.plastic("#33383d"), { sides: 10 });
      for (const q of [-0.03, 0, 0.03]) k.rope([tip[0], tip[1], q], [a * 0.2, y + 0.95, q], paint.ropes(s.cord), { radius: 0.012 });
      k.beam([a * 0.2, y + 0.97, 0], [a * 0.17, y + 0.62, 0], [0.04, 0.012], paint.fabric("#33383d"));
    }
    k.beam([-x, 0.04, 0], [-half, 0.04, 0], [0.07, 0.07], pipe);
    k.beam([x, 0.04, 0], [half, 0.04, 0], [0.07, 0.07], pipe);
    for (const [r, low] of [[0.17, 0.58], [0.19, 0.42]] as const) k.lathe([0, y + low, 0], [[r, 0], [r, 0.08], [r - 0.015, 0.08], [r - 0.015, 0]], paint.fabric(s.cord), { sides: 16 });
    for (const a of SIDES) k.tube([[a * 0.12, y + 0.44, 0.13], [a * 0.09, y + 0.24, 0.06], [a * 0.09, y + 0.24, -0.06], [a * 0.12, y + 0.44, -0.13]], 0.016, paint.fabric("#33383d"), { sides: 5, curve: 2 });
  }),
};
