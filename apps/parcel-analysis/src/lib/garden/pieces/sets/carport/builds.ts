import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";
import { type Body, type Clad, COVER, type Cover, door, greenRoof, hipRoof, on, profileRoof, shell, side, type Spot, type Under, windowIn, woodpile } from "../shed/builds";

type Lines = readonly number[];
const evenly = (from: number, to: number, count: number): number[] => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / Math.max(1, count - 1));

/** Boards with gaps between two posts. */
function slatted(k: Kit, a: Spot, b: Spot, [y0, y1]: [number, number], wood: Paint, { step = 0.14, board = 0.1, stand = false }: { step?: number; board?: number; stand?: boolean } = {}) {
  if (stand) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(2, Math.round(long / step));
    const flat = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.box([a[0] + (b[0] - a[0]) * t, y0, a[1] + (b[1] - a[1]) * t], flat ? [board, y1 - y0, 0.03] : [0.03, y1 - y0, board], wood); }
    return;
  }
  const n = Math.max(2, Math.round((y1 - y0) / step));
  k.slats([a[0], y0 + board / 2, a[1]], [b[0], y0 + board / 2, b[1]], [0, (y1 - y0 - board) / (n - 1), 0], n, [0.025, board], wood);
}

/** Upright posts on steel feet, under the roof. */
function props(k: Kit, xs: Lines, zs: Lines, under: Under, thick: number, wood: Paint, feet = true) {
  for (const x of xs) for (const z of zs) {
    k.box([x, feet ? 0.05 : 0, z], [thick, under(x, z) - (feet ? 0.05 : 0), thick], wood);
    if (feet) k.box([x, 0, z], [thick + 0.06, 0.06, thick + 0.06], paint.galvanised());
  }
}
/** Two braces from a post up to the beam that runs along z or along x. */
function brace(k: Kit, x: number, z: number, top: number, along: "x" | "z", wood: Paint, [low, high]: [number, number], reach = 0.6) {
  for (const e of [-1, 1]) {
    const q = (along === "x" ? x : z) + e * reach;
    if (q < low || q > high) continue;
    k.beam([x, top - reach, z], along === "x" ? [q, top - 0.02, z] : [x, top - 0.02, q], [0.08, 0.09], wood);
  }
}

/** Draws on a sloping plane: x along the lower edge, z up to the back, 0 its top. */
function onSlope(k: Kit, d: number, front: number, back: number, draw: (long: number) => void) {
  k.within([0, (front + back) / 2, 0], [Math.atan2(back - front, d), 0, 0], () => draw(Math.hypot(d, back - front)));
}
/** Solar panels side by side, with their aluminium frames and lines between the cells. */
function solar(k: Kit, w: number, long: number, cell = "#27364f") {
  const [n, m] = [Math.max(2, Math.round(w / 1.13)), Math.max(2, Math.round(long / 1.75))];
  const [a, b] = [w / n, long / m];
  k.box([0, -0.05, 0], [w, 0.035, long], paint.metal("#c3c8cc"));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const [x, z] = [(i + 0.5) * a - w / 2, (j + 0.5) * b - long / 2];
    k.box([x, -0.016, z], [a - 0.05, 0.012, b - 0.05], paint.metal(cell));
    const line = paint.metal("#93a3b8");
    for (const t of [-1 / 6, 1 / 6]) k.slab([[x + t * a - 0.005, 0, z - b / 2 + 0.03], [x + t * a + 0.005, 0, z - b / 2 + 0.03], [x + t * a + 0.005, 0, z + b / 2 - 0.03], [x + t * a - 0.005, 0, z + b / 2 - 0.03]], 0, line);
    for (const t of [-0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375]) k.slab([[x - a / 2 + 0.03, 0, z + t * b - 0.004], [x + a / 2 - 0.03, 0, z + t * b - 0.004], [x + a / 2 - 0.03, 0, z + t * b + 0.004], [x - a / 2 + 0.03, 0, z + t * b + 0.004]], 0, line);
  }
}

type Store = "none" | "back" | "side";

export const BUILDS = {
  /** Timber posts and beams under a flat roof. */
  "flat-timber": define({ bays: 1, posts: 3, store: "none" as Store, wall: "none" as "none" | "slats" | "logs" | "trellis", wood: "#b98350", edge: "#4a4f52", clad: "stand" as Clad, braces: true as boolean }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const edge = paint.metal(s.edge);
    const top = h - 0.2;
    k.box([0, top, 0], [w, 0.17, d], edge);
    k.box([0, h - 0.035, 0], [w - 0.1, 0.012, d - 0.1], paint.felt());
    for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.025), h - 0.031, 0], [0.05, 0.031, d], edge); k.box([0, h - 0.031, e * (d / 2 - 0.025)], [w - 0.1, 0.031, 0.05], edge); }
    const [x, z] = [w / 2 - 0.3, d / 2 - 0.35];
    const xs = evenly(-x, x, s.bays + 1);
    const zs = evenly(-z, z, s.posts);
    const beam = top - 0.2;
    const under: Under = () => beam;
    props(k, xs, zs, under, 0.13, wood);
    for (const px of xs) { k.box([px, beam, 0], [0.12, 0.2, d - 0.16], wood); if (s.braces) for (const pz of zs) brace(k, px, pz, beam, "z", wood, [-z, z]); }
    const n = Math.round(d / 0.75);
    for (let i = 0; i <= n; i++) k.box([0, top - 0.14, (i / n - 0.5) * (d - 0.24)], [w - 0.14, 0.139, 0.06], wood);
    const cover = paint.wood(s.wood);
    if (s.store !== "none") {
      const body: Body = s.store === "back" ? { x0: -x - 0.06, x1: x + 0.06, z0: -z - 0.06, z1: -z + Math.min(2.2, d * 0.28) } : { x0: x - w * 0.24, x1: x + 0.07, z0: -z - 0.06, z1: z * 0.55 };
      shell(k, body, () => beam, { clad: s.clad, paint: cover, board: 0.19 }, { corner: wood });
      on(k, body, "front", s.store === "back" ? -w * 0.2 : 0, 0.07, () => door(k, 0.86, Math.min(1.98, beam - 0.2), { kind: "flush", paint: edge, trim: edge }));
      if (s.store === "back" && w > 4) on(k, body, "front", w * 0.2, 1.2, () => windowIn(k, 0.8, 0.5, edge));
    }
    if (s.wall === "slats") { slatted(k, [-x, -z], [-x, z], [0.15, beam - 0.08], cover, { step: 0.13 }); slatted(k, [-x, -z], [x, -z], [0.15, beam - 0.08], cover, { step: 0.13 }); }
    if (s.wall === "trellis") for (const pz of evenly(-z * 0.75, z * 0.75, 4)) { slatted(k, [-x, pz - 0.35], [-x, pz + 0.35], [0.4, beam - 0.1], cover, { step: 0.2, board: 0.03 }); slatted(k, [-x + 0.02, pz - 0.35], [-x + 0.02, pz + 0.35], [0.4, beam - 0.1], cover, { step: 0.18, board: 0.03, stand: true }); k.box([-x, 0, pz], [0.3, 0.4, 0.8], cover); k.plant([-x, 0.36, pz], "conifer", { spread: 0.42, height: 1.2 }); }
    if (s.wall === "logs") { slatted(k, [-x, -z], [-x, z], [0.15, beam - 0.08], cover, { step: 0.2 }); k.within([-x + 0.24, 0, -z * 0.45], Math.PI / 2, () => { for (const e of [-1, 1]) k.box([e * 0.95, 0, 0], [0.09, 1.75, 0.4], cover); k.box([0, 0.06, 0], [1.9, 0.06, 0.4], cover); woodpile(k, [-0.88, 0.88], [0.12, 1.6], 0, 0.36, 0.2); }); }
  }),

  /** A pitched roof on timber posts with trusses in sight. */
  "gable-timber": define({ front: true as boolean, bays: 1, cover: "shingles" as Cover, roof: "#5a5450", wood: "#a8713f", steep: 0.3, store: false as boolean, filled: false as boolean, posts: 3 }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const eave = h * (1 - s.steep);
    const under = profileRoof(k, "gable", { across: s.front ? "x" : "z", size: [w, d], eave, top: h, paint: COVER[s.cover](s.roof), trim: wood, seams: s.cover === "metal" });
    const [x, z] = [w / 2 - 0.42, d / 2 - 0.4];
    const xs = evenly(-x, x, s.bays + 1);
    const zs = evenly(-z, z, s.posts);
    const plate = (s.front ? under(x + 0.08, 0) : under(0, z + 0.08)) - 0.17;
    props(k, xs, zs.filter((q) => s.front || Math.abs(q) > z - 0.1 || s.posts < 3), () => plate, 0.14, wood);
    const crest = under(0, 0);
    if (s.front) {
      for (const px of [-x, x]) { k.box([px, plate, 0], [0.13, 0.17, d - 0.2], wood); for (const pz of zs) brace(k, px, pz, plate, "z", wood, [-z, z]); }
      for (const pz of zs) { k.box([0, plate + 0.02, pz], [2 * x + 0.2, 0.15, 0.1], wood); k.box([0, plate + 0.16, pz], [0.1, crest - plate - 0.2, 0.1], wood); for (const e of [-1, 1]) { k.beam([e * x, plate + 0.12, pz], [0, crest - 0.08, pz], [0.09, 0.14], wood); k.beam([0, plate + 0.2, pz], [e * x * 0.5, (plate + crest) / 2 + 0.02, pz], [0.07, 0.09], wood); } }
      for (const pz of [zs[0]!, zs[zs.length - 1]!]) for (const px of xs) brace(k, px, pz, plate + 0.02, "x", wood, [-x, x], 0.5);
      if (s.filled) for (const e of [-1, 1]) side(k, [-x, e * (z + 0.07)], [x, e * (z + 0.07)], under, { clad: "stand", paint: wood, base: plate + 0.16, board: 0.19 });
    } else {
      for (const pz of [-z, z]) { k.box([0, plate, pz], [w - 0.2, 0.17, 0.13], wood); for (const px of xs) brace(k, px, pz, plate, "x", wood, [-x, x]); }
      for (const px of xs) { k.box([px, plate + 0.02, 0], [0.1, 0.15, 2 * z + 0.2], wood); k.box([px, plate + 0.16, 0], [0.1, crest - plate - 0.2, 0.1], wood); for (const e of [-1, 1]) k.beam([px, plate + 0.12, e * z], [px, crest - 0.08, 0], [0.09, 0.14], wood); }
      slatted(k, [-x, -z], [x, -z], [0.2, plate - 0.1], wood, { step: 0.2 });
    }
    const n = Math.round((s.front ? d : w) / 0.9);
    for (let i = 1; i < n; i++) for (const e of [-1, 1]) { const t = (i / n - 0.5) * (s.front ? d : w); k.beam(s.front ? [e * (w / 2 - 0.05), eave - 0.09, t] : [t, eave - 0.09, e * (d / 2 - 0.05)], s.front ? [0, crest - 0.04, t] : [t, crest - 0.04, 0], [0.06, 0.09], wood); }
    if (s.store) { const body: Body = { x0: -x - 0.07, x1: x + 0.07, z0: -z - 0.07, z1: -z + d * 0.26 }; shell(k, body, under, { clad: "stand", paint: wood, board: 0.19 }); on(k, body, "front", 0, 0.07, () => door(k, 1.3, Math.min(1.95, plate - 0.2), { kind: "ledged", paint: wood, trim: wood, leaves: 2 })); }
  }),

  /** A roof with four slopes on braced posts. */
  "hip-timber": define({ cover: "tiles" as Cover, roof: "#a9563c", wood: "#7a5438", bays: 1, thatched: false as boolean }, (k, { w, d, h }, s) => {
    const wood = s.thatched ? paint.roughWood(s.wood) : paint.wood(s.wood);
    const eave = h * (s.thatched ? 0.58 : 0.68);
    const [x, z] = [w / 2 - 0.5, d / 2 - 0.5];
    let under: Under;
    if (s.thatched) {
      const reed = paint.thatch();
      const thick = 0.26;
      k.roof("hip", { at: [0, eave - thick, 0], size: [w, d], rise: h - 0.12 - eave, paint: reed, thickness: thick });
      const run = Math.max(0, d - w) / 2;
      k.pole([0, h - 0.13, -run - 0.25], [0, h - 0.13, run + 0.25], 0.13, reed, { sides: 9 });
      for (const q of evenly(-run - 0.1, run + 0.1, 6)) k.tube([[-0.3, h - 0.42, q], [0, h - 0.02, q], [0.3, h - 0.42, q]], 0.02, wood, { sides: 5 });
      under = (px, pz) => eave - 0.36 + ((h - 0.12 - eave) * Math.min(w / 2 - Math.abs(px), d / 2 - Math.abs(pz))) / (w / 2);
    } else under = hipRoof(k, [w, d], eave, h - 0.02, COVER[s.cover](s.roof), wood);
    const top = under(x + 0.08, z + 0.08) - 0.18;
    const xs = evenly(-x, x, s.bays + 1);
    const zs = evenly(-z, z, 3);
    if (s.thatched) for (const px of xs) for (const pz of zs) { k.pole([px, 0.1, pz], [px, top, pz], 0.1, wood, { sides: 9 }); k.rock([px, 0, pz], [0.45, 0.18, 0.42], paint.stone()); }
    else props(k, xs, zs, () => top, 0.15, wood);
    for (const e of [-1, 1]) { k.box([e * x, top, 0], [0.14, 0.18, 2 * z + 0.3], wood); k.box([0, top + 0.002, e * z], [2 * x + 0.3, 0.18, 0.14], wood); }
    for (const pz of zs) { k.box([0, top + 0.02, pz], [2 * x, 0.15, 0.1], wood); for (const px of xs) { brace(k, px, pz, top, "z", wood, [-z, z], 0.65); if (Math.abs(pz) > z - 0.1) brace(k, px, pz, top, "x", wood, [-x, x], 0.55); } }
    const run = Math.max(0, d - w) / 2;
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([a * x, top + 0.14, b * z], [w > d ? (a * (w - d)) / 2 : 0, h - 0.2 - (s.thatched ? 0.25 : 0), b * run], [0.09, 0.12], wood);
  }),

  /** One slope that falls to the back, to the front or to a side. */
  "single-slope": define({ falls: "back" as "back" | "side", steel: false as boolean, frame: "#b98350", cover: "metal" as Cover, roof: "#4a5054", wall: "none" as "none" | "boards", posts: 3, pitch: 0.14 }, (k, { w, d, h }, s) => {
    const frame = s.steel ? paint.metal(s.frame) : paint.wood(s.frame);
    const under = profileRoof(k, "up", { across: s.falls === "back" ? "z" : "x", size: [w, d], eave: h * (1 - s.pitch), top: h, paint: COVER[s.cover](s.roof), trim: frame, seams: s.cover === "metal", cap: false });
    const thick = s.steel ? 0.1 : 0.14;
    const [x, z] = [w / 2 - 0.28, d / 2 - 0.35];
    const zs = evenly(-z, z, s.posts);
    const beam: Under = (px, pz) => under(px, pz) - 0.17;
    props(k, [-x, x], zs, beam, thick, frame);
    for (const px of [-x, x]) {
      k.beam([px, under(px, -d / 2 + 0.1) - 0.11, -d / 2 + 0.1], [px, under(px, d / 2 - 0.1) - 0.11, d / 2 - 0.1], [thick * 0.8, 0.18], frame);
      if (!s.steel) for (const pz of zs) brace(k, px, pz, beam(px, pz) - 0.02, "z", frame, [-z, z]);
    }
    const n = Math.round(d / 0.8);
    for (let i = 0; i <= n; i++) { const pz = (i / n - 0.5) * (d - 0.3); k.beam([-w / 2 + 0.06, under(-w / 2 + 0.06, pz) - 0.05, pz], [w / 2 - 0.06, under(w / 2 - 0.06, pz) - 0.05, pz], [0.06, 0.1], frame); }
    if (s.wall === "boards") for (const [a, b] of [[[-x, -z], [-x, z]], [[x, z], [x, -z]], [[x, -z], [-x, -z]]] as [Spot, Spot][]) side(k, a, b, () => 1.7, { clad: "lie", paint: frame, base: 0.12, board: 0.17 });
    const low = s.falls === "back" ? under(0, -d / 2) : under(-w / 2, 0);
    if (s.falls === "back") k.tube([[-w / 2 + 0.05, low - 0.04, -d / 2 + 0.05], [w / 2 - 0.05, low - 0.04, -d / 2 + 0.05]], 0.05, paint.galvanised(), { sides: 7 });
    else k.tube([[-w / 2 + 0.05, low - 0.04, -d / 2 + 0.05], [-w / 2 + 0.05, low - 0.04, d / 2 - 0.05]], 0.05, paint.galvanised(), { sides: 7 });
  }),

  /** It leans on the wall of a house at its left side and has posts only at the right. */
  "wall-side": define({ cover: "glass" as "glass" | "polycarbonate" | "sheet" | "tiles", steel: true as boolean, frame: "#3b4044", falls: 0.17, posts: 3 }, (k, { w, d, h }, s) => {
    const frame = s.steel ? paint.metal(s.frame) : paint.wood(s.frame);
    const thick = s.steel ? 0.1 : 0.14;
    const [high, low] = [h - 0.03, h * (1 - s.falls)];
    const at = (x: number) => high + ((low - high) * (x + w / 2)) / w;
    const x = w / 2 - 0.22;
    k.box([-w / 2 + 0.03, high - 0.24, 0], [0.06, 0.23, d], frame);
    const zs = evenly(-d / 2 + 0.3, d / 2 - 0.3, s.posts);
    props(k, [x], zs, () => at(x) - 0.28, thick, frame);
    k.box([x, at(x) - 0.28, 0], [thick, 0.16, d], frame);
    if (!s.steel) for (const z of zs) { brace(k, x, z, at(x) - 0.28, "z", frame, [-d / 2, d / 2], 0.55); k.beam([x, at(x) - 0.9, z], [x - 0.6, at(x - 0.6) - 0.14, z], [0.08, 0.09], frame); }
    const n = Math.round(d / (s.steel ? 0.85 : 0.7));
    const lines = evenly(-d / 2 + 0.035, d / 2 - 0.035, n + 1);
    for (const z of lines) k.beam([-w / 2 + 0.05, at(-w / 2 + 0.05) - 0.075, z], [w / 2 - 0.05, low - 0.075, z], [0.06, 0.13], frame);
    const sheet = { glass: paint.glass(), polycarbonate: paint.polycarbonate("#dfe9e6"), sheet: paint.corrugated("#8d9699"), tiles: paint.tiles("#7d4a3a") }[s.cover];
    const clear = s.cover === "glass" || s.cover === "polycarbonate";
    const pane = (a: number, b: number, t: number) => k.slab([[-w / 2 + 0.02, high + t - 0.004, b], [w / 2, low + t - 0.004, b], [w / 2, low + t - 0.004, a], [-w / 2 + 0.02, high + t - 0.004, a]], t, sheet);
    if (clear) { lines.slice(1).forEach((z, i) => pane(lines[i]! + 0.01, z - 0.01, 0.012)); for (const z of lines) k.beam([-w / 2 + 0.02, high + 0.014, z], [w / 2, low + 0.014, z], [0.05, 0.012], frame); }
    else pane(-d / 2, d / 2, 0.03);
    k.tube([[w / 2 - 0.05, low - 0.13, -d / 2 + 0.01], [w / 2 - 0.05, low - 0.13, d / 2 - 0.01]], 0.05, frame, { sides: 8 });
    k.tube([[w / 2 - 0.05, low - 0.16, zs[0]! + 0.1], [x + thick / 2 + 0.03, low - 0.4, zs[0]!], [x + thick / 2 + 0.03, 0.05, zs[0]!]], 0.032, frame, { sides: 7 });
  }),

  /** A bent clear roof on aluminium arms. */
  "arched-clear": define({ arms: "one-side" as "one-side" | "middle" | "both", frame: "#e3e5e4", sheet: "#b7cdd2", posts: 2 }, (k, { w, d, h }, s) => {
    const frame = paint.metal(s.frame);
    const sheet = paint.polycarbonate(s.sheet);
    const top = h - 0.05;
    const wing = (x0: number, x1: number, y: (t: number) => number, bars: number, arms: Lines) => {
      const line = (t: number, o = 0): readonly [number, number] => [x0 + (x1 - x0) * t, y(t) + o];
      k.sheet((u, v) => { const [x, q] = line(x1 > x0 ? u : 1 - u, 0.012); return [x, q, (0.5 - v) * (d - 0.02)]; }, sheet, { parts: [12, 2], thickness: 0.01 });
      for (let i = 0; i <= bars; i++) { const [x, q] = line(i / bars); k.box([x, q - 0.035, 0], [0.04, 0.045, d], frame); }
      for (const z of arms) for (let i = 0; i < 10; i++) { const [a, b] = [line(i / 10, -0.075), line((i + 1) / 10, -0.075)]; k.beam([a[0], a[1], z], [b[0], b[1], z], [0.07, 0.1], frame); }
      for (const z of [-1, 1]) k.tube(Array.from({ length: 11 }, (_, i): At => { const [x, q] = line(i / 10, 0.02); return [x, q, z * (d / 2 - 0.025)]; }), 0.024, frame, { sides: 6 });
    };
    const foot = (x: number, z: number, y: number) => { k.box([x, 0, z], [0.13, y, 0.13], frame); k.box([x, 0, z], [0.3, 0.025, 0.3], frame); };
    const zs = evenly(-d * 0.32, d * 0.32, s.posts);
    if (s.arms === "middle") {
      const y = (t: number) => h * 0.8 + (top - h * 0.8) * Math.sin(t * 1.75) / Math.sin(1.5708);
      for (const e of [-1, 1]) wing(e * 0.06, (e * w) / 2 - e * 0.025, y, 6, zs);
      for (const z of zs) { foot(0, z, y(0) - 0.05); for (const e of [-1, 1]) k.tube([[e * 0.05, h * 0.42, z], [e * w * 0.12, h * 0.66, z], [e * w * 0.25, y(0.5) - 0.12, z]], 0.035, frame, { sides: 7, curve: 3 }); }
    } else {
      const spring = h * (s.arms === "both" ? 0.76 : 0.84);
      const from = s.arms === "both" ? 0 : 0.18;
      const y = (t: number) => { const a = from + (1 - from - (s.arms === "both" ? 0 : 0.12)) * t; return spring + (top - spring) * Math.sin(a * Math.PI); };
      wing(-w / 2 + 0.025, w / 2 - 0.025, y, 8, zs);
      if (s.arms === "both") { for (const z of zs) for (const e of [-1, 1]) { const x = e * (w / 2 - 0.12); foot(x, z, y(0.03) - 0.02); k.beam([x, y(0) - 0.55, z], [e * (w / 2 - 0.55), y(0.13) - 0.1, z], [0.05, 0.06], frame); } }
      else for (const z of zs) { const x = -w / 2 + 0.3; foot(x, z, y(0.09) - 0.08); k.tube([[x + 0.05, h * 0.45, z], [x + 0.25, h * 0.66, z], [x + w * 0.32, y(0.42) - 0.12, z]], 0.04, frame, { sides: 8, curve: 3 }); }
    }
  }),

  /** Steel arms that reach out from one row of posts. */
  cantilever: define({ frame: "#3d4246", under: "#b98350", leaning: false as boolean, arms: 3 }, (k, { w, d, h }, s) => {
    const steel = paint.metal(s.frame);
    const wood = paint.wood(s.under);
    const rise = s.leaning ? 0.3 : 0.12;
    const [low, high] = [h - rise, h];
    const at = (x: number) => low + ((high - low) * (x + w / 2)) / w;
    k.slab([[-w / 2, low, d / 2], [w / 2, high, d / 2], [w / 2, high, -d / 2], [-w / 2, low, -d / 2]], 0.09, steel);
    const n = Math.round(d / 0.2);
    for (let i = 0; i < n; i++) { const z = ((i + 0.5) / n - 0.5) * (d - 0.06); k.beam([-w / 2 + 0.06, at(-w / 2 + 0.06) - 0.102, z], [w / 2 - 0.06, at(w / 2 - 0.06) - 0.102, z], [d / n - 0.02, 0.018], wood); }
    const zs = evenly(-d / 2 + 0.5, d / 2 - 0.5, s.arms);
    const foot = s.leaning ? -w / 2 + 0.95 : -w / 2 + 0.25;
    for (const z of zs) {
      const x = -w / 2 + 0.25;
      const y = at(x) - 0.11;
      k.slab([[foot - 0.11, 0.02, z], [foot + 0.13, 0.02, z], [x + 0.17, y - 0.34, z], [x - 0.17, y - 0.34, z]], 0.12, steel, { grain: [0, 1, 0] });
      k.slab([[x - 0.18, y - 0.34, z], [x + 0.18, y - 0.34, z], [w / 2 - 0.2, at(w / 2 - 0.2) - 0.22, z], [w / 2 - 0.2, at(w / 2 - 0.2) - 0.11, z], [x - 0.18, at(x - 0.18) - 0.11, z]], 0.12, steel);
      k.box([foot, 0, z], [0.44, 0.03, 0.34], steel);
      for (const [a, b] of [[-0.16, -0.11], [0.16, -0.11], [-0.16, 0.11], [0.16, 0.11]] as const) k.pole([foot + a, 0.02, z + b], [foot + a, 0.06, z + b], 0.018, paint.galvanised(), { sides: 6 });
    }
  }),

  /** Stonecrop on a flat roof with a high edge. */
  "living-roof": define({ frame: "#464b4d", steel: true as boolean, bays: 1, hedge: false as boolean, meadow: false as boolean }, (k, { w, d, h }, s) => {
    const frame = s.steel ? paint.metal(s.frame) : paint.wood(s.frame);
    const top = h - (s.meadow ? 0.25 : 0.17);
    k.box([0, top - 0.12, 0], [w - 0.04, 0.05, d - 0.04], paint.wood("#c39a68"));
    for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.02), top - 0.16, 0], [0.04, 0.28, d], frame); k.box([0, top - 0.16, e * (d / 2 - 0.02)], [w - 0.08, 0.28, 0.04], frame); }
    k.box([0, top - 0.07, 0], [w - 0.08, 0.05, d - 0.08], frame);
    greenRoof(k, [0, 0], [w - 0.08, d - 0.08], () => top + 0.075, s.meadow ? 8 : 5, s.meadow ? 0.19 : 0.12);
    const [x, z] = [w / 2 - 0.16, d / 2 - 0.4];
    const xs = evenly(-x, x, s.bays + 1);
    const zs = evenly(-z, z, 3);
    props(k, xs, zs, () => top - 0.3, s.steel ? 0.12 : 0.16, frame);
    for (const px of xs) k.box([px, top - 0.3, 0], [s.steel ? 0.1 : 0.14, 0.18, d - 0.12], frame);
    for (const pz of evenly(-d / 2 + 0.25, d / 2 - 0.25, Math.round(d))) k.box([0, top - 0.24, pz], [w - 0.12, 0.12, 0.06], frame);
    if (s.hedge) for (const px of [-x + 0.1]) for (const [a, b] of [[zs[0]!, zs[1]!], [zs[1]!, zs[2]!]] as const) {
      k.sheet((u, v) => [px, 0.35 + v * (top - 0.75), a + 0.1 + u * (b - a - 0.2)], paint.wire(), { parts: [1, 1] });
      k.box([px, 0, (a + b) / 2], [0.34, 0.36, b - a - 0.2], frame);
      for (const t of [0.25, 0.75]) k.plant([px, 0.32, a + (b - a) * t], "conifer", { spread: 0.42, height: 1.7 });
    }
  }),

  /** Solar panels are the roof. */
  solar: define({ frame: "#8f979b", steel: true as boolean, bays: 1, legs: "posts" as "posts" | "vee" | "tee", tilt: 0.16, cell: "#27364f" }, (k, { w, d, h }, s) => {
    const frame = s.steel ? paint.metal(s.frame) : paint.wood(s.frame);
    const [front, back] = [h * (1 - s.tilt), h - 0.02];
    onSlope(k, d, front - 0.01, back - 0.01, (long) => solar(k, w, long - 0.04, s.cell));
    const at = (z: number) => back + ((front - back) * (z + d / 2)) / d - 0.06;
    for (const x of evenly(-w / 2 + 0.3, w / 2 - 0.3, Math.max(3, Math.round(w / 1.1)))) k.beam([x, at(-d / 2 + 0.05) - 0.04, -d / 2 + 0.05], [x, at(d / 2 - 0.05) - 0.04, d / 2 - 0.05], [0.05, 0.08], frame);
    const [x, z] = [w / 2 - 0.35, d / 2 - 0.75];
    const thick = s.steel ? 0.12 : 0.16;
    const xs = evenly(-x, x, s.bays + 1);
    if (s.legs === "posts") {
      for (const pz of [-z, z]) { k.box([0, at(pz) - 0.27, pz], [w - 0.1, 0.18, thick * 0.85], frame); for (const px of xs) { props(k, [px], [pz], () => at(pz) - 0.27, thick, frame); if (!s.steel) brace(k, px, pz, at(pz) - 0.27, "x", frame, [-x, x]); } }
      for (const px of xs) if (s.steel) k.beam([px, at(-z) - 0.9, -z], [px, at(-z * 0.45) - 0.1, -z * 0.45], [0.05, 0.07], frame);
      else brace(k, px, z, at(z) - 0.2, "z", frame, [-z, z], 0.7);
    } else for (const px of xs) {
      const vee = s.legs === "vee";
      k.box([px, 0, 0], [0.4, 0.14, vee ? 1.3 : 0.9], paint.concrete());
      if (vee) for (const e of [-1, 1]) k.beam([px, 0.12, e * 0.3], [px, at(e * z * 0.8) - 0.22, e * z * 0.8], [0.13, 0.16], frame);
      else { k.box([px, 0.12, -0.1], [0.18, at(-0.1) - 0.3, 0.26], frame); for (const e of [-1, 1]) k.beam([px, h * 0.5, -0.1], [px, at(e * z * 0.7) - 0.24, e * z * 0.7], [0.09, 0.12], frame); }
      k.beam([px, at(-z - 0.2) - 0.16, -z - 0.2], [px, at(z + 0.2) - 0.16, z + 0.2], [0.13, 0.18], frame);
    }
    k.box([-x + 0.02, 1.1, (s.legs === "posts" ? z : 0.2) + 0.12], [0.3, 0.42, 0.14], paint.metal("#e6e8e8"));
    k.box([-x + 0.02, 1.32, (s.legs === "posts" ? z : 0.2) + 0.192], [0.12, 0.08, 0.01], paint.metal("#5fae72"));
  }),

  /** Two slopes that fall to a gutter between them. */
  butterfly: define({ frame: "#43484b", under: "#c0905c" }, (k, { w, d, h }, s) => {
    const [steel, wood] = [paint.metal(s.frame), paint.wood(s.under)];
    const under = profileRoof(k, "valley", { across: "x", size: [w, d], eave: h * 0.82, top: h, paint: steel, thick: 0.07, trim: steel, seams: true, cap: false });
    const [z, mid] = [d / 2 - 0.55, w * 0.1];
    for (const e of [[-w / 2 + 0.03, mid], [mid, w / 2 - 0.03]] as const) { const n = Math.round((e[1] - e[0]) / 0.16); for (let i = 0; i < n; i++) { const x = e[0] + ((i + 0.5) * (e[1] - e[0])) / n; k.box([x, under(x, 0) - 0.03, 0], [(e[1] - e[0]) / n - 0.015, 0.02, d - 0.12], wood); } }
    for (const pz of evenly(-z, z, 3)) {
      for (const x of [-w / 2 + 0.55, w / 2 - 0.45]) { k.pole([x, 0, pz], [x, under(x, pz) - 0.18, pz], 0.06, steel, { sides: 10 }); k.disc([x, 0, pz], 0.15, 0.02, steel, { sides: 12 }); }
      k.beam([-w / 2 + 0.2, under(-w / 2 + 0.2, 0) - 0.12, pz], [mid, under(mid, 0) - 0.12, pz], [0.1, 0.16], steel);
      k.beam([mid, under(mid, 0) - 0.12, pz], [w / 2 - 0.2, under(w / 2 - 0.2, 0) - 0.12, pz], [0.1, 0.16], steel);
    }
    k.chain([mid, h * 0.8 - 0.05, d / 2 - 0.06], [mid, 0.25, d / 2 - 0.06], paint.chains(), 0.06);
    k.lathe([mid, 0, d / 2 - 0.3], [[0.2, 0], [0.26, 0.24], [0.23, 0.24], [0.2, 0.14], [0, 0.14]], paint.stone(), { sides: 12 });
  }),

  /** The broken roof of a barn. */
  "barn-roof": define({ wall: "#8f3a2e", trim: "#f1ece0", roof: "#4d5052" }, (k, { w, d, h }, s) => {
    const [wall, trim] = [paint.paintedWood(s.wall), paint.paintedWood(s.trim)];
    const under = profileRoof(k, "gambrel", { across: "x", size: [w, d], eave: h * 0.58, top: h, paint: paint.shingles(s.roof), trim });
    const [x, z] = [w / 2 - 0.28, d / 2 - 0.25];
    const lintel = h * 0.62;
    for (const e of [-1, 1]) {
      side(k, [e * x, -z], [e * x, z], () => 1.15, { clad: "stand", paint: wall, base: 0.05, board: 0.19 });
      k.box([e * x, 1.15, 0], [0.1, 0.06, 2 * z], trim);
      side(k, [-x, e * z], [x, e * z], under, { clad: "stand", paint: wall, base: lintel, board: 0.19 });
      k.box([0, lintel - 0.1, e * z], [2 * x, 0.13, 0.09], trim);
      k.within([0, h * 0.72, e * (z + 0.013)], e > 0 ? 0 : Math.PI, () => windowIn(k, 0.6, h * 0.12, trim));
    }
    for (const px of [-x, x]) for (const pz of evenly(-z, z, 4)) k.box([px, 0, pz], [0.13, under(px + Math.sign(px) * 0.07, pz), 0.13], trim);
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.beam([e * (x - 0.03), lintel - 0.75, f * z], [e * (x - 0.6), lintel - 0.06, f * z], [0.08, 0.1], trim);
    for (const pz of [-z * 0.33, z * 0.33]) k.box([0, lintel - 0.08, pz], [2 * x, 0.14, 0.08], trim);
  }),

  /** Cloth over hoops of pipe, down to the ground. */
  "cloth-garage": define({ peaked: false as boolean, cloth: "#8c968e" }, (k, { w, d, h }, s) => {
    const cloth = paint.fabric(s.cloth);
    const pipe = paint.galvanised();
    const x = w / 2 - 0.01;
    const spring = h * (s.peaked ? 0.7 : 0.5);
    const line = (t: number, o = 0): readonly [number, number] => {
      const m = s.peaked ? 0.32 : 0.24;
      if (t < m) return [-x + o, (t / m) * spring];
      if (t > 1 - m) return [x - o, ((1 - t) / m) * spring];
      const q = (t - m) / (1 - 2 * m);
      return s.peaked ? [(-x + o) * (1 - 2 * q), spring + (h - 0.01 - o - spring) * (1 - Math.abs(1 - 2 * q))] : [-Math.cos(q * Math.PI) * (x - o), spring + (h - 0.01 - o - spring) * Math.sin(q * Math.PI)];
    };
    const stops = s.peaked ? [0, 0.16, 0.32, 0.41, 0.5, 0.59, 0.68, 0.84, 1] : evenly(0, 1, 19);
    stops.slice(1).forEach((t, i) => { const [a, b] = [line(stops[i]!), line(t)]; k.sheet((u, v) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (0.5 - v) * d], cloth, { parts: [1, 1] }); });
    for (const z of evenly(-d / 2 + 0.06, d / 2 - 0.06, 5)) k.tube(stops.map((t): At => { const [px, y] = line(t, 0.035); return [px, y, z]; }), 0.021, pipe, { sides: 6 });
    for (const t of [0.12, 0.3, 0.5, 0.7, 0.88]) { const [px, y] = line(t, 0.07); k.pole([px, y, -d / 2 + 0.06], [px, y, d / 2 - 0.06], 0.017, pipe, { sides: 5 }); }
    k.slab(stops.map((t): At => [...line(t, 0.01), -d / 2 + 0.02]), 0.004, cloth);
    const [half, roll] = [x * 0.76, spring * (s.peaked ? 1 : 1.18)];
    for (const e of [-1, 1]) k.slab([[e * half, 0, d / 2 - 0.02], ...stops.filter((t) => t < 0.5 && Math.abs(line(t)[0]) > half * 0.7).map((t): At => [-e * -Math.abs(line(t, 0.01)[0]) * 1, line(t, 0.01)[1], d / 2 - 0.02]), [e * half, line(0.5 - 0.5 * 0.4)[1] * 0.98, d / 2 - 0.02]], 0.004, cloth);
    k.slab([[-half, roll, d / 2 - 0.018], ...stops.filter((t) => Math.abs(line(t)[0]) <= half && line(t)[1] > roll).map((t): At => [...line(t, 0.01), d / 2 - 0.018]), [half, roll, d / 2 - 0.018]], 0.004, cloth);
    k.pole([-half - 0.05, roll, d / 2 - 0.09], [half + 0.05, roll, d / 2 - 0.09], 0.08, cloth, { sides: 10 });
    for (const px of [-0.5, 0.5]) k.box([px * half, roll - 0.1, d / 2 - 0.08], [0.05, 0.22, 0.18], paint.ropes("#e6e0cf"));
    for (const e of [-1, 1]) for (const z of evenly(-d / 2 + 0.3, d / 2 - 0.3, 4)) k.box([e * (x - 0.09), 0, z], [0.12, 0.02, 0.16], pipe);
  }),

  /** A tight membrane between steel masts. */
  membrane: define({ cloth: "#efeade", frame: "#8a9296" }, (k, { w, d, h }, s) => {
    const steel = paint.metal(s.frame);
    const cloth = paint.fabric(s.cloth);
    const [x, z] = [w / 2 - 0.06, d / 2 - 0.06];
    const corner = (e: number, f: number): At => [e * x, e * f > 0 ? h - 0.05 : h * 0.72, f * z];
    const place = (u: number, v: number): At => {
      const [p, q] = [0.5 + (u - 0.5) * (0.94 - 0.3 * v * (1 - v)), 0.5 + (v - 0.5) * (0.94 - 0.24 * u * (1 - u))];
      const mix = (i: number) => (corner(-1, 1)[i]! * (1 - p) + corner(1, 1)[i]! * p) * (1 - q) + (corner(-1, -1)[i]! * (1 - p) + corner(1, -1)[i]! * p) * q;
      return [mix(0), mix(1), mix(2)];
    };
    k.sheet(place, cloth, { parts: [14, 16] });
    for (const edge of [(t: number) => place(t, 0), (t: number) => place(1, t), (t: number) => place(1 - t, 1), (t: number) => place(0, 1 - t)]) k.tube(evenly(0, 1, 11).map(edge), 0.016, steel, { sides: 5 });
    for (const e of [-1, 1]) for (const f of [-1, 1]) {
      const top = corner(e, f);
      const foot: At = [e * (x - 0.28), 0, f * (z - 0.5)];
      k.pole(foot, top, [0.075, 0.05], steel, { sides: 12 });
      k.disc([foot[0], 0, foot[2]], 0.2, 0.025, steel, { sides: 12 });
      const [u, v] = [e > 0 ? 1 : 0, f > 0 ? 0 : 1];
      k.rope([top[0], top[1] - 0.04, top[2]], place(u, v), steel, { radius: 0.014 });
      k.rope([top[0], top[1] - 0.04, top[2]], [e * (x - 0.02), 0, f * (z - 1.35)], steel, { radius: 0.01 });
      k.box([e * (x - 0.05), 0, f * (z - 1.35)], [0.2, 0.05, 0.2], paint.concrete());
    }
  }),

  /** Pillars of brick or stone that carry a real roof. */
  pillars: define({ wall: "brick" as "brick" | "stone" | "plaster", bays: 1, hip: true as boolean, roof: "#a9563c", wood: "#6d4a33", low: false as boolean }, (k, { w, d, h }, s) => {
    const wall = { brick: paint.redBrick(), stone: paint.masonry(), plaster: paint.concrete("#ebe4d4") }[s.wall];
    const [wood, cap] = [paint.wood(s.wood), paint.stone("#c4baa6")];
    const eave = h * 0.68;
    const cover = paint.tiles(s.roof);
    const [x, z] = [w / 2 - 0.55, d / 2 - 0.55];
    const p = 0.42;
    const under = s.hip ? hipRoof(k, [w, d], eave, h - 0.02, cover, wood) : profileRoof(k, "gable", { across: "x", size: [w, d], eave, top: h, paint: cover, trim: wood, thick: 0.05 });
    const top = under(x + 0.15, 0) - 0.02 < under(0, z + 0.15) || !s.hip ? under(x + 0.15, 0) - 0.02 : under(0, z + 0.15) - 0.02;
    for (const px of evenly(-x, x, s.bays + 1)) for (const pz of evenly(-z, z, 3)) { if (s.bays > 1 && Math.abs(px) < 0.1 && Math.abs(pz) < 0.1) continue; k.box([px, 0, pz], [p, top - 0.29, p], wall); k.box([px, 0, pz], [p + 0.08, 0.2, p + 0.08], cap); k.box([px, top - 0.29, pz], [p + 0.08, 0.07, p + 0.08], cap); }
    for (const e of [-1, 1]) { k.box([e * x, top - 0.22, 0], [0.18, 0.22, 2 * z + p], wood); k.box([0, top - 0.219, e * z], [2 * x + p, 0.218, 0.18], wood); }
    if (!s.hip) for (const e of [-1, 1]) side(k, [-x, e * z], [x, e * z], under, { clad: "stand", paint: wood, base: top, board: 0.19 });
    for (const pz of evenly(-z, z, 5)) k.box([0, top - 0.1, pz], [2 * x, 0.14, 0.1], wood);
    if (s.low) { k.box([-x, 0, 0], [0.3, 0.8, 2 * z], wall); k.box([-x, 0.8, 0], [0.38, 0.06, 2 * z], cap); k.box([0, 0, -z], [2 * x, 0.8, 0.3], wall); k.box([0, 0.8, -z], [2 * x, 0.06, 0.38], cap); }
  }),

  /** Open beams with a climber: shade, but no dry place. */
  "vine-frame": define({ wood: "#8a6444", leaves: 900 }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const top = h - 0.1;
    const [x, z] = [w / 2 - 0.35, d / 2 - 0.4];
    const zs = evenly(-z, z, 3);
    props(k, [-x, x], zs, () => top - 0.32, 0.15, wood);
    for (const e of [-1, 1]) { k.box([e * x, top - 0.32, 0], [0.14, 0.18, d - 0.04], wood); for (const pz of zs) brace(k, e * x, pz, top - 0.32, "z", wood, [-z, z]); }
    for (const pz of evenly(-d / 2 + 0.05, d / 2 - 0.05, Math.round(d / 0.5))) k.slab([[-w / 2, top - 0.06, pz], [-w / 2 + 0.14, top - 0.15, pz], [w / 2 - 0.14, top - 0.15, pz], [w / 2, top - 0.06, pz], [w / 2, top, pz], [-w / 2, top, pz]], 0.06, wood);
    for (const [e, pz] of [[-1, z], [1, -z], [-1, -z]] as const) k.tube(Array.from({ length: 9 }, (_, i): At => [e * x + Math.sin(i * 1.4) * 0.1, (i * top) / 8, pz + Math.cos(i * 1.4) * 0.1]), 0.024, paint.bark(), { sides: 5 });
    const turn = Math.PI * 2;
    for (let i = 0; i < s.leaves; i++) {
      const post = i % 6 === 0;
      const at: At = post ? [(i % 12 ? 1 : -1) * x + k.random(-0.22, 0.22), k.random(0.5, top), (i % 12 ? -z : z) + k.random(-0.22, 0.22)] : [k.random(-0.5, 0.5) * (w - 0.3), top + k.random(-0.16, 0.05), k.random(-0.5, 0.5) * (d - 0.3)];
      const [a, l, dip] = [k.random(0, turn), k.random(0.17, 0.26), k.random(-0.6, 0.35)];
      const [sx, sz] = [Math.sin(a), Math.cos(a)];
      const put = (p: number, q: number): At => [at[0] + sx * p + sz * q, at[1] + p * Math.sin(dip), at[2] + sz * p - sx * q];
      k.slab([put(-l / 2, 0), put(-l * 0.1, l * 0.42), put(l / 2, 0), put(-l * 0.1, -l * 0.42)], 0, paint.thatch(["#94bb57", "#a9cc66", "#7ea54c"][i % 3]));
    }
  }),

  /** Whole logs and a steep roof. */
  "round-logs": define({ wood: "#b57c46", roof: "#8a7459" }, (k, { w, d, h }, s) => {
    const log = paint.wood(s.wood);
    const ends = paint.logEnd();
    const under = profileRoof(k, "gable", { across: "x", size: [w, d], eave: h * 0.6, top: h, paint: paint.shakes(s.roof), trim: log, thick: 0.05 });
    const [x, z] = [w / 2 - 0.55, d / 2 - 0.5];
    const top = under(x + 0.1, 0) - 0.12;
    const zs = evenly(-z, z, 3);
    for (const e of [-1, 1]) {
      k.pole([e * x, top, -d / 2 + 0.12], [e * x, top, d / 2 - 0.12], 0.11, log, { sides: 9, ends });
      for (const pz of zs) { k.pole([e * x, 0.1, pz], [e * x, top - 0.05, pz], 0.12, log, { sides: 10 }); k.rock([e * x, 0, pz], [0.5, 0.2, 0.46], paint.stone()); for (const f of [-1, 1]) if (Math.abs(pz + f * 0.7) < z) k.pole([e * x, top - 0.75, pz], [e * x, top - 0.05, pz + f * 0.7], 0.06, log, { sides: 7 }); }
      for (const y of [0.45, 0.8, 1.15]) k.pole([e * x, y, -z], [e * x, y, z], 0.06, log, { sides: 7 });
    }
    for (const pz of zs) { k.pole([-x - 0.22, top + 0.03, pz], [x + 0.22, top + 0.03, pz], 0.1, log, { sides: 9, ends }); k.pole([0, top + 0.08, pz], [0, under(0, 0) - 0.05, pz], 0.08, log, { sides: 8 }); for (const e of [-1, 1]) { k.pole([e * x * 0.9, top + 0.1, pz], [0, under(0, 0) - 0.1, pz], 0.07, log, { sides: 7 }); if (Math.abs(pz) > z - 0.1) k.pole([e * x, top - 0.7, pz], [e * (x - 0.65), top - 0.02, pz], 0.06, log, { sides: 7 }); } }
    k.pole([0, under(0, 0) - 0.06, -d / 2 + 0.12], [0, under(0, 0) - 0.06, d / 2 - 0.12], 0.07, log, { sides: 8, ends });
  }),

  /** Bent glued timber. */
  "bent-timber": define({ half: true as boolean, wood: "#c8965c", roof: "#5b6266", ribs: 4 }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const x = w / 2 - 0.02;
    const top = h - 0.02;
    const line = (t: number): readonly [number, number] => {
      if (!s.half) { const a = t * Math.PI; return [-Math.cos(a) * (x - 0.13), (top - 0.2) * Math.sin(a) ** 0.62]; }
      const bend = Math.min(1, t / 0.52);
      const a = bend * Math.PI * 0.5;
      const start = -x + 0.2;
      const turnAt = start + w * 0.36;
      if (t <= 0.52) return [start + (1 - Math.cos(a)) * w * 0.36, (top - 0.36) * Math.sin(a) ** 0.8];
      const q = (t - 0.52) / 0.48;
      return [turnAt + (x - turnAt) * q, top - 0.36 + q * 0.17];
    };
    const n = 14;
    const pts = evenly(0, 1, n + 1).map(line);
    const zs = evenly(-d / 2 + 0.35, d / 2 - 0.35, s.ribs);
    for (const z of zs) { pts.slice(1).forEach((b, i) => { const a = pts[i]!; k.beam([a[0], a[1], z], [b[0], b[1], z], [0.14, 0.26 - (s.half ? (i / n) * 0.08 : 0)], wood); }); k.box([pts[0]![0], 0, z], [0.4, 0.12, 0.24], paint.galvanised()); if (!s.half) k.box([pts[n]![0], 0, z], [0.4, 0.12, 0.24], paint.galvanised()); }
    const out = (i: number, o: number): readonly [number, number] => { const [a, b] = [pts[Math.max(0, i - 1)]!, pts[Math.min(n, i + 1)]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [pts[i]![0] - ((b[1] - a[1]) / l) * o, pts[i]![1] + ((b[0] - a[0]) / l) * o]; };
    const from = s.half ? 4 : 3;
    const to = s.half ? n : n - 3;
    for (let i = from; i < to; i++) { const [a, b] = [out(i, 0.185), out(i + 1, 0.185)]; k.slab([[a[0], a[1], d / 2], [b[0], b[1], d / 2], [b[0], b[1], -d / 2], [a[0], a[1], -d / 2]], 0.03, paint.metal(s.roof)); for (const z of evenly(-d / 2 + 0.02, d / 2 - 0.02, Math.round(d / 0.7))) k.beam([a[0], a[1] + 0.006, z], [b[0], b[1] + 0.006, z], [0.02, 0.02], paint.metal(s.roof)); }
    for (let i = from; i <= to; i += 2) { const [px, y] = out(i, 0.13); k.box([px, y - 0.03, 0], [0.07, 0.05, d - 0.1], wood); }
    if (s.half) for (const y of evenly(0.35, 1.45, 8)) { const t = pts.findIndex((p) => p[1] > y); const px = pts[Math.max(0, t)]![0]; k.box([px - 0.02, y, 0], [0.03, 0.1, d - 0.7], wood); }
  }),

  /** A cheap garage of sheet metal with an up-and-over door. */
  "tin-garage": define({ bays: 1, profile: "down" as "down" | "gable", wall: "#b7bdc0", gate: "#9aa3a8", open: false as boolean, trim: "#6d7478" }, (k, { w, d, h }, s) => {
    const [wall, trim, gate] = [paint.corrugated(s.wall), paint.metal(s.trim), paint.metal(s.gate)];
    const under = profileRoof(k, s.profile === "gable" ? "gable" : "up", { across: s.profile === "gable" ? "x" : "z", size: [w, d], eave: h * (s.profile === "gable" ? 0.8 : 0.9), top: h, paint: wall, thick: 0.02, trim });
    const body: Body = { x0: -w / 2 + 0.05, x1: w / 2 - 0.05, z0: -d / 2 + 0.06, z1: d / 2 - 0.12 };
    shell(k, body, under, { clad: "panel", paint: wall, base: 0 }, { corner: trim, base: 0.02, skip: ["front"] });
    const each = (body.x1 - body.x0) / s.bays;
    const tall = Math.min(2.05, under(body.x1, body.z1) - 0.12);
    side(k, [body.x0, body.z1], [body.x1, body.z1], under, { clad: "panel", paint: wall, base: tall });
    for (let i = 0; i < s.bays; i++) {
      const x = body.x0 + (i + 0.5) * each;
      for (const e of [-1, 1]) { side(k, [x + (e * each) / 2, body.z1], [x + e * (each / 2 - 0.16), body.z1], () => tall, { clad: "panel", paint: wall, base: 0 }); k.box([x + e * (each / 2 - 0.18), 0, body.z1 + 0.012], [0.05, tall, 0.06], trim); }
      k.box([x, tall - 0.03, body.z1 + 0.012], [each - 0.32, 0.06, 0.06], trim);
      const gw = each - 0.42;
      const leaf = () => { k.box([0, 0, 0], [gw, tall - 0.05, 0.03], gate); const n = Math.round(gw / 0.15); for (let j = 0; j < n; j++) k.box([((j + 0.5) / n - 0.5) * gw, 0.05, 0.018], [0.07, tall - 0.15, 0.014], gate); k.box([0, 0.85, 0.035], [0.16, 0.05, 0.04], paint.metal("#2f3336")); };
      if (s.open) k.within([x, tall - 0.12, body.z1 - tall + 0.12], [Math.PI / 2, 0, 0], leaf);
      else k.within([x, 0.02, body.z1 - 0.005], 0, leaf);
    }
    if (s.open) { k.box([0, 0, 0], [w - 0.16, 0.03, d - 0.24], paint.concrete()); const wood = paint.metal("#5b6b74"); for (const y of [0.05, 0.6, 1.15, 1.7]) k.box([0, y, body.z0 + 0.3], [w * 0.7, 0.04, 0.4], wood); for (const e of [-1, 1]) for (const z of [0.12, 0.48]) k.box([e * w * 0.35, 0.03, body.z0 + z], [0.04, 1.75, 0.04], wood); for (const [x, y, c] of [[-0.6, 0.09, "#c8742f"], [0.1, 0.64, "#3f6b8a"], [0.6, 0.09, "#7d8a50"], [-0.3, 1.19, "#b9443a"]] as const) k.box([x * w * 0.42, y, body.z0 + 0.3], [0.42, 0.3, 0.32], paint.metal(c)); }
    else on(k, body, "right", 0, 0.03, () => door(k, 0.8, tall - 0.1, { kind: "flush", paint: gate, trim }), 0.022);
  }),

  /** A modern box with slats around it. */
  "slat-box": define({ frame: "#3a3f43", wood: "#a8713f", stand: false as boolean, rust: false as boolean, gate: false as boolean }, (k, { w, d, h }, s) => {
    const steel = s.rust ? paint.rustedSteel() : paint.metal(s.frame);
    const wood = paint.wood(s.wood);
    const p = 0.12;
    const [x, z] = [w / 2 - p / 2, d / 2 - p / 2];
    for (const px of [-x, x]) for (const pz of evenly(-z, z, 3)) k.box([px, 0, pz], [p, h - 0.24, p], steel);
    k.box([0, h - 0.24, 0], [w, 0.21, d], steel);
    for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.03), h - 0.031, 0], [0.06, 0.031, d], steel); k.box([0, h - 0.031, e * (d / 2 - 0.03)], [w - 0.12, 0.031, 0.06], steel); }
    k.box([0, h - 0.032, 0], [w - 0.12, 0.008, d - 0.12], paint.felt("#8a8d8d"));
    const range: [number, number] = [0.1, h - 0.28];
    const plan = s.stand ? { step: 0.14, board: 0.07, stand: true } : { step: 0.095, board: 0.07 };
    slatted(k, [-x, -z + p / 2], [-x, z - p / 2], range, wood, plan);
    slatted(k, [x, -z + p / 2], [x, s.gate ? z - p / 2 : 0], range, wood, plan);
    slatted(k, [-x + p / 2, -z], [x - p / 2, -z], range, wood, plan);
    if (s.gate) { slatted(k, [-w * 0.46, z + 0.01], [w * 0.02, z + 0.01], range, wood, plan); k.box([0, h - 0.29, z], [w - 0.2, 0.05, 0.08], steel); for (const px of [-w * 0.46, w * 0.02]) k.box([px, 0.06, z + 0.01], [0.05, h - 0.35, 0.05], steel); }
    const n = Math.round(w / 0.24);
    for (let i = 0; i < n; i++) k.box([((i + 0.5) / n - 0.5) * (w - 0.24), h - 0.262, 0], [w / n - 0.04, 0.022, d - 0.3], wood);
  }),

  /** An oak cart lodge of several bays: open ones and one with doors. */
  "cart-lodge": define({ bays: 3, closed: 1, wood: "#8f6a47", wall: "#4b4640", roof: "#8a4a38", cover: "tiles" as Cover }, (k, { w, d, h }, s) => {
    const oak = paint.wood(s.wood);
    const wall = paint.paintedWood(s.wall);
    const under = profileRoof(k, "saltbox", { across: "z", size: [w, d], eave: h * 0.44, top: h, paint: COVER[s.cover](s.roof), trim: oak, thick: 0.05 });
    const [x, z0, z1] = [w / 2 - 0.3, -d / 2 + 0.3, d / 2 - 0.45];
    const body: Body = { x0: -x, x1: x, z0, z1 };
    shell(k, body, under, { clad: "lap", paint: wall, board: 0.24, base: 0.2 }, { skip: ["front"], corner: wall });
    k.box([0, 0, z0], [2 * x + 0.1, 0.22, 0.2], paint.redBrick());
    for (const e of [-1, 1]) k.box([e * x, 0, (z0 + z1) / 2], [0.2, 0.22, z1 - z0], paint.redBrick());
    const top = under(0, z1) - 0.22;
    const rear = evenly(z0, z1, 60).find((z) => under(0, z) > top + 0.2)! + 0.08;
    const xs = evenly(-x, x, s.bays + 1);
    for (const px of xs) { k.box([px, 0.14, z1], [0.19, top - 0.14, 0.19], oak); k.box([px, 0, z1], [0.3, 0.16, 0.3], paint.stone()); for (const e of [-1, 1]) if (Math.abs(px + e * 0.6) < x) { k.beam([px + e * 0.05, top - 0.66, z1], [px + e * 0.24, top - 0.24, z1], [0.1, 0.12], oak); k.beam([px + e * 0.22, top - 0.27, z1], [px + e * 0.66, top - 0.02, z1], [0.1, 0.12], oak); } k.box([px, top + 0.02, (rear + z1) / 2], [0.14, 0.16, z1 - rear], oak); k.box([px, 0.2, rear], [0.14, top - 0.16, 0.14], oak); }
    k.box([0, top, z1], [2 * x + 0.24, 0.21, 0.19], oak);
    const bay = (2 * x) / s.bays;
    for (let i = 0; i < s.closed; i++) {
      const c = x - (i + 0.5) * bay;
      side(k, [c - bay / 2, z1], [c + bay / 2, z1], () => top, { clad: "lap", paint: wall, board: 0.24, base: 0.05, out: [0, 1] });
      k.within([c, 0.05, z1 + 0.015], 0, () => door(k, Math.min(2, bay - 0.5), Math.min(2.05, top - 0.2), { kind: "ledged", paint: oak, trim: oak, leaves: 2 }));
      side(k, [c - bay / 2, z0], [c - bay / 2, z1], under, { clad: "panel", paint: wall, base: 0.05 });
    }
  }),
};
