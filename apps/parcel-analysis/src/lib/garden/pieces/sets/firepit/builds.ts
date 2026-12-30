import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const { PI, sin, cos, min, max } = Math;
const TURN = PI * 2;
const dark = () => paint.metal("#2f3133");

/** A fire whose highest flame ends at `top`. */
const blaze = (k: Kit, [x, y, z]: At, r: number, top: number, logs = 5) => k.fire([x, y, z], r, top - y, { logs, flames: 7 });

const hoop = (k: Kit, [x, y, z]: At, r: number, thick: number, p: Paint, parts = 20, sides = 5) =>
  k.tube(Array.from({ length: parts }, (_, i): At => [x + sin((i / parts) * TURN) * r, y, z + cos((i / parts) * TURN) * r]), thick, p, { sides, closed: true });

function bowl(k: Kit, [x, y, z]: At, r: number, deep: number, p: Paint, lip = 0.02) {
  k.lathe([x, y, z], [[0, 0], [r * 0.45, deep * 0.1], [r * 0.8, deep * 0.45], [r - lip, deep * 0.96], [r, deep * 0.96], [r, deep], [r - lip - 0.012, deep], [r * 0.78, deep * 0.52], [r * 0.4, deep * 0.24], [0, deep * 0.2]], p, { sides: 28 });
  k.disc([x, y + deep * 0.45, z], r * 0.72, 0.025, paint.embers(), { sides: 18 });
}

function roundGrate(k: Kit, [x, y, z]: At, r: number, p: Paint) {
  hoop(k, [x, y, z], r, 0.008, p);
  const rods = max(7, Math.round((2 * r) / 0.055));
  for (let i = 1; i < rods; i++) { const a = -r + (2 * r * i) / rods; const long = Math.sqrt(r * r - a * a); k.beam([x + a, y, z - long], [x + a, y, z + long], [0.009, 0.009], p); }
}

/** A wall along a part of a circle. The angles are in turns from the front. */
function bend(k: Kit, [r0, r1]: [number, number], [y0, y1]: [number, number], p: Paint, { from = 0, to = 1, parts = 18, gap = 0 }: { from?: number; to?: number; parts?: number; gap?: number } = {}) {
  for (let i = 0; i < parts; i++) {
    const [a, b] = [(from + ((to - from) * i) / parts) * TURN + gap, (from + ((to - from) * (i + 1)) / parts) * TURN - gap];
    k.slab([[sin(a) * r0, y1, cos(a) * r0], [sin(b) * r0, y1, cos(b) * r0], [sin(b) * r1, y1, cos(b) * r1], [sin(a) * r1, y1, cos(a) * r1]], y1 - y0, p);
  }
}

function logs(k: Kit, [x, y, z]: At, [w, h, d]: At, r = 0.055) {
  const across = max(1, Math.floor(w / (r * 2)));
  const rows = max(1, Math.floor(h / (r * 1.75)));
  for (let j = 0; j < rows; j++) for (let i = 0; i < across - (j % 2); i++) { const a = x + (i - (across - 1 - (j % 2)) / 2) * r * 2; const b = y + r + j * r * 1.75; k.pole([a, b, z - d / 2], [a, b, z + d / 2 - k.random(0, 0.03)], r * k.random(0.85, 1), paint.bark("#8d7358"), { sides: 6, ends: paint.logEnd() }); }
}

/** Dark stones over a gas burner, with a row or a ring of flames. */
function lava(k: Kit, y: number, [w, d]: [number, number], top: number) {
  const stone = paint.stone("#6b6663");
  const across = max(3, Math.round(w / 0.09));
  const deep = max(2, Math.round(d / 0.09));
  for (let i = 0; i < across; i++) for (let j = 0; j < deep; j++) k.rock([((i + 0.5) / across - 0.5) * w + k.random(-0.01, 0.01), y - 0.02, ((j + 0.5) / deep - 0.5) * d + k.random(-0.01, 0.01)], [0.1, k.random(0.05, 0.075), 0.095], stone);
  const fires = max(1, Math.round(w / d));
  for (let i = 0; i < fires; i++) k.fire([((i + 0.5) / fires - 0.5) * w * 0.86, y + 0.02, 0], min(0.12, d * 0.4), (top - y - 0.02) * (i === Math.floor(fires / 2) ? 1 : k.random(0.7, 0.95)), { logs: 0, flames: 6 });
}

function guard(k: Kit, y: number, [w, d]: [number, number], high: number) {
  const glass = paint.glass();
  for (const s of [-1, 1]) { k.box([0, y, (s * d) / 2], [w, high, 0.008], glass); k.box([(s * w) / 2, y, 0], [0.008, high, d - 0.01], glass); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - 0.01), y, b * (d / 2 - 0.01)], [0.03, 0.03, 0.03], paint.steel());
}

export const BUILDS = {
  /** An open bowl of steel. */
  "steel-bowl": define({ on: "legs" as "legs" | "ring" | "timber", rust: false as boolean, handles: true as boolean }, (k, { w, h }, s) => {
    const skin = s.rust ? paint.rustedSteel() : paint.metal("#45494c");
    const r = w / 2 - (s.handles ? 0.04 : 0);
    const deep = min(0.24, r * 0.55);
    const low = { legs: 0.16, ring: 0.05, timber: 0.17 }[s.on];
    bowl(k, [0, low, 0], r, deep, skin);
    blaze(k, [0, low + deep * 0.5, 0], r * 0.5, h);
    if (s.handles) k.around(4, r - 0.004, ([x, , z], turn) => k.within([x, low + deep * 0.86, z], turn, () => k.tube([[-0.07, 0, 0], [-0.06, 0, 0.036], [0.06, 0, 0.036], [0.07, 0, 0]], 0.009, skin, { sides: 6 })));
    if (s.on === "legs") k.around(4, r * 0.62, ([x, , z]) => k.beam([x * 1.3, 0, z * 1.3], [x, low + deep * 0.32, z], [0.04, 0.012], skin), PI / 4);
    else if (s.on === "ring") k.lathe([0, 0, 0], [[r * 0.55, 0], [r * 0.55, low + deep * 0.2], [r * 0.53, low + deep * 0.2], [r * 0.53, 0]], skin, { sides: 24, sharp: true });
    else for (const [turn, y] of [[PI / 4, 0], [-PI / 4, 0.06]] as const) k.within([0, y, 0], turn, () => { const wood = paint.roughWood("#a57f58"); for (const e of [-1, 1]) k.box([e * r * 0.55, 0, 0], [r * 0.9, 0.15 + (y ? 0 : 0.03), 0.13], wood); if (!y) k.box([0, 0, 0], [r * 0.4, 0.055, 0.13], wood); else k.box([0, 0.005, 0], [r * 0.4, 0.09, 0.128], wood); });
  }),

  /** Stones laid in a ring. */
  "stone-ring": define({ stone: "boulders" as "boulders" | "blocks" | "setts", grate: false as boolean, colour: "#a8a39a" }, (k, { w, h }, s) => {
    const r = w / 2;
    const stone = paint.stone(s.colour);
    const floor = () => k.disc([0, 0, 0], r * 0.72, 0.03, paint.stone("#7d7770"), { sides: 20 });
    if (s.stone === "boulders") { const n = max(9, Math.round((r * TURN) / 0.36)); k.around(n, r - 0.15, ([x, , z], turn) => k.within([x, 0, z], turn, () => k.rock([0, 0, 0], [0.37, k.random(0.2, 0.3), 0.31], stone, true))); k.around(n - 3, r - 0.37, ([x, , z]) => k.rock([x, 0, z], [0.16, k.random(0.08, 0.13), 0.14], stone)); floor(); }
    else if (s.stone === "blocks") { const high = min(0.36, h * 0.45); k.stoneRing([0, 0, 0], r - 0.085, high, [0.24, 0.12, 0.17], stone); k.lathe([0, 0, 0], [[r - 0.16, 0.02], [r - 0.16, high - 0.02], [r - 0.18, high - 0.02], [r - 0.18, 0.02]], paint.rustedSteel(), { sides: 24, sharp: true }); floor(); }
    else {
      for (let i = 0; i < 4; i++) { const a = r - 0.07 - i * 0.125; const n = Math.round((a * TURN) / 0.13); k.around(n, a, ([x, , z], turn) => k.box([x, 0, z], [0.118, 0.045 + (i === 3 ? 0.06 : 0) + k.random(0, 0.008), 0.112], stone, { turn: [0, turn, 0] }), (i % 2) * (PI / n)); }
      k.disc([0, 0, 0], r - 0.48, 0.035, paint.ash("#8f8a83"), { sides: 18 });
    }
    blaze(k, [0, 0.03, 0], (s.stone === "setts" ? r - 0.5 : r * 0.62) * 0.72, h, 6);
    if (s.grate) { const y = min(0.36, h * 0.45) + 0.012; const g = r * 0.76; const steel = paint.rustedSteel("#8a6a58"); k.beam([-g, y, 0], [g, y, 0], [0.02, 0.012], steel); k.tube(Array.from({ length: 11 }, (_, i): At => { const a = (i / 10) * PI + PI / 2; return [sin(a) * g, y, cos(a) * g]; }), 0.009, steel, { sides: 5 }); for (let i = 1; i < 16; i++) { const a = -g + (2 * g * i) / 16; k.beam([a, y, 0], [a, y, -Math.sqrt(g * g - a * a)], [0.009, 0.009], steel); } }
  }),

  /** A low wall with a flat rim, round or square. */
  "walled-pit": define({ wall: "red" as "red" | "yellow" | "stone", shape: "round" as "round" | "square" | "half" }, (k, { w, d, h }, s) => {
    const wall = { red: paint.redBrick(), yellow: paint.yellowBrick(), stone: paint.masonry() }[s.wall];
    const cap = paint.concrete("#b9b4a9");
    const [r, thick, high] = [w / 2, 0.24, min(0.42, h * 0.5)];
    if (s.shape === "round") { bend(k, [r - thick - 0.02, r - 0.03], [0, high - 0.05], wall, { parts: 22 }); bend(k, [r - thick - 0.05, r], [high - 0.05, high], cap, { parts: 22, gap: 0.004 }); k.disc([0, 0, 0], r - thick, high * 0.5, paint.ash("#8f8a83"), { sides: 20 }); blaze(k, [0, high * 0.5, 0], (r - thick) * 0.62, h, 6); return; }
    if (s.shape === "square") {
      const z = d / 2;
      for (const e of [-1, 1]) { k.box([0, 0, e * (z - thick / 2 - 0.02)], [w - 0.04, high - 0.05, thick], wall); k.box([e * (r - thick / 2 - 0.02), 0, 0], [thick, high - 0.05, d - 2 * thick - 0.04], wall); k.box([0, high - 0.05, e * (z - thick / 2 - 0.02)], [w, 0.05, thick + 0.04], cap); k.box([e * (r - thick / 2 - 0.02), high - 0.05, 0], [thick + 0.04, 0.05, d - 2 * thick - 0.09], cap); }
      k.box([0, 0, 0], [w - 2 * thick, high * 0.5, d - 2 * thick], paint.ash("#8f8a83")); blaze(k, [0, high * 0.5, 0], (r - thick) * 0.68, h, 6);
      return;
    }
    const y = h - 0.01;
    const z = d / 2 - r;
    k.within([0, 0, z], 0, () => {
      bend(k, [r - thick - 0.02, r - 0.03], [0, high - 0.05], wall, { from: -0.25, to: 0.25, parts: 11 }); bend(k, [r - thick - 0.05, r], [high - 0.05, high], cap, { from: -0.25, to: 0.25, parts: 11, gap: 0.004 });
      const back = d - r;
      k.box([0, 0, -back / 2], [w - 0.06, y - 0.1, back], wall); for (const e of [-1, 1]) k.box([e * (r - 0.2), 0, 0.12], [0.34, high + 0.1, 0.24], wall);
      k.box([0, y - 0.1, -back / 2], [w, 0.06, back + 0.02], cap); k.box([0, y - 0.04, -back / 2], [w * 0.5, 0.05, back], cap);
      k.within([0, 0, 0.02], 0, () => { bend(k, [0, r - thick], [0, high * 0.45], paint.ash("#8f8a83"), { from: -0.25, to: 0.25, parts: 8 }); });
      blaze(k, [0, high * 0.45, r * 0.32], r * 0.36, high + 0.55, 5);
    });
  }),

  /** A ring of seats around a fire, open to the front. */
  "seat-circle": define({ wall: "brick" as "brick" | "stone" | "timber", back: true as boolean }, (k, { w, h }, s) => {
    const r = w / 2;
    const wall = { brick: paint.redBrick(), stone: paint.masonry(), timber: paint.roughWood("#8d6c4c") }[s.wall];
    const seat = 0.43;
    const [from, to] = [0.1, 0.9];
    k.disc([0, 0, 0], r, 0.03, s.wall === "timber" ? paint.gravel("#e0d8c8") : paint.concrete("#cfc8ba"), { sides: 32 });
    if (s.wall === "timber") {
      const n = 26;
      for (let i = 0; i <= n; i++) { const a = (from + ((to - from) * i) / n) * TURN; const long = (r * TURN * (to - from)) / n; const high = h - 0.02 - (i % 3) * 0.05; k.pole([sin(a) * (r - 0.17), 0, cos(a) * (r - 0.17)], [sin(a) * (r - 0.17), high, cos(a) * (r - 0.17)], long * 0.47, wall, { sides: 8, ends: paint.logEnd() }); }
      k.around(7, r - 0.42, ([x, , z]) => k.pole([x, 0, z], [x, seat - 0.05, z], 0.07, wall, { sides: 8 }), PI * 0.28);
    } else {
      bend(k, [r - 0.56, r - 0.2], [0.03, seat - 0.05], wall, { from, to, parts: 18 });
      if (s.back) { bend(k, [r - 0.2, r - 0.02], [0.03, h - 0.05], wall, { from, to, parts: 20 }); bend(k, [r - 0.23, r], [h - 0.05, h], paint.concrete("#b9b4a9"), { from, to, parts: 20 }); }
    }
    const wood = s.wall === "timber" ? paint.roughWood("#c49a68") : paint.wood(paint.WOOD.larch);
    for (const q of [0, 1, 2]) bend(k, [r - 0.62 + q * 0.135, r - 0.62 + q * 0.135 + 0.125], [seat - 0.05, seat - 0.012], wood, { from: from + 0.003, to: to - 0.003, parts: 14, gap: 0.004 });
    const pit = min(0.55, r * 0.32);
    if (s.wall === "brick") bend(k, [pit - 0.13, pit], [0.03, 0.27], wall, { parts: 16 }); else k.around(12, pit - 0.1, ([x, , z]) => k.rock([x, 0.02, z], [0.28, k.random(0.18, 0.25), 0.24], s.wall === "stone" ? paint.concrete("#a39c8f") : paint.stone("#a39c8f")));
    blaze(k, [0, 0.03, 0], pit * 0.6, s.back ? min(h, 0.85) : h, 6);
  }),

  /** A square box of steel plates. */
  "steel-cube": define({ look: "plain" as "plain" | "trees" | "store", rust: true as boolean }, (k, { w, d, h }, s) => {
    const skin = s.rust ? paint.rustedSteel() : paint.metal("#45494c");
    const store = s.look === "store";
    const top = h - 0.32;
    const [low, t] = [store ? 0.02 : 0.06, 0.012];
    const pit = store ? top - 0.24 : low;
    for (const e of [-1, 1]) { k.box([e * (w / 2 - t / 2), low, 0], [t, top - low, d], skin); k.box([0, pit, e * (d / 2 - t / 2)], [w - 2 * t, top - pit, t], skin); k.box([0, top, e * (d / 2 - 0.03)], [w, 0.012, 0.06], skin); k.box([e * (w / 2 - 0.03), top, 0], [0.06, 0.012, d - 0.12], skin); }
    k.box([0, pit + 0.02, 0], [w - 2 * t, 0.02, d - 2 * t], skin);
    k.box([0, top - 0.14, 0], [w - 2 * t, 0.03, d - 2 * t], paint.embers());
    blaze(k, [0, top - 0.11, 0], min(w, d) * 0.3, h);
    if (store) { k.box([0, low, 0], [w - 2 * t, t, d], skin); logs(k, [0, low + t, 0], [w - 0.05, pit - low - 0.05, d - 0.03], 0.06); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - 0.05), 0, b * (d / 2 - 0.05)], [0.05, low, 0.05], skin); return; }
    for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box([a * (w / 2 - 0.06), 0, b * (d / 2 - 0.06)], [0.05, low, 0.05], skin); k.beam([a * (w / 2 + 0.002), low, b * (d / 2 - 0.02)], [a * (w / 2 + 0.002), top, b * (d / 2 - 0.02)], [0.008, 0.04], skin); }
    for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => {
      const [m, z] = f % 2 ? [d, w / 2 + 0.003] : [w, d / 2 + 0.003];
      if (s.look === "trees") for (const [x, size] of [[-0.3, 0.8], [-0.08, 1], [0.13, 0.72], [0.32, 0.92]] as const) { const high = (top - low - 0.08) * size; const a = m * 0.095 * size; const y = low + 0.05; k.slab([[x * m - a * 0.18, y, z], [x * m + a * 0.18, y, z], [x * m + a * 0.18, y + high * 0.16, z], [x * m + a, y + high * 0.16, z], [x * m + a * 0.45, y + high * 0.45, z], [x * m + a * 0.75, y + high * 0.45, z], [x * m, y + high, z], [x * m - a * 0.75, y + high * 0.45, z], [x * m - a * 0.45, y + high * 0.45, z], [x * m - a, y + high * 0.16, z], [x * m - a * 0.18, y + high * 0.16, z]], 0.006, paint.embers()); }
      else { for (let i = 0; i < 5; i++) k.box([(i - 2) * m * 0.15, low + 0.04, z], [m * 0.09, 0.022, 0.006], paint.embers()); k.box([0, top - 0.09, z - 0.006], [m * 0.24, 0.012, 0.012], skin); }
    });
  }),

  /** An upright drum or a collar of sheet steel. */
  "steel-drum": define({ kind: "collar" as "collar" | "smokeless" | "washer" }, (k, { w, h }, s) => {
    const r = w / 2 - (s.kind === "smokeless" ? 0.012 : s.kind === "collar" ? 0.01 : 0.022);
    const skin = s.kind === "collar" ? paint.rustedSteel() : paint.steel("#b9bec1");
    const low = s.kind === "washer" ? 0.2 : 0;
    const top = low + (h - low) * 0.56;
    k.lathe([0, low, 0], [[r, 0], [r, top - low], [r - 0.03, top - low], [r - 0.03, 0.03]], skin, { sides: 30, sharp: true });
    k.disc([0, low + 0.02, 0], r - 0.03, 0.06, paint.embers(), { sides: 20 });
    blaze(k, [0, low + 0.08, 0], r * 0.6, h);
    if (s.kind === "collar") { for (const y of [0.02, top - 0.03]) k.lathe([0, y, 0], [[r, 0], [r + 0.01, 0.004], [r + 0.01, 0.026], [r, 0.03]], skin, { sides: 30 }); k.around(10, r + 0.002, ([x, , z], turn) => k.box([x, 0.07, z], [r * 0.2, 0.05, 0.012], dark(), { turn: [0, turn, 0] })); k.around(4, r, ([x, , z], turn) => k.box([x, 0.02, z], [0.05, top - 0.03, 0.018], skin, { turn: [0, turn, 0] }), PI / 10); }
    else if (s.kind === "smokeless") { k.lathe([0, top, 0], [[r, -0.012], [r + 0.012, 0], [r + 0.012, 0.018], [r - 0.07, 0.03], [r - 0.07, -0.03]], skin, { sides: 30 }); k.lathe([0, 0, 0], [[r + 0.006, 0], [r + 0.006, 0.05], [r, 0.055]], dark(), { sides: 30 }); k.around(26, r + 0.001, ([x, , z], turn) => k.box([x, 0.085, z], [0.022, 0.022, 0.006], dark(), { turn: [0, turn, 0] })); k.around(22, r - 0.033, ([x, , z], turn) => k.box([x, top - 0.06, z], [0.02, 0.02, 0.006], dark(), { turn: [0, turn, 0] })); }
    else {
      for (let row = 0; row < 5; row++) k.around(18, r + 0.001, ([x, , z], turn) => k.box([x, low + 0.05 + (row * (top - low - 0.1)) / 5, z], [0.02, 0.02, 0.006], paint.embers(), { turn: [0, turn, 0] }), (row % 2) * (PI / 18));
      for (const y of [low, top - 0.03]) k.lathe([0, y, 0], [[r, 0], [r + 0.014, 0.006], [r + 0.014, 0.026], [r, 0.032]], skin, { sides: 30 });
      k.around(4, r * 0.75, ([x, , z]) => { k.pole([x * 1.28, 0, z * 1.28], [x, low + 0.02, z], 0.016, dark()); k.disc([x * 1.28, 0, z * 1.28], 0.032, 0.012, dark(), { sides: 10 }); });
    }
  }),

  /** A table with a gas flame in its middle. */
  "gas-table": define({ shape: "long" as "long" | "round" | "square", body: "concrete" as "concrete" | "rattan" | "slats", glass: true as boolean }, (k, { w, d, h }, s) => {
    const body = { concrete: paint.concrete("#c4c0b8"), rattan: paint.rattan("#7a5c42"), slats: paint.wood(paint.WOOD.larch) }[s.body];
    const top = s.body === "concrete" ? body : paint.stone(s.body === "rattan" ? "#6d6a66" : "#8b8781");
    const y = h - 0.24;
    if (s.shape === "round") {
      const r = w / 2;
      k.lathe([0, 0, 0], [[r * 0.62, 0], [r * 0.7, 0.03], [r * 0.93, y * 0.55], [r, y - 0.03], [r * 0.98, y], [r * 0.52, y], [r * 0.5, y - 0.06], [0, y - 0.06]], body, { sides: 34 });
      k.around(9, r * 0.36, ([x, , z]) => k.rock([x, y - 0.06, z], [0.13, k.random(0.06, 0.09), 0.12], paint.stone("#6b6663")));
      k.around(5, r * 0.17, ([x, , z]) => k.rock([x, y - 0.06, z], [0.12, k.random(0.06, 0.09), 0.11], paint.stone("#6b6663")));
      k.lathe([0, y, 0], [[r * 0.52, 0], [r * 0.54, 0.008], [r * 0.5, 0.008], [r * 0.5, -0.01]], paint.steel(), { sides: 30 }); k.fire([0, y - 0.02, 0], r * 0.3, h - y + 0.02, { logs: 0, flames: 7 });
      return;
    }
    const [bw, bd] = [w - (s.body === "concrete" ? 0.06 : 0.1), d - (s.body === "concrete" ? 0.06 : 0.1)];
    const [iw, id] = s.shape === "long" ? [w * 0.6, d * 0.34] : [w * 0.44, d * 0.44];
    if (s.body === "slats") { for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (bw / 2 - 0.08), 0, b * (bd / 2 - 0.08)], [0.05, 0.04, 0.05], dark()); k.box([0, 0.04, 0], [bw - 0.05, y - 0.09, bd - 0.05], dark()); for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => { const [m, z] = f % 2 ? [bd, bw / 2] : [bw, bd / 2]; k.wall([-m / 2, 0.04, z - 0.012], [m / 2, 0.04, z - 0.012], y - 0.09, { board: 0.055, gap: 0.014, thick: 0.022 }, body); }); }
    else { k.box([0, s.body === "rattan" ? 0.03 : 0, 0], [bw, y - (s.body === "rattan" ? 0.08 : 0.05), bd], body); if (s.body === "rattan") { for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box([a * (bw / 2 - 0.05), 0, b * (bd / 2 - 0.05)], [0.05, 0.03, 0.05], dark()); k.pole([a * (bw / 2 - 0.005), 0.03, b * (bd / 2 - 0.005)], [a * (bw / 2 - 0.005), y - 0.05, b * (bd / 2 - 0.005)], 0.018, body, { sides: 6 }); } } }
    for (const e of [-1, 1]) { const deep = (d - id) / 2; const wide = (w - iw) / 2; k.box([0, y - 0.05, e * (id / 2 + deep / 2)], [w, 0.05, deep], top); k.box([e * (iw / 2 + wide / 2), y - 0.05, 0], [wide, 0.05, id - 0.003], top); }
    k.box([0, y - 0.07, 0], [iw, 0.03, id], dark());
    lava(k, y - 0.03, [iw - 0.03, id - 0.03], h);
    if (s.glass) guard(k, y, [iw + 0.07, id + 0.07], 0.17);
    k.box([bw * 0.3, y * 0.45, bd / 2 + 0.002], [0.12, 0.07, 0.012], paint.steel()); k.pole([bw * 0.3, y * 0.45 + 0.035, bd / 2 + 0.006], [bw * 0.3, y * 0.45 + 0.035, bd / 2 + 0.028], 0.02, dark(), { sides: 10 });
  }),

  /** A bowl under a round cover against sparks, or a whole ball of steel strips. */
  ball: define({ mesh: true as boolean }, (k, { w, h }, s) => {
    const skin = s.mesh ? paint.metal("#45494c") : paint.rustedSteel();
    if (s.mesh) {
      const r = w / 2 - 0.002;
      const [low, deep] = [0.2, 0.2];
      const y = low + deep;
      const dome = h - y - 0.055;
      bowl(k, [0, low, 0], r, deep, skin);
      k.lathe([0, y, 0], Array.from({ length: 7 }, (_, i): [number, number] => [cos((i / 6) * PI * 0.5) * (r - 0.02), sin((i / 6) * PI * 0.5) * dome]), paint.wire("#6d7377"), { sides: 24 });
      hoop(k, [0, y + 0.012, 0], r - 0.015, 0.011, skin, 24);
      for (const turn of [0, PI / 2]) k.within([0, y, 0], turn, () => k.tube(Array.from({ length: 13 }, (_, i): At => [cos((i / 12) * PI) * (r - 0.015), sin((i / 12) * PI) * dome, 0]), 0.008, skin, { sides: 5 }));
      k.tube([[-0.05, y + dome, 0], [-0.045, h - 0.009, 0], [0.045, h - 0.009, 0], [0.05, y + dome, 0]], 0.009, skin, { sides: 6 });
      blaze(k, [0, low + deep * 0.5, 0], r * 0.5, y + dome * 0.85);
      k.around(4, r * 0.7, ([x, , z]) => k.pole([x * 1.35, 0, z * 1.35], [x, low + 0.07, z], 0.016, skin), 0); hoop(k, [0, 0.1, 0], r * 0.86, 0.008, skin, 20, 4);
      return;
    }
    const r = w / 2 - 0.006;
    const y = h - r - 0.006;
    k.lathe([0, 0, 0], [[r * 0.55, 0], [r * 0.55, 0.02], [r * 0.34, 0.03], [r * 0.34, y - r * 0.9]], skin, { sides: 22 });
    k.lathe([0, y - r, 0], [[r * 0.05, 0.001], [r * 0.5, r * 0.134], [r * 0.8, r * 0.4], [r * 0.95, r * 0.68], [r * 0.92, r * 0.68], [r * 0.7, r * 0.36], [0, r * 0.25]], skin, { sides: 26 });
    for (let i = 0; i < 9; i++) k.within([0, y, 0], (i / 9) * PI, () => k.sheet((u, v) => { const a = u * PI - 0.32; const tilt = (v - 0.5) * 0.05; return [cos(a) * r, sin(a) * r, tilt]; }, skin, { parts: [14, 1], thickness: 0.008 }));
    for (const q of [0.25, 0.68]) k.lathe([0, y + r * q - 0.018, 0], [[Math.sqrt(1 - q * q) * r - 0.004, 0], [Math.sqrt(1 - q * q) * r + 0.006, 0], [Math.sqrt(1 - q * q) * r + 0.004, 0.036], [Math.sqrt(1 - q * q) * r - 0.008, 0.036]], skin, { sides: 26, sharp: true });
    k.disc([0, y - r * 0.55, 0], r * 0.74, 0.03, paint.embers(), { sides: 18 }); blaze(k, [0, y - r * 0.5, 0], r * 0.5, y + r * 0.6);
  }),

  /** A brazier: an iron basket of upright bars, full of glowing coal. */
  brazier: define({ square: false as boolean }, (k, { w, d, h }, s) => {
    const iron = paint.castIron("#4a4745");
    const low = h * 0.28;
    const top = h - 0.24;
    const r = w / 2 - 0.012;
    const n = s.square ? 20 : 16;
    const place = (i: number, y: number): At => {
      const q = (s.square ? 0.62 : 0.78) + (s.square ? 0.38 : 0.22) * ((y - low) / (top - low));
      if (!s.square) return [sin((i / n) * TURN) * r * q, y, cos((i / n) * TURN) * r * q];
      const t = (i / n) * 4; const side = Math.floor(t) % 4; const a = (t % 1) * 2 - 1;
      const [x, z] = [[a, 1], [1, -a], [-a, -1], [-1, a]][side]!;
      return [x! * r * q, y, z! * (d / 2 - 0.012) * q];
    };
    for (let i = 0; i < n; i++) k.beam(place(i, low), place(i, top), [0.016, 0.016], iron);
    const levels = [low, low + (top - low) * 0.5, top];
    for (const y of levels) { const ring = Array.from({ length: n }, (_, i) => place(i, y)); ring.forEach((p, i) => k.beam(p, ring[(i + 1) % n]!, [0.012, 0.035], iron)); }
    if (s.square) k.box([0, low, 0], [w * 0.6, 0.02, d * 0.6], iron); else k.disc([0, low, 0], r * 0.78, 0.02, iron, { sides: 18 });
    const heap = s.square ? 0.62 : 0.8;
    k.lathe([0, low + 0.02, 0], [[r * heap * 0.92, 0], [r * heap * 1.05, (top - low) * 0.5], [r * heap * 0.8, (top - low) * 0.72], [0, (top - low) * 0.82]], paint.embers(), { sides: s.square ? 4 : 14, turn: PI / 4, facets: true, stretch: s.square ? [1.25, 1.25 * (d / w)] : [1, 1] });
    k.fire([0, low + (top - low) * 0.6, 0], r * 0.62, h - low - (top - low) * 0.6, { logs: 3, flames: 7 });
    k.around(4, r * 0.72, ([x, , z]) => { k.beam([x * 1.12, 0, z * 1.12], [x, low + 0.02, z], [0.026, 0.026], iron); k.box([x * 1.12, 0, z * 1.12], [0.06, 0.01, 0.06], iron); }, PI / 4);
    hoop(k, [0, low * 0.45, 0], r * 0.76, 0.008, iron, 16, 4);
    for (const e of [-1, 1]) k.pole([e * r * 0.9, top - 0.06, 0], [e * r * 0.985, top - 0.06, 0], 0.014, iron);
  }),

  /** A round belly with a mouth at the front and a neck for the smoke. */
  chimenea: define({ iron: false as boolean }, (k, { w, h }, s) => {
    const skin = s.iron ? paint.metal("#454648") : paint.stone("#c4774c");
    const r = w / 2;
    const low = 0.2;
    const belly = r * 1.7;
    const y = low + belly;
    k.lathe([0, low, 0], [[r * 0.5, 0], [r * 0.72, belly * 0.1], [r * 0.96, belly * 0.35], [r, belly * 0.5], [r * 0.92, belly * 0.72], [r * 0.6, belly * 0.95], [r * 0.38, belly * 1.08], [r * 0.32, h - low - 0.12], [r * 0.42, h - low - 0.06], [r * 0.42, h - low], [r * 0.32, h - low], [r * 0.26, h - low - 0.12]], skin, { sides: 28 });
    for (const q of [0.2, 0.86]) { const a = q < 0.5 ? 0.83 : 0.76; k.lathe([0, low + belly * q, 0], [[r * a, -0.012], [r * (a + 0.03), 0], [r * (a + 0.02), 0.014], [r * (a - 0.02), 0.02]], skin, { sides: 28 }); }
    const mouth = r * 0.52;
    const at: At = [0, low + belly * 0.42, r * 0.77];
    k.within(at, [PI / 2, 0, 0], () => { k.lathe([0, 0, 0], [[mouth, 0], [mouth * 1.06, r * 0.27], [mouth * 0.86, r * 0.27], [mouth * 0.84, 0]], skin, { sides: 20 }); k.lathe([0, r * 0.235, 0], [[mouth * 0.86, 0], [0, 0.001]], paint.metal("#2b2724"), { sides: 20 }); });
    k.fire([0, at[1] - mouth * 0.66, r * 0.99], mouth * 0.24, mouth * 1.2, { logs: 0, flames: 4 });
    const iron = paint.metal("#3f4244");
    hoop(k, [0, low + 0.03, 0], r * 0.64, 0.012, iron); k.around(4, r * 0.64, ([x, , z]) => { k.beam([x * 1.3, 0, z * 1.3], [x, low + 0.03, z], [0.026, 0.026], iron); }, PI / 4); hoop(k, [0, 0.07, 0], r * 0.76, 0.008, iron, 18, 4);
    if (s.iron) { k.lathe([0, h - 0.055, 0], [[r * 0.44, 0], [r * 0.44, 0.01], [0, 0.055]], skin, { sides: 20 }); k.around(6, r * 0.78, ([x, , z], turn) => k.box([x, y - belly * 0.29, z], [0.05, 0.05, 0.05], skin, { turn: [0, turn, 0] }), PI / 6); }
  }),

  /** A tall stove for the terrace, open to the front, with a flue. */
  "tower-stove": define({ round: false as boolean, rust: true as boolean, store: true as boolean }, (k, { w, d, h }, s) => {
    const skin = s.rust ? paint.rustedSteel() : paint.metal("#45494c");
    const t = 0.014;
    const low = s.store ? min(0.45, h * 0.24) : 0.3;
    const high = min(0.62, h * 0.3);
    const top = low + high;
    if (s.round) {
      const r = w / 2 - 0.01;
      const shell = (a: number, b: number, from: number, to: number) => k.sheet((u, v) => { const q = (from + (to - from) * u) * TURN; return [sin(q) * r, a + (b - a) * v, cos(q) * r]; }, skin, { parts: [18, 1], thickness: t });
      shell(low, top, 0.16, 0.84); k.disc([0, low - 0.02, 0], r + 0.01, 0.03, skin, { sides: 28 });
      k.lathe([0, 0, 0], [[r * 0.8, 0], [r * 0.8, 0.02], [r * 0.42, 0.03], [r * 0.42, low - 0.02]], skin, { sides: 24 });
      k.lathe([0, top, 0], [[r + 0.01, -0.02], [r + 0.01, 0.02], [r * 0.3, high * 0.55], [r * 0.24, high * 0.62]], skin, { sides: 28 }); k.pole([0, top + high * 0.6, 0], [0, h - 0.06, 0], r * 0.24, skin, { sides: 16 }); k.lathe([0, h - 0.07, 0], [[r * 0.4, 0], [r * 0.4, 0.01], [0, 0.07]], skin, { sides: 16 });
      k.disc([0, low + 0.01, 0], r * 0.85, 0.03, paint.embers(), { sides: 18 }); blaze(k, [0, low + 0.04, 0], r * 0.55, top - 0.08); return;
    }
    for (const e of [-1, 1]) k.box([e * (w / 2 - t / 2), 0, 0], [t, top, d], skin);
    k.box([0, 0, -d / 2 + t / 2], [w - 2 * t, top, t], skin); for (const y of [0.02, low, top - t]) k.box([0, y, 0], [w - 2 * t, t, d - 0.004], skin);
    k.box([0, low + t, d / 2 - 0.012], [w - 2 * t, 0.06, 0.012], skin);
    logs(k, [0, 0.02 + t, 0], [w - 0.05, low - 0.08, d - 0.05], 0.055);
    const [fw, fd] = [w * 0.34, d * 0.34];
    const cone = h - top - (h - top) * 0.45;
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
    corners.forEach(([a, b], i) => { const [c, e] = corners[(i + 1) % 4]!; k.slab([[(a * w) / 2, top, (b * d) / 2], [(c * w) / 2, top, (e * d) / 2], [(c * fw) / 2, top + cone, (e * fd) / 2], [(a * fw) / 2, top + cone, (b * fd) / 2]], 0.01, skin); });
    k.box([0, top + cone - 0.01, 0], [fw, h - 0.06 - top - cone, fd], skin); for (const a of [-1, 1]) k.box([a * fw * 0.4, h - 0.07, 0], [0.02, 0.055, fd * 0.6], skin); k.box([0, h - 0.015, 0], [fw * 1.4, 0.015, fd * 1.4], skin);
    k.box([0, low + t, 0], [w - 0.06, 0.03, d - 0.06], paint.embers()); blaze(k, [0, low + 0.04, 0.02], min(w, d) * 0.3, top - 0.06);
  }),

  /** An outdoor fireplace in a wall. */
  "fire-wall": define({ kind: "stone" as "stone" | "concrete" | "shelves" }, (k, { w, d, h }, s) => {
    if (s.kind === "stone") {
      const stone = paint.masonry();
      const slab = paint.concrete("#b9b4a9");
      const [open, sill, high] = [w * 0.46, 0.34, 0.62];
      const flue = w * 0.42;
      const back = d - 0.3;
      const z = -d / 2 + back / 2;
      k.box([0, 0, 0], [w, sill - 0.05, d], stone); k.box([0, sill - 0.05, 0], [w, 0.05, d], slab);
      const side = (w * 0.86 - open) / 2;
      for (const e of [-1, 1]) k.box([e * (open / 2 + side / 2), sill, z], [side, high, back], stone);
      k.box([0, sill, -d / 2 + 0.05], [open, high, 0.1], stone); k.box([0, sill, -d / 2 + 0.12], [open, high, 0.04], paint.concrete("#47403b"));
      k.box([0, sill + high, z], [w * 0.86, 0.2, back], stone); k.box([0, sill + high + 0.2, z + 0.03], [w * 0.94, 0.06, back + 0.06], paint.wood(paint.WOOD.oak));
      const y = sill + high + 0.26;
      const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
      const rise = (h - y) * 0.4;
      corners.forEach(([a, b], i) => { const [c, e] = corners[(i + 1) % 4]!; const [p, q] = [w * 0.42, back / 2 - 0.02]; const f = flue / 2; k.slab([[a * p, y, z + b * q], [c * p, y, z + e * q], [c * f, y + rise, z + e * q * 0.85], [a * f, y + rise, z + b * q * 0.85]], 0.01, stone); });
      k.box([0, y + rise, z], [flue, h - 0.06 - y - rise, back * 0.8], stone); k.box([0, h - 0.06, z], [flue + 0.1, 0.06, back * 0.8 + 0.1], slab);
      k.fire([0, sill, z + back * 0.18], open * 0.32, high * 0.85, { logs: 5, flames: 7 });
      return;
    }
    const concrete = paint.concrete("#c2beb6");
    if (s.kind === "concrete") {
      const [low, high] = [0.42, 0.42];
      const [left, right] = [w * 0.08, w * 0.3];
      const open = w - left - right;
      const x = -w / 2 + left + open / 2;
      k.box([0, 0, 0], [w, low, d], concrete); k.box([-w / 2 + left / 2, low, 0], [left, high, d], concrete); k.box([0, low + high, 0], [w, h - low - high, d], concrete);
      const r = w / 2 - right;
      k.box([r + 0.05, low, 0], [0.1, high, d], concrete); k.box([w / 2 - 0.05, low, 0], [0.1, high, d], concrete); for (const [c, wide] of [[x, open], [r + right / 2, right - 0.2]] as const) { k.box([c, low, -d / 2 + 0.03], [wide, high, 0.06], concrete); k.box([c, low, -d / 2 + 0.075], [wide, high, 0.03], dark()); }
      logs(k, [r + right / 2, low, 0.05], [right - 0.21, high - 0.02, d - 0.14], 0.055);
      k.box([x, low, 0.03], [open * 0.9, 0.025, d * 0.4], dark());
      for (let i = 0; i < 5; i++) k.fire([x + (i - 2) * open * 0.17, low + 0.02, 0.05], 0.09, high * k.random(0.55, 0.8), { logs: 0, flames: 5 });
      for (const q of [0.33, 0.67]) k.box([0, h * q + 0.35, d / 2 - 0.001], [w, 0.006, 0.004], dark()); k.box([0, 0.36, d / 2 + 0.03 - 0.06], [w * 0.98, 0.05, 0.05], dark());
      return;
    }
    const skin = paint.rustedSteel();
    const [t, mid] = [0.014, w * 0.42];
    k.box([0, 0, -d / 2 + t / 2], [w, h * 0.78, t], skin);
    for (const x of [-w / 2 + t / 2, -mid / 2, mid / 2, w / 2 - t / 2]) k.box([x, 0, t / 2], [t, h * 0.78, d - t], skin);
    for (const y of [0.03, h * 0.78 - t]) k.box([0, y, t / 2], [w - 2 * t, t, d - t], skin);
    for (const e of [-1, 1]) { const x = e * (w / 4 + mid / 4); const wide = (w - mid) / 2 - 0.05; k.box([x, h * 0.4, t / 2], [wide + 0.03, t, d - t], skin); logs(k, [x, 0.045, 0], [wide, h * 0.33, d - 0.05], 0.06); logs(k, [x, h * 0.4 + t, 0], [wide, h * 0.24, d - 0.05], 0.06); }
    k.box([0, h * 0.26, t / 2], [mid - t, 0.03, d - t], skin); k.box([0, h * 0.26 + 0.03, 0], [mid - 0.1, 0.03, d - 0.08], paint.embers()); blaze(k, [0, h * 0.26 + 0.05, 0.02], min(mid, d) * 0.32, h * 0.62);
    k.pole([0, h * 0.77, 0], [0, h - 0.05, 0], 0.075, skin, { sides: 16 }); k.lathe([0, h - 0.06, 0], [[0.12, 0], [0.12, 0.01], [0, 0.06]], skin, { sides: 16 });
  }),

  /** A camp fire with seats of logs around it. */
  "camp-fire": define({ seats: "benches" as "benches" | "stumps" | "square" }, (k, { w, d, h }, s) => {
    const [bark, end] = [paint.bark("#8d7358"), paint.logEnd()];
    const pit = s.seats === "square" ? min(w, d) * 0.3 : 0.48;
    if (s.seats === "benches") for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => {
      const [out, long] = f % 2 ? [w / 2, d * 0.46] : [d / 2, w * 0.46];
      const z = out - 0.19;
      k.pole([-long / 2, 0.3, z], [long / 2, 0.3, z], 0.15, bark, { sides: 10, ends: end }); k.box([0, 0.415, z], [long - 0.01, 0.035, 0.24], paint.wood(paint.WOOD.larch));
      for (const e of [-1, 1]) k.pole([e * long * 0.32, 0.09, z - 0.19], [e * long * 0.32, 0.09, z + 0.19], 0.09, bark, { sides: 8, ends: end });
    });
    else if (s.seats === "stumps") k.around(8, w / 2 - 0.19, ([x, , z]) => { const r = k.random(0.165, 0.19); const high = k.random(0.38, 0.46); k.lathe([x, 0, z], [[r * 1.12, 0], [r, 0.08], [r * 0.97, high]], bark, { sides: 11, upright: true }); k.lathe([x, high, z], [[r * 0.97, 0], [r * 0.9, 0.006], [0, 0.007]], end, { sides: 11 }); });
    else {
      const [a, b] = [w / 2, d / 2];
      const r = 0.13;
      for (const e of [-1, 1]) { k.pole([-a, r, e * (b - 0.2)], [a, r, e * (b - 0.2)], r, bark, { sides: 11, ends: end }); k.pole([e * (a - 0.2), r * 2.4, -b], [e * (a - 0.2), r * 2.4, b], r, bark, { sides: 11, ends: end }); }
      k.box([0, 0, 0], [w - 0.55, 0.03, d - 0.55], paint.sand());
    }
    if (s.seats !== "square") k.around(12, pit - 0.1, ([x, , z]) => k.rock([x, 0, z], [0.27, k.random(0.15, 0.22), 0.23], paint.stone("#a39c8f")));
    blaze(k, [0, 0.02, 0], pit * 0.68, h, 7);
  }),

  /** Upright logs, sawn crosswise and burning from their tops. */
  "log-torch": define({ count: 3 }, (k, { w, h }, s) => {
    const r = w * 0.17;
    const spread = w / 2 - r * 1.06;
    k.around(s.count, spread, ([x, , z], turn, i) => {
      const high = (h - 0.32) * [1, 0.72, 0.86, 0.6][i % 4]!;
      k.lathe([x, 0, z], [[r * 1.06, 0], [r, 0.05], [r, high]], paint.bark("#8d7358"), { sides: 14, upright: true }); k.lathe([x, high, z], [[r, 0], [0, 0.002]], paint.logEnd(), { sides: 14 });
      for (const a of [0, PI / 2]) k.within([x, 0, z], turn + a, () => { k.box([0, high * 0.45, 0], [r * 2.02, high * 0.56, 0.018], paint.embers()); });
      k.fire([x, high - 0.02, z], r * 0.75, i ? 0.24 : h - high + 0.02, { logs: 0, flames: 6 });
    });
    k.around(9, w * 0.2, ([x, , z]) => k.rock([x, 0, z], [0.12, 0.06, 0.1], paint.stone()));
  }),

  /** A heavy bowl of cast concrete or a hollowed boulder. */
  "stone-bowl": define({ kind: "round" as "round" | "facets" | "boulder" | "trough" }, (k, { w, d, h }, s) => {
    const top = h - min(0.38, h * 0.55);
    const r = w / 2;
    const concrete = paint.concrete("#bcb8b0");
    if (s.kind === "boulder") {
      const stone = paint.stone("#b1aba0");
      const wave = (a: number) => 1 + 0.045 * sin(a * 3 + 1) + 0.03 * sin(a * 5);
      const levels: [number, number][] = [[0.8, 0], [0.96, 0.2], [0.95, 0.55], [0.84, 0.86], [0.66, 1], [0.56, 0.97], [0.46, 0.75], [0, 0.7]];
      k.sheet((u, v) => { const q = v * (levels.length - 1); const i = min(levels.length - 2, Math.floor(q)); const t = q - i; const [a, b] = [levels[i]!, levels[i + 1]!]; const c = u * TURN; const e = a[0] + (b[0] - a[0]) * t; return [sin(c) * r * e * wave(c), top * (a[1] + (b[1] - a[1]) * t) * (1 + 0.03 * sin(c * 2)), cos(c) * (d / 2) * e * wave(c + 0.6)]; }, stone, { parts: [22, 7], size: [r * TURN, top * 2.5] });
      k.around(7, [r * 0.9, d * 0.44], ([x, , z]) => k.rock([x, 0, z], [0.17, 0.1, 0.15], stone)); k.lathe([0, top * 0.72, 0], [[r * 0.5, 0], [0, 0.02]], paint.embers(), { sides: 16 }); blaze(k, [0, top * 0.74, 0], r * 0.36, h);
      return;
    }
    if (s.kind === "trough") {
      const t = 0.07;
      const [a, b] = [r - 0.068, d / 2 - 0.068];
      for (const e of [-1, 1]) { k.slab([[-r, top, e * b], [r, top, e * b], [r * 0.93, 0.03, e * b * 0.75], [-r * 0.93, 0.03, e * b * 0.75]], t, concrete); k.slab([[e * a, top, b], [e * a, top, -b], [e * a * 0.93, 0.03, -b * 0.75], [e * a * 0.93, 0.03, b * 0.75]], t, concrete); k.box([e * r * 0.6, 0, 0], [0.12, 0.05, d * 0.66], dark()); }
      k.box([0, top - 0.09, 0], [w - 0.13, 0.03, d - 0.13], paint.gravel("#cfc8bb"));
      for (let i = 0; i < 4; i++) k.fire([(i - 1.5) * w * 0.2, top - 0.06, 0], d * 0.24, (h - top + 0.06) * (i === 1 ? 1 : k.random(0.7, 0.92)), { logs: 3, flames: 5 });
      return;
    }
    const facets = s.kind === "facets";
    const o = r / cos(PI / 8);
    k.lathe([0, 0, 0], facets ? [[o * 0.5, 0], [o, top * 0.62], [o * 0.9, top], [o * 0.72, top], [o * 0.6, top * 0.72], [0, top * 0.7]] : [[r * 0.36, 0], [r * 0.45, 0.02], [r * 0.8, top * 0.42], [r * 0.97, top * 0.8], [r, top], [r * 0.87, top], [r * 0.8, top * 0.8], [0, top * 0.7]], concrete, { sides: facets ? 8 : 34, facets, turn: PI / 8 * (facets ? 1 : 0) });
    k.lathe([0, top * 0.8, 0], [[r * 0.7, -0.01], [0, 0.01]], paint.gravel("#8f8a83"), { sides: 18 }); blaze(k, [0, top * 0.81, 0], r * 0.42, h);
    if (facets) k.lathe([0, 0, 0], [[r * 0.56, 0], [r * 0.56, 0.03], [0, 0.03]], dark(), { sides: 8, turn: PI / 8, facets: true });
    else k.around(14, r * 0.55, ([x, , z]) => k.rock([x, 0, z], [0.13, 0.06, 0.12], paint.gravel("#cfc8bb")));
  }),

  /** Made of an old steel wheel of a lorry. */
  "wheel-rim": define({}, (k, { w, h }) => {
    const r = w / 2;
    const steel = paint.rustedSteel("#8f5a3c");
    const low = 0.17;
    const top = h - 0.36;
    const high = top - low;
    k.lathe([0, low, 0], [[r * 0.94, 0], [r, 0.02], [r, 0.045], [r * 0.86, 0.08], [r * 0.82, high * 0.5], [r * 0.86, high - 0.08], [r, high - 0.045], [r, high - 0.01], [r * 0.95, high], [r * 0.82, high - 0.08], [r * 0.78, high * 0.5], [r * 0.7, 0.06], [0, 0.05]], steel, { sides: 28 });
    k.around(10, r * 0.835, ([x, , z], turn) => k.box([x, low + high * 0.36, z], [r * 0.24, high * 0.26, 0.02], paint.embers(), { turn: [0, turn, 0] }));
    k.disc([0, low + high * 0.45, 0], r * 0.76, 0.03, paint.embers(), { sides: 18 }); blaze(k, [0, low + high * 0.5, 0], r * 0.5, h);
    k.around(4, r * 0.72, ([x, , z]) => k.beam([x * 1.2, 0, z * 1.2], [x, low + 0.04, z], [0.035, 0.035], steel), PI / 4); hoop(k, [0, 0.06, 0], r * 0.82, 0.009, steel, 18, 4);
  }),

  /** Stones in a cage of wire around the fire. */
  gabion: define({ square: false as boolean }, (k, { w, d, h }, s) => {
    const [fill, wire] = [paint.gravel("#ddd6c9"), paint.wire("#d4d9dc")];
    const steel = paint.metal("#a9afb3");
    const [r, thick, high] = [w / 2, 0.24, min(0.42, h * 0.5)];
    if (s.square) {
      const wood = paint.wood(paint.WOOD.larch);
      for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => {
        const [m, z] = f % 2 ? [d, r] : [w, d / 2];
        const long = m - thick - 0.06;
        const x = -thick / 2;
        k.box([x, 0, z - thick / 2 - 0.03], [long - 0.02, high - 0.045, thick - 0.02], fill); k.sheet((u, v) => [(u - 0.5) * (m - 0.05), v * (high - 0.045), z - 0.025], wire, { parts: [1, 1] });
        k.box([x, high - 0.045, z - (thick + 0.06) / 2], [m - thick - 0.066, 0.045, thick + 0.06], wood);
        for (const e of [-1, 1]) k.box([x + e * long / 2, 0, z - 0.035], [0.014, high - 0.045, 0.014], steel); for (let i = 0; i < 6; i++) k.rock([x + ((i + 0.5) / 6 - 0.5) * long, high * k.random(0.05, 0.55), z - 0.085], [0.16, 0.13, 0.1], fill);
      });
      const inner = [w - 2 * thick - 0.13, d - 2 * thick - 0.13] as const;
      for (const e of [-1, 1]) { k.box([0, 0, (e * inner[1]) / 2], [inner[0], high - 0.05, 0.01], steel); k.box([(e * inner[0]) / 2, 0, 0], [0.01, high - 0.05, inner[1]], steel); }
      k.box([0, 0, 0], [inner[0] - 0.02, high * 0.45, inner[1] - 0.02], paint.embers()); blaze(k, [0, high * 0.45, 0], min(...inner) * 0.36, h, 0);
      return;
    }
    k.lathe([0, 0, 0], [[r - 0.02, 0], [r - 0.02, high - 0.01], [r - thick, high - 0.01], [r - thick, 0.02]], fill, { sides: 26, sharp: true }); k.lathe([0, 0, 0], [[r - 0.004, 0], [r - 0.004, high], [r - thick - 0.01, high]], wire, { sides: 26, sharp: true });
    for (let j = 0; j < 2; j++) k.around(14, r - 0.055, ([x, , z], turn) => k.within([x, 0.03 + j * high * 0.46, z], turn, () => k.rock([0, 0, 0], [0.2, 0.16, 0.09], fill)), j * 0.22);
    for (const y of [0.008, high]) { hoop(k, [0, y, 0], r - 0.006, 0.006, steel, 26, 4); hoop(k, [0, y, 0], r - thick, 0.006, steel, 22, 4); }
    k.lathe([0, 0, 0], [[r - thick - 0.012, 0.02], [r - thick - 0.012, high + 0.02], [r - thick - 0.022, high + 0.02], [r - thick - 0.022, 0.02]], steel, { sides: 24, sharp: true }); k.disc([0, 0, 0], r - thick - 0.02, high * 0.45, paint.metal("#5e5953"), { sides: 20 }); blaze(k, [0, high * 0.45, 0], (r - thick) * 0.6, h);
  }),

  /** A stone ring that opens into a trough with a grate: the fire in one, the coals in the other. */
  keyhole: define({}, (k, { w, d, h }) => {
    const stone = paint.stone("#a59d90");
    const r = w / 2;
    const z = -d / 2 + r;
    const high = 0.3;
    const long = d - 2 * r + 0.1;
    const wide = r * 0.92;
    for (let row = 0; row < 2; row++) {
      const n = Math.round((r * TURN) / 0.25);
      for (let i = 0; i < n; i++) { const a = ((i + (row % 2) / 2) / n) * TURN; const [x, c] = [sin(a) * (r - 0.09), cos(a) * (r - 0.09)]; if (c > 0 && Math.abs(x) < wide * 0.42) continue; k.box([x, (row * high) / 2, z + c], [0.235 * k.random(0.92, 1), (high / 2) * k.random(0.94, 1), 0.18], stone, { turn: [0, a + k.random(-0.04, 0.04), 0] }); }
      for (const e of [-1, 1]) { const m = max(2, Math.round(long / 0.24)); for (let i = 0; i < m; i++) k.box([e * (wide / 2), (row * high) / 2, d / 2 - 0.18 - ((i + 0.5) / m) * (long - 0.1)], [0.17, (high / 2) * k.random(0.94, 1), ((long - 0.1) / m) * 0.96], stone); }
      for (let i = 0; i < 3; i++) k.box([(i - 1) * ((wide + 0.17) / 3), (row * high) / 2, d / 2 - 0.09], [((wide + 0.17) / 3) * 0.97, (high / 2) * k.random(0.94, 1), 0.18], stone);
    }
    const steel = paint.metal("#5b6064");
    k.disc([0, 0, z], r - 0.17, 0.04, paint.stone("#7d7770"), { sides: 22 }); k.box([0, 0, d / 2 - 0.18 - long / 2 + 0.05], [wide - 0.17, 0.12, long], paint.embers());
    const g = long - 0.04;
    const c = d / 2 - 0.16 - g / 2;
    for (const e of [-1, 1]) k.beam([e * (wide / 2 - 0.05), high + 0.008, c - g / 2], [e * (wide / 2 - 0.05), high + 0.008, c + g / 2], [0.014, 0.014], steel); k.slats([-wide / 2 + 0.05, high + 0.01, c - g / 2], [wide / 2 - 0.05, high + 0.01, c - g / 2], [0, 0, g / 9], 10, [0.012, 0.012], steel);
    blaze(k, [0, 0.03, z], (r - 0.18) * 0.62, h, 6);
  }),

  /** One thick ring of precast concrete, as of a well. */
  "concrete-ring": define({}, (k, { w, h }) => {
    const concrete = paint.concrete("#c2beb6");
    const r = w / 2;
    const high = min(0.45, h * 0.52);
    k.lathe([0, 0, 0], [[r, 0], [r, high - 0.05], [r - 0.045, high - 0.05], [r - 0.045, high], [r - 0.09, high], [r - 0.09, 0.02]], concrete, { sides: 36, sharp: true }); k.around(3, r - 0.002, ([x, , z], turn) => k.within([x, high * 0.62, z], turn, () => k.tube([[-0.05, 0, -0.01], [-0.045, 0.02, 0.012], [0.045, 0.02, 0.012], [0.05, 0, -0.01]], 0.008, paint.metal("#7b5a45"), { sides: 5 })), PI / 6);
    k.disc([0, 0, 0], r - 0.1, high * 0.4, paint.stone("#7d7770"), { sides: 24 }); blaze(k, [0, high * 0.4, 0], (r - 0.1) * 0.62, h, 6);
    k.around(9, (r - 0.1) * 0.8, ([x, , z]) => k.rock([x, high * 0.38, z], [0.13, 0.08, 0.12], paint.stone()));
  }),

  /** A wide wooden rim like a table around a steel bowl. */
  "rim-table": define({ wood: "#a8713f" }, (k, { w, h }, s) => {
    const r = w / 2;
    const y = h - 0.34;
    const hole = r * 0.5;
    const iron = paint.metal("#45494c");
    const wood = paint.wood(s.wood);
    const n = 12;
    for (const [a, b] of [[hole + 0.03, r * 0.76], [r * 0.77, r]] as const) bend(k, [a, b], [y - 0.04, y], wood, { parts: n, gap: 0.006 });
    k.lathe([0, 0, 0], [[hole * 0.6, y - 0.22], [hole * 0.94, y - 0.06], [hole + 0.025, y + 0.012], [hole - 0.01, y + 0.012], [hole * 0.85, y - 0.06], [0, y - 0.12]], iron, { sides: 28 }); k.lathe([0, y - 0.22, 0], [[0, 0], [hole * 0.6, 0.001]], iron, { sides: 20 });
    k.disc([0, y - 0.1, 0], hole * 0.76, 0.025, paint.embers(), { sides: 18 }); blaze(k, [0, y - 0.08, 0], hole * 0.68, h);
    k.around(6, r * 0.86, ([x, , z], turn) => { k.beam([x, 0, z], [x, y - 0.04, z], [0.045, 0.045], iron); k.within([0, 0, 0], turn, () => k.beam([0, y - 0.055, hole], [0, y - 0.055, r * 0.9], [0.04, 0.03], iron)); }); hoop(k, [0, 0.13, 0], r * 0.86, 0.012, iron, 24);
  }),

  /** A bowl that hangs on chains under two crossed hoops. */
  "hanging-bowl": define({}, (k, { w, h }) => {
    const iron = paint.metal("#45494c");
    const r = w / 2 - 0.02;
    const top = h - 0.02;
    for (const turn of [PI / 2, 0]) k.within([0, 0, 0], turn, () => { k.tube([[-r, 0, 0], [-r * 0.98, top * 0.45, 0], [-r * 0.66, top * 0.86, 0], [0, top, 0], [r * 0.66, top * 0.86, 0], [r * 0.98, top * 0.45, 0], [r, 0, 0]], 0.02, iron, { sides: 7, curve: 3 }); for (const e of [-1, 1]) k.box([e * (r - 0.03), 0, 0], [0.1, 0.012, 0.1], iron); });
    const b = r * 0.62;
    const y = h * 0.24;
    bowl(k, [0, y, 0], b, 0.2, iron);
    k.around(4, b - 0.01, ([x, , z]) => { k.chain([x, y + 0.19, z], [0, top - 0.1, 0], paint.chains()); k.box([x, y + 0.17, z], [0.03, 0.04, 0.03], iron); }, PI / 4); k.lathe([0, top - 0.12, 0], [[0, 0], [0.03, 0.02], [0.03, 0.04], [0.012, 0.06], [0.012, 0.12]], iron, { sides: 10 });
    blaze(k, [0, y + 0.1, 0], b * 0.5, y + 0.52);
  }),

  /** A gas heater for the terrace. */
  "patio-heater": define({ pyramid: true as boolean }, (k, { w, d, h }, s) => {
    const steel = paint.steel("#b9bec1");
    const black = paint.metal("#3d4144");
    if (s.pyramid) {
      const low = 0.72;
      const [b, t] = [w * 0.48, w * 0.27];
      const at = (y: number) => b + (t - b) * (y / (h - 0.1));
      const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
      const [p, q] = [at(0.05), at(low)];
      corners.forEach(([x, z], i) => {
        const [c, e] = corners[(i + 1) % 4]!;
        k.slab([[x * p, 0.05, z * p], [c * p, 0.05, e * p], [c * q, low, e * q], [x * q, low, z * q]], 0.01, black);
        k.beam([x * p, 0.05, z * p], [x * t, h - 0.1, z * t], [0.03, 0.03], steel);
        k.box([x * (p - 0.03), 0, z * (p - 0.03)], [0.05, 0.05, 0.05], black);
        for (const y of [low + 0.03, 1.05, 1.4, h - 0.14]) { const a = at(y); k.beam([x * a, y, z * a], [c * a, y, e * a], [0.02, 0.02], steel); }
        k.sheet((u, v) => { const a = at(low + 0.03 + v * (h - 0.17 - low)) - 0.004; return [(x + (c - x) * u) * a, low + 0.03 + v * (h - 0.17 - low), (z + (e - z) * u) * a]; }, paint.wire("#c9ced1"), { parts: [1, 1] });
      });
      k.box([0, low - 0.01, 0], [q * 2, 0.03, q * 2], steel); k.lathe([0, low, 0], [[0.055, 0.02], [0.055, h - low - 0.12]], paint.glass(), { sides: 14 });
      for (const [y, tall] of [[0.02, 0.8], [0.35, 0.6]] as const) k.fire([0, low + y, 0], 0.055, (h - low) * tall * 0.75, { logs: 0, flames: 4 });
      k.lathe([0, h - 0.11, 0], [[w * 0.46, 0], [w * 0.46, 0.015], [w * 0.18, 0.08], [0, 0.11]], steel, { sides: 4, turn: PI / 4, facets: true, stretch: [1, d / w] }); k.pole([0, low - 0.1, at(low - 0.1)], [0, low - 0.1, at(low - 0.1) + 0.02], 0.028, steel, { sides: 12 });
      return;
    }
    const r = w / 2;
    k.lathe([0, 0, 0], [[r * 0.56, 0], [r * 0.56, 0.04], [r * 0.46, 0.06], [r * 0.46, 0.68], [r * 0.4, 0.72], [0.035, 0.76]], black, { sides: 24 }); k.pole([0, 0.74, 0], [0, h - 0.5, 0], 0.03, steel, { sides: 12 });
    k.lathe([0, h - 0.52, 0], [[0.05, 0], [0.12, 0.05], [0.12, 0.1], [0.1, 0.11]], steel, { sides: 18 }); k.lathe([0, h - 0.42, 0], [[0.1, 0], [0.125, 0.22]], paint.wire("#8d9397"), { sides: 18 }); k.lathe([0, h - 0.42, 0], [[0.075, 0], [0.095, 0.21]], paint.embers(), { sides: 16 }); k.lathe([0, h - 0.21, 0], [[0, 0], [0.13, 0.001], [0.13, 0.02], [0, 0.02]], steel, { sides: 18 });
    k.lathe([0, h - 0.15, 0], [[r * 0.3, 0.05], [r * 0.98, 0], [r, 0.004], [r * 0.95, 0.03], [r * 0.6, 0.11], [r * 0.2, 0.145], [0, 0.15]], steel, { sides: 32 }); k.pole([0, h - 0.2, 0], [0, h - 0.05, 0], 0.02, steel);
    k.sheet((u, v) => { const a = (u - 0.5) * 1.5; return [sin(a) * (r * 0.46 + 0.008), 0.12 + v * 0.5, cos(a) * (r * 0.46 + 0.008)]; }, steel, { parts: [8, 1], thickness: 0.006 }); for (const e of [-1, 1]) k.wheel([e * 0.09, 0.05, -r * 0.5], 0.05, 0.03, black, steel);
  }),
};
