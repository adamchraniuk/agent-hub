import { define, type Room } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";
import { COVER, type Cover, door, hipRoof, profileRoof, side, type Spot, windowIn } from "../shed/builds";

const TURN = Math.PI * 2;

/** Corners of a floor with many sides. One side, and not a corner, looks to the front. */
const ringOf = (n: number, r: number): Spot[] => Array.from({ length: n }, (_, i): Spot => { const a = ((i + 0.5) / n) * TURN; return [Math.sin(a) * r, Math.cos(a) * r]; });
/** The radius of the corners for a width, and how much to stretch along z for a depth. */
function fitRing(n: number, w: number, d: number): { r: number; ratio: number } {
  const reach = (axis: 0 | 1) => Math.max(...ringOf(n, 1).map((p) => p[axis]));
  const r = w / 2 / reach(0);
  return { r, ratio: d / 2 / (r * reach(1)) };
}
/** One storey of a roof with many sides, from the radius `r0` up to `r1`. */
function skirt(k: Kit, n: number, [r0, y0]: [number, number], [r1, y1]: [number, number], cover: Paint, thick = 0.04) {
  const [low, high] = [ringOf(n, r0), ringOf(n, r1)];
  low.forEach((a, i) => { const j = (i + 1) % n; const [b, c, e] = [low[j]!, high[j]!, high[i]!]; k.slab(r1 < 0.03 ? [[a[0], y0, a[1]], [b[0], y0, b[1]], [0, y1, 0]] : [[a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [e[0], y1, e[1]]], thick, cover); k.pole([a[0] * 0.985, y0, a[1] * 0.985], [e[0], y1 - 0.004, e[1]], 0.022, cover, { sides: 5 }); });
}

type Rail = "none" | "slats" | "cross" | "lattice";
/** A low railing between two posts. */
function railing(k: Kit, a: Spot, b: Spot, y: number, high: number, kind: Rail, wood: Paint) {
  if (kind === "none") return;
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const at = (s: number, h: number): At => [a[0] + (b[0] - a[0]) * s, y + h, a[1] + (b[1] - a[1]) * s];
  k.beam(at(0, high), at(1, high), [0.09, 0.04], wood);
  k.beam(at(0, 0.1), at(1, 0.1), [0.05, 0.05], wood);
  if (kind === "slats") { const n = Math.max(2, Math.round(long / 0.12)); for (let i = 1; i < n; i++) k.beam(at(i / n, 0.1), at(i / n, high), [0.03, 0.03], wood); }
  if (kind === "cross") { const n = Math.max(1, Math.round(long / 0.9)); for (let i = 0; i < n; i++) { k.beam(at(i / n, 0.11), at((i + 1) / n, high - 0.02), [0.035, 0.05], wood); k.beam(at((i + 1) / n, 0.11), at(i / n, high - 0.02), [0.03, 0.05], wood); if (i) k.beam(at(i / n, 0.1), at(i / n, high), [0.05, 0.05], wood); } }
  if (kind === "lattice") {
    const tall = high - 0.12;
    const n = Math.max(3, Math.round(long / 0.16));
    const run = tall / long;
    for (let i = -Math.ceil(run * n); i < n; i++) for (const way of [1, -1]) {
      const [s0, s1] = [Math.max(0, i / n), Math.min(1, i / n + run)];
      if (s1 - s0 < 0.02) continue;
      const h = (s: number) => 0.11 + (s - i / n) * long;
      const f = (s: number) => (way > 0 ? s : 1 - s);
      k.beam(at(f(s0), h(s0)), at(f(s1), h(s1)), [0.012 + way * 0.002, 0.03], wood);
    }
  }
}

/** A curtain that hangs from `a` to `b`. `tied` draws it in at two fifths of its height, towards `a`. */
function curtain(k: Kit, a: Spot, b: Spot, top: number, cloth: Paint, tied = true, low = 0.05) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [x, z] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  const folds = Math.max(3, Math.round(long / 0.16));
  const narrow = (v: number) => (tied ? 1 - 0.62 * Math.exp(-(((v - 0.42) / 0.24) ** 2)) : 1);
  k.sheet((u, v) => { const s = u * long * narrow(v); const o = 0.04 * Math.sin(u * folds * TURN); return [a[0] + x * s - z * o, low + (top - low) * v, a[1] + z * s + x * o]; }, cloth, { parts: [folds * 3, tied ? 5 : 1] });
  if (tied) { const [m, y] = [long * 0.19, low + (top - low) * 0.42]; k.box([a[0] + x * m, y - 0.03, a[1] + z * m], [long * 0.4, 0.06, 0.1], cloth, { turn: [0, -Math.atan2(z, x), 0] }); }
}

/** A beam that stands on its edge, with its ends cut off at an angle. */
function rafter(k: Kit, from: At, to: At, high: number, thick: number, wood: Paint, cut = 0.12) {
  const [x, z] = [to[0] - from[0], to[2] - from[2]];
  const long = Math.hypot(x, z);
  const at = (s: number, y: number): At => [from[0] + (x * s) / long, from[1] + y + ((to[1] - from[1]) * s) / long, from[2] + (z * s) / long];
  k.slab([at(cut, 0), at(long - cut, 0), at(long, high * 0.55), at(long, high), at(0, high), at(0, high * 0.55)], thick, wood);
}

type Climber = "none" | "rose" | "grape" | "wisteria";
const LEAVES = { rose: [["#64a058", "#77b464", "#558d48"], 0.125], grape: [["#94bb57", "#a9cc66", "#7ea54c"], 0.2], wisteria: [["#97c566", "#aad676", "#82b059"], 0.15], willow: [["#a9cc6d", "#bddc80", "#92b85f"], 0.18] } as const;

/** Leaves scattered around the given places, and flowers or grapes that hang under them. Nothing goes out of the room of the Piece. */
function foliage(k: Kit, kind: Exclude<Climber, "none"> | "willow", { w, d, h }: Room, places: At[], size: number, count: number) {
  const [greens, long] = LEAVES[kind];
  const leaf = (at: At, l: number, colour: string, wide = 0.42) => {
    const [turn, tip] = [k.random(0, TURN), k.random(-0.9, 0.5)];
    const [x, z] = [Math.sin(turn), Math.cos(turn)];
    const put = (a: number, b: number): At => [at[0] + x * a * Math.cos(tip) + z * b, at[1] + a * Math.sin(tip), at[2] + z * a * Math.cos(tip) - x * b];
    k.slab([put(-l / 2, 0), put(-l * 0.1, l * wide), put(l / 2, 0), put(-l * 0.1, -l * wide)], 0, paint.thatch(colour));
  };
  const near = (p: At, reach: number, tall: number): At => {
    const [a, q] = [k.random(0, TURN), Math.sqrt(k.random()) * reach];
    return [Math.max(-w / 2 + 0.09, Math.min(w / 2 - 0.09, p[0] + Math.sin(a) * q)), Math.max(0.1, Math.min(h - 0.06, p[1] + k.random(-tall, tall))), Math.max(-d / 2 + 0.09, Math.min(d / 2 - 0.09, p[2] + Math.cos(a) * q))];
  };
  for (let i = 0; i < count; i++) leaf(near(places[i % places.length]!, size * 0.62, size * 0.2), long * k.random(0.75, 1.2), greens[i % 3]!, kind === "willow" ? 0.17 : 0.42);
  if (kind === "rose") for (let i = 0; i < places.length * 9; i++) { const at = near(places[i % places.length]!, size * 0.62, size * 0.24); for (const t of [0, 1]) leaf([at[0], at[1] + 0.015 + t * 0.012, at[2]], 0.095, i % 3 ? "#ff9cb6" : "#ffd3dc", 0.5); }
  if (kind === "grape" || kind === "wisteria") for (let i = 0; i < places.length * 2; i++) {
    const [x, y, z] = near(places[i % places.length]!, size * 0.5, 0);
    const [r, l] = kind === "grape" ? [0.05, 0.17] : [0.055, 0.36];
    k.lathe([x, y - 0.12 - l, z], [[0, 0], [r * 0.6, l * 0.3], [r, l * 0.75], [r * 0.6, l], [0, l * 1.05]], paint.thatch(kind === "grape" ? "#7d589c" : i % 2 ? "#d6bdff" : "#bd9ff5"), { sides: 5, facets: true });
  }
}
/** A climbing plant: a stem around a post and leaves at the given places. */
function climb(k: Kit, kind: Climber, room: Room, [x, z]: Spot, top: number, places: At[], size = 0.8, count = 620) {
  if (kind === "none") return;
  k.tube(Array.from({ length: 9 }, (_, i): At => [x + Math.sin(i * 1.3) * 0.085, (i * top) / 8, z + Math.cos(i * 1.3) * 0.085]), 0.018, paint.bark("#7b6450"), { sides: 5 });
  foliage(k, kind, room, places, size, count);
}

/** A table with two benches along x. */
function table(k: Kit, [x, z]: Spot, y: number, long: number, wood: Paint) {
  k.deck([x, y + 0.71, z], [long, 0.76], { board: 0.12, thick: 0.035 }, wood);
  for (const e of [-1, 1]) {
    for (const f of [-1, 1]) k.beam([x + e * (long / 2 - 0.25), y, z + f * 0.32], [x + e * (long / 2 - 0.25), y + 0.71, z + f * 0.18], [0.07, 0.07], wood);
    k.box([x, y + 0.42, z + e * 0.66], [long, 0.035, 0.28], wood);
    for (const f of [-1, 1]) k.box([x + f * (long / 2 - 0.25), y, z + e * 0.66], [0.06, 0.42, 0.24], wood);
  }
}

/** A corner sofa or a straight one with cushions, its back to -z. */
function sofa(k: Kit, [x, z]: Spot, y: number, long: number, frame: Paint, cloth: Paint) {
  k.box([x, y + 0.08, z], [long, 0.16, 0.74], frame);
  for (const e of [-1, 1]) k.box([x + e * (long / 2 - 0.05), y, z], [0.08, 0.08, 0.7], frame);
  k.box([x, y + 0.24, z - 0.35], [long, 0.4, 0.05], frame);
  const n = Math.max(1, Math.round(long / 0.75));
  for (let i = 0; i < n; i++) { const c = x + ((i + 0.5) / n - 0.5) * long; k.cushion([c, y + 0.24, z + 0.03], [long / n - 0.02, 0.14, 0.7], cloth); k.cushion([c, y + 0.36, z - 0.24], [long / n - 0.03, 0.36, 0.13], cloth, { turn: [-0.18, 0, 0], puff: 0.04 }); }
}

const boards = (k: Kit, w: number, d: number, wood: Paint, thick = 0.08, at: Spot = [0, 0]) => k.deck([at[0], 0, at[1]], [w, d], { board: 0.145, thick }, wood);
const posts = (w: number, d: number, more = 0): Spot[] => [...[-1, 1].flatMap((x) => [-1, 1].map((z): Spot => [(x * w) / 2, (z * d) / 2])), ...Array.from({ length: more }, (_, i) => [-1, 1].map((z): Spot => [((i + 1) / (more + 1) - 0.5) * w, (z * d) / 2])).flat()];

export const BUILDS = {
  /** Six or eight sides under a pointed roof. */
  "many-sided": define({ sides: 6, rail: "lattice" as Rail, wood: "#c49461", rails: "#c49461", painted: false as boolean, roof: "#7a4338", lantern: false as boolean, seat: true as boolean }, (k, { w, d, h }, s) => {
    const { r, ratio } = fitRing(s.sides, w, d);
    const [wood, rail] = (s.painted ? [paint.paintedWood(s.wood), paint.paintedWood(s.rails)] : [paint.wood(s.wood), paint.wood(s.rails)]) as [Paint, Paint];
    const cover = paint.shingles(s.roof);
    k.within([0, 0, 0], 0, () => {
      const n = s.sides;
      const eave = h * 0.66;
      const half = Math.PI / n;
      const inner = r * 0.86;
      const floor = 0.16;
      k.lathe([0, 0, 0], [[r * 0.93, 0], [r * 0.93, floor], [0, floor]], wood, { sides: n, turn: half, facets: true });
      k.box([0, 0, r * Math.cos(half) * 0.95], [r * 0.6, 0.08, r * 0.09], wood);
      const spots = ringOf(n, inner);
      const beam = eave - 0.06;
      spots.forEach((a, i) => {
        const b = spots[(i + 1) % n]!;
        const turn = ((i + 0.5) / n) * TURN;
        k.box([a[0], floor, a[1]], [0.1, beam - floor + 0.05, 0.1], wood, { turn: [0, turn, 0] });
        k.beam([a[0], beam, a[1]], [b[0], beam, b[1]], [0.08, 0.14], wood);
        const at = (t: number, y: number): At => [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t];
        for (const [t, q] of [[0.02, 0.26], [0.98, 0.74]] as const) k.beam(at(t, beam - 0.36), at(q, beam - 0.06), [0.045, 0.07], rail);
        k.beam([a[0], eave + 0.02, a[1]], [0, h * 0.9, 0], [0.05, 0.08], wood);
        if (i === n - 1) return;
        railing(k, a, b, floor, 0.86, s.rail, rail);
        if (s.seat) { const q = 0.82; const [p, o] = [[a[0] * q, a[1] * q], [b[0] * q, b[1] * q]] as const; k.slab([[a[0] * 0.98, floor + 0.44, a[1] * 0.98], [b[0] * 0.98, floor + 0.44, b[1] * 0.98], [o[0] * 0.92, floor + 0.44, o[1] * 0.92], [p[0] * 0.92, floor + 0.44, p[1] * 0.92]], 0.04, wood); k.box([p[0] * 0.96, floor, p[1] * 0.96], [0.06, 0.4, 0.06], wood, { turn: [0, turn, 0] }); }
      });
      const tip = h - 0.22;
      if (s.lantern) {
        const [mid, ym] = [r * 0.34, eave + (tip - eave) * 0.56];
        skirt(k, n, [r, eave], [mid, ym], cover);
        for (const [x, z] of ringOf(n, mid * 0.86)) k.box([x, ym - 0.05, z], [0.05, 0.24, 0.05], rail);
        skirt(k, n, [mid * 1.3, ym + 0.16], [0, tip], cover);
      } else skirt(k, n, [r, eave], [0, tip], cover);
      k.lathe([0, tip - 0.05, 0], [[0.08, 0], [0.09, 0.05], [0.03, 0.09], [0.055, 0.15], [0.02, 0.2], [0, 0.27]], rail, { sides: 8 });
    }, [1, 1, ratio]);
  }),

  /** Four posts under a roof with four slopes. */
  "square-pavilion": define({ curtains: false as boolean, rail: "none" as Rail, wood: "#8f5f3c", painted: false as boolean, cover: "shingles" as Cover, roof: "#4e4a47", cloth: "#f2ecdf", inside: "table" as "none" | "table" | "sofa" }, (k, { w, d, h }, s) => {
    const wood = s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
    const eave = h * 0.72;
    const under = hipRoof(k, [w, d], eave, h - 0.02, COVER[s.cover](s.roof), wood);
    const [a, b] = [w - 0.66, d - 0.66];
    boards(k, w - 0.4, d - 0.4, wood);
    const top = under(a / 2 + 0.06, b / 2 + 0.06);
    for (const [x, z] of posts(a, b)) {
      k.box([x, 0.08, z], [0.13, top - 0.08, 0.13], wood);
      k.box([x, 0.08, z], [0.19, 0.12, 0.19], wood);
      for (const [dx, dz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]] as const) k.beam([x + dx * 0.04, top - 0.52, z + dz * 0.04], [x + dx * 0.42, top - 0.14, z + dz * 0.42], [0.07, 0.08], wood);
      if (s.curtains) for (const [dx, dz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]] as const) curtain(k, [x + dx * 0.09, z + dz * 0.09], [x + dx * a * 0.27, z + dz * b * 0.27], top - 0.18, paint.fabric(s.cloth), true, 0.1);
    }
    for (const e of [-1, 1]) { k.box([0, top - 0.17, (e * b) / 2], [a + 0.2, 0.16, 0.09], wood); k.box([(e * a) / 2, top - 0.169, 0], [0.09, 0.16, b + 0.2], wood); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([(x * a) / 2, top - 0.02, (z * b) / 2], [x * Math.max(0, w - d) / 2, h - 0.14, z * Math.max(0, d - w) / 2], [0.06, 0.1], wood);
    if (s.rail !== "none") { const half = 0.55; railing(k, [-a / 2, -b / 2], [a / 2, -b / 2], 0.08, 0.88, s.rail, wood); for (const e of [-1, 1]) { railing(k, [(e * a) / 2, -b / 2], [(e * a) / 2, b / 2], 0.08, 0.88, s.rail, wood); if (a / 2 - half > 0.2) { railing(k, [e * half, b / 2], [(e * a) / 2, b / 2], 0.08, 0.88, s.rail, wood); k.box([e * half, 0.08, b / 2], [0.09, 0.95, 0.09], wood); } } }
    if (s.inside === "table") table(k, [0, 0], 0.08, Math.min(1.9, a - 0.7), wood);
    if (s.inside === "sofa") { sofa(k, [0, -b / 2 + 0.55], 0.08, Math.min(2.3, a - 0.5), wood, paint.fabric(s.cloth)); k.deck([0, 0.36, 0.2], [0.9, 0.55], { board: 0.12 }, wood); k.legs([0, 0.08, 0.2], [0.9, 0.28, 0.55], 0.06, wood); }
  }),

  /** An aluminium frame with blades that turn. */
  bioclimatic: define({ frame: "#3b4044", blades: "#5a6166", tilt: -0.8, side: "none" as "none" | "screen" | "slats" | "glass", across: false as boolean, wood: "#a8713f", posts: 4 }, (k, { w, d, h }, s) => {
    const [frame, blade] = [paint.metal(s.frame), paint.metal(s.blades)];
    const p = 0.13;
    const beam = 0.2;
    const [x, z] = [w / 2 - p / 2, d / 2 - p / 2];
    for (const [px, pz] of posts(2 * x, 2 * z, s.posts > 4 ? 1 : 0)) { k.box([px, 0, pz], [p, h - beam, p], frame); k.box([px, 0, pz], [p + 0.05, 0.015, p + 0.05], frame); }
    for (const e of [-1, 1]) { k.box([0, h - beam, e * z], [w, beam, p], frame); k.box([e * x, h - beam, 0], [p, beam, d - 2 * p], frame); }
    if (s.posts > 4) k.box([0, h - beam, 0], [p, beam - 0.02, d - 2 * p], frame);
    const fields = s.posts > 4 ? 2 : 1;
    for (let f = 0; f < fields; f++) {
      const wide = (w - (fields + 1) * p) / fields;
      const cx = -w / 2 + p + wide / 2 + f * (wide + p);
      const [long, run] = s.across ? [d - 2 * p, wide] : [wide, d - 2 * p];
      const n = Math.round(run / 0.17);
      for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * run; const tilt = s.tilt * (f ? 0.35 : 1); k.within(s.across ? [cx + t, h - 0.1, 0] : [cx, h - 0.1, t], [s.across ? 0 : tilt, 0, s.across ? tilt : 0], () => k.box([0, -0.011, 0], s.across ? [0.175, 0.022, long] : [long, 0.022, 0.175], blade)); }
    }
    const tall = h - beam;
    if (s.side === "screen") { const cloth = paint.fabric("#8f9290"); k.box([-x, 0.32, 0], [0.012, tall - 0.32, d - 2 * p], cloth); k.box([-x, 0.28, 0], [0.04, 0.05, d - 2 * p], frame); k.box([0, tall * 0.55, -z], [w - 2 * p, tall * 0.45, 0.012], cloth); k.box([0, tall * 0.55 - 0.04, -z], [w - 2 * p, 0.05, 0.04], frame); }
    if (s.side === "slats") {
      const n = Math.round(tall / 0.12);
      for (let i = 0; i < n; i++) k.box([-x, 0.06 + (i * (tall - 0.08)) / n, 0], [0.03, 0.075, d - 2 * p], paint.wood(s.wood));
      for (const e of [-0.3, 0.3]) k.box([-x + 0.03, 0.02, e * d], [0.03, tall - 0.02, 0.05], frame);
      k.deck([w * 0.02, 0, 0], [w - 2 * p - 0.04, d - 2 * p], { board: 0.145, thick: 0.03 }, paint.wood(s.wood));
      sofa(k, [0.1, -d / 2 + 0.62], 0.03, Math.min(2.2, w - 0.9), frame, paint.fabric("#d9d4c8"));
    }
    if (s.side === "glass") for (const [at, long, turn] of [[[0, 0, -z], w - 2 * p, 0], [[x, 0, 0], d - 2 * p, Math.PI / 2]] as const) k.within(at, turn, () => { const n = Math.max(2, Math.round(long / 0.95)); for (let i = 0; i < n; i++) { const c = ((i + 0.5) / n - 0.5) * long; k.box([c, 0.04, (i % 2) * 0.03], [long / n + 0.03, tall - 0.08, 0.01], paint.glass()); k.box([c + long / n / 2, 0.04, (i % 2) * 0.03], [0.02, tall - 0.08, 0.025], frame); } for (const y of [0, tall - 0.05]) k.box([0, y, 0.015], [long, 0.05, 0.08], frame); });
  }),

  /** Posts, two pairs of beams and rafters over them, for climbing plants. */
  pergola: define({ climber: "none" as Climber, wood: "#b98350", painted: false as boolean, middle: 0, trellis: false as boolean, floor: false as boolean, laths: true as boolean, solid: 0.12 }, (k, { w, d, h: full }, s) => {
    const h = s.climber === "none" ? full : full - 0.09;
    const wood = s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
    const [a, b] = [w - 0.7, d - 0.7];
    const lath = s.laths ? 0.045 : 0;
    const beam = h - lath - 0.13 - 0.15;
    const spots = posts(a, b, s.middle);
    for (const [x, z] of spots) {
      k.box([x, 0, z], [s.solid, beam + 0.12, s.solid], wood);
      k.box([x, 0, z], [s.solid + 0.05, 0.04, s.solid + 0.05], paint.galvanised());
      if (Math.abs(x) > a / 2 - 0.1) k.beam([x - Math.sign(x) * 0.03, beam - 0.42, z], [x - Math.sign(x) * 0.45, beam + 0.02, z], [0.07, 0.08], wood);
      k.beam([x, beam - 0.42, z - Math.sign(z) * 0.03], [x, beam + 0.12, z - Math.sign(z) * 0.5], [0.07, 0.08], wood);
    }
    for (const z of [-1, 1]) for (const e of [-1, 1]) rafter(k, [-w / 2 + 0.06, beam, (z * b) / 2 + e * (s.solid / 2 + 0.022)], [w / 2 - 0.06, beam, (z * b) / 2 + e * (s.solid / 2 + 0.022)], 0.15, 0.042, wood);
    const n = Math.max(3, Math.round(w / 0.5));
    for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (w - 0.24); rafter(k, [x, beam + 0.11, -d / 2], [x, beam + 0.11, d / 2], 0.17, 0.05, wood); }
    if (s.laths) { const m = Math.max(4, Math.round(d / 0.32)); for (let i = 0; i <= m; i++) k.box([0, h - lath, (i / m - 0.5) * (d - 0.24)], [w, lath, 0.045], wood); }
    if (s.trellis) { const z = -b / 2; const m = Math.round(a / 0.22); for (let i = 1; i < m; i++) k.box([(i / m - 0.5) * a, 0.15, z], [0.025, beam - 0.25, 0.02], wood); for (let i = 0; i < 9; i++) k.box([0, 0.2 + (i * (beam - 0.4)) / 8, z + 0.02], [a, 0.025, 0.02], wood); }
    if (s.floor) boards(k, w - 0.4, d - 0.4, wood, 0.05);
    const places: At[] = s.climber === "rose" ? [[-0.5, 0.3, 0.5], [-0.5, 0.55, 0.5], [-0.5, 0.8, 0.5], [-0.42, 1, 0.44], [-0.2, 1, 0.46], [0.05, 1, 0.47], [-0.45, 1, 0.15], [-0.25, 1, 0.2]].map(([x, y, z]) => [x! * a, y! * (h - 0.12), z! * b]) : Array.from({ length: 15 }, (_, i) => [((i % 5) / 4 - 0.52 + (i % 2) * 0.05) * a, h, (Math.floor(i / 5) / 2 - 0.5) * b]).filter(([x, , z]) => x! - z! < a * 0.62) as unknown as At[];
    climb(k, s.climber, { w, d, h: full }, [-a / 2, b / 2], beam, places, s.climber === "rose" ? 0.7 : a / 3.4, s.climber === "rose" ? 560 : 780);
  }),

  /** It leans on the wall of a house: a plank at the wall and posts only in front. */
  "wall-pergola": define({ cover: "rafters" as "rafters" | "glass" | "polycarbonate", metal: false as boolean, wood: "#c08650", climber: "none" as Climber, screen: false as boolean, falls: 0.14 }, (k, { w, d, h }, s) => {
    const frame = s.metal ? paint.metal(s.wood) : paint.wood(s.wood);
    const thick = s.metal ? 0.1 : 0.13;
    const low = h * (1 - s.falls);
    const covered = s.cover !== "rafters";
    const [top, front] = [h - (covered ? 0.02 : 0), low - (covered ? 0.02 : 0)];
    const zf = d / 2 - (covered ? 0.14 : 0.35);
    k.box([0, top - 0.2, -d / 2 + 0.03], [w, 0.2, 0.06], frame);
    const count = w > 4.2 ? 3 : 2;
    const px = (i: number) => (i / (count - 1) - 0.5) * (w - 0.3);
    const at = (z: number) => top + ((front - top) * (z + d / 2)) / d;
    for (let i = 0; i < count; i++) {
      k.box([px(i), 0, zf], [thick, at(zf) - 0.12, thick], frame);
      k.box([px(i), 0, zf], [thick + 0.06, 0.03, thick + 0.06], paint.galvanised());
      if (!s.metal) for (const e of [-1, 1]) if (Math.abs(px(i) + e * 0.4) < w / 2) k.beam([px(i) + e * 0.03, at(zf) - 0.62, zf], [px(i) + e * 0.4, at(zf) - 0.24, zf], [0.07, 0.08], frame);
    }
    k.box([0, at(zf) - 0.27, zf], [w, 0.15, thick * 0.9], frame);
    const n = Math.max(3, Math.round(w / (covered ? 0.75 : 0.45)));
    for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (w - 0.07); if (covered) k.beam([x, at(-d / 2) - 0.065, -d / 2 + 0.03], [x, front - 0.065, d / 2 - 0.02], [0.06, 0.12], frame); else rafter(k, [x, top - 0.14, -d / 2 + 0.05], [x, front - 0.14, d / 2], 0.14, 0.055, frame); }
    if (covered) {
      const sheet = s.cover === "glass" ? paint.glass() : paint.polycarbonate("#e8eeee");
      for (let i = 0; i < n; i++) { const [a, b] = [(i / n - 0.5) * (w - 0.07), ((i + 1) / n - 0.5) * (w - 0.07)]; k.slab([[a + 0.01, top + 0.008, -d / 2 + 0.03], [b - 0.01, top + 0.008, -d / 2 + 0.03], [b - 0.01, front + 0.008, d / 2 - 0.02], [a + 0.01, front + 0.008, d / 2 - 0.02]], 0.01, sheet); }
      for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (w - 0.07); k.beam([x, top + 0.01, -d / 2 + 0.03], [x, front + 0.01, d / 2 - 0.02], [0.05, 0.012], frame); }
      k.tube([[-w / 2, front - 0.1, d / 2 - 0.05], [w / 2, front - 0.1, d / 2 - 0.05]], 0.045, frame, { sides: 8 });
      k.tube([[w / 2 - 0.1, front - 0.12, d / 2 - 0.05], [px(count - 1), front - 0.35, zf + thick / 2 + 0.03], [px(count - 1), 0.05, zf + thick / 2 + 0.03]], 0.026, frame, { sides: 6 });
    }
    if (s.screen) { const m = Math.round((low - 0.5) / 0.13); for (let i = 0; i < m; i++) k.box([w / 2 - 0.15, 0.1 + i * 0.13, (zf - d / 2) / 2], [0.028, 0.09, zf + d / 2 - 0.1], paint.wood("#b98350")); }
    climb(k, s.climber, { w, d, h }, [px(0), zf], low - 0.2, [[-0.42, 0.4], [-0.15, 0.36], [0.12, 0.38], [-0.38, 0.05], [-0.05, 0], [0.33, 0.3], [0.25, -0.1]].map(([x, z]): At => [x! * w, at(z! * d) - 0.02, z! * d]), 0.85);
  }),

  /** Cloth stretched between leaning posts. */
  "shade-sail": define({ corners: 4, cloth: "#e9dfca", second: "#c8743f", sails: 1, post: "#8f979b", wood: false as boolean }, (k, { w, d, h }, s) => {
    const post = s.wood ? paint.roughWood(s.post) : paint.metal(s.post);
    const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
    const mast = (px: number, pz: number, y: number): At => {
      const lean = 0.09;
      const top: At = [px * (x - 0.01), y, pz * (z - 0.01)];
      k.pole([top[0] * (1 - lean), 0, top[2] * (1 - lean)], top, 0.05, post, { sides: 10 });
      k.disc([top[0] * (1 - lean), 0, top[2] * (1 - lean)], 0.12, 0.02, paint.galvanised(), { sides: 10 });
      const hook: At = [top[0] * 0.93, y - 0.1, top[2] * 0.93];
      k.rope([top[0], y - 0.05, top[2]], hook, paint.galvanised(), { radius: 0.01 });
      return hook;
    };
    const lerp = (a: At, b: At, t: number): At => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const four = (a: At, b: At, c: At, e: At, cloth: string) => {
      const place = (u: number, v: number): At => { const p = 0.5 + (u - 0.5) * (1 - 0.34 * v * (1 - v)); const q = 0.5 + (v - 0.5) * (1 - 0.34 * u * (1 - u)); return lerp(lerp(a, b, p), lerp(e, c, p), q); };
      k.sheet(place, paint.fabric(cloth), { parts: [12, 12] });
      for (const edge of [(t: number) => place(t, 0), (t: number) => place(1, t), (t: number) => place(1 - t, 1), (t: number) => place(0, 1 - t)]) k.tube(Array.from({ length: 9 }, (_, i) => edge(i / 8)), 0.012, paint.fabric(cloth), { sides: 4 });
    };
    const three = (a: At, b: At, c: At, cloth: string) => {
      const place = (u: number, v: number): At => { const t = v * 0.985; const p = 0.5 + (u - 0.5) * (1 - 0.7 * t * (1 - t)); return lerp(lerp(a, b, p), c, t + 0.4 * u * (1 - u) * (1 - t) ** 2); };
      k.sheet(place, paint.fabric(cloth), { parts: [12, 12] });
      for (const edge of [(t: number) => place(t, 0), (t: number) => place(1, t), (t: number) => place(0, 1 - t)]) k.tube(Array.from({ length: 9 }, (_, i) => edge(i / 8)), 0.012, paint.fabric(cloth), { sides: 4 });
    };
    if (s.corners === 4) four(mast(-1, 1, h * 0.76), mast(1, 1, h), mast(1, -1, h * 0.74), mast(-1, -1, h), s.cloth);
    else {
      const [a, b, c, e] = [mast(-1, 1, h * 0.8), mast(1, 1, h), mast(1, -1, h * 0.72), mast(-1, -1, h * 0.96)];
      three(a, b, lerp(e, c, 0.28), s.cloth);
      const low = (p: At, y: number): At => [p[0], p[1] - y, p[2]];
      if (s.sails > 1) three(low(e, 0.02), c, low(lerp(b, a, 0.32), 0.34), s.second);
    }
    boards(k, w * 0.62, d * 0.62, paint.wood("#b08a62"), 0.05);
  }),

  /** A thick cone of reed on logs around it, or on one log in its middle. */
  thatched: define({ posts: 6, tiers: 1, bar: false as boolean, wood: "#8a6a4c", steep: 0.42 }, (k, { w, d, h }, s) => {
    const log = paint.roughWood(s.wood);
    const reed = paint.thatch();
    const [r, z] = [w / 2 - 0.01, d / w];
    const cone = (radius: number, low: number, top: number) => k.lathe([0, 0, 0], [[radius * 0.86, low + 0.1], [radius * 0.99, low], [radius, low + 0.07], [radius * 0.93, low + 0.19], [radius * 0.5, low + (top - low) * 0.52], [radius * 0.12, top - 0.05], [0, top], ...([] as [number, number][])], reed, { sides: 18, stretch: [1, z] });
    const under = (radius: number, low: number, top: number) => k.lathe([0, 0, 0], [[0.02, top - 0.3], [radius * 0.86, low + 0.1]], reed, { sides: 18, stretch: [1, z] });
    const eave = h * (1 - s.steep);
    if (s.tiers > 1) { cone(r, eave, h * 0.9); cone(r * 0.5, h * 0.8, h); } else cone(r, eave, h);
    under(r, eave, h * (s.tiers > 1 ? 0.9 : 1));
    k.around(28, [r * 0.97, r * 0.97 * z], ([x, , pz], turn) => k.box([x, eave - 0.07, pz], [r * 0.2, 0.13, 0.02], reed, { turn: [0.15, turn, 0], grain: "y" }));
    if (s.posts > 1) {
      k.around(s.posts, [r * 0.74, r * 0.74 * z], ([x, , pz]) => { k.pole([x, 0, pz], [x, eave + 0.2, pz], 0.075, log, { sides: 9 }); }, Math.PI / s.posts);
      k.tube(Array.from({ length: s.posts }, (_, i): At => { const a = ((i + 0.5) / s.posts) * TURN; return [Math.sin(a) * r * 0.74, eave + 0.14, Math.cos(a) * r * 0.74 * z]; }), 0.055, log, { sides: 6, closed: true });
      k.lathe([0, 0, 0], [[r * 0.85, 0], [r * 0.85, 0.05], [0, 0.05]], paint.stone("#c3b8a4"), { sides: 18, stretch: [1, z] });
      if (s.bar) { const n = s.posts; for (let i = 0; i < n; i++) { if (i === Math.floor(n / 2) - 1) continue; const p = (j: number): Spot => { const a = ((j + 0.5) / n) * TURN; return [Math.sin(a) * r * 0.74, Math.cos(a) * r * 0.74 * z]; }; const [a, b] = [p(i), p(i + 1)]; k.wall([a[0], 0.05, a[1]], [b[0], 0.05, b[1]], 0.98, { board: 0.11, thick: 0.03 }, log); k.beam([a[0], 1.06, a[1]], [b[0], 1.06, b[1]], [0.34, 0.05], paint.roughWood("#c49a68")); } k.around(3, [r * 0.93, r * 0.93 * z], ([x, , pz]) => { k.pole([x, 0, pz], [x, 0.7, pz], 0.05, log); k.disc([x, 0.7, pz], 0.17, 0.06, paint.roughWood("#c49a68")); }, -0.75); }
      else k.around(s.posts - 1, [r * 0.6, r * 0.6 * z], ([x, , pz], turn) => k.within([x, 0.05, pz], turn, () => { k.box([0, 0.38, 0], [r * 0.52, 0.06, 0.32], log); for (const e of [-1, 1]) k.pole([e * r * 0.18, 0, 0], [e * r * 0.18, 0.38, 0], 0.07, log); }), Math.PI / s.posts + TURN / s.posts / 2 + 0.1);
    } else {
      k.pole([0, 0, 0], [0, h - 0.2, 0], 0.09, log, { sides: 10 });
      k.around(6, [r * 0.62, r * 0.62 * z], ([x, , pz]) => k.pole([0, eave - 0.25, 0], [x, eave + 0.22, pz], 0.035, log, { sides: 6 }));
      k.disc([0, 0.68, 0], Math.min(0.55, r * 0.5), 0.05, log, { sides: 16 });
      k.around(4, [r * 0.62, r * 0.62 * z], ([x, , pz]) => k.pole([x, 0, pz], [x, 0.43, pz], 0.16, log, { sides: 10, ends: paint.logEnd() }), Math.PI / 4);
    }
  }),

  /** A steel frame with a cloth or a sheet roof that breathes at the top. */
  "steel-tent": define({ hard: false as boolean, curtains: "tied" as "none" | "tied" | "net", frame: "#5a4a3f", cloth: "#d9c8a5", drape: "#efe6d2", scrolls: true as boolean, tiers: 2 }, (k, { w, d, h }, s) => {
    const frame = paint.metal(s.frame);
    const cloth = s.hard ? paint.metal(s.cloth) : paint.fabric(s.cloth);
    const eave = h * 0.72;
    const [x, z] = [w / 2 - 0.03, d / 2 - 0.03];
    const roof = (a: number, b: number, low: number, top: number, end: number, drop: number) => {
      for (let i = 0; i < 4; i++) { const [p, q] = i % 2 ? [b, a] : [a, b]; k.within([0, 0, 0], (i * Math.PI) / 2, () => {
        const line = (v: number) => low + (top - low) * (s.hard ? v : 0.62 * v + 0.38 * v * v);
        k.sheet((u, v) => { const t = 1 - v * (1 - end); return [(u - 0.5) * 2 * p * t, line(v), q * t]; }, cloth, { parts: s.hard ? [1, 1] : [4, 5], thickness: 0.008 });
        if (s.hard) { for (const e of [-0.33, 0, 0.33]) k.beam([e * 2 * p, low + 0.012, q - 0.01], [e * 2 * p * end, top + 0.012, q * end], [0.02, 0.02], cloth); k.box([0, low - 0.09, q - 0.02], [2 * p, 0.1, 0.03], frame); }
        else k.sheet((u, v) => [(u - 0.5) * 2 * p, low - (1 - v) * (drop * (0.75 + 0.25 * Math.abs(Math.sin(u * Math.round(p / 0.16) * Math.PI)))), q + 0.004], cloth, { parts: [Math.round(p / 0.16) * 3, 1] });
        k.beam([p, low, q], [p * end, top, q * end], [0.03, 0.03], s.hard ? cloth : frame);
      }); }
    };
    const hole = s.tiers > 1 ? 0.3 : 0.004;
    const crest = s.tiers > 1 ? h - 0.24 : h - 0.12;
    roof(x, z, eave, crest, hole, 0.2);
    if (s.tiers > 1) roof(x * 0.42, z * 0.42, crest + 0.02, h - 0.1, 0.004, 0.08);
    k.lathe([0, h - 0.12, 0], [[0.03, 0], [0.04, 0.03], [0, 0.12]], frame, { sides: 8 });
    const [a, b] = [x - 0.22, z - 0.22];
    for (const [px, pz] of posts(2 * a, 2 * b)) {
      const [ix, iz] = [-Math.sign(px), -Math.sign(pz)];
      for (const [ox, oz] of [[0, 0], [ix * 0.26, 0], [0, iz * 0.26]] as const) k.box([px + ox, 0, pz + oz], [0.04, eave + (ox || oz ? -0.02 : 0.1), 0.04], frame);
      k.box([px + ix * 0.07, 0, pz + iz * 0.07], [0.3, 0.012, 0.3], frame);
      for (const [ox, oz] of [[ix, 0], [0, iz]] as const) {
        for (const y of [0.35, 1, eave - 0.3]) k.beam([px, y, pz], [px + ox * 0.26, y, pz + oz * 0.26], [0.02, 0.02], frame);
        if (s.scrolls) for (const y of [0.52, 1.15]) k.tube(Array.from({ length: 11 }, (_, i): At => { const t = (i / 10) * TURN * 1.1; const r = 0.085; return [px + ox * (0.13 + Math.sin(t * 2) * r * 0.9), y + (i / 10) * 0.42, pz + oz * (0.13 + Math.sin(t * 2) * r * 0.9)]; }), 0.007, frame, { sides: 4 });
      }
      if (s.curtains === "tied") for (const [ox, oz, l] of [[ix, 0, a], [0, iz, b]] as const) curtain(k, [px + ox * 0.03, pz + oz * 0.03], [px + ox * l * 0.62, pz + oz * l * 0.62], eave - 0.1, paint.fabric(s.drape));
    }
    for (const e of [-1, 1]) for (const y of [eave - 0.08, eave - 0.3]) { k.pole([-a, y, e * b], [a, y, e * b], 0.016, frame, { sides: 5 }); k.pole([e * a, y, -b], [e * a, y, b], 0.016, frame, { sides: 5 }); }
    if (s.curtains === "net") {
      const net = paint.net("#8d8a80");
      for (const [p, q] of [[[-a, -b], [a, -b]], [[-a, -b], [-a, b]], [[a, -b], [a, b]], [[-a, b], [-a * 0.35, b]], [[a, b], [a * 0.35, b]]] as [Spot, Spot][]) curtain(k, p, q, eave - 0.1, net, false);
    }
  }),

  /** Cloth in waves that slides along wires under a frame. */
  "sliding-canopy": define({ metal: true as boolean, frame: "#444a4e", cloth: "#eee6d6", drawn: 0.92, lounge: true as boolean }, (k, { w, d, h }, s) => {
    const frame = s.metal ? paint.metal(s.frame) : paint.wood(s.frame);
    const p = s.metal ? 0.08 : 0.12;
    const [x, z] = [w / 2 - p / 2, d / 2 - p / 2];
    for (const [px, pz] of posts(2 * x, 2 * z)) { k.box([px, 0, pz], [p, h, p], frame); k.box([px, 0, pz], [p + (p > 0.1 ? 0 : 0.08), 0.012, p + (p > 0.1 ? 0 : 0.08)], frame); }
    for (const e of [-1, 1]) { k.box([0, h - p, e * z], [w - 2 * p, p, p], frame); k.box([e * x, h - p, 0], [p, p, d - 2 * p], frame); if (!s.metal) for (const f of [-1, 1]) { k.beam([e * x, h - 0.55, f * (z - 0.02)], [e * x, h - 0.12, f * (z - 0.45)], [0.07, 0.08], frame); k.beam([f * (x - 0.02), h - 0.55, e * z], [f * (x - 0.45), h - 0.12, e * z], [0.07, 0.08], frame); } }
    for (const f of [-1 / 3, 0, 1 / 3]) k.box([f * w, h - p + 0.01, 0], [0.04, p - 0.02, d - 2 * p], frame);
    const waves = Math.max(4, Math.round(d / 0.45));
    const run = (d - 2 * p) * s.drawn;
    k.sheet((u, v) => { const t = v * waves; return [(0.5 - u) * (w - 2 * p - 0.1), h - p - 0.03 - 0.2 * Math.sin((t % 1) * Math.PI) ** 0.8 * (v < 0.999 ? 1 : 0), -d / 2 + p + v * run]; }, paint.fabric(s.cloth), { parts: [2, waves * 6] });
    for (let i = 0; i <= waves; i++) k.pole([-w / 2 + p, h - p - 0.02, -d / 2 + p + (i / waves) * run], [w / 2 - p, h - p - 0.02, -d / 2 + p + (i / waves) * run], 0.012, frame, { sides: 5 });
    if (s.lounge) { sofa(k, [0, -d / 2 + 0.6], 0, Math.min(2.4, w - 0.6), frame, paint.fabric("#b9b4a6")); k.box([0, 0.3, 0.2], [0.9, 0.04, 0.6], frame); k.legs([0, 0, 0.2], [0.9, 0.3, 0.6], 0.04, frame); }
    else { boards(k, w - 0.3, d - 0.3, paint.wood("#b08a62"), 0.05); table(k, [0, 0], 0.05, Math.min(1.9, w - 1), paint.wood("#b08a62")); }
  }),

  /** Hoops in a row that make a passage. */
  "arch-walk": define({ shape: "round" as "round" | "pointed" | "square", hoops: 5, climber: "rose" as Climber, frame: "#3f4744", wood: false as boolean }, (k, { w, d, h }, s) => {
    const bar = s.wood ? paint.wood(s.frame) : paint.metal(s.frame);
    const r = 0.022;
    const x = w / 2 - r - 0.02;
    const spring = h * (s.shape === "square" ? 0.96 : 0.58);
    const top = h - r;
    const line = (t: number): Spot => {
      if (s.shape === "square") { const l = [[-x, 0], [-x, top - 0.02], [x, top - 0.02], [x, 0]] as const; const i = Math.min(2, Math.floor(t * 3)); const q = t * 3 - i; return [l[i]![0] + (l[i + 1]![0] - l[i]![0]) * q, l[i]![1] + (l[i + 1]![1] - l[i]![1]) * q]; }
      const m = 0.27;
      if (t < m) return [-x, (t / m) * spring];
      if (t > 1 - m) return [x, ((1 - t) / m) * spring];
      const a = ((t - m) / (1 - 2 * m)) * Math.PI;
      const bend = s.shape === "pointed" ? Math.sin(a) * 0.72 + 0.28 * (1 - Math.abs(Math.cos(a))) : Math.sin(a);
      return [-Math.cos(a) * x, spring + (top - spring) * bend];
    };
    const deep = d / 2 - r - 0.02;
    const zs = Array.from({ length: s.hoops }, (_, i) => (i / (s.hoops - 1) - 0.5) * 2 * deep);
    for (const z of zs) {
      if (s.wood) { for (const e of [-1, 1]) k.box([e * (x - 0.02), 0, z], [0.09, top - 0.1, 0.09], bar); rafter(k, [-w / 2, h - 0.15, z], [w / 2, h - 0.15, z], 0.15, 0.06, bar, 0.1); }
      else { const pts = s.shape === "square" ? [0, 1 / 3, 2 / 3, 1] : Array.from({ length: 19 }, (_, i) => i / 18); k.tube(pts.map((t): At => { const [px, y] = line(t); return [px, y, z]; }), r, bar, { sides: 6 }); }
    }
    const rows = s.wood ? [0.08, 0.16, 0.24, 0.41, 0.5, 0.59, 0.76, 0.84, 0.92] : [0.07, 0.15, 0.23, 0.34, 0.42, 0.5, 0.58, 0.66, 0.77, 0.85, 0.93];
    for (const t of rows) { const [px, y] = line(t); if (s.wood) k.box([px, y - 0.02, 0], [0.04, 0.035, 2 * deep + 0.06], bar); else k.pole([px, y, -deep], [px, y, deep], 0.011, bar, { sides: 5 }); }
    const places: At[] = Array.from({ length: 26 }, (_, i): At => { const [px, y] = line(0.1 + 0.8 * ((i * 0.618) % 1)); return [px, y - 0.05, ((i + 0.5) / 26 - 0.5) * 2 * deep]; });
    zs.forEach((z, i) => climb(k, s.climber, { w, d, h }, [(i % 2 ? 1 : -1) * (x - 0.08), z * 0.96], spring, places.filter((_, j) => j % s.hoops === i), 0.62, Math.round(900 / s.hoops)));
  }),

  /** Triangles of pipe that make half a ball. */
  dome: define({ skin: "glass" as "glass" | "cloth", frame: "#e8e6df", cloth: "#eee7d8" }, (k, { w, d, h }, s) => {
    const bar = paint.metal(s.frame);
    const n = 10;
    const [rx, rz] = [w / 2 - 0.025, d / 2 - 0.025];
    const base = 0.12;
    const levels = [0, 0.3, 0.6, 0.88, 1.17];
    const point = (i: number, j: number): At => { const a = ((i + (j % 2) / 2) / n) * TURN; const t = levels[j]!; return [Math.sin(a) * rx * Math.cos(t), base + Math.sin(t) * (h - base - 0.02), Math.cos(a) * rz * Math.cos(t)]; };
    const tip: At = [0, h - 0.02, 0];
    const skin = s.skin === "glass" ? paint.glass() : paint.fabric(s.cloth);
    const door = s.skin === "cloth";
    const [half, top, face] = [rx * 0.3, base + h * 0.66, rz * 0.93];
    const trim = (shape: At[], axis: 0 | 1, at: number, keep: 1 | -1): At[] => shape.flatMap((p, i): At[] => {
      const q = shape[(i + 1) % shape.length]!;
      const [a, b] = [(p[axis] - at) * keep, (q[axis] - at) * keep];
      const cut = (): At => { const t = a / (a - b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };
      return a >= 0 ? (b < 0 ? [p, cut()] : [p]) : b > 0 ? [cut()] : [];
    });
    /** What is left of a shape beside and above the doorway. */
    const around = (shape: At[]): At[][] => !door || shape.every(([, , z]) => z <= 0) ? [shape] : [trim(shape, 0, -half, -1), trim(shape, 0, half, 1), trim(trim(trim(shape, 0, -half, 1), 0, half, -1), 1, top, 1)];
    const gate = (at: At[]) => !door && at.every(([x, y, z]) => z > 0 && Math.abs(x) < rx * 0.42 && y < h * 0.8);
    const tri = (a: At, b: At, c: At, clear = false) => { if (!gate([a, b, c])) for (const part of around([a, b, c])) if (part.length > 2) k.slab(part, 0.006, clear ? paint.polycarbonate("#f2f5f5") : skin); };
    const strut = (a: At, b: At) => { if (!gate([a, b])) for (const part of around([a, b])) if (part.length > 1 && Math.hypot(part[0]![0] - part[1]![0], part[0]![1] - part[1]![1], part[0]![2] - part[1]![2]) > 0.02) k.pole(part[0]!, part[1]!, 0.018, bar, { sides: 5, open: true }); };
    for (let j = 0; j + 1 < levels.length; j++) for (let i = 0; i < n; i++) {
      const o = j % 2;
      const [a, b, c, e] = [point(i, j), point(i + 1, j), point(i + o, j + 1), point(i + 1 + o, j + 1)];
      const near = a[2] > rz * 0.3 && s.skin === "cloth";
      if (o) { tri(a, b, c, near); tri(b, e, c, near); strut(a, c); strut(b, c); } else { tri(a, b, c, near); tri(b, e, c, near); strut(a, c); strut(b, c); }
      strut(a, b);
    }
    const last = levels.length - 1;
    for (let i = 0; i < n; i++) { tri(point(i, last), point(i + 1, last), tip); strut(point(i, last), point(i + 1, last)); strut(point(i, last), tip); }
    k.lathe([0, 0, 0], [[rx, 0], [rx, base], [0, base]], paint.wood("#b08a62"), { sides: 20, stretch: [1, rz / rx] });
    if (door) {
      const shell = (x: number, y: number) => rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - ((y - base) / (h - base - 0.02)) ** 2)) - 0.1;
      for (const e of [-1, 1]) {
        k.sheet((u, v) => { const y = base + v * (top - base); const back = Math.min(face, shell(half, y)); return [e * half, y, back + (face - back) * u]; }, skin, { parts: [1, 6] });
        k.box([e * half, base, face], [0.05, top - base, 0.05], bar);
      }
      k.sheet((u, v) => { const x = (u - 0.5) * 2 * half; const back = shell(x, top); return [x, top, face + (back - face) * v]; }, skin, { parts: [6, 1] });
      k.box([0, top - 0.01, face], [2 * half + 0.05, 0.05, 0.05], bar);
      k.box([0, base, face], [2 * half, 0.02, 0.05], bar);
      k.pole([-half + 0.05, top - 0.09, face - 0.02], [half - 0.05, top - 0.09, face - 0.02], 0.07, skin, { sides: 10 });
      for (const e of [-0.5, 0.5]) k.box([e * half, top - 0.17, face - 0.02], [0.035, 0.16, 0.155], bar);
    } else {
      const gw = rx * 0.36;
      const z = rz * 0.93;
      for (const e of [-1, 1]) { k.box([e * gw, base, z * 0.9], [0.05, h * 0.66, 0.05], bar); k.beam([e * gw, base + h * 0.66, z * 0.9], [e * gw * 0.9, base + h * 0.66, rz * 0.62], [0.04, 0.04], bar); }
      k.box([0, base + h * 0.66 - 0.02, z * 0.9], [2 * gw + 0.05, 0.05, 0.05], bar);
    }
    const seats = paint.fabric("#c9b99b");
    k.disc([0, base, -rz * 0.1], rx * 0.6, 0.015, paint.fabric("#d8ccb4"), { sides: 18 });
    for (const [x, turn] of [[-0.42, 1], [0.42, -1], [0, 0]] as const) k.within([x * rx, base + 0.015, x ? -rz * 0.05 : -rz * 0.48], turn, () => { k.cushion([0, 0, 0], [0.72, 0.32, 0.7], seats); k.cushion([0, 0.25, -0.28], [0.72, 0.42, 0.18], seats); });
    k.disc([0, base + 0.36, 0.02], 0.3, 0.03, paint.wood("#8a5d3a")); k.pole([0, base, 0.02], [0, base + 0.36, 0.02], 0.05, paint.wood("#8a5d3a"));
  }),

  /** Heavy posts with braces and trusses under a pitched roof. */
  "gable-pavilion": define({ front: true as boolean, wood: "#a8713f", cover: "shingles" as Cover, roof: "#54504c", back: "none" as "none" | "boards" | "grill", middle: 0, table: true as boolean, steep: 0.3 }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const eave = h * (1 - s.steep);
    const under = profileRoof(k, "gable", { across: s.front ? "x" : "z", size: [w, d], eave, top: h, paint: COVER[s.cover](s.roof), trim: wood, seams: s.cover === "metal" });
    const [a, b] = [w - 0.7, d - 0.6];
    const thick = 0.16;
    const spots = posts(a, b);
    if (s.middle) for (const e of [-1, 1]) spots.push(s.front ? [(e * a) / 2, 0] : [0, (e * b) / 2]);
    const top = under(s.front ? a / 2 + 0.08 : 0, s.front ? 0 : b / 2 + 0.08) - 0.02;
    for (const [x, z] of spots) {
      k.box([x, 0.06, z], [thick, top - 0.06, thick], wood);
      k.box([x, 0, z], [0.3, 0.12, 0.3], paint.stone("#b3aea4"));
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (Math.abs(x + ox * 0.6) <= a / 2 && Math.abs(z + oz * 0.6) <= b / 2 && (s.front ? oz !== 0 || Math.abs(z) > b / 2 - 0.1 : ox !== 0 || Math.abs(x) > a / 2 - 0.1)) k.beam([x + ox * 0.05, top - 0.68, z + oz * 0.05], [x + ox * 0.6, top - 0.12, z + oz * 0.6], [0.08, 0.1], wood);
    }
    const [run, span] = s.front ? [b, a] : [a, b];
    const put = (across: number, y: number, along: number): At => (s.front ? [across, y, along] : [along, y, across]);
    for (const e of [-1, 1]) k.beam(put((e * span) / 2, top - 0.09, -run / 2 - 0.22), put((e * span) / 2, top - 0.09, run / 2 + 0.22), [0.13, 0.18], wood);
    const crest = under(0, 0);
    const frames = s.middle ? [-1, 0, 1] : [-1, 1];
    for (const f of frames) {
      const t = (f * run) / 2;
      k.beam(put(-span / 2 - 0.1, top - 0.09, t), put(span / 2 + 0.1, top - 0.09, t), [0.12, 0.17], wood);
      k.beam(put(0, top, t), put(0, crest - 0.02, t), [0.12, 0.12], wood);
      for (const e of [-1, 1]) { k.beam(put((e * span) / 2, top - 0.02, t), put(0, crest - 0.09, t), [0.1, 0.13], wood); k.beam(put(0, top + 0.06, t), put(e * span * 0.24, top + (crest - top) * 0.5 - 0.07, t), [0.07, 0.09], wood); }
    }
    const n = Math.max(2, Math.round((s.front ? d : w) / 0.7));
    for (let i = 1; i < n; i++) for (const e of [-1, 1]) { const t = (i / n - 0.5) * (s.front ? d : w); k.beam(put(e * ((s.front ? w : d) / 2 - 0.06), eave - 0.06, t), put(0, crest - 0.03, t), [0.05, 0.08], wood); }
    k.beam(put(0, crest - 0.05, -(s.front ? d : w) / 2 + 0.05), put(0, crest - 0.05, (s.front ? d : w) / 2 - 0.05), [0.06, 0.12], wood);
    if (s.back === "boards") side(k, [a / 2, -b / 2], [-a / 2, -b / 2], () => 1.75, { clad: "lie", paint: wood, base: 0.15, out: [0, -1] });
    if (s.back === "grill") {
      const brick = paint.redBrick();
      const z = -b / 2 + 0.2;
      const deep = 0.6;
      const wide = Math.min(1.1, a * 0.34);
      for (const e of [-1, 1]) k.box([(e * (wide - 0.14)) / 2, 0, z + 0.05], [0.14, 1.6, deep], brick);
      for (const [y, t] of [[0.6, 0.1], [1.5, 0.12]] as const) k.box([0, y, z + 0.05], [wide - 0.28, t, deep - 0.01], brick);
      k.box([0, 0, z - deep / 2 + 0.1], [wide - 0.28, 1.6, 0.1], brick);
      k.box([0, 1.6, z + 0.05], [wide * 0.72, 0.4, deep * 0.8], brick);
      k.box([0, 2, z + 0.02], [0.42, Math.max(0.2, under(0, z) - 2.05), 0.42], brick);
      k.slats([-wide / 2 + 0.15, 0.95, z - 0.12], [wide / 2 - 0.15, 0.95, z - 0.12], [0, 0, 0.07], 6, [0.012, 0.012], paint.galvanised());
      for (const e of [-1, 1]) { k.box([e * (wide / 2 + a * 0.13), 0, z + 0.05], [a * 0.24, 0.82, deep - 0.05], brick); k.box([e * (wide / 2 + a * 0.13), 0.82, z + 0.05], [a * 0.26, 0.05, deep], paint.stone("#8f8b84")); }
    }
    if (s.table) table(k, [0, s.back === "grill" ? b * 0.16 : 0], 0, Math.min(2, a - 0.8), paint.wood("#bd8f5e"));
  }),

  /** One roof slope, closed at the back by slats. */
  "slope-pavilion": define({ metal: true as boolean, frame: "#3f4448", wood: "#b0804f", wing: true as boolean, seat: true as boolean }, (k, { w, d, h }, s) => {
    const frame = s.metal ? paint.metal(s.frame) : paint.wood(s.frame);
    const wood = paint.wood(s.wood);
    const under = profileRoof(k, "up", { across: "z", size: [w, d], eave: h * 0.87, top: h, paint: s.metal ? frame : paint.felt("#5d6062"), thick: 0.06, trim: frame, cap: false });
    const p = s.metal ? 0.09 : 0.13;
    const [a, b] = [w - 0.3, d - 0.4];
    for (const [x, z] of posts(a, b)) { k.box([x, 0, z], [p, under(x, z - 0.06), p], frame); }
    for (const e of [-1, 1]) k.box([0, under(0, (e * b) / 2 - 0.05) - 0.14, (e * b) / 2], [a, 0.14, p * 0.8], frame);
    const m = Math.round(w / 0.75);
    for (let i = 1; i < m; i++) { const x = (i / m - 0.5) * a; k.beam([x, under(0, -b / 2) - 0.05, -b / 2], [x, under(0, b / 2) - 0.05, b / 2], [0.05, 0.09], wood); }
    const slat = (from: Spot, to: Spot, tall: number) => { const n = Math.round((tall - 0.15) / 0.105); const flat = from[1] === to[1]; k.slats([from[0], 0.18, from[1]], [to[0], 0.18, to[1]], [0, (tall - 0.2) / n, 0], n, [0.025, 0.08], wood); if (flat) for (const f of [-1 / 6, 1 / 6]) k.box([f * a, 0.1, from[1] - 0.03], [0.05, tall - 0.12, 0.03], frame); };
    slat([-a / 2 + p / 2, -b / 2], [a / 2 - p / 2, -b / 2], under(0, -b / 2) - 0.16);
    if (s.wing) slat([-a / 2, -b / 2 + p / 2], [-a / 2, b * 0.18], under(0, -b / 2) - 0.16);
    boards(k, a, b, wood, 0.05);
    if (s.seat) {
      const cloth = paint.fabric("#d3cdbf");
      sofa(k, [0, -b / 2 + 0.48], 0.05, a - 0.5, frame, cloth);
      k.deck([0.1, 0.36, b * 0.12], [1, 0.6], { board: 0.12 }, wood); k.legs([0.1, 0.05, b * 0.12], [1, 0.31, 0.6], 0.05, frame);
    } else table(k, [0, 0.05], 0.05, Math.min(2, a - 0.6), wood);
  }),

  /** Glass on all sides in a slim frame. */
  "glass-pavilion": define({ frame: "#3a3f43" }, (k, { w, d, h }, s) => {
    const bar = paint.metal(s.frame);
    const glass = paint.glass();
    const [x, z] = [w / 2 - 0.12, d / 2 - 0.12];
    const eave = h * 0.72;
    const crest = h - 0.03;
    k.box([0, 0, 0], [w - 0.02, 0.1, d - 0.02], paint.stone("#c2bcb0"));
    for (const e of [-1, 1]) {
      k.box([0, eave - 0.06, e * z], [2 * x + 0.12, 0.1, 0.08], bar); k.box([e * x, eave - 0.06, 0], [0.08, 0.1, 2 * z], bar);
      const n = Math.max(3, Math.round(w / 0.9));
      for (let i = 0; i < n; i++) { const c = ((i + 0.5) / n - 0.5) * 2 * x; const open = e > 0 && i === Math.floor(n / 2); if (!open) k.box([c, 0.12, e * z], [(2 * x) / n, eave - 0.17, 0.01], glass); else k.box([c + (2 * x) / n - 0.08, 0.12, e * z + 0.05], [(2 * x) / n, eave - 0.17, 0.01], glass); k.box([c - x / n, 0.1, e * z], [0.05, eave - 0.14, 0.06], bar); }
      k.box([e * x, 0.1, z], [0.08, eave - 0.14, 0.08], bar); k.box([e * x, 0.1, -z], [0.081, eave - 0.14, 0.08], bar);
      const m = Math.max(2, Math.round(d / 0.9));
      for (let i = 0; i < m; i++) { const c = ((i + 0.5) / m - 0.5) * 2 * z; k.box([e * x, 0.12, c], [0.01, eave - 0.17, (2 * z) / m], glass); if (i) k.box([e * x, 0.1, c - z / m], [0.06, eave - 0.14, 0.05], bar); }
      for (let i = 0; i <= n; i++) { const c = (i / n - 0.5) * (w - 0.05); k.beam([c, eave, (e * d) / 2 - e * 0.01], [c, crest, 0], [0.04, 0.05], bar); }
      k.slab([[-w / 2 + 0.02, eave + 0.03, (e * d) / 2 - e * 0.01], [w / 2 - 0.02, eave + 0.03, (e * d) / 2 - e * 0.01], [w / 2 - 0.02, crest + 0.02, 0], [-w / 2 + 0.02, crest + 0.02, 0]], 0.008, glass);
      k.slab([[e * x, eave, -z], [e * x, eave, z], [e * x, crest - 0.03, 0]], 0.008, glass);
      k.beam([e * x, eave, 0], [e * x, crest, 0], [0.05, 0.05], bar);
    }
    k.box([0, crest - 0.03, 0], [w, 0.06, 0.06], bar);
    table(k, [0, 0], 0.1, Math.min(1.8, w - 1.2), paint.wood("#bd8f5e"));
    for (const [px, pz] of [[-1, -1], [1, -1]] as const) { k.lathe([px * (x - 0.4), 0.1, pz * (z - 0.4)], [[0.17, 0], [0.24, 0.42], [0.21, 0.42], [0.2, 0.37], [0, 0.37]], paint.stone("#8c8780"), { sides: 12 }); k.plant([px * (x - 0.4), 0.47, pz * (z - 0.4)], "conifer", { spread: 0.5, height: 0.95 }); }
  }),

  /** Whole round logs, joined as a carpenter does it. */
  "log-shelter": define({ wood: "#b57c46", cover: "shakes" as Cover, roof: "#8a7459" }, (k, { w, d, h }, s) => {
    const log = paint.wood(s.wood);
    const ends = paint.logEnd();
    const eave = h * 0.66;
    const under = hipRoof(k, [w, d], eave, h - 0.02, COVER[s.cover](s.roof), log);
    const [a, b] = [w - 0.85, d - 0.85];
    const top = under(a / 2 + 0.24, b / 2 + 0.24) + 0.02;
    for (const [x, z] of posts(a, b)) { k.pole([x, 0.05, z], [x, top - 0.1, z], 0.1, log, { sides: 10 }); k.rock([x, 0, z], [0.42, 0.14, 0.4], paint.stone()); for (const [ox, oz] of [[-Math.sign(x), 0], [0, -Math.sign(z)]] as const) k.pole([x, top - 0.75, z], [x + ox * 0.6, top - 0.15, z + oz * 0.6], 0.05, log, { sides: 7 }); }
    for (const e of [-1, 1]) { k.pole([-a / 2 - 0.22, top - 0.08, (e * b) / 2], [a / 2 + 0.22, top - 0.08, (e * b) / 2], 0.09, log, { sides: 9, ends }); k.pole([(e * a) / 2, top - 0.02, -b / 2 - 0.22], [(e * a) / 2, top - 0.02, b / 2 + 0.22], 0.085, log, { sides: 9, ends }); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.pole([(x * a) / 2, top, (z * b) / 2], [(x * Math.max(0, w - d)) / 2, h - 0.18, (z * Math.max(0, d - w)) / 2], 0.05, log, { sides: 6 });
    for (const [p, q] of [[[-a / 2, -b / 2], [a / 2, -b / 2]], [[-a / 2, -b / 2], [-a / 2, b / 2]], [[a / 2, -b / 2], [a / 2, b / 2]]] as [Spot, Spot][]) { for (const y of [0.25, 0.9]) k.pole([p[0], y, p[1]], [q[0], y, q[1]], 0.05, log, { sides: 7 }); const at = (t: number, y: number): At => [p[0] + (q[0] - p[0]) * t, y, p[1] + (q[1] - p[1]) * t]; for (const [m, o] of [[0, 0.5], [0.5, 1]] as const) { k.pole(at(m, 0.27), at(o, 0.88), 0.032, log, { sides: 6 }); k.pole(at(o, 0.27), at(m, 0.88), 0.032, log, { sides: 6 }); } }
    const long = Math.min(1.9, a - 0.6);
    for (const z of [-0.18, 0.18]) k.pole([-long / 2, 0.68, z], [long / 2, 0.68, z], 0.17, log, { sides: 9, ends });
    for (const e of [-1, 1]) { k.pole([e * long * 0.32, 0, 0], [e * long * 0.32, 0.55, 0], 0.16, log, { sides: 9 }); k.pole([-long / 2, 0.34, e * 0.72], [long / 2, 0.34, e * 0.72], 0.13, log, { sides: 9, ends }); for (const f of [-1, 1]) k.pole([f * long * 0.33, 0, e * 0.72], [f * long * 0.33, 0.24, e * 0.72], 0.1, log, { sides: 7 }); }
  }),

  /** Bent iron that closes above like a bird cage. */
  birdcage: define({ iron: "#4b5450", ribs: 12 }, (k, { w, d, h }, s) => {
    const iron = paint.metal(s.iron);
    const z = d / w;
    const r = w / 2 - 0.025;
    const spring = h * 0.6;
    const crown = h - 0.28;
    const ring = (radius: number, y: number, thick: number, gap = 0) => k.tube(Array.from({ length: 25 }, (_, i): At => { const a = gap + (i / 24) * (TURN - 2 * gap); return [Math.sin(a) * radius, y, Math.cos(a) * radius * z]; }), thick, iron, { sides: 5 });
    k.around(s.ribs, 1, ([x, , pz], turn) => {
      if (turn < 0.1) return;
      k.tube([[0, 0], [0, spring], [0.05, spring + (crown - spring) * 0.42], [0.24, spring + (crown - spring) * 0.78], [0.62, crown - 0.02], [0.985, crown]].map(([q, y]): At => [x * r * (1 - q!), y!, pz * r * z * (1 - q!)]), 0.016, iron, { sides: 4, curve: 3 });
    }, Math.PI / s.ribs);
    for (const y of [spring, spring - 0.28]) ring(r, y, 0.013);
    for (const y of [0.12, 0.85]) ring(r, y, 0.013, 0.62);
    k.around(Math.round(s.ribs * 1.5), 1, ([x, , pz], turn) => { const y = spring - 0.14; k.tube(Array.from({ length: 7 }, (_, i): At => { const t = (i / 6) * TURN; const a = turn + (Math.sin(t) * 0.12) / r; return [Math.sin(a) * r, y + Math.cos(t) * 0.12, Math.cos(a) * r * z]; }), 0.006, iron, { sides: 4 }); if (Math.cos(turn) < 0.8) k.pole([x * r, 0.12, pz * r * z], [x * r, 0.85, pz * r * z], 0.007, iron, { sides: 4, open: true }); });
    k.lathe([0, crown - 0.04, 0], [[0.1, 0], [0.1, 0.03], [0.04, 0.07], [0.07, 0.15], [0.03, 0.22], [0, 0.32]], iron, { sides: 8 });
    k.around(7, [r * 0.78, r * 0.78 * z], ([x, , pz], turn) => { if (Math.cos(turn) < 0.5) k.within([x, 0, pz], turn, () => { for (const q of [-0.14, 0, 0.14]) k.box([0, 0.43, q], [r * 0.72, 0.02, 0.1], paint.wood("#9b744d")); k.box([0, 0, 0], [0.03, 0.43, 0.34], iron); }); }, Math.PI / 7);
    climb(k, "rose", { w, d, h }, [r * 0.92, r * 0.38 * z], spring, [[0.98, 0.35, 0.3], [0.95, 0.62, 0.35], [0.86, 0.82, 0.28], [0.55, 0.92, 0.3], [-0.92, 0.3, 0.35], [-0.95, 0.55, 0.25]].map(([x, y, q]): At => [x! * r * 0.9, y! * (h - 0.4), q! * r * z]), 0.6, 420);
  }),

  /** Curved roofs with raised corners. */
  pagoda: define({ tiers: 1, posts: "#8f2f27", roof: "#5b666b", beams: "#4c3a2e", paper: false as boolean }, (k, { w, d, h }, s) => {
    const [post, beam, cover] = [paint.paintedWood(s.posts), paint.paintedWood(s.beams), paint.tiles(s.roof)];
    const roof = (a: number, b: number, low: number, top: number, end: number) => { for (let i = 0; i < 4; i++) { const [p, q] = i % 2 ? [b, a] : [a, b]; k.within([0, 0, 0], (i * Math.PI) / 2, () => { const at = (u: number, v: number): At => { const t = 1 - v * (1 - end); return [(u - 0.5) * 2 * p * t, low + (top - low) * v ** 1.45 + 0.2 * Math.abs(2 * u - 1) ** 3 * (1 - v) ** 2, q * t]; }; k.sheet(at, cover, { parts: [10, 6], thickness: 0.05 }); k.tube(Array.from({ length: 7 }, (_, j) => { const [x, y, z] = at(1, j / 6); return [x, y + 0.02, z] as At; }), 0.04, cover, { sides: 6 }); k.tube(Array.from({ length: 7 }, (_, j) => { const [x, y, z] = at(j / 6, 0); return [x, y - 0.07, z - 0.05] as At; }), 0.03, beam, { sides: 5 }); }); } };
    const [x, z] = [w / 2 - 0.045, d / 2 - 0.045];
    const eave = h * (s.tiers > 1 ? 0.56 : 0.66);
    const [a, b] = [w - 1, d - 1];
    if (s.tiers > 1) { roof(x, z, eave, h * 0.76, 0.42); for (const [px, pz] of posts(w * 0.36, d * 0.36)) k.box([px, h * 0.68, pz], [0.08, h * 0.14, 0.08], post); roof(x * 0.58, z * 0.58, h * 0.79, h - 0.16, 0.01); } else roof(x, z, eave, h - 0.16, 0.01);
    k.lathe([0, h - 0.24, 0], [[0.11, 0], [0.12, 0.05], [0.05, 0.08], [0.08, 0.14], [0.03, 0.18], [0, 0.24]], cover, { sides: 8 });
    const top = eave + 0.13;
    k.box([0, 0, 0], [a + 0.5, 0.16, b + 0.5], paint.stone("#b8b2a6")); k.box([0, 0, b / 2 + 0.34], [1.1, 0.08, 0.2], paint.stone("#b8b2a6"));
    for (const [px, pz] of posts(a, b)) { k.pole([px, 0.16, pz], [px, top, pz], 0.075, post, { sides: 10 }); k.lathe([px, 0.16, pz], [[0.13, 0], [0.13, 0.05], [0.09, 0.1]], paint.stone("#8f8b84"), { sides: 10 }); }
    for (const e of [-1, 1]) for (const [y, t] of [[top - 0.12, 0.12], [top - 0.42, 0.08]] as const) { k.box([0, y, (e * b) / 2], [a + 0.36, t, 0.08], beam); k.box([(e * a) / 2, y + 0.001, 0], [0.08, t, b + 0.36], beam); }
    const lattice = (p: Spot, q: Spot) => { const flat = p[1] === q[1]; const long = flat ? q[0] - p[0] : q[1] - p[1]; const n = Math.round(long / 0.2); for (let i = 1; i < n; i++) { const t = i / n; k.box([p[0] + (q[0] - p[0]) * t, s.paper ? 0.2 : 0.5, p[1] + (q[1] - p[1]) * t], [0.025, s.paper ? top - 0.65 : 0.44, 0.025], beam); } for (const y of s.paper ? [0.2, 0.75, 1.3, top - 0.46] : [0.48, 0.7, 0.94]) k.box([(p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2], flat ? [long, 0.035, 0.03] : [0.03, 0.035, long], beam); if (s.paper) k.box([(p[0] + q[0]) / 2, 0.22, (p[1] + q[1]) / 2], flat ? [long, top - 0.7, 0.008] : [0.008, top - 0.7, long], paint.fabric("#f3eedf")); else k.box([(p[0] + q[0]) / 2, 0.42, (p[1] + q[1]) / 2], flat ? [long, 0.05, 0.36] : [0.36, 0.05, long], post); };
    lattice([-a / 2, -b / 2], [a / 2, -b / 2]); lattice([-a / 2, -b / 2], [-a / 2, b / 2]); if (!s.paper) lattice([a / 2, -b / 2], [a / 2, b / 2]);
    if (s.paper) { k.box([0, 0.4, 0], [1.1, 0.06, 0.7], beam); for (const e of [-1, 1]) { k.box([e * 0.45, 0.16, 0], [0.06, 0.24, 0.6], beam); k.cushion([e * 0.95, 0.16, 0], [0.5, 0.1, 0.5], paint.fabric("#7d8f6b")); } }
  }),

  /** Two arms along two edges of a terrace, with a bench in the corner. */
  "corner-pergola": define({ wood: "#8f6440", arm: 0.34, climber: "grape" as Climber }, (k, { w, d, h: full }, s) => {
    const h = full - 0.09;
    const wood = paint.wood(s.wood);
    const arm = Math.max(0.9, Math.min(w, d) * s.arm);
    const beam = h - 0.29;
    const [x0, x1, z0, z1] = [-w / 2 + 0.18, w / 2 - 0.18, -d / 2 + 0.18, d / 2 - 0.18];
    const spots: Spot[] = [[x0, z0], [x1, z0], [x1, z0 + arm - 0.36], [x0 + arm - 0.36, z0 + arm - 0.36], [x0, z1], [x0 + arm - 0.36, z1], [(x0 + arm + x1) / 2, z0], [x0, (z0 + arm + z1) / 2]];
    for (const [x, z] of spots) k.box([x, 0, z], [0.11, beam + 0.02, 0.11], wood);
    for (const z of [z0, z0 + arm - 0.36]) rafter(k, [-w / 2, beam, z], [w / 2, beam, z], 0.15, 0.06, wood);
    for (const x of [x0, x0 + arm - 0.36]) rafter(k, [x, beam + 0.01, z0 + arm - 0.36], [x, beam + 0.01, d / 2], 0.15, 0.06, wood);
    const [n, m] = [Math.round(w / 0.42), Math.round((d - arm) / 0.42)];
    for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (w - 0.2); rafter(k, [x, h - 0.14, -d / 2], [x, h - 0.14, -d / 2 + arm], 0.14, 0.045, wood); }
    for (let i = 1; i <= m; i++) { const z = -d / 2 + arm + (i * (d - arm - 0.1)) / m; rafter(k, [-w / 2, h - 0.14, z], [-w / 2 + arm, h - 0.14, z], 0.14, 0.045, wood); }
    const grid = (p: Spot, q: Spot) => { const flat = p[1] === q[1]; const long = flat ? q[0] - p[0] : q[1] - p[1]; const c = Math.round(long / 0.24); for (let i = 0; i <= c; i++) k.box([p[0] + ((q[0] - p[0]) * i) / c, 0.6, p[1] + ((q[1] - p[1]) * i) / c], [0.025, beam - 0.9, 0.025], wood); for (let i = 0; i < 6; i++) k.box([(p[0] + q[0]) / 2, 0.6 + (i * (beam - 0.92)) / 5, (p[1] + q[1]) / 2], flat ? [long, 0.025, 0.03] : [0.03, 0.025, long], wood); };
    grid([x0, z0], [(x0 + arm + x1) / 2, z0]); grid([x0, z0], [x0, (z0 + arm + z1) / 2]);
    const [bx, bz] = [(x1 - x0) * 0.5, (z1 - z0) * 0.55];
    k.deck([x0 + bx / 2 + 0.06, 0.41, z0 + 0.3], [bx, 0.46], { board: 0.11, thick: 0.035 }, wood); k.deck([x0 + 0.3, 0.41, z0 + 0.53 + (bz - 0.53) / 2], [0.46, bz - 0.53], { board: 0.11, thick: 0.035, along: "z" }, wood);
    for (const [x, z] of [[x0 + 0.3, z0 + 0.3], [x0 + bx - 0.1, z0 + 0.3], [x0 + 0.3, z0 + bz - 0.12]] as Spot[]) k.box([x, 0, z], [0.36, 0.41, 0.08], wood);
    for (const [x, z, flat] of [[x0 + bx * 0.35, z0 + 0.3, true], [x0 + bx * 0.75, z0 + 0.3, true], [x0 + 0.3, z0 + bz * 0.7, false]] as const) k.cushion([x, 0.445, z], flat ? [bx * 0.38, 0.08, 0.44] : [0.44, 0.08, bz * 0.45], paint.fabric("#c9b48f"));
    climb(k, s.climber, { w, d, h: full }, [x1, z0 + arm - 0.36], beam, [[0.42, -0.36], [0.2, -0.42], [-0.02, -0.34], [-0.24, -0.4], [-0.42, -0.2], [-0.36, 0.05], [-0.42, 0.28]].map(([x, z]): At => [x! * w, h, z! * d]), 0.95, 750);
  }),

  /** A folding party tent. */
  "folding-tent": define({ cloth: "#3f6f8a", frame: "#d5d9da", walls: 1 }, (k, { w, d, h }, s) => {
    const [cloth, bar] = [paint.fabric(s.cloth), paint.metal(s.frame)];
    const eave = h * 0.64;
    const [x, z] = [w / 2 - 0.02, d / 2 - 0.02];
    for (const [px, pz] of posts(2 * x - 0.06, 2 * z - 0.06)) { k.box([px, 0, pz], [0.04, eave + 0.1, 0.04], bar); k.box([px, 0, pz], [0.11, 0.01, 0.11], bar); k.box([px, eave * 0.62, pz], [0.05, 0.08, 0.05], paint.plastic("#2f3336")); }
    for (let i = 0; i < 4; i++) { const [p, q] = i % 2 ? [z, x] : [x, z]; k.within([0, 0, 0], (i * Math.PI) / 2, () => {
      k.sheet((u, v) => [(u - 0.5) * 2 * p * (1 - v * 0.995), eave + 0.13 + (h - eave - 0.13) * (0.85 * v + 0.15 * v * v), q * (1 - v * 0.995)], cloth, { parts: [2, 4], thickness: 0.005 });
      k.sheet((u, v) => [(u - 0.5) * 2 * p, eave - 0.12 + v * 0.25, q + 0.004], cloth, { parts: [1, 1] });
      k.sheet((u, v) => [(u - 0.5) * 2 * p, eave - 0.125 + v * 0.05, q + 0.009], paint.fabric("#f1ede2"), { parts: [1, 1] });
      for (const e of [0, 1]) { const [a, b] = [-p + e * p, e * p]; k.beam([a, eave - 0.34, q - 0.05], [b, eave + 0.02, q - 0.05], [0.014, 0.028], bar); k.beam([a, eave + 0.02, q - 0.065], [b, eave - 0.34, q - 0.065], [0.014, 0.028], bar); }
    }); }
    k.pole([0, eave + 0.1, 0], [0, h - 0.02, 0], 0.02, bar);
    if (s.walls) {
      k.sheet((u, v) => [(u - 0.5) * 2 * x, 0.02 + v * (eave - 0.1), -z + 0.03 + 0.02 * Math.sin(u * 40)], cloth, { parts: [24, 1] });
      k.sheet((u, v) => [-x + 0.03 + 0.02 * Math.sin(u * 40), 0.02 + v * (eave - 0.1), (0.5 - u) * 2 * z], cloth, { parts: [24, 1] });
      for (const e of [-1, 1]) k.slab([[-x + 0.06, 0.95, e * z * 0.45 + 0.3], [-x + 0.06, 0.95, e * z * 0.45 - 0.3], [-x + 0.06, 1.55, e * z * 0.45 - 0.3], [-x + 0.06, 1.55, e * z * 0.45 + 0.3]], 0.004, paint.fabric("#dfe8ea"));
    }
    for (const [px, pz] of posts(2 * x - 0.06, 2 * z - 0.06)) if (pz > 0) k.rope([px, eave, pz], [px * 0.88, 0, pz - 0.35], paint.ropes("#e8e2d2"), { radius: 0.006 });
  }),

  /** A wooden cube with a large bed and curtains. */
  "day-bed": define({ wood: "#a9764a", cloth: "#f1ebdd", cushion: "#8fa3a0" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const [x, z] = [w / 2 - 0.06, d / 2 - 0.06];
    for (const [px, pz] of posts(2 * x, 2 * z)) k.box([px, 0, pz], [0.12, h, 0.12], wood);
    for (const e of [-1, 1]) { k.box([0, h - 0.14, e * z], [2 * x - 0.12, 0.14, 0.08], wood); k.box([e * x, h - 0.14, 0], [0.08, 0.14, 2 * z - 0.12], wood); k.box([0, 0.18, e * z], [2 * x - 0.12, 0.16, 0.05], wood); k.box([e * x, 0.18, 0], [0.05, 0.16, 2 * z - 0.12], wood); }
    const n = Math.round(d / 0.16);
    for (let i = 0; i < n; i++) k.box([0, h - 0.055, ((i + 0.5) / n - 0.5) * (d - 0.24)], [2 * x - 0.08, 0.045, 0.06], wood);
    k.deck([0, 0.3, 0], [w - 0.18, d - 0.18], { board: 0.12 }, wood);
    for (const e of [-1, 1]) k.cushion([(e * (w - 0.3)) / 4, 0.33, 0.05], [(w - 0.3) / 2 - 0.01, 0.18, d - 0.36], paint.fabric(s.cloth), { puff: 0.05 });
    for (let i = 0; i < 4; i++) k.cushion([((i + 0.5) / 4 - 0.5) * (w - 0.4), 0.5, -z + 0.2], [(w - 0.45) / 4, 0.42, 0.16], paint.fabric(i % 2 ? s.cushion : "#ddd2bd"), { turn: [-0.25, 0, 0], puff: 0.05 });
    for (let i = 0; i < 5; i++) k.box([0, 0.42 + i * 0.13, -z], [2 * x - 0.12, 0.09, 0.025], wood);
    for (const [px, pz] of posts(2 * x, 2 * z)) for (const [ox, oz] of [[-Math.sign(px), 0], [0, -Math.sign(pz)]] as const) if (pz > 0 || oz) curtain(k, [px + ox * 0.08, pz + oz * 0.08], [px + ox * w * 0.3, pz + oz * d * 0.3], h - 0.16, paint.fabric(s.cloth), true, 0.12);
  }),

  /** A closed six-sided hut with a fire in its middle and a smoke hood on the roof. */
  "grill-hut": define({ wood: "#b57f4a", roof: "#5a4a40", trim: "#6d4a30" }, (k, { w, d, h }, s) => {
    const [wood, trim, cover] = [paint.wood(s.wood), paint.wood(s.trim), paint.shingles(s.roof)];
    const { r, ratio } = fitRing(6, w, d);
    k.within([0, 0, 0], 0, () => {
      const [eave, tip] = [h * 0.5, h * 0.84];
      const spots = ringOf(6, r * 0.88);
      skirt(k, 6, [r, eave], [r * 0.16, tip], cover, 0.05);
      k.lathe([0, tip - 0.08, 0], [[r * 0.17, 0], [r * 0.15, h * 0.1], [0, h * 0.1]], paint.metal("#3a3d40"), { sides: 12 });
      k.around(4, r * 0.12, ([x, , z]) => k.pole([x, tip, z], [x, h - 0.12, z], 0.012, paint.metal("#3a3d40"), { sides: 5 }));
      k.lathe([0, h - 0.17, 0], [[r * 0.23, 0], [r * 0.22, 0.03], [0, 0.17]], paint.metal("#3a3d40"), { sides: 12 });
      spots.forEach((a, i) => {
        const b = spots[(i + 1) % 6]!;
        const turn = ((i + 1) / 6) * TURN;
        side(k, a, b, () => eave + 0.07, { clad: "log", paint: wood, base: 0, board: 0.13 });
        const m = r * 0.88 * Math.cos(Math.PI / 6) + 0.06;
        k.within([Math.sin(turn) * m, 0.06, Math.cos(turn) * m], turn, () => { if (i === 5) door(k, 0.72, eave - 0.14, { kind: "ledged", paint: trim }); else if (i !== 2) k.within([0, 0.62, 0], 0, () => windowIn(k, 0.62, eave - 0.95, trim, { panes: [2, 1] })); });
      });
    }, [1, 1, ratio]);
  }),

  /** Long poles that cross at the top, with a cloth around them. */
  tipi: define({ cloth: "#efe6d2", band: "#b5593a", poles: 10 }, (k, { w, d, h }, s) => {
    const z = d / w;
    const wood = paint.roughWood("#b99a72");
    const [r, cross] = [w / 2 - 0.02, h * 0.8];
    k.around(s.poles, 1, ([x, , pz], turn) => { const over = (h - cross) / cross; k.pole([x * r, 0, pz * r * z], [-x * r * over * 0.9, h - 0.02 - (turn % 1) * 0.12, -pz * r * z * over * 0.9], [0.032, 0.02], wood, { sides: 6 }); }, Math.PI / s.poles);
    const gap = 0.36;
    const cone = (v0: number, v1: number, out: number, colour: string, open: (v: number) => number) => k.sheet((u, v) => { const t = v0 + (v1 - v0) * v; const g = open(t); const a = g + u * (TURN - 2 * g); const ripple = 1 + 0.012 * Math.sin(a * s.poles); const q = (1 - t) * (r + 0.02) * ripple + out + 0.02; return [Math.sin(a) * q, 0.05 + t * (cross - 0.05), Math.cos(a) * q * z]; }, paint.fabric(colour), { parts: [30, 3] });
    const slit = (t: number) => (t < 0.62 ? gap * (1 - t / 0.62) ** 0.7 + 0.02 : 0.02);
    cone(0.02, 0.93, 0, s.cloth, slit);
    cone(0.04, 0.12, 0.008, s.band, slit); cone(0.66, 0.72, 0.008, s.band, slit);
    for (const e of [-1, 1]) k.sheet((u, v) => { const y = 0.05 + v * cross * 0.55; const t = y / cross; const a = e * slit(t); const q = (1 - t) * (r + 0.03) + 0.02; const p: At = [Math.sin(a) * q, y, Math.cos(a) * q * z]; return [p[0] + e * u * 0.32 * (1 - v), y, p[2] + 0.012 + u * 0.02 - u * u * 0.06]; }, paint.fabric(s.band), { parts: [3, 5] });
    k.disc([0, 0, 0], r * 0.86, 0.03, paint.fabric("#c9b48f"), { sides: 18, stretch: [1, z] });
    for (const [x, c] of [[-0.4, "#b5593a"], [0.35, "#d9a441"]] as const) k.cushion([x * r, 0.03, -r * 0.2 * z], [0.5, 0.14, 0.5], paint.fabric(c));
    k.tube([[0, cross * 0.985, 0.08], [0.08, cross * 0.985, 0], [0, cross * 0.985, -0.08], [-0.08, cross * 0.985, 0]], 0.03, paint.ropes(), { sides: 6, closed: true });
  }),

  /** Pillars of stone or brick that carry a tiled roof or heavy beams. */
  "pillar-pavilion": define({ wall: "stone" as "stone" | "brick" | "plaster", roofed: true as boolean, wood: "#6d4a33", roof: "#b0593a", low: true as boolean }, (k, { w, d, h: full }, s) => {
    const h = s.roofed ? full : full - 0.09;
    const wood = paint.wood(s.wood);
    const wall = { stone: paint.masonry(), brick: paint.redBrick(), plaster: paint.concrete("#ece3d0") }[s.wall];
    const cap = paint.stone("#c4baa6");
    const over = s.roofed ? 0.9 : 0.8;
    const [a, b] = [w - over, d - over];
    const p = 0.4;
    const top = s.roofed ? hipRoof(k, [w, d], h * 0.7, h - 0.02, paint.tiles(s.roof), wood)(a / 2 + 0.3, b / 2 + 0.3) : h - 0.17;
    const spots = posts(a, b, w > 5 ? 1 : 0);
    for (const [x, z] of spots) { k.box([x, 0, z], [p, top - 0.24, p], wall); k.box([x, 0, z], [p + 0.1, 0.18, p + 0.1], cap); k.box([x, top - 0.24, z], [p + 0.08, 0.07, p + 0.08], cap); }
    for (const e of [-1, 1]) { rafter(k, [-a / 2 - 0.36, top - 0.17, (e * b) / 2], [a / 2 + 0.36, top - 0.17, (e * b) / 2], 0.18, 0.16, wood); if (s.roofed) rafter(k, [(e * a) / 2, top - 0.165, -b / 2 - 0.36], [(e * a) / 2, top - 0.165, b / 2 + 0.36], 0.18, 0.16, wood); }
    if (!s.roofed) { const n = Math.round(w / 0.55); for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * (w - 0.12); k.pole([x, h - 0.075, -d / 2 + 0.01], [x, h - 0.075, d / 2 - 0.01], 0.072, wood, { sides: 8 }); } climb(k, "grape", { w, d, h: full }, [-a / 2 - 0.24, b / 2 + 0.24], top, [[-0.4, 0.38], [-0.1, 0.3], [-0.38, 0.02], [0.2, 0.36], [0, -0.1], [0.36, 0.05]].map(([x, z]): At => [x! * w, h, z! * d]), 1.1, 800); }
    if (s.low) { k.box([0, 0, -b / 2], [a - p, 0.72, 0.26], wall); k.box([0, 0.72, -b / 2], [a - p, 0.06, 0.34], cap); k.box([-a / 2, 0, 0], [0.26, 0.72, b - p], wall); k.box([-a / 2, 0.72, 0], [0.34, 0.06, b - p], cap); }
    if (s.roofed) for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([(x * a) / 2, top, (z * b) / 2], [(x * Math.max(0, w - d)) / 2, h - 0.17, (z * Math.max(0, d - w)) / 2], [0.09, 0.12], wood);
    table(k, [0.05, 0.05], 0, Math.min(2, a - 1.2), paint.wood("#b98a5a"));
  }),

  /** Living willow rods, planted in a circle and woven. */
  willow: define({ rods: 14, leaves: 1000 }, (k, { w, d, h }, s) => {
    const bark = paint.bark("#8a7a55");
    const [r, z] = [w / 2 - 0.02, d / w];
    const wall = (a: number, t: number): At => { const y = Math.sin(t * Math.PI * 0.5); const q = r * Math.cos(t * Math.PI * 0.5) ** 0.55; return [Math.sin(a) * q, y * (h - 0.02), Math.cos(a) * q * z]; };
    const gap = 0.36;
    for (let i = 0; i < s.rods; i++) { const a = gap + (i / (s.rods - 1)) * (TURN - 2 * gap); for (const twist of [-1, 1]) k.tube(Array.from({ length: 9 }, (_, j) => { const t = j / 8; return wall(a + twist * 0.42 * t, Math.min(0.97, t * 0.97)); }), 0.016, bark, { sides: 4 }); }
    for (const t of [0.14, 0.3, 0.48]) k.tube(Array.from({ length: 21 }, (_, i) => wall(gap + (i / 20) * (TURN - 2 * gap), t)), 0.013, bark, { sides: 4 });
    k.tube(Array.from({ length: 9 }, (_, i): At => { const a = -gap + (i / 8) * 2 * gap; const t = Math.sin((i / 8) * Math.PI) * 0.62; return wall(a, t); }), 0.03, bark, { sides: 6, curve: 2 });
    foliage(k, "willow", { w, d, h }, Array.from({ length: 40 }, (_, i) => wall(gap + 0.1 + ((i * 0.618) % 1) * (TURN - 2 * gap - 0.2), 0.22 + 0.78 * (i / 40))), 0.42, s.leaves);
    k.around(2, r * 0.45, ([x, , pz]) => k.pole([x, 0, pz], [x, 0.36, pz], 0.17, bark, { sides: 10, ends: paint.logEnd() }), Math.PI / 2);
  }),

  /** Columns in a circle with beams like the spokes of a wheel. */
  "round-colonnade": define({ columns: 8, stone: "#ddd5c3", wood: "#7a5a42", climber: "wisteria" as Climber }, (k, { w, d, h: full }, s) => {
    const h = full - 0.09;
    const [stone, wood] = [paint.stone(s.stone), paint.wood(s.wood)];
    const z = d / w;
    const r = w / 2 - 0.42;
    const beam = h - 0.3;
    const spot = (i: number, q = r): Spot => { const a = ((i + 0.5) / s.columns) * TURN; return [Math.sin(a) * q, Math.cos(a) * q * z]; };
    for (let i = 0; i < s.columns; i++) {
      const [[x, pz], [x2, z2]] = [spot(i), spot(i + 1)];
      k.lathe([x, 0, pz], [[0.17, 0], [0.17, 0.09], [0.13, 0.12], [0.14, 0.17], [0.115, 0.21], [0.115, beam * 0.45], [0.095, beam - 0.18], [0.12, beam - 0.14], [0.12, beam - 0.1], [0.16, beam - 0.05], [0.16, beam], [0, beam]], stone, { sides: 12 });
      k.beam([x, beam + 0.075, pz], [x2, beam + 0.075, z2], [0.1, 0.15], wood);
    }
    const n = s.columns * 2;
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TURN; const f = (q: number): At => [Math.sin(a) * q, h - 0.15, Math.cos(a) * q * z]; rafter(k, f(w / 2 - 0.005), f(i % 2 ? 0.55 : 0.18), 0.15, 0.055, wood, 0.12); }
    k.tube(Array.from({ length: 12 }, (_, i): At => [Math.sin((i / 12) * TURN) * 0.55, h - 0.12, Math.cos((i / 12) * TURN) * 0.55 * z]), 0.05, wood, { sides: 5, closed: true });
    k.lathe([0, 0, 0], [[r + 0.3, 0], [r + 0.3, 0.05], [0, 0.05]], paint.stone("#c6bba8"), { sides: 24, stretch: [1, z] });
    const [vx, vz] = spot(1);
    climb(k, s.climber, { w, d, h: full }, [vx * 1.08, vz * 1.08], beam, Array.from({ length: 7 }, (_, i): At => { const a = 0.9 + i * 0.62; return [Math.sin(a) * r, h, Math.cos(a) * r * z]; }), 1.1, 800);
  }),
};
