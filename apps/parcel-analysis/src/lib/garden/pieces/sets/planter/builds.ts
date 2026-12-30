import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";
import type { Planting } from "../../plantings";

const { PI, sin, cos, min, max } = Math;
const TURN = PI * 2;
type Profile = [radius: number, height: number][];

/** One plant that ends at the height `top`. */
const grow = (k: Kit, at: At, kind: Planting, spread: number, top: number, flower?: string) => k.plant(at, kind, { spread, height: max(0.05, top - at[1]), flower });

/** Plants in a row or a grid. The first one reaches `top`, the others stay a little lower. */
function bed(k: Kit, [x, y, z]: At, [w, d]: [number, number], top: number, kinds: Planting[], [across, deep]: [number, number] = [kinds.length, 1]) {
  const [a, b] = [w / across, d / deep];
  for (let j = 0; j < deep; j++) for (let i = 0; i < across; i++) {
    const n = j * across + i;
    grow(k, [x + (i - (across - 1) / 2) * a, y, z + (j - (deep - 1) / 2) * b], kinds[n % kinds.length]!, max(min(a, b), min(max(a, b), min(a, b) * 1.25)) * 0.98, n ? y + (top - y) * k.random(0.72, 0.95) : top);
  }
}

/** An open box of boards with posts in its corners, and soil under its rim. */
function crate(k: Kit, [x, y, z]: At, [w, h, d]: At, wood: Paint, { board = 0.12, thick = 0.025, post = 0.06, lie = true, rim = false, soil = 0.04 }: { board?: number; thick?: number; post?: number; lie?: boolean; rim?: boolean; soil?: number } = {}) {
  const high = h - (rim ? 0.025 : 0);
  for (const s of [-1, 1]) {
    k.wall([x - w / 2, y, z + s * (d / 2 - thick / 2)], [x + w / 2, y, z + s * (d / 2 - thick / 2)], high, { board, gap: 0.009, thick, lie }, wood);
    k.wall([x + s * (w / 2 - thick / 2), y, z - d / 2 + thick], [x + s * (w / 2 - thick / 2), y, z + d / 2 - thick], high, { board, gap: 0.009, thick, lie }, wood);
    if (post) for (const b of [-1, 1]) k.box([x + s * (w / 2 - thick - post / 2 + 0.002), y, z + b * (d / 2 - thick - post / 2 + 0.002)], [post, high - 0.006, post], wood);
    if (rim) { k.box([x, y + high, z + s * (d / 2 - 0.03)], [w + 0.02, 0.025, 0.08], wood); k.box([x + s * (w / 2 - 0.03), y + high, z], [0.08, 0.025, d - 0.1], wood); }
  }
  k.box([x, y + 0.02, z], [w - 2 * thick, h - soil - 0.02, d - 2 * thick], paint.soil());
}

/** A box with thin or thick sides of one sheet. */
function trough(k: Kit, [x, y, z]: At, [w, h, d]: At, skin: Paint, thick: number, soil = 0.04) {
  for (const s of [-1, 1]) { k.box([x, y, z + s * (d / 2 - thick / 2)], [w, h, thick], skin); k.box([x + s * (w / 2 - thick / 2), y, z], [thick, h, d - 2 * thick], skin); }
  k.box([x, y + 0.01, z], [w - 2 * thick, h - soil - 0.01, d - 2 * thick], paint.soil());
}

const pots = {
  classic: [[0.62, 0], [0.86, 0.77], [0.99, 0.775], [1, 1], [0.9, 1], [0.86, 0.8]],
  bowl: [[0.42, 0], [0.48, 0.05], [0.84, 0.5], [0.98, 0.88], [1, 1], [0.92, 1], [0.86, 0.8]],
  jar: [[0.5, 0], [0.84, 0.2], [1, 0.46], [0.92, 0.7], [0.66, 0.88], [0.78, 1], [0.68, 1], [0.58, 0.88]],
  tall: [[0.6, 0], [0.62, 0.01], [0.98, 0.98], [1, 1], [0.92, 1], [0.88, 0.9]],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;

function pot(k: Kit, [x, y, z]: At, r: number, h: number, shape: keyof typeof pots, skin: Paint, sides = 24) {
  k.lathe([x, y, z], pots[shape].map(([a, b]): [number, number] => [a * r, b * h]), skin, { sides });
  const inside = shape === "jar" ? 0.6 : 0.88;
  k.lathe([x, y + h * (shape === "jar" ? 0.9 : 0.86), z], [[inside * r, 0], [0, 0.012]], paint.soil(), { sides: sides - 6 });
  return y + h * (shape === "jar" ? 0.9 : 0.87);
}

function staves(k: Kit, at: At, r: number, h: number, wood: Paint) {
  const bulge = (t: number) => r * (0.82 + 0.18 * sin(t * PI * 0.5));
  const steps = 4;
  k.lathe(at, [...Array.from({ length: steps + 1 }, (_, i): [number, number] => [bulge(i / steps), (i / steps) * h]), [bulge(1) - 0.03, h], [bulge(1) - 0.035, h * 0.86]], wood, { sides: 24, upright: true });
  for (const t of [0.16, 0.74]) k.lathe([at[0], at[1] + t * h - 0.02, at[2]], [[bulge(t), 0], [bulge(t) + 0.007, 0.002], [bulge(t) + 0.007, 0.038], [bulge(t), 0.04]], paint.metal("#5d6265"), { sides: 24 });
}

const ring = (k: Kit, [x, y, z]: At, r: number, thick: number, p: Paint, parts = 18) => k.tube(Array.from({ length: parts }, (_, i): At => [x + sin((i / parts) * TURN) * r, y, z + cos((i / parts) * TURN) * r]), thick, p, { sides: 5, closed: true });

/** Crossed laths between two uprights. */
function lattice(k: Kit, [x0, y0, z]: At, [w, h]: [number, number], step: number, wood: Paint) {
  for (const way of [1, -1]) for (let i = 1; i * step < w + h; i++) {
    const s = i * step;
    const a: [number, number] = s < h ? [0, s] : [s - h, h];
    const b: [number, number] = s < w ? [s, 0] : [w, s - w];
    const at = ([p, q]: [number, number]): At => [x0 + (way > 0 ? p : w - p), y0 + q, z + way * 0.005];
    k.beam(at(a), at(b), [0.008, 0.024], wood);
  }
}

/** A climbing plant on a trellis: leaves in clumps up its height. */
const climb = (k: Kit, at: At[], size: number, flower?: string) => { for (const [x, y, z] of at) k.plant([x, y, z], flower ? "geranium" : "trailing", { spread: size, height: size * 0.95, flower }); };

export const BUILDS = {
  /** A turned pot of clay, concrete or glazed stoneware. */
  pot: define({ shape: "classic" as keyof typeof pots, stuff: "clay" as "clay" | "concrete" | "glaze", part: 0.5, plant: "geranium" as Planting, saucer: false as boolean, colour: "#c26a42" }, (k, { w, h }, s) => {
    const skin = { clay: paint.stone, concrete: paint.concrete, glaze: paint.metal }[s.stuff](s.colour);
    const r = w / 2;
    const low = s.saucer ? 0.03 : 0;
    if (s.saucer) k.lathe([0, 0, 0], [[r * 0.7, 0], [r * 0.85, 0.045], [r * 0.8, 0.045], [r * 0.66, 0.015], [0, 0.015]], skin, { sides: 24 });
    const y = pot(k, [0, low, 0], r, h * s.part - low, s.shape, skin, 28);
    grow(k, [0, y, 0], s.plant, r * (s.shape === "jar" ? 1.5 : 1.9), h);
    if (s.shape === "jar") for (const q of [0.6, 0.66]) k.lathe([0, h * s.part * q, 0], [[r * 0.94, 0], [r * 0.975, 0.006], [r * 0.93, 0.014]], skin, { sides: 28 });
    if (s.shape === "bowl") for (const [a, kind] of [[0.4, "trailing"], [2.5, "daisies"], [4.6, "trailing"]] as const) grow(k, [sin(a) * r * 0.55, y, cos(a) * r * 0.55], kind, r * 0.85, y + (h - y) * 0.65);
  }),

  /** A cup on a foot and a square pedestal, as in old parks. */
  urn: define({ colour: "#cfc7b6" }, (k, { w, d, h }, s) => {
    const stone = paint.stone(s.colour);
    const r = w / 2;
    const base = h * 0.36;
    k.box([0, 0, 0], [w * 0.84, 0.06, d * 0.84], stone); k.box([0, 0.06, 0], [w * 0.68, base - 0.11, d * 0.68], stone); k.box([0, base - 0.05, 0], [w * 0.8, 0.05, d * 0.8], stone); for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => k.box([0, 0.12, w * 0.34], [w * 0.46, base - 0.23, 0.014], stone));
    const cup = (h - base) * 0.58;
    const y = base;
    k.box([0, y, 0], [w * 0.5, 0.035, d * 0.5], stone);
    k.lathe([0, y + 0.035, 0], [[r * 0.44, 0], [r * 0.42, 0.03], [r * 0.2, cup * 0.2], [r * 0.2, cup * 0.28], [r * 0.32, cup * 0.32], [r * 0.7, cup * 0.44], [r * 0.8, cup * 0.62], [r * 0.76, cup * 0.82], [r * 0.98, cup * 0.93], [r, cup - 0.035], [r * 0.9, cup - 0.035], [r * 0.72, cup * 0.82]], stone, { sides: 28 });
    k.around(14, r * 0.55, ([x, , z], turn) => k.within([x, y + cup * 0.4 + 0.02, z], [0, turn, 0], () => k.lathe([0, 0, 0], [[0.004, 0], [r * 0.11, cup * 0.06], [r * 0.09, cup * 0.17], [0, cup * 0.2]], stone, { sides: 5, stretch: [1, 0.9] })));
    k.lathe([0, y + cup * 0.88, 0], [[r * 0.82, 0], [0, 0.01]], paint.soil(), { sides: 18 });
    grow(k, [0, y + cup * 0.88, 0], "geranium", r * 1.7, h, "#c9417a"); k.around(3, r * 0.6, ([x, , z]) => grow(k, [x, y + cup * 0.86, z], "trailing", r * 0.72, y + cup * 1.15));
  }),

  /** A cylinder with upright flutes. */
  "fluted-pot": define({ colour: "#ddd6c8" }, (k, { w, h }, s) => {
    const skin = paint.concrete(s.colour);
    const r = w / 2 - 0.014;
    const y = h * 0.48;
    k.lathe([0, 0, 0], [[r * 0.94, 0], [r, 0.02], [r, y], [r * 0.88, y], [r * 0.88, y - 0.06]], skin, { sides: 28, sharp: true });
    k.around(28, r, ([x, , z]) => k.pole([x, 0.012, z], [x, y - 0.015, z], 0.014, skin, { sides: 5, open: true }));
    k.lathe([0, y - 0.05, 0], [[r * 0.89, 0], [0, 0.01]], paint.soil(), { sides: 18 }); grow(k, [0, y - 0.05, 0], "grass", r * 1.95, h);
  }),

  /** A jar with pockets in its sides, for strawberries or herbs. */
  "pocket-jar": define({ clay: "#c26a42" }, (k, { w, h }, s) => {
    const r = w / 2 - 0.062;
    const tall = h - 0.2;
    const skin = paint.stone(s.clay);
    k.lathe([0, 0, 0], [[r * 0.62, 0], [r * 0.92, tall * 0.22], [r, tall * 0.5], [r * 0.9, tall * 0.78], [r * 0.72, tall * 0.92], [r * 0.8, tall], [r * 0.7, tall], [r * 0.62, tall * 0.92]], skin, { sides: 26 });
    k.lathe([0, tall * 0.9, 0], [[r * 0.8, 0], [0, 0.02]], paint.soil(), { sides: 16 });
    for (const [row, y] of [tall * 0.24, tall * 0.54].entries()) k.around(4, r * 0.93, ([x, , z], turn) => {
      k.within([x, y, z], turn, () => { k.lathe([0, 0, 0], [[0.012, 0], [0.055, 0.035], [0.075, 0.085], [0.062, 0.085], [0.045, 0.05], [0, 0.045]], skin, { sides: 9 }); grow(k, [0, 0.05, 0.005], "hosta", 0.13, 0.17); });
    }, row * (PI / 4));
    grow(k, [0, tall * 0.9, 0], "herbs", r * 1.6, h);
  }),

  /** Three pots of different heights close together. */
  "pot-group": define({ colour: "#b5583a", second: "#d8cdb8", third: "#5f7a80" }, (k, { w, d, h }, s) => {
    const r = d * 0.27;
    const one = pot(k, [-w / 2 + r * 1.05, 0, -d / 2 + r * 1.05], r * 1.05, h * 0.52, "tall", paint.stone(s.second)); grow(k, [-w / 2 + r * 1.05, one, -d / 2 + r * 1.05], "blue-grass", r * 1.9, h);
    const b = r * 0.98; const two = pot(k, [w / 2 - b, 0, -d / 2 + b * 1.2], b, h * 0.36, "classic", paint.stone(s.colour)); grow(k, [w / 2 - b, two, -d / 2 + b * 1.2], "geranium", b * 1.95, h * 0.68);
    const c = r * 0.86; const three = pot(k, [w * 0.02, 0, d / 2 - c], c, h * 0.24, "bowl", paint.stone(s.third)); grow(k, [w * 0.02, three, d / 2 - c], "daisies", c * 1.95, h * 0.45);
  }),

  /** A plain box or trough of one material. */
  box: define({ skin: "concrete" as "concrete" | "corten" | "plastic" | "rattan", form: "cube" as "cube" | "trough" | "column", part: 0.5, colour: "#bdbab3" }, (k, { w, d, h }, s) => {
    const y = h * s.part;
    const skin = { concrete: paint.concrete(s.colour), corten: paint.rustedSteel(), plastic: paint.plastic(s.colour), rattan: paint.rattan(s.colour) }[s.skin];
    const thick = s.skin === "corten" ? 0.012 : s.skin === "concrete" ? 0.05 : 0.03;
    if (s.form === "column") {
      const q = 0.68;
      const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
      const [a, b] = [w / 2 - 0.012, d / 2 - 0.012];
      corners.forEach(([x, z], i) => { const [c, e] = corners[(i + 1) % 4]!; k.slab([[x * a * q, 0, z * b * q], [c * a * q, 0, e * b * q], [c * a, y - 0.04, e * b], [x * a, y - 0.04, z * b]], 0.012, skin); });
      trough(k, [0, y - 0.05, 0], [w, 0.05, d], skin, 0.035, 0.025);
    } else trough(k, [0, 0, 0], [w, y, d], skin, thick);
    if (s.skin === "corten") for (const e of [-1, 1]) { k.box([0, y - 0.012, e * (d / 2 - 0.02)], [w, 0.012, 0.04], skin); k.box([e * (w / 2 - 0.02), y - 0.012, 0], [0.04, 0.012, d - 0.08], skin); }
    if (s.skin === "rattan") for (const a of [-1, 1]) { for (const b of [-1, 1]) { k.pole([a * (w / 2 - 0.012), 0, b * (d / 2 - 0.012)], [a * (w / 2 - 0.012), y, b * (d / 2 - 0.012)], 0.02, skin, { sides: 6 }); } k.pole([-w / 2, y, a * (d / 2 - 0.015)], [w / 2, y, a * (d / 2 - 0.015)], 0.02, skin, { sides: 6 }); k.pole([a * (w / 2 - 0.015), y, -d / 2], [a * (w / 2 - 0.015), y, d / 2], 0.02, skin, { sides: 6 }); }
    if (s.form === "cube") grow(k, [0, y - 0.04, 0], s.skin === "rattan" ? "hosta" : "box", min(w, d) * 0.92, h);
    else if (s.form === "column") grow(k, [0, y - 0.03, 0], "conifer", min(w, d) * 0.95, h);
    else bed(k, [0, y - 0.04, 0], [w - 0.06, d - 0.03], h, s.skin === "corten" ? ["grass", "blue-grass", "grass", "lavender"] : ["lavender", "daisies", "lavender"]);
  }),

  /** A box carried by a thin frame. */
  "framed-box": define({ wood: "#c08650" }, (k, { w, d, h }, s) => {
    const steel = paint.metal("#3f4448");
    const y = h * 0.62;
    const low = y - 0.26;
    const t = 0.022;
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box([a * (w / 2 - t / 2), 0, b * (d / 2 - t / 2)], [t, y, t], steel);
    for (const q of [0.05, y - t]) for (const e of [-1, 1]) { k.box([0, q, e * (d / 2 - t / 2)], [w - 2 * t, t, t], steel); k.box([e * (w / 2 - t / 2), q, 0], [t, t, d - 2 * t], steel); }
    const wood = paint.wood(s.wood);
    crate(k, [0, low, 0], [w - 2 * t - 0.01, y - low + 0.01, d - 2 * t - 0.01], wood, { board: 0.085, post: 0, thick: 0.02 });
    k.deck([0, 0.075, 0], [w - 0.05, d - 0.05], { board: 0.07, gap: 0.012, thick: 0.018 }, wood);
    bed(k, [0, y - 0.05, 0], [w - 0.08, d - 0.02], h, ["herbs", "lavender", "herbs"]);
  }),

  /** A white box with panels and round knobs on its corners, for a clipped tree. */
  "orangery-box": define({ paint: "#eeeae0" }, (k, { w, d, h }, s) => {
    const white = paint.paintedWood(s.paint);
    const y = h * 0.36;
    const post = 0.07;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const [x, z] = [a * (w / 2 - post / 2), b * (d / 2 - post / 2)]; k.box([x, 0, z], [post, y, post], white); k.lathe([x, y - 0.002, z], [[0.014, 0], [0.014, 0.012], [0.03, 0.035], [0.022, 0.06], [0, 0.068]], white, { sides: 10 }); }
    for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => {
      const [m, z] = f % 2 ? [d - 2 * post, w / 2 - 0.035] : [w - 2 * post, d / 2 - 0.035];
      k.wall([-m / 2, 0.07, z - 0.012], [m / 2, 0.07, z - 0.012], y - 0.1, { board: 0.075, gap: 0.006, thick: 0.02 }, white); for (const q of [0.05, y - 0.075]) k.box([0, q, z + 0.008], [m, 0.055, 0.028], white); k.beam([-m / 2, 0.11, z + 0.006], [m / 2, y - 0.08, z + 0.006], [0.014, 0.045], white);
    });
    k.box([0, 0.06, 0], [w - 0.13, y - 0.1, d - 0.13], paint.soil());
    k.pole([0, y - 0.05, 0], [0, y + (h - y) * 0.45, 0], 0.022, paint.bark(), { sides: 8 }); const ball = min(w * 0.98, (h - y) * 0.66); grow(k, [0, h - ball * 0.95, 0], "box", ball, h);
    k.around(3, w * 0.22, ([x, , z]) => grow(k, [x, y - 0.04, z], "trailing", w * 0.42, y + 0.1));
  }),

  /** A bed for vegetables raised above the ground. */
  "raised-bed": define({ side: "boards" as "boards" | "logs" | "brick" | "drystone" | "wicker", part: 0.5 }, (k, { w, d, h }, s) => {
    const y = h * s.part;
    let inset = 0.05;
    const wood = paint.wood(paint.WOOD.larch);
    if (s.side === "boards") crate(k, [0, 0, 0], [w - 0.02, y, d - 0.02], wood, { board: 0.14, rim: true, thick: 0.028, post: 0.07 });
    else if (s.side === "logs") {
      inset = 0.11;
      const bark = paint.bark("#94785b");
      const r = 0.052;
      for (const [m, out, along] of [[w, d, "x"], [d - 4 * r, w, "z"]] as const) { const n = Math.round(m / (r * 2)); for (const e of [-1, 1]) for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n - 0.5) * m; const b = e * (out / 2 - r); const high = y - 0.01 - ((i * 7) % 4) * 0.02; const at: At = along === "x" ? [a, 0, b] : [b, 0, a]; k.pole(at, [at[0], high, at[2]], r * 0.99, bark, { sides: 7, ends: paint.logEnd() }); } }
    } else if (s.side === "wicker") {
      const twig = paint.rattan("#a98359");
      const n = [Math.round(w / 0.16), Math.round(d / 0.16)] as const;
      for (const [f, count] of [[0, n[0]], [1, n[1]]] as const) for (const e of [-1, 1]) {
        const [m, out] = f ? [d, w] : [w, d];
        const place = (a: number, b: number, q: number): At => (f ? [b, q, a] : [a, q, b]);
        for (let i = 0; i <= count; i++) { const p = place(-m / 2 + 0.02 + (i / count) * (m - 0.04), e * (out / 2 - 0.022), 0); k.pole(p, [p[0], y - (i % 2) * 0.03, p[2]], 0.014, paint.bark("#94785b"), { sides: 5 }); }
        k.sheet((u, v) => place((f ? -1 : 1) * e * (u - 0.5) * (m - 0.03), e * (out / 2 - 0.022 + 0.012 * cos(u * count * PI)), 0.01 + v * (y - 0.06)), twig, { parts: [count * 2, 1], thickness: 0.012 });
      }
    } else {
      inset = 0.17;
      const wall = s.side === "brick" ? paint.redBrick() : paint.stone("#aaa294");
      if (s.side === "brick") { for (const e of [-1, 1]) { k.box([0, 0, e * (d / 2 - 0.075)], [w - 0.03, y - 0.05, 0.12], wall); k.box([e * (w / 2 - 0.075), 0, 0], [0.12, y - 0.05, d - 0.27], wall); k.box([0, y - 0.05, e * (d / 2 - 0.08)], [w, 0.05, 0.16], paint.concrete("#c9c3b6")); k.box([e * (w / 2 - 0.08), y - 0.05, 0], [0.16, 0.05, d - 0.324], paint.concrete("#c9c3b6")); } }
      else {
        const [long, high, thick] = [0.27, 0.085, 0.16];
        const rows = max(2, Math.round(y / high));
        for (let r = 0; r < rows; r++) for (const [m, out, f] of [[w, d, 0], [d - 2 * thick, w, 1]] as const) for (const e of [-1, 1]) {
          const n = max(1, Math.round(m / long));
          const shift = r % 2 && n > 1 ? 0.5 : 0;
          for (let i = 0; i < n + (shift ? 1 : 0); i++) {
            const a = max(0, (i - shift) / n); const b = min(1, (i + 1 - shift) / n);
            const c = ((a + b) / 2 - 0.5) * m; const o = e * (out / 2 - thick / 2);
            const size = (b - a) * m - 0.008; const tall = (y / rows) * k.random(0.88, 0.99); const deep = thick * k.random(0.86, 1);
            k.box(f ? [o, (r * y) / rows, c] : [c, (r * y) / rows, o], f ? [deep, tall, size] : [size, tall, deep], wall);
          }
        }
      }
    }
    k.box([0, 0, 0], [w - 2 * inset + 0.02, y - 0.05, d - 2 * inset + 0.02], paint.soil());
    const kinds: Planting[] = s.side === "drystone" ? ["lavender", "daisies", "blue-grass"] : s.side === "brick" ? ["geranium", "lavender", "geranium"] : ["hosta", "herbs", "hosta", "hosta", "hosta", "herbs"];
    bed(k, [0, y - 0.05, 0], [w - 2 * inset - 0.04, d - 2 * inset], h, kinds, d > w * 0.6 || s.side === "boards" ? [3, 2] : [3, 1]);
  }),

  /** A box at the height of a table, to work without bending. */
  "table-bed": define({ lid: false as boolean, shelf: true as boolean, wood: "#c08650" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const y = s.lid ? h - 0.36 : 0.8;
    const deep = 0.26;
    k.legs([0, 0, 0], [w, y - 0.01, d], 0.065, wood);
    crate(k, [0, y - deep, 0], [w - 0.02, deep, d - 0.02], wood, { board: 0.12, post: 0, thick: 0.024 });
    if (s.shelf) { k.deck([0, 0.2, 0], [w - 0.04, d - 0.14], { board: 0.09, gap: 0.015, thick: 0.02 }, wood); for (const [x, r] of [[-0.25, 0.085], [-0.06, 0.07]] as const) pot(k, [x * w, 0.22, 0], r, r * 1.7, "classic", paint.stone("#c26a42"), 14); k.lathe([w * 0.2, 0.22, 0], [[0.1, 0], [0.105, 0.2], [0.09, 0.21], [0.05, 0.23]], paint.metal("#aab1b4"), { sides: 14 }); k.tube([[w * 0.2 + 0.1, 0.28, 0], [w * 0.2 + 0.24, 0.45, 0]], 0.014, paint.metal("#aab1b4"), { sides: 6 }); k.tube([[w * 0.2 - 0.09, 0.4, 0], [w * 0.2 - 0.14, 0.5, 0], [w * 0.2, 0.52, 0], [w * 0.2 + 0.04, 0.44, 0]], 0.01, paint.metal("#aab1b4"), { sides: 5 }); }
    if (s.lid) {
      const [back, front] = [0.33, 0.14];
      for (const e of [-1, 1]) { k.slab([[e * (w / 2 - 0.02), y, d / 2 - 0.01], [e * (w / 2 - 0.02), y, -d / 2 + 0.01], [e * (w / 2 - 0.02), y + back, -d / 2 + 0.01], [e * (w / 2 - 0.02), y + front, d / 2 - 0.01]], 0.022, wood); k.box([0, y, e * (d / 2 - 0.021)], [w - 0.064, e < 0 ? back : front, 0.022], wood); }
      const tilt = Math.atan2(back - front, d);
      for (const e of [-1, 1]) k.within([e * w / 4, y + back + 0.006, -d / 2 + 0.01], [tilt, 0, 0], () => { const [a, b] = [w / 2 - 0.006, d / Math.cos(tilt) - 0.02]; k.box([0, 0.006, b / 2], [a - 0.06, 0.008, b - 0.06], paint.polycarbonate()); for (const q of [-1, 0, 1]) k.box([q * (a / 2 - 0.02), 0, b / 2], [q ? 0.04 : 0.025, 0.022, b], wood); for (const q of [0.02, b - 0.02]) k.box([0, 0.001, q], [a - 0.082, 0.02, 0.04], wood); k.box([0, 0.022, b - 0.03], [0.09, 0.016, 0.02], wood); });
      bed(k, [0, y - 0.04, 0], [w - 0.1, d - 0.08], y + 0.13, ["hosta", "herbs", "hosta"]);
    } else bed(k, [0, y - 0.045, 0], [w - 0.06, d - 0.05], h, ["herbs", "hosta", "daisies", "herbs"]);
  }),

  /** A bed of corrugated steel with round corners. */
  "steel-bed": define({ colour: "#b9bfc2" }, (k, { w, d, h }, s) => {
    const y = h * 0.55;
    const r = 0.22;
    const [a, b] = [w / 2 - r - 0.008, d / 2 - r - 0.008];
    const path: [number, number][] = [];
    for (const [q, x, z] of [[0, 1, 1], [1, 1, -1], [2, -1, -1], [3, -1, 1]] as const) for (let i = 0; i <= 6; i++) { const t = (q + i / 6) * (PI / 2); path.push([x * a + sin(t) * r, z * b + cos(t) * r]); }
    const steel = paint.corrugated(s.colour);
    const edge = paint.metal("#5b6165");
    path.forEach(([x, z], i) => { const [p, q] = path[(i + 1) % path.length]!; if (Math.hypot(p - x, q - z) < 0.004) return; k.slab([[x, 0, z], [p, 0, q], [p, y, q], [x, y, z]], 0.008, steel, { grain: [p - x, 0, q - z] }); });
    k.tube(path.filter(([x, z], i) => { const [p, q] = path[(i + 1) % path.length]!; return Math.hypot(p - x, q - z) > 0.004; }).map(([x, z]): At => [x, y, z]), 0.014, edge, { sides: 6, closed: true });
    for (const e of [-1, 1]) for (const f of [-0.5, 0.5]) { k.box([f * 2 * a, 0, e * (d / 2 - 0.006)], [0.035, y, 0.012], edge); for (const q of [0.2, 0.5, 0.8]) k.pole([f * 2 * a, y * q, e * (d / 2 - 0.002)], [f * 2 * a, y * q, e * d / 2], 0.01, paint.metal("#c9ced1"), { sides: 6 }); }
    k.slab(path.filter(([x, z], i) => { const [p, q] = path[(i + 1) % path.length]!; return Math.hypot(p - x, q - z) > 0.004; }).map(([x, z]): At => [x * 0.99, y - 0.05, z * 0.99]), 0.02, paint.soil());
    bed(k, [0, y - 0.05, 0], [w - 0.16, d - 0.1], h, ["herbs", "hosta", "hosta", "herbs", "daisies", "hosta"], [3, 2]);
  }),

  /** A cage of wire full of stones around the soil. */
  "gabion-planter": define({}, (k, { w, d, h }) => {
    const y = h * 0.55;
    const [fill, wire, steel] = [paint.gravel("#ddd6c9"), paint.wire("#d4d9dc"), paint.metal("#a9afb3")];
    const t = 0.15;
    for (const e of [-1, 1]) { k.box([0, 0, e * (d / 2 - t / 2 - 0.012)], [w - 0.03, y - 0.015, t], fill); k.box([e * (w / 2 - t / 2 - 0.012), 0, 0], [t, y - 0.015, d - 2 * t - 0.03], fill); }
    for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2, () => { const [m, z] = f % 2 ? [d, w / 2] : [w, d / 2]; k.sheet((u, v) => [(u - 0.5) * m, v * y, z - 0.002], wire, { parts: [1, 1] }); k.box([m / 2 - 0.006, 0, z - 0.006], [0.012, y, 0.012], steel); for (const q of [0, y - 0.012]) k.box([0, q, z - 0.006], [m - 0.02, 0.012, 0.012], steel); const n = Math.round(m / 0.17); for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) k.rock([((i + 0.5) / n - 0.5) * (m - 0.06), (j * y) / 3.1, z - 0.06], [m / n, y / 3.2, 0.09], fill); });
    k.box([0, 0, 0], [w - 2 * t, y - 0.045, d - 2 * t], paint.soil()); bed(k, [0, y - 0.045, 0], [w - 2 * t, d - 2 * t + 0.08], h, ["blue-grass", "lavender", "blue-grass"]);
  }),

  /** Two boxes with a bench between them. */
  "joined-boxes": define({ wood: "#c08650" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const y = h * 0.6;
    const box = min(w * 0.26, d);
    for (const e of [-1, 1]) { crate(k, [e * (w / 2 - box / 2), 0, 0], [box, y, d], wood, { board: 0.095, post: 0.05 }); grow(k, [e * (w / 2 - box / 2), y - 0.04, 0], e < 0 ? "box" : "lavender", min(box, d) * 0.95, e < 0 ? h : h * 0.95); }
    const long = w - 2 * box; k.deck([0, 0.41, 0.01], [long + 0.02, d * 0.82], { board: 0.095, gap: 0.01, thick: 0.035 }, wood); for (const e of [-1, 1]) k.box([0, 0.33, e * d * 0.33], [long, 0.08, 0.035], wood);
  }),

  /** Steps of boxes, one above the other. */
  steps: define({ form: "stairs" as "stairs" | "pyramid" | "ladder" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.form === "ladder" ? paint.WOOD.thermo : paint.WOOD.larch);
    if (s.form === "stairs") {
      const each = d / 3;
      for (let i = 0; i < 3; i++) { const y = (h - 0.24) * [0.36, 0.68, 1][i]!; const z = d / 2 - (i + 0.5) * each; crate(k, [0, 0, z], [w, y, each - 0.002], wood, { board: 0.115, post: 0 }); bed(k, [0, y - 0.04, z], [w - 0.08, each], i === 2 ? h : y + 0.2, i === 0 ? ["daisies", "trailing", "daisies"] : i === 1 ? ["herbs", "herbs"] : ["lavender", "geranium", "lavender"]); }
    } else if (s.form === "pyramid") {
      for (let i = 0; i < 3; i++) { const q = 1 - i * 0.32; const y = (h - 0.26) * [0.34, 0.67, 1][i]!; k.within([0, 0, 0], 0, () => crate(k, [0, 0, 0], [w * q, y, d * q], wood, { board: 0.13, post: i ? 0 : 0.05 })); if (i < 2) for (let f = 0; f < 4; f++) k.within([0, 0, 0], (f * PI) / 2 + (i ? PI / 2 : 0), () => grow(k, [w * q * 0.415, y - 0.04, d * q * 0.415], f % 2 ? "hosta" : "daisies", w * 0.17, y + 0.15)); else grow(k, [0, y - 0.04, 0], "herbs", w * 0.35, h); }
    } else {
      for (const e of [-1, 1]) { k.beam([e * (w / 2 - 0.02), 0, d / 2 - 0.02], [e * (w / 2 - 0.02), h - 0.14, -d / 2 + 0.05], [0.035, 0.06], wood); k.beam([e * (w / 2 - 0.02), 0, -d / 2 + 0.02], [e * (w / 2 - 0.02), h - 0.2, -d / 2 + 0.06], [0.035, 0.05], wood); }
      for (let i = 0; i < 4; i++) { const y = 0.12 + (i / 3) * (h - 0.14 - 0.4); const z = d / 2 - 0.12 - (y / h) * (d - 0.24); crate(k, [0, y, z], [w - 0.075, 0.17, 0.2], wood, { board: 0.082, post: 0, thick: 0.018, soil: 0.025 }); bed(k, [0, y + 0.14, z], [w - 0.12, 0.2], i === 3 ? h : y + 0.33, i % 2 ? ["trailing", "daisies"] : ["herbs", "hosta"]); }
    }
  }),

  /** A spiral of stones for herbs, highest in its middle. */
  "herb-spiral": define({}, (k, { w, h }) => k.within([-w * 0.062, 0, -w * 0.06], 0, () => {
    const r = w * 0.624;
    const stone = paint.stone("#b0a797");
    const top = h - 0.24;
    const at = (t: number) => { const a = t * TURN * 1.75; const q = (r - 0.08) * (1 - t * 0.78); return [sin(a) * q, cos(a) * q, 0.14 + (top - 0.14) * t, a] as const; };
    let t = 0;
    while (t < 1) { const [x, z, y, a] = at(t); const q = Math.hypot(x, z); const rows = max(1, Math.round(y / 0.16)); for (let i = 0; i < rows; i++) k.box([x, (i * y) / rows, z], [0.205 * k.random(0.88, 1), (y / rows) * k.random(0.93, 1), 0.15 * k.random(0.85, 1)], stone, { turn: [0, a + 0.12 + k.random(-0.06, 0.06), 0] }); t += 0.205 / (TURN * 1.75 * max(0.2, q)); }
    k.sheet((u, v) => { const [x, z, y] = at(u); const [p, q, o] = at(min(1, u + 0.571)); const e = u + 0.571 > 1 ? 1 : 0; return [x + (e ? -x * v : (p - x) * v), y - 0.03 + (e ? 0 : (o - y) * 0.12 * v), z + (e ? -z * v : (q - z) * v)]; }, paint.soil(), { parts: [30, 1], thickness: 0.01 });
    for (const [u, kind] of [[0.03, "hosta"], [0.15, "herbs"], [0.3, "daisies"], [0.55, "lavender"], [0.76, "blue-grass"]] as const) { const [x, z, y] = at(u); grow(k, [x * 0.74, y - 0.04, z * 0.74], kind, r * 0.42, y + 0.2); } grow(k, [0, top - 0.03, 0], "lavender", r * 0.4, h);
  })),

  /** A box with something for climbers to hold on to. */
  "trellis-planter": define({ form: "lattice" as "lattice" | "slats" | "obelisk" | "arch" | "corner", wood: "#c08650" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const box = s.form === "obelisk" ? 0.4 : 0.42;
    const back = -d / 2 + 0.035;
    if (s.form === "arch") {
      const side = 0.36;
      for (const e of [-1, 1]) { crate(k, [e * (w / 2 - side / 2), 0, 0], [side, box, d], wood, { board: 0.1, post: 0.05 }); grow(k, [e * (w / 2 - side / 2), box - 0.04, d * 0.1], "geranium", side * 0.95, box + 0.32, "#e7b7c4"); }
      const steel = paint.metal("#4b5156");
      const x = w / 2 - side / 2;
      const spring = h - x;
      const bow = (z: number) => k.tube([[-x, box - 0.05, z], ...Array.from({ length: 11 }, (_, i): At => [-cos((i / 10) * PI) * x, spring + sin((i / 10) * PI) * (x - 0.012), z]), [x, box - 0.05, z]], 0.012, steel, { sides: 6 });
      for (const z of [-d * 0.32, d * 0.32]) bow(z);
      for (let i = 0; i < 4; i++) for (const e of [-1, 1]) k.pole([e * x, box + 0.2 + i * (spring - box - 0.2) / 3.4, -d * 0.32], [e * x, box + 0.2 + i * (spring - box - 0.2) / 3.4, d * 0.32], 0.008, steel, { sides: 5 }); for (let i = 1; i < 8; i++) { const a = (i / 8) * PI; k.pole([-cos(a) * x, spring + sin(a) * (x - 0.012), -d * 0.32], [-cos(a) * x, spring + sin(a) * (x - 0.012), d * 0.32], 0.008, steel, { sides: 5 }); }
      climb(k, [[-x, box + 0.3, 0], [x, box + 0.22, 0], [-x, box + 0.72, 0], [x, box + 0.62, 0]], 0.36);
      return;
    }
    if (s.form === "corner") {
      const t = 0.4;
      crate(k, [0, 0, -d / 2 + t / 2], [w, box, t], wood, { board: 0.1, post: 0 }); crate(k, [-w / 2 + t / 2, 0, t / 2], [t, box - 0.002, d - t], wood, { board: 0.1, post: 0 });
      for (const [turn, m] of [[0, w], [PI / 2, d]] as const) k.within(turn ? [-w / 2, 0, 0] : [0, 0, -d / 2], turn, () => { for (const e of [-1, 0, 1]) k.box([e * (m / 2 - 0.03), 0, -0.026 + 0.05], [0.05, h, 0.05], wood); k.box([0, h - 0.05, 0.024], [m - 0.12, 0.04, 0.035], wood); k.box([0, box + 0.02, 0.024], [m - 0.12, 0.04, 0.035], wood); lattice(k, [-m / 2 + 0.05, box + 0.06, 0.024], [m - 0.1, h - box - 0.11], 0.2, wood); });
      bed(k, [0.1, box - 0.04, -d / 2 + t / 2 + 0.03], [w - 0.25, t - 0.08], box + 0.42, ["lavender", "geranium"]); grow(k, [-w / 2 + t / 2 + 0.03, box - 0.04, d * 0.28], "daisies", t * 0.8, box + 0.3); climb(k, [[-w * 0.3, box + 0.45, -d / 2 + 0.17]], 0.32);
      return;
    }
    crate(k, [0, 0, 0], [w, box, d], wood, { board: 0.1, post: s.form === "obelisk" ? 0.05 : 0 });
    if (s.form === "obelisk") {
      const a = w * 0.36; const top = h - 0.1;
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * a, box - 0.05, z * a], [x * 0.03, top, z * 0.03], [0.03, 0.03], wood);
      for (const t of [0.12, 0.34, 0.56, 0.76]) { const q = a + (0.03 - a) * t; const y = box - 0.05 + (top - box + 0.05) * t; for (const e of [-1, 1]) { k.box([0, y, e * q], [q * 2 + 0.03, 0.025, 0.016], wood); k.box([e * q, y + 0.026, 0], [0.016, 0.025, q * 2 + 0.03], wood); } }
      k.box([0, top - 0.01, 0], [0.1, 0.02, 0.1], wood); k.lathe([0, top + 0.01, 0], [[0.015, 0], [0.015, 0.015], [0.038, 0.045], [0.026, 0.075], [0, 0.09]], wood, { sides: 10 });
      climb(k, [[0, box - 0.03, 0], [0.02, box + 0.32, 0.02], [0, box + 0.62, 0]], w * 0.62); for (const e of [-1, 1]) grow(k, [e * w * 0.32, box - 0.04, w * 0.3], "daisies", w * 0.3, box + 0.18);
      return;
    }
    for (const e of [-1, 1]) k.box([e * (w / 2 - 0.03), box - 0.1, back], [0.06, h - box + 0.1, 0.05], wood);
    if (s.form === "lattice") { for (const y of [box + 0.03, h - 0.05]) k.box([0, y, back], [w - 0.12, 0.05, 0.03], wood); lattice(k, [-w / 2 + 0.06, box + 0.08, back], [w - 0.12, h - box - 0.13], 0.21, wood); }
    else { const n = Math.floor((h - box) / 0.105); for (let i = 0; i < n; i++) k.box([0, box + 0.02 + (i * (h - box - 0.02)) / n, back + 0.035], [w, (h - box - 0.02) / n - 0.022, 0.02], wood); }
    const kinds: Planting[] = s.form === "slats" ? ["grass", "blue-grass", "grass"] : ["daisies", "geranium", "daisies"];
    bed(k, [0, box - 0.04, 0.03], [w - 0.06, d - 0.16], box + 0.4, kinds); if (s.form === "lattice") climb(k, [[-w * 0.3, box + 0.35, back + 0.13], [-w * 0.18, box + 0.72, back + 0.13], [w * 0.32, box + 0.3, back + 0.13]], min(0.3, d));
  }),

  /** An oak barrel, sawn through or laid down. */
  barrel: define({ lies: false as boolean }, (k, { w, d, h }, s) => {
    const oak = paint.wood("#9c6b40");
    if (!s.lies) {
      const y = h * 0.46;
      staves(k, [0, 0, 0], w / 2, y, oak); k.lathe([0, y - 0.05, 0], [[w / 2 - 0.035, 0], [0, 0.015]], paint.soil(), { sides: 20 });
      for (const e of [-1, 1]) k.tube([[e * (w / 2 - 0.02), y * 0.62, -0.06], [e * (w / 2 - 0.004), y * 0.45, 0], [e * (w / 2 - 0.02), y * 0.62, 0.06]], 0.008, paint.metal("#5d6265"), { sides: 5 });
      grow(k, [0, y - 0.045, -w * 0.08], "geranium", w * 0.62, h); k.around(4, w * 0.29, ([x, , z], _t, i) => grow(k, [x, y - 0.045, z], i % 2 ? "lavender" : "trailing", w * 0.38, y + (h - y) * 0.6), PI / 4);
      return;
    }
    const r = d / 2 - 0.028;
    const y = r + 0.09;
    const long = w - 0.02;
    const radius = (u: number) => r * (0.84 + 0.16 * sin(PI * u));
    k.sheet((u, v) => { const a = PI / 2 + v * PI; return [(u - 0.5) * long, y + cos(a) * radius(u), sin(a) * radius(u)]; }, oak, { parts: [8, 12], thickness: 0.025, size: [long, r * PI] });
    for (const u of [0.08, 0.3, 0.7, 0.92]) k.sheet((q, v) => { const a = PI / 2 + v * PI; const c = u + (q - 0.5) * 0.045; return [(c - 0.5) * long, y + cos(a) * (radius(c) + 0.006), sin(a) * (radius(c) + 0.006)]; }, paint.metal("#5d6265"), { parts: [1, 12], thickness: 0.008 });
    for (const e of [-1, 1]) k.slab(Array.from({ length: 11 }, (_, i): At => { const a = PI / 2 + (i / 10) * PI; return [e * (long / 2 - 0.05), y + cos(a) * r * 0.85, sin(a) * r * 0.85]; }), 0.025, oak);
    k.box([0, y - 0.07, 0], [long - 0.12, 0.03, r * 1.7], paint.soil());
    for (const e of [-1, 1]) { k.box([e * long * 0.28, 0, 0], [0.07, 0.07, d * 0.86], oak); for (const b of [-1, 1]) k.slab([[e * long * 0.28, 0.06, b * d * 0.42], [e * long * 0.28, 0.06, b * d * 0.12], [e * long * 0.28, 0.22, b * d * 0.42]], 0.07, oak); }
    bed(k, [0, y - 0.045, 0], [long - 0.16, r * 1.6], h, ["lavender", "geranium", "daisies", "lavender"]);
  }),

  /** Plants on an upright wall. */
  "green-wall": define({ form: "pallet" as "pallet" | "pockets" | "frame" }, (k, { w, d, h }, s) => {
    const steel = paint.metal("#4b5156");
    if (s.form === "pallet") k.within([0, 0, -0.05], 0, () => {
      const wood = paint.roughWood("#b08d63");
      const top = h - 0.12;
      for (const e of [-1, 0, 1]) k.box([e * (w / 2 - 0.05), 0, 0], [0.1, top, d * 0.62], wood);
      const n = 7; for (let i = 0; i < n; i++) k.box([0, 0.02 + (i * (top - 0.1)) / (n - 1), d * 0.31 + 0.012], [w, 0.1, 0.022], wood); for (let i = 0; i < 5; i++) k.box([0, 0.02 + (i * (top - 0.12)) / 4, -d * 0.31 - 0.011], [w, 0.1, 0.022], wood);
      for (let r = 0; r < 3; r++) { const y = top * [0.24, 0.54, 0.84][r]!; k.box([0, y - 0.1, 0], [w - 0.02, 0.1, d * 0.6], paint.soil()); for (let i = 0; i < 3; i++) grow(k, [(i - 1) * w * 0.31, y, d * 0.26], (["trailing", "daisies", "hosta"] as const)[(i + r) % 3]!, min(w * 0.3, d * 0.8), r === 2 && i === 1 ? h : y + 0.2); }
    });
    else if (s.form === "pockets") {
      const back = -d / 2 + 0.03;
      const wood = paint.wood(paint.WOOD.thermo);
      for (const e of [-1, 1]) { k.box([e * (w / 2 - 0.03), 0, back], [0.06, h - 0.04, 0.05], wood); k.beam([e * (w / 2 - 0.03), h * 0.5, back], [e * (w / 2 - 0.03), 0, d / 2 - 0.03], [0.045, 0.045], wood); } k.box([0, h - 0.06, back], [w, 0.06, 0.055], wood); k.box([0, 0.1, back], [w - 0.12, 0.05, 0.045], wood);
      const felt = paint.fabric("#6b7463");
      k.box([0, 0.15, back], [w - 0.12, h - 0.22, 0.012], felt);
      const [cols, rows] = [3, 3];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = ((c + 0.5) / cols - 0.5) * (w - 0.16); const y = 0.2 + (r / rows) * (h - 0.32); const m = ((w - 0.16) / cols) * 0.92; k.sheet((u, v) => [x + (u - 0.5) * m, y + v * 0.24, back + 0.008 + sin(u * PI) * (0.03 + 0.1 * v)], felt, { parts: [6, 3], thickness: 0.006 }); grow(k, [x, y + 0.17, back + 0.1], (["trailing", "daisies", "hosta", "herbs"] as const)[(r * 2 + c) % 4]!, min(m, 0.25), y + 0.4); }
    } else {
      crate(k, [0, 0, 0], [w, 0.3, d], paint.wood(paint.WOOD.larch), { board: 0.095, post: 0 });
      for (const e of [-1, 1]) k.box([e * (w / 2 - 0.035), 0.3, 0], [0.035, h - 0.3, 0.035], steel); k.box([0, h - 0.035, 0], [w - 0.1, 0.035, 0.035], steel);
      for (let i = 1; i < 8; i++) k.pole([-w / 2 + 0.04 + (i / 8) * (w - 0.08), 0.28, 0], [-w / 2 + 0.04 + (i / 8) * (w - 0.08), h - 0.02, 0], 0.004, steel, { sides: 4, open: true }); for (let i = 1; i < 6; i++) k.pole([-w / 2 + 0.04, 0.3 + (i / 6) * (h - 0.33), 0], [w / 2 - 0.04, 0.3 + (i / 6) * (h - 0.33), 0], 0.004, steel, { sides: 4, open: true });
      const size = min(0.42, d * 1.02); const at: At[] = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 3 - (r > 2 ? 1 : 0); c++) at.push([((c + 0.5) / 3 - 0.5) * (w - 0.2) + (r % 2) * 0.1 - 0.05, 0.26 + r * min(0.36, (h - 0.7) / 3.2), 0]); climb(k, at, size);
    }
  }),

  /** Pots on the steps of a stand. */
  "pot-stand": define({ form: "ladder" as "ladder" | "hanging" | "crates" }, (k, { w, d, h }, s) => {
    const clay = paint.stone("#c26a42");
    if (s.form === "ladder") {
      const wood = paint.paintedWood("#e9e5da");
      const top = h - 0.36;
      for (const e of [-1, 1]) { k.beam([e * (w / 2 - 0.015), 0, d / 2 - 0.03], [e * (w / 2 - 0.015), top, -d / 2 + 0.14], [0.03, 0.055], wood); k.beam([e * (w / 2 - 0.015), 0, -d / 2 + 0.03], [e * (w / 2 - 0.015), top, -d / 2 + 0.1], [0.03, 0.045], wood); }
      for (let i = 0; i < 3; i++) { const y = top * [0.2, 0.58, 1][i]!; const z = d / 2 - 0.14 - (y / top) * (d - 0.29); k.deck([0, y, z], [w - (i === 2 ? 0 : 0.06), 0.25], { board: 0.078, gap: 0.008, thick: 0.02 }, wood); for (let c = 0; c < 3; c++) { if (i === 1 && c === 1) continue; const x = (c - 1) * w * 0.3; const r = 0.085 + ((c + i) % 2) * 0.012; const p = pot(k, [x, y + 0.02, z], r, 0.15, "classic", clay, 10); grow(k, [x, p, z], (["herbs", "daisies", "hosta"] as const)[(c + i) % 3]!, 0.22, i === 2 && c === 1 ? h : p + 0.17); } }
    } else if (s.form === "hanging") {
      const iron = paint.metal("#3f4447");
      k.lathe([0, 0, 0], [[0.17, 0], [0.17, 0.012], [0.03, 0.03]], iron, { sides: 18 }); k.pole([0, 0, 0], [0, h - 0.05, 0], 0.014, iron, { sides: 8 }); k.lathe([0, h - 0.055, 0], [[0.012, 0], [0.026, 0.02], [0, 0.055]], iron, { sides: 8 });
      for (const e of [-1, 1]) { const x = e * (w / 2 - 0.17); const y = h - (e < 0 ? 0.14 : 0.4); k.tube([[0, y - 0.12, 0], [x * 0.45, y + 0.02, 0], [x, y + 0.03, 0], [x * 1.12, y - 0.02, 0], [x, y - 0.045, 0]], 0.009, iron, { sides: 6, curve: 3 }); const b = y - 0.62; for (const a of [0, 1, 2]) { const t = (a / 3) * TURN; k.chain([x + sin(t) * 0.15, b + 0.17, cos(t) * 0.15], [x, y - 0.03, 0], paint.chains()); } k.lathe([x, b, 0], [[0, 0], [0.08, 0.02], [0.14, 0.09], [0.165, 0.17], [0.15, 0.17], [0, 0.15]], paint.rattan("#8a6a4c"), { sides: 16 }); grow(k, [x, b + 0.14, 0], "geranium", 0.3, b + 0.42, e < 0 ? "#d0342c" : "#d86a9b"); grow(k, [x, b + 0.08, 0.01], "trailing", 0.33, b + 0.27); }
    } else {
      const wood = paint.roughWood("#c49a68");
      const [a, b, c] = [h * 0.3, h * 0.27, h * 0.25];
      const crateAt = (x: number, y: number, z: number, m: number, high: number, kinds: Planting[], top: number) => { crate(k, [x, y, z], [m, high, d * 0.86], wood, { board: 0.095, thick: 0.016, post: 0.035, soil: 0.05 }); bed(k, [x, y + high - 0.05, z], [m - 0.04, d * 0.8], top, kinds); };
      crateAt(-w * 0.25, 0, -d * 0.07, w * 0.5, a, ["trailing"], a + 0.12); crateAt(w * 0.26, 0, d * 0.07, w * 0.48, a, ["lavender", "daisies"], a + 0.3); crateAt(-w * 0.2, a, -d * 0.05, w * 0.46, b, ["herbs", "hosta"], a + b + 0.16); crateAt(-w * 0.27, a + b, -d * 0.07, w * 0.4, c, ["geranium", "daisies"], h);
    }
  }),

  /** Old things that got a second life. */
  reused: define({ thing: "zinc-tub" as "zinc-tub" | "wheelbarrow" | "tyre" | "stump" | "log" | "wagon" | "well" | "buckets" }, (k, { w, d, h }, s) => {
    const zinc = paint.galvanised("#b9c0c3");
    if (s.thing === "zinc-tub") {
      const y = h * 0.52; const r = w / 2 - 0.035; const q: [number, number] = [1, (d / 2 - 0.004) / r];
      k.lathe([0, 0, 0], [[r * 0.8, 0], [r * 0.82, 0.03], [r * 0.97, y - 0.02], [r, y - 0.012], [r, y], [r * 0.95, y], [r * 0.93, y - 0.08]], zinc, { sides: 28, stretch: q }); for (const t of [0.3, 0.62]) k.lathe([0, y * t, 0], [[r * (0.82 + 0.15 * t), -0.008], [r * (0.85 + 0.15 * t), 0], [r * (0.82 + 0.15 * t), 0.01]], zinc, { sides: 28, stretch: q });
      for (const e of [-1, 1]) k.tube([[e * r * 0.95, y - 0.06, -0.07], [e * (r + 0.028), y - 0.05, -0.05], [e * (r + 0.028), y - 0.05, 0.05], [e * r * 0.95, y - 0.06, 0.07]], 0.008, zinc, { sides: 6 });
      k.lathe([0, y - 0.06, 0], [[r * 0.95, 0], [0, 0.015]], paint.soil(), { sides: 20, stretch: q }); bed(k, [0, y - 0.05, 0], [w * 0.78, d * 0.8], h, ["lavender", "daisies", "geranium"]);
    } else if (s.thing === "wheelbarrow") {
      const wood = paint.wood("#a9744a"); const y = 0.46; const r = 0.2; const x = -w / 2 + r;
      k.wheel([x, r, 0], r, 0.05, wood, paint.metal("#4b5156"), { axle: "z", spokes: 8 });
      for (const b of [-1, 1]) { k.beam([x - 0.02, r + 0.01, b * 0.09], [w / 2, y + 0.06, b * (d / 2 - 0.05)], [0.045, 0.045], wood); k.beam([w * 0.17, y - 0.08, b * d * 0.32], [w * 0.2, 0, b * d * 0.34], [0.05, 0.05], wood); }
      const [a, c] = [x + r + 0.06, w * 0.28];
      for (const b of [-1, 1]) k.slab([[a, y - 0.1, b * d * 0.24], [c, y - 0.04, b * d * 0.3], [c + 0.05, y + 0.18, b * (d / 2 - 0.012)], [a - 0.12, y + 0.18, b * (d / 2 - 0.05)]], 0.022, wood);
      k.slab([[a, y - 0.1, -d * 0.24], [a, y - 0.1, d * 0.24], [a - 0.12, y + 0.18, d / 2 - 0.06], [a - 0.12, y + 0.18, -d / 2 + 0.06]], 0.022, wood); k.slab([[c, y - 0.04, -d * 0.3], [c, y - 0.04, d * 0.3], [c + 0.05, y + 0.18, d / 2 - 0.03], [c + 0.05, y + 0.18, -d / 2 + 0.03]], 0.022, wood); k.slab([[a, y - 0.09, d * 0.24], [c, y - 0.03, d * 0.3], [c, y - 0.03, -d * 0.3], [a, y - 0.09, -d * 0.24]], 0.02, wood);
      k.box([(a + c) / 2 - 0.02, y + 0.02, 0], [c - a + 0.08, 0.1, d * 0.74], paint.soil()); bed(k, [(a + c) / 2, y + 0.11, 0], [c - a, d * 0.8], h, ["geranium", "trailing", "daisies", "trailing", "lavender", "trailing"], [3, 2]);
    } else if (s.thing === "tyre") {
      const y = h * 0.52; const r = w / 2; const each = y / 2;
      for (const [i, colour] of ["#4f8791", "#e0a63a"].entries()) { const o = r * (i ? 0.88 : 1); k.lathe([0, i * each, 0], [[o * 0.7, 0], [o * 0.93, 0.01], [o, each * 0.24], [o, each * 0.76], [o * 0.93, each - 0.01], [o * 0.7, each], [o * 0.62, each * 0.9], [o * 0.7, each * 0.5]], paint.plastic(colour), { sides: 26 }); k.around(20, o * 0.99, ([a, , b], turn) => k.box([a, i * each + each * 0.24, b], [0.03, each * 0.52, 0.016], paint.plastic(colour), { turn: [0, turn, 0] })); }
      k.lathe([0, y - 0.06, 0], [[r * 0.64, 0], [0, 0.03]], paint.soil(), { sides: 18 }); k.lathe([0, each - 0.02, 0], [[r * 0.72, 0], [r * 0.6, 0.01]], paint.soil(), { sides: 18 }); grow(k, [0, y - 0.05, 0], "geranium", r * 0.95, h, "#f0c93c"); k.around(3, r * 0.42, ([a, , b]) => grow(k, [a, y - 0.05, b], "daisies", r * 0.6, y + (h - y) * 0.7));
    } else if (s.thing === "stump") {
      const y = h * 0.55; const r = w / 2; const bark = paint.bark("#8d7358");
      k.sheet((u, v) => { const a = u * TURN; const root = 1 + 0.32 * (1 - v) ** 3 * (0.6 + 0.5 * cos(a * 4)); const q = r * 0.76 * root * (1 + 0.03 * sin(a * 3)); return [sin(a) * q, v * y * (1 + 0.05 * sin(a * 2 + 1)), cos(a) * q * (d / w)]; }, bark, { parts: [30, 5], size: [y, r * TURN].toReversed() as [number, number] });
      k.sheet((u, v) => { const a = u * TURN; const q = r * 0.76 * (1 - v * 0.24) * (1 + 0.03 * sin(a * 3)); return [sin(a) * q, y * (1 + 0.05 * sin(a * 2 + 1)) - v * 0.012, cos(a) * q * (d / w)]; }, paint.wood("#c9a06c"), { parts: [30, 1] }); k.lathe([0, y - 0.05, 0], [[r * 0.6, 0.03], [0, 0.04]], paint.soil(), { sides: 18 });
      grow(k, [0, y - 0.02, 0], "hosta", r * 1.1, h); k.around(3, r * 0.4, ([a, , b]) => grow(k, [a, y - 0.02, b], "trailing", r * 0.62, y + 0.15));
    } else if (s.thing === "log") {
      const r = d / 2 - 0.053; const bark = paint.bark("#8d7358"); const y = r * 1.05;
      k.sheet((u, v) => { const a = PI * 0.42 + v * PI * 1.16; return [(u - 0.5) * (w - 0.02), y + cos(a) * r, sin(a) * r]; }, bark, { parts: [2, 14], thickness: 0.05, size: [w, r * PI * 1.16] });
      for (const e of [-1, 1]) k.pole([e * (w / 2 - 0.09), y, 0], [e * (w / 2 - 0.004), y, 0], r * 0.93, bark, { sides: 14, ends: paint.logEnd() });
      k.box([0, y + r * 0.02, 0], [w - 0.18, 0.04, r * 1.72], paint.soil()); for (const e of [-1, 1]) k.pole([e * w * 0.3, 0.05, -r * 0.8], [e * w * 0.3, 0.05, r * 0.8], 0.05, bark, { sides: 7, ends: paint.logEnd() }); bed(k, [0, y + 0.03, 0], [w - 0.24, r * 1.7], h, ["hosta", "trailing", "daisies", "hosta", "trailing"]);
    } else if (s.thing === "wagon") {
      const wood = paint.wood("#a9744a"); const y = 0.36; const x = 0;
      const bw = w - 0.24;
      crate(k, [x, y, 0], [bw, 0.26, d - 0.16], wood, { board: 0.082, post: 0.045 }); for (const e of [-1, 1]) for (const b of [-1, 1]) k.wheel([e * bw * 0.33, 0.2, b * (d / 2 - 0.035)], 0.2, 0.05, wood, paint.metal("#4b5156"), { axle: "z", spokes: 6 }); for (const e of [-1, 1]) k.box([e * bw * 0.33, 0.18, 0], [0.06, 0.18, d - 0.2], wood);
      for (const e of [-1, 1]) for (const b of [-1, 1]) k.box([e * (bw / 2 - 0.05), y + 0.2, b * (d / 2 - 0.13)], [0.045, h - y - 0.46, 0.045], wood);
      k.roof("gable", { at: [0, h - 0.29, 0], size: [bw + 0.14, d], rise: 0.25, paint: paint.shingles(), thickness: 0.025, gable: wood, ridge: "x" });
      k.beam([bw / 2, y + 0.05, 0], [w / 2 - 0.01, 0.12, 0], [0.04, 0.04], wood); k.beam([w / 2 - 0.02, 0.12, -0.13], [w / 2 - 0.02, 0.12, 0.13], [0.035, 0.035], wood); k.box([-w / 2 + 0.03, y + 0.04, 0], [0.06, 0.06, 0.2], wood); k.box([-w / 2 + 0.09, y + 0.05, 0], [0.09, 0.04, 0.06], wood);
      bed(k, [0, y + 0.22, 0], [bw - 0.1, d - 0.2], y + 0.62, ["geranium", "daisies", "lavender"]);
    } else if (s.thing === "well") {
      const wood = paint.wood("#a9744a"); const r = w * 0.4; const y = 0.42;
      k.around(16, r, ([a, , b], turn) => k.pole([a, 0, b], [a, y - ((turn * 10) % 3) * 0.008, b], r * 0.2, wood, { sides: 7, ends: paint.logEnd() })); k.lathe([0, y - 0.07, 0], [[r, 0], [0, 0.01]], paint.soil(), { sides: 18 });
      const eave = h - 0.36; for (const e of [-1, 1]) k.box([e * (r + 0.02), 0, 0], [0.06, eave + 0.3, 0.07], wood); k.roof("gable", { at: [0, eave, 0], size: [w, d], rise: 0.33, paint: paint.shakes(), thickness: 0.03, gable: wood, ridge: "x" });
      k.pole([-w / 2 + 0.06, eave - 0.22, 0], [w / 2 - 0.08, eave - 0.22, 0], 0.035, wood, { sides: 9 }); k.tube([[w / 2 - 0.08, eave - 0.22, 0], [w / 2 - 0.04, eave - 0.22, 0], [w / 2 - 0.04, eave - 0.36, 0], [w / 2 - 0.005, eave - 0.36, 0]], 0.011, paint.metal(), { sides: 6 });
      bed(k, [0, y - 0.06, 0], [r * 1.5, r * 1.5], y + 0.34, ["geranium", "daisies", "daisies", "geranium"], [2, 2]);
    } else {
      const wood = paint.wood(paint.WOOD.larch); const seat = h * 0.42;
      k.deck([0, seat - 0.035, 0], [w, d], { board: 0.13, thick: 0.035 }, wood); for (const e of [-1, 1]) for (const b of [-1, 1]) k.beam([e * (w / 2 - 0.1), 0, b * (d / 2 - 0.03)], [e * (w / 2 - 0.13), seat - 0.035, b * (d / 2 - 0.08)], [0.05, 0.05], wood); k.box([0, seat * 0.4, 0], [w - 0.24, 0.05, 0.03], wood); for (const e of [-1, 1]) k.box([e * (w / 2 - 0.12), seat * 0.4 - 0.05, 0], [0.03, 0.05, d - 0.12], wood);
      for (let i = 0; i < 3; i++) { const x = (i - 1) * w * 0.32; const r = min(d * 0.46, w * 0.145); const tall = h * 0.27; k.lathe([x, seat, 0], [[r * 0.7, 0], [r * 0.72, 0.02], [r, tall - 0.01], [r * 1.03, tall], [r * 0.92, tall], [r * 0.9, tall - 0.04], [0, tall - 0.04]], zinc, { sides: 18 }); k.lathe([x, seat + tall * 0.55, 0], [[r * 0.86, 0], [r * 0.91, 0.006], [r * 0.88, 0.014]], zinc, { sides: 18 }); k.tube([[x - r, seat + tall - 0.03, 0], [x - r * 0.8, seat + tall * 0.45, r * 0.75], [x, seat + tall * 0.25, r * 0.95], [x + r * 0.8, seat + tall * 0.45, r * 0.75], [x + r, seat + tall - 0.03, 0]], 0.005, zinc, { sides: 5, curve: 2 }); k.lathe([x, seat + tall - 0.035, 0], [[r * 0.9, 0], [0, 0.01]], paint.soil(), { sides: 12 }); grow(k, [x, seat + tall - 0.035, 0], (["daisies", "lavender", "geranium"] as const)[i]!, r * 2, i === 1 ? h : h * 0.95); }
    }
  }),

  /** A trough hewn from one stone. */
  "stone-trough": define({}, (k, { w, d, h }) => {
    const stone = paint.stone("#aba497");
    const y = h * 0.6;
    const low = 0.13;
    for (const e of [-1, 1]) k.box([e * w * 0.32, 0, 0], [0.16, low, d * 0.8], stone, { turn: [0, 0.03 * e, 0] });
    const [a, b, t] = [w / 2 - 0.006, d / 2 - 0.006, 0.075];
    const outline = (q: number): [number, number][] => Array.from({ length: 20 }, (_, i): [number, number] => { const c = (i / 20) * TURN + PI / 20; const p = 5; const n = (Math.abs(cos(c)) ** p + Math.abs(sin(c)) ** p) ** (-1 / p); return [sin(c) * n * (a - q) * (1 + 0.008 * sin(i * 2.3)), cos(c) * n * (b - q) * (1 + 0.012 * sin(i * 1.7))]; });
    const levels: [number, number][] = [[0.03, low], [0.008, low + 0.05], [0, y - 0.04], [0.012, y], [t - 0.01, y], [t, y - 0.06]];
    const rings = levels.map(([q, high]) => outline(q).map(([x, z], i): At => [x, high + (high === y ? 0.006 * sin(i * 2.9) : 0), z]));
    k.sheet((u, v) => { const j = min(levels.length - 2, Math.floor(v * 5 + 1e-6)); const i = Math.floor(u * 20 + 1e-6); const [s, t2] = [u * 20 - i, v * 5 - j]; const [p, q] = [j, j + 1].map((n) => { const [m, o] = [rings[n]![i % 20]!, rings[n]![(i + 1) % 20]!]; return m.map((c, x) => c + (o[x]! - c) * s); }) as [number[], number[]]; return p.map((c, x) => c + (q[x]! - c) * t2) as unknown as At; }, stone, { parts: [20, 5], size: [2 * (w + d), y * 1.4] });
    k.box([0, y - 0.06, 0], [w - 0.14, 0.012, d - 0.14], paint.soil()); bed(k, [0, y - 0.05, 0], [w - 0.16, d - 0.1], h, ["lavender", "daisies", "blue-grass", "trailing"]);
  }),

  /** A round bag of felt with two handles. */
  "grow-bag": define({ colour: "#5a5f58" }, (k, { w, h }, s) => {
    const felt = paint.fabric(s.colour);
    const r = w / 2 - 0.01;
    const y = h * 0.42;
    k.sheet((u, v) => { const a = u * TURN; const q = r * (0.98 + 0.03 * sin(v * PI) + 0.018 * sin(a * 7 + v * 4)); return [sin(a) * q, v * y * (1 + 0.02 * sin(a * 4)), cos(a) * q]; }, felt, { parts: [32, 4], thickness: 0.008 });
    ring(k, [0, y - 0.01, 0], r * 0.95, 0.012, paint.fabric("#3d423d"), 28);
    for (const e of [-1, 1]) k.tube([[e * r * 0.98, y * 0.72, -0.09], [e * (w / 2 - 0.014), y + 0.03, -0.075], [e * (w / 2 - 0.014), y + 0.03, 0.075], [e * r * 0.98, y * 0.72, 0.09]], 0.014, paint.fabric("#c98a4a"), { sides: 6, curve: 2 });
    k.lathe([0, y - 0.05, 0], [[r * 0.95, 0], [0, 0.025]], paint.soil(), { sides: 20 }); grow(k, [0, y - 0.04, 0], "herbs", r * 1.3, h); k.around(3, r * 0.62, ([x, , z]) => grow(k, [x, y - 0.04, z], "hosta", r * 0.66, y + 0.2));
  }),
};
