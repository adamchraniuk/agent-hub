import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";
import type { Paint } from "../../paints";

const TURN = Math.PI * 2;

/** A straight piece of a sofa around 0 that looks to +z. A side is open, has an arm, or is as high as the back, as in a corner. */
interface Module { long: number; deep: number; high: number; left: "open" | "arm" | "high"; right: "open" | "arm" | "high"; back: boolean }
/** How the frame of a sofa is made. `arm` and `back` are the thickness they take from the seat, `seat` is the height that the cushions lie on. */
interface Body { arm: number; back: number; seat: number; draw: (k: Kit, m: Module) => void }
interface Soft { seat: string; accent: string; thick?: number }

const sidesOf = (m: Module) => ([[-1, m.left], [1, m.right]] as const).filter(([, kind]) => kind !== "open").map(([e, kind]) => ({ e, tall: kind === "high" }));

function dress(k: Kit, m: Module, body: Body, { seat, accent, thick = 0.13 }: Soft) {
  const [l, r] = [m.left === "open" ? 0 : body.arm, m.right === "open" ? 0 : body.arm];
  const inner = m.long - l - r;
  const middle = (l - r) / 2;
  const places = Math.max(1, Math.round(inner / 0.7));
  const each = inner / places;
  const rear = -m.deep / 2 + (m.back ? body.back : 0);
  const soft = paint.fabric(seat);
  const tall = Math.max(0.24, Math.min(0.44, m.high - body.seat - thick + 0.03));
  for (let i = 0; i < places; i++) {
    const x = middle + ((i + 0.5) / places - 0.5) * inner;
    k.cushion([x, body.seat, (m.deep / 2 + rear) / 2 + 0.004], [each - 0.01, thick, m.deep / 2 - rear - 0.008], soft, { puff: 0.08 });
    if (m.back) k.cushion([x, body.seat + thick - 0.015, rear + 0.085], [each - 0.025, tall, 0.14], soft, { turn: [-0.14, 0, 0], puff: 0.03 });
  }
  if (m.back && inner > 1.1) k.cushion([middle + (inner / 2 - 0.24) * (m.right === "open" ? -1 : 1), body.seat + thick, rear + 0.24], [0.4, Math.min(0.36, tall * 0.92), 0.11], paint.fabric(accent), { turn: [-0.35, m.right === "open" ? 0.25 : -0.25, 0], puff: 0.05 });
}

type Layout = "sofa" | "corner" | "suite" | "facing" | "pair" | "horseshoe" | "island";
type Table = (k: Kit, size: [number, number], round?: boolean) => void;

/** Places sofas, armchairs and a table so that together they fill the whole room. */
function arrange(k: Kit, { w, d, h }: { w: number; d: number; h: number }, form: Layout, deep: number, body: Body, soft: Soft, table: Table) {
  const high = h - (body.seat + (soft.thick ?? 0.13) + 0.44 > h - 0.02 ? 0.035 : 0);
  const put = (at: At, turn: number, m: Partial<Module> & { long: number }) => k.within(at, turn, () => { const all: Module = { deep, high, left: "arm", right: "arm", back: true, ...m }; body.draw(k, all); dress(k, all, body, soft); });
  const back = -d / 2 + deep / 2;
  if (form === "sofa") return put([0, 0, 0], 0, { long: w, deep: d });
  if (form === "corner" || form === "horseshoe") {
    const arm = d - deep;
    put([0, 0, back], 0, { long: w, left: "high", right: form === "corner" ? "arm" : "high" });
    put([-w / 2 + deep / 2, 0, deep / 2], Math.PI / 2, { long: arm, left: "arm", right: "open" });
    if (form === "horseshoe") put([w / 2 - deep / 2, 0, deep / 2], -Math.PI / 2, { long: arm, left: "open", right: "arm" });
    const free = w - deep * (form === "corner" ? 1 : 2);
    const size: [number, number] = [Math.min(0.95, free * 0.62), Math.min(0.75, arm * 0.62)];
    return k.within([-w / 2 + deep + free / 2, 0, -d / 2 + deep + arm * 0.52], 0, () => table(k, size));
  }
  if (form === "suite") {
    const chair = 0.76;
    put([0, 0, back], 0, { long: Math.min(w, Math.max(1.5, w - 0.9)) });
    for (const e of [-1, 1]) put([e * (w / 2 - deep / 2), 0, d / 2 - chair / 2], (-e * Math.PI) / 2, { long: chair });
    return k.within([0, 0, d / 2 - chair / 2 - 0.02], 0, () => table(k, [Math.max(0.45, w - deep * 2 - 0.5), 0.55]));
  }
  if (form === "facing") {
    for (const e of [-1, 1]) put([0, 0, e * (d / 2 - deep / 2)], e > 0 ? Math.PI : 0, { long: w });
    return table(k, [w * 0.5, Math.max(0.3, d - deep * 2 - 0.55)]);
  }
  if (form === "pair") {
    const chair = Math.min(0.8, w * 0.38);
    for (const e of [-1, 1]) put([e * (w / 2 - chair / 2), 0, 0], 0, { long: chair, deep: d });
    return k.within([0, 0, d * 0.06], 0, () => table(k, [Math.min(0.5, w - chair * 2 - 0.1), Math.min(0.5, w - chair * 2 - 0.1)], true));
  }
  const pouf = d - deep;
  put([0, 0, back], 0, { long: w, left: "high" });
  k.within([-w / 2 + deep / 2, 0, deep / 2 - 0.001], 0, () => { const m: Module = { long: deep, deep: pouf, high, left: "open", right: "open", back: false }; body.draw(k, m); dress(k, m, body, soft); });
  const free = w - deep;
  k.within([-w / 2 + deep + free / 2, 0, -d / 2 + deep + pouf * 0.55], 0, () => table(k, [Math.min(0.6, free * 0.5), Math.min(0.6, pouf * 0.7)], true));
}

const woven = (colour: string, seat = 0.3): Body => ({
  arm: 0.13, back: 0.13, seat,
  draw: (k, m) => {
    const weave = paint.rattan(colour);
    const foot = 0.04;
    k.box([0, foot, 0], [m.long, seat - foot, m.deep], weave);
    if (m.back) k.box([0, foot, -m.deep / 2 + 0.065], [m.long - 0.004, m.high - foot, 0.13], weave);
    for (const { e, tall } of sidesOf(m)) { const top = tall ? m.high : Math.min(m.high, seat + 0.27); k.box([e * (m.long / 2 - 0.065), foot, 0], [0.13, top - foot, m.deep - 0.004], weave); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (m.long / 2 - 0.06), 0, z * (m.deep / 2 - 0.06)], [0.05, foot, 0.05], paint.metal());
  },
});

/** Square posts and boards. The arms are wide enough for a glass. */
const boarded = (wood: Paint, { wide = 0.13, seat = 0.27 }: { wide?: number; seat?: number } = {}): Body => ({
  arm: wide, back: 0.07, seat,
  draw: (k, m) => {
    const [x, z] = [m.long / 2, m.deep / 2];
    k.box([0, seat - 0.13, z - 0.02], [m.long - 0.01, 0.11, 0.035], wood);
    k.box([0, seat - 0.13, -z + 0.03], [m.long - 0.01, 0.11, 0.035], wood);
    k.deck([0, seat - 0.02, 0], [m.long - 0.02, m.deep - 0.02], { board: 0.095, gap: 0.03, thick: 0.02 }, wood);
    for (const { e, tall } of sidesOf(m)) {
      const top = tall ? m.high : seat + 0.33;
      for (const s of [-1, 1]) k.box([e * (x - wide / 2), 0, s * (z - 0.035)], [0.07, top - 0.03, 0.07], wood);
      k.box([e * (x - wide / 2), top - 0.03, 0], [wide, 0.03, m.deep], wood);
      for (let i = 0; i < 2; i++) k.box([e * (x - wide / 2), seat + 0.04 + (i * (top - seat - 0.07)) / 2, 0], [0.024, (top - seat - 0.07) / 2 - 0.035, m.deep - 0.13], wood);
    }
    for (const e of [-1, 1]) if ((e < 0 ? m.left : m.right) === "open") for (const s of [-1, 1]) k.box([e * (x - 0.05), 0, s * (z - 0.05)], [0.07, seat - 0.02, 0.07], wood);
    if (m.back) {
      const n = 3;
      for (let i = 0; i < n; i++) k.box([0, seat + 0.05 + (i * (m.high - seat - 0.08)) / n, -z + 0.035], [m.long - 0.08, (m.high - seat - 0.08) / n - 0.03, 0.024], wood);
      k.box([0, m.high - 0.03, -z + 0.035], [m.long - (sidesOf(m).length ? 0.02 : 0), 0.028, 0.07], wood);
      const posts = Math.max(2, Math.round(m.long / 0.9) + 1);
      for (let i = 0; i < posts; i++) k.box([(i / (posts - 1) - 0.5) * (m.long - 0.12), seat - 0.1, -z + 0.014], [0.06, m.high - seat + 0.07, 0.026], wood);
    }
  },
});

/** Thin square metal pipe with lamellas in the back and a wooden or metal arm. */
const slim = (colour: string, armTop: Paint | null): Body => ({
  arm: 0.06, back: 0.05, seat: 0.26,
  draw: (k, m) => {
    const pipe = paint.metal(colour);
    const [x, z, t, seat] = [m.long / 2, m.deep / 2, 0.035, 0.26];
    for (const s of [-1, 1]) { k.box([0, seat - 0.06, s * (z - t / 2)], [m.long, 0.055, t], pipe); k.box([s * (x - t / 2), seat - 0.06, 0], [t, 0.055, m.deep - t * 2], pipe); }
    k.slats([-x + 0.03, seat - 0.016, -z + 0.1], [x - 0.03, seat - 0.016, -z + 0.1], [0, 0, (m.deep - 0.2) / 4], 5, [0.05, 0.012], pipe);
    for (const e of [-1, 1]) {
      const kind = e < 0 ? m.left : m.right;
      const top = kind === "open" ? seat - 0.06 : kind === "high" ? m.high : seat + 0.32;
      for (const s of [-1, 1]) k.box([e * (x - t / 2), 0, s * (z - t / 2)], [t, top - (kind === "arm" ? 0.02 : 0), t], pipe);
      if (kind === "arm") k.box([e * (x - 0.035), top - 0.022, 0], [0.07, 0.022, m.deep], armTop ?? pipe);
      if (kind === "high") { k.box([e * (x - t / 2), top - t, 0], [t, t, m.deep - t * 2], pipe); const n = Math.round(m.deep / 0.15); for (let i = 1; i < n; i++) k.box([e * (x - t / 2), seat, -z + (i * m.deep) / n], [0.012, top - seat - t, 0.05], pipe); }
    }
    if (m.back) {
      for (const e of [-1, 1]) k.box([e * (x - t / 2), 0, -z + t / 2], [t, m.high - 0.002, t], pipe);
      k.box([0, m.high - t, -z + t / 2], [m.long - t * 2, t, t], pipe);
      const n = Math.round(m.long / 0.18);
      for (let i = 1; i < n; i++) k.box([-x + (i * m.long) / n, seat, -z + t / 2], [0.05, m.high - seat - t, 0.012], pipe);
    }
  },
});

/** Cords stretched over a pipe frame with rounded corners. */
const corded = (colour: string, cord: string): Body => ({
  arm: 0.07, back: 0.08, seat: 0.27,
  draw: (k, m) => {
    const [pipe, rope] = [paint.metal(colour), paint.ropes(cord)];
    const [x, z, seat, c] = [m.long / 2 - 0.015, m.deep / 2 - 0.015, 0.27, 0.12];
    const arm = Math.min(m.high, seat + 0.3);
    const path: [number, number, number][] = [[-x, z, arm - 0.03], [-x, 0, arm], [-x, -z + c, m.high - 0.05], [-x + c, -z, m.high - 0.015], [x - c, -z, m.high - 0.015], [x, -z + c, m.high - 0.05], [x, 0, arm], [x, z, arm - 0.03]];
    k.tube(path.map(([a, b, y]): At => [a, y, b]), 0.015, pipe, { sides: 6 });
    k.tube(path.map(([a, b]): At => [a, seat - 0.03, b]), 0.015, pipe, { sides: 6 });
    path.slice(1).forEach((q, i) => {
      const p = path[i]!;
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.06));
      for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; const [a, b, y] = [0, 1, 2].map((u) => p[u]! + (q[u]! - p[u]!) * t) as [number, number, number]; k.pole([a, seat - 0.03, b], [a, y, b], 0.011, rope, { sides: 3, open: true }); }
    });
    k.pole([-x, seat - 0.03, z], [x, seat - 0.03, z], 0.015, pipe, { sides: 6 });
    k.box([0, seat - 0.02, 0], [m.long - 0.06, 0.018, m.deep - 0.05], pipe);
    for (const e of [-1, 1]) { k.pole([e * x, 0, z], [e * x, arm - 0.03, z], 0.015, pipe, { sides: 6 }); k.pole([e * (x - 0.04), 0, -z + 0.02], [e * (x - 0.02), seat - 0.03, -z + 0.06], 0.015, pipe, { sides: 6 }); }
  },
});

function pallet(k: Kit, at: At, [x, z]: [number, number], wood: Paint) {
  k.within(at, 0, () => {
    for (const e of [-1, 0, 1]) { for (const f of [-1, 0, 1]) k.box([e * (x / 2 - 0.05), 0.02, f * (z / 2 - 0.05)], [0.1, 0.078, 0.1], wood); k.box([0, 0, e * (z / 2 - 0.05)], [x, 0.02, 0.1], wood); }
    k.deck([0, 0.098, 0], [x, z], { board: 0.12, gap: 0.04, thick: 0.022 }, wood);
  });
}
const palletBody = (wood: Paint): Body => ({
  arm: 0.03, back: 0.1, seat: 0.24,
  draw: (k, m) => {
    for (const y of [0, 0.12]) pallet(k, [0, y, 0], [m.long, m.deep], wood);
    const upright = (long: number) => { for (const x of [-1, 0, 1]) k.box([x * (long / 2 - 0.05), 0, -0.04], [0.1, m.high - 0.24, 0.03], wood); for (let i = 0; i < 4; i++) k.box([0, 0.03 + (i * (m.high - 0.27)) / 4, -0.012], [long, (m.high - 0.27) / 4 - 0.03, 0.022], wood); };
    if (m.back) k.within([0, 0.24, -m.deep / 2 + 0.055], 0, () => upright(m.long));
    for (const { e, tall } of sidesOf(m)) if (tall) k.within([e * (m.long / 2 - 0.055), 0.24, 0], -e * Math.PI / 2, () => upright(m.deep - 0.1));
  },
});

/** Round posts lashed or clamped together: logs, bamboo or scaffold pipe. */
const poles = (kind: "bamboo" | "pipe" | "log", colour: string, plank: string): Body => ({
  arm: 0.1, back: 0.1, seat: 0.27,
  draw: (k, m) => {
    const p = kind === "pipe" ? paint.galvanised(colour) : kind === "log" ? paint.bark(colour) : paint.wood(colour);
    const r = kind === "log" ? 0.055 : kind === "pipe" ? 0.024 : 0.028;
    const ends = kind === "log" ? paint.logEnd() : undefined;
    const [x, z, seat] = [m.long / 2 - r, m.deep / 2 - r, 0.27];
    const joint = (at: At) => { if (kind === "pipe") k.lathe([at[0], at[1] - 0.034, at[2]], [[r + 0.012, 0], [r + 0.012, 0.068]], paint.metal("#5b6165"), { sides: 8 }); else if (kind === "bamboo") k.lathe([at[0], at[1] - 0.026, at[2]], [[r + 0.007, 0], [r + 0.007, 0.052]], paint.ropes("#7b5a3a"), { sides: 6 }); };
    const rail = (a: At, b: At, q = r * 0.92) => k.pole(a, b, q, p, { sides: 7, ends });
    const arm = seat + 0.32;
    for (const e of [-1, 1]) {
      const side = e < 0 ? m.left : m.right;
      if (side === "open") { for (const f of [-1, 1]) k.pole([e * x, 0, f * z], [e * x, seat - 0.03, f * z], r, p, { sides: 8, ends }); rail([e * x, seat - 0.06, -z], [e * x, seat - 0.06, z]); continue; }
      const tall = side === "high" ? m.high - r : arm;
      k.pole([e * x, 0, z], [e * x, tall, z], r, p, { sides: 8, ends });
      k.pole([e * x, 0, -z], [e * x, m.high - 0.002, -z], r, p, { sides: 8, ends });
      rail([e * x, tall - r, -z], [e * x, tall - r, z]); rail([e * x, seat - 0.06, -z], [e * x, seat - 0.06, z]);
      if (kind !== "log") rail([e * x, (seat + tall) / 2, -z], [e * x, (seat + tall) / 2, z], r * 0.7);
      for (const s of [-1, 1]) { joint([e * x, seat - 0.06, s * z]); joint([e * x, tall - r - 0.01, s * z]); }
    }
    for (const s of [-1, 1]) rail([-x, seat - 0.06, s * z], [x, seat - 0.06, s * z]);
    if (m.back) rail([-x, m.high - r * 1.6, -z], [x, m.high - r * 1.6, -z]);
    if (m.back && kind === "bamboo") { const n = Math.round(m.long / 0.16); for (let i = 1; i < n; i++) k.pole([-x + (i * 2 * x) / n, seat - 0.06, -z], [-x + (i * 2 * x) / n, m.high - r * 2, -z], 0.013, p, { sides: 5, open: true }); }
    else if (m.back) rail([-x, (seat + m.high) / 2, -z], [x, (seat + m.high) / 2, -z]);
    k.deck([0, seat - 0.032, 0], [m.long - r * 3, m.deep - r * 2], { board: 0.13, gap: 0.015, thick: 0.03 }, paint.roughWood(plank));
  },
});

/** Blocks with rounded edges: moulded plastic, or foam in outdoor cloth. */
const blocks = (p: Paint, seat: number, side = 0.2): Body => ({
  arm: side, back: side, seat,
  draw: (k, m) => {
    k.cushion([0, 0, 0], [m.long, seat, m.deep], p, { puff: 0 });
    if (m.back) k.cushion([0, 0.02, -m.deep / 2 + side / 2], [m.long, m.high - 0.02, side], p, { puff: 0 });
    for (const { e, tall } of sidesOf(m)) k.cushion([e * (m.long / 2 - side / 2), 0.012, 0], [side, (tall ? m.high : seat + 0.2) - 0.012, m.deep], p, { puff: 0 });
  },
});

/** Built from stone, brick or concrete, with boards to sit on. */
const walled = (kind: "concrete" | "brick" | "gabion", colour: string, wood: string): Body => ({
  arm: 0.03, back: 0.24, seat: 0.33,
  draw: (k, m) => {
    const seat = 0.33;
    const wall = kind === "brick" ? paint.redBrick() : kind === "concrete" ? paint.concrete(colour) : paint.stone(colour);
    const cap = paint.concrete("#cfcbc2");
    if (kind === "gabion") {
      k.box([0, 0, 0], [m.long - 0.08, seat - 0.04, m.deep - 0.08], wall);
      const face = (long: number, z: number, low: number, high: number) => { const n = Math.round(long / 0.16); const rows = Math.max(1, Math.round((high - low) / 0.15)); for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) k.rock([((i + 0.5) / n - 0.5) * (long - 0.02), low + (j * (high - low)) / rows, z], [(long / n) * k.random(1.02, 1.2), ((high - low) / rows) * k.random(1, 1.14), 0.11], wall); };
      face(m.long, m.deep / 2 - 0.06, 0, seat - 0.05);
      if (m.back) { k.box([0, 0, -m.deep / 2 + 0.12], [m.long - 0.06, m.high - 0.04, 0.16], wall); face(m.long, -m.deep / 2 + 0.06, 0, m.high - 0.05); k.box([0, m.high - 0.04, -m.deep / 2 + 0.12], [m.long, 0.04, 0.24], paint.wood(wood)); k.box([0, 0, -m.deep / 2 + 0.003], [m.long, m.high - 0.045, 0.004], paint.wire()); }
      k.box([0, 0, m.deep / 2 - 0.003], [m.long, seat - 0.04, 0.004], paint.wire());
    } else {
      k.box([0, 0, 0.02], [m.long - 0.06, seat - 0.035, m.deep - 0.1], wall);
      if (m.back) { k.box([0, 0, -m.deep / 2 + 0.12], [m.long, m.high - 0.05, 0.22], wall); k.box([0, m.high - 0.05, -m.deep / 2 + 0.12], [m.long, 0.05, 0.24], cap); }
      for (const { e, tall } of sidesOf(m)) if (tall) { k.box([e * (m.long / 2 - 0.12), 0, 0.12], [0.22, m.high - 0.052, m.deep - 0.24], wall); k.box([e * (m.long / 2 - 0.12), m.high - 0.05, 0.12], [0.24, 0.05, m.deep - 0.24], cap); }
    }
    const rear = m.back ? -m.deep / 2 + 0.24 : -m.deep / 2;
    k.deck([0, seat - 0.035, (m.deep / 2 + rear) / 2], [m.long - (sidesOf(m).some((q) => q.tall) ? 0.05 : 0), m.deep / 2 - rear], { board: 0.11, gap: 0.01, thick: 0.035 }, paint.wood(wood));
  },
});

const glassTable = (weave: Paint, high = 0.4): Table => (k, [w, d], round) => {
  if (round) { const r = Math.min(w, d) / 2; k.lathe([0, 0, 0], [[r * 0.94, 0], [r * 0.94, high - 0.012]], weave, { sides: 18 }); k.disc([0, high - 0.02, 0], r * 0.93, 0.01, weave, { sides: 18 }); k.disc([0, high - 0.009, 0], r, 0.009, paint.glass(), { sides: 22 }); return; }
  k.box([0, 0.04, 0], [w - 0.02, high - 0.052, d - 0.02], weave);
  k.box([0, high - 0.01, 0], [w, 0.01, d], paint.glass());
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([x * (w / 2 - 0.06), 0, z * (d / 2 - 0.06)], [0.05, 0.04, 0.05], paint.metal());
};
const boardTable = (wood: Paint, leg: Paint, high = 0.38): Table => (k, [w, d], round) => {
  if (round) { const r = Math.min(w, d) / 2; k.lathe([0, high - 0.03, 0], [[r - 0.006, 0], [r, 0.006], [r, 0.024], [r - 0.006, 0.03], [0, 0.03]], wood, { sides: 20 }); k.around(3, r * 0.72, ([x, , z]) => k.pole([x * 1.15, 0, z * 1.15], [x * 0.7, high - 0.03, z * 0.7], 0.014, leg, { sides: 6 })); return; }
  k.deck([0, high - 0.028, 0], [w, d], { board: 0.1, gap: 0.01, thick: 0.028 }, wood);
  k.legs([0, 0, 0], [w, high - 0.028, d], 0.045, leg, { inset: 0.02 });
  for (const e of [-1, 1]) k.box([0, high - 0.075, e * (d / 2 - 0.045)], [w - 0.1, 0.045, 0.022], leg);
};
const fireTable = (body: Paint, high = 0.42): Table => (k, [w, d]) => {
  k.box([0, 0, 0], [w - 0.1, high - 0.05, d - 0.1], body);
  const rim = Math.min(w, d) * 0.27;
  for (const e of [-1, 1]) { k.box([0, high - 0.05, e * (d / 2 - rim / 2)], [w, 0.05, rim], body); k.box([e * (w / 2 - rim / 2), high - 0.05, 0], [rim, 0.05, d - rim * 2], body); }
  k.box([0, high - 0.049, 0], [w - rim * 2, 0.03, d - rim * 2], paint.gravel("#5a5a5c"));
  for (const x of [-0.12, 0.12]) k.fire([x * w, high - 0.02, 0], Math.min(0.12, d * 0.2), 0.2, { logs: 0, flames: 5 });
};

/** A mattress with rounded edges on a round bed. */
const roundMattress = (k: Kit, y: number, [rx, rz]: [number, number], thick: number, cloth: Paint) => k.lathe([0, y, 0], [[0.94, 0], [0.99, thick * 0.2], [1, thick * 0.5], [0.985, thick * 0.8], [0.93, thick], [0, thick * 1.05]], cloth, { sides: 24, stretch: [rx, rz] });

export const BUILDS = {
  woven: define({ form: "corner" as Layout, colour: "#6d5444", soft: "#e2dccf", accent: "#7f9a86" }, (k, room, s) => arrange(k, room, s.form, 0.82, woven(s.colour), { seat: s.soft, accent: s.accent }, glassTable(paint.rattan(s.colour)))),

  timber: define({ form: "corner" as Layout, colour: "#b98450", painted: false as boolean, soft: "#e6dfd0", accent: "#5f7f86" }, (k, room, s) => { const wood = s.painted ? paint.paintedWood(s.colour) : paint.wood(s.colour); arrange(k, room, s.form, 0.82, boarded(wood), { seat: s.soft, accent: s.accent }, boardTable(wood, wood)); }),

  aluminium: define({ form: "suite" as Layout, colour: "#454b50", top: "#a8713f", soft: "#c9c8c3", accent: "#d9a441", woodenArms: true as boolean }, (k, room, s) => { const wood = paint.wood(s.top); arrange(k, room, s.form, 0.78, slim(s.colour, s.woodenArms ? wood : null), { seat: s.soft, accent: s.accent }, boardTable(s.woodenArms ? wood : paint.metal(s.colour), paint.metal(s.colour))); }),

  corded: define({ form: "suite" as Layout, colour: "#4a4f52", cord: "#8c8a80", soft: "#ece6d9", accent: "#b5654a" }, (k, room, s) => arrange(k, room, s.form, 0.78, corded(s.colour, s.cord), { seat: s.soft, accent: s.accent }, boardTable(paint.wood("#a8713f"), paint.metal(s.colour)))),

  pallets: define({ form: "corner" as Layout, colour: "#c9a271", soft: "#62707a", accent: "#e3c77c" }, (k, room, s) => { const wood = paint.roughWood(s.colour); arrange(k, room, s.form, 0.82, palletBody(wood), { seat: s.soft, accent: s.accent }, (kit, [a, b]) => { for (const y of [0, 0.12]) pallet(kit, [0, y, 0], [a, b], wood); }); }),

  poles: define({ form: "suite" as Layout, kind: "bamboo" as "bamboo" | "pipe" | "log", colour: "#d2ad69", plank: "#b98450", soft: "#ede6d6", accent: "#6f8f62" }, (k, room, s) => arrange(k, room, s.form, 0.8, poles(s.kind, s.colour, s.plank), { seat: s.soft, accent: s.accent }, (kit, [a, b]) => {
    const r = s.kind === "log" ? 0.05 : 0.026;
    const p = s.kind === "pipe" ? paint.galvanised(s.colour) : s.kind === "log" ? paint.bark(s.colour) : paint.wood(s.colour);
    kit.deck([0, 0.37, 0], [a, b], { board: 0.14, gap: 0.008, thick: 0.035 }, paint.roughWood(s.plank));
    for (const x of [-1, 1]) { for (const z of [-1, 1]) kit.pole([x * (a / 2 - 0.07), 0, z * (b / 2 - 0.07)], [x * (a / 2 - 0.07), 0.37, z * (b / 2 - 0.07)], r, p, { sides: 7 }); kit.pole([x * (a / 2 - 0.07), 0.12, -b / 2 + 0.07], [x * (a / 2 - 0.07), 0.12, b / 2 - 0.07], r * 0.8, p, { sides: 6 }); }
  })),

  /** Seats without a frame to be seen: moulded plastic or foam in cloth. */
  blocks: define({ form: "suite" as Layout, foam: false as boolean, colour: "#ecebe6", soft: "#a9b7ba", accent: "#d9a441" }, (k, room, s) => { const p = s.foam ? paint.fabric(s.colour) : paint.plastic(s.colour); arrange(k, room, s.form, 0.86, blocks(p, s.foam ? 0.26 : 0.3), { seat: s.soft, accent: s.accent, thick: s.foam ? 0.15 : 0.11 }, (kit, [a, b], round) => { if (round) kit.lathe([0, 0, 0], [[a * 0.4, 0], [a * 0.46, 0.03], [a * 0.46, 0.33], [a * 0.42, 0.37], [0, 0.37]], p, { sides: 20 }); else { kit.cushion([0, 0, 0], [a, 0.36, b], p, { puff: 0 }); kit.box([0, 0.362, 0], [a * 0.8, 0.012, b * 0.8], paint.wood("#b98450")); } }); }),

  /** A built seat with cushions and a fire or a stone table in the middle. */
  masonry: define({ form: "corner" as Layout, kind: "concrete" as "concrete" | "brick" | "gabion", fire: false as boolean, colour: "#c4c1ba", wood: "#b07a47", soft: "#8b9299", accent: "#e3d6bd" }, (k, room, s) => {
    const p = s.kind === "brick" ? paint.redBrick() : s.kind === "concrete" ? paint.concrete(s.colour) : paint.stone(s.colour);
    arrange(k, room, s.form, 0.86, walled(s.kind, s.colour, s.wood), { seat: s.soft, accent: s.accent, thick: 0.1 }, s.fire ? fireTable(p) : (kit, [a, b]) => { kit.box([0, 0, 0], [a - 0.14, 0.34, b - 0.14], p); kit.deck([0, 0.34, 0], [a, b], { board: 0.12, gap: 0.008, thick: 0.035 }, paint.wood(s.wood)); });
  }),

  /** A corner sofa around a table with a gas fire. */
  "fire-lounge": define({ form: "horseshoe" as Layout, colour: "#7d7c78", body: "#4b4f52", soft: "#d5d0c5", accent: "#a5583f" }, (k, room, s) => arrange(k, room, s.form, 0.8, slim(s.body, null), { seat: s.soft, accent: s.accent }, fireTable(paint.concrete(s.colour)))),

  /** A sofa under its own roof of cloth or lamellas. */
  "roofed-sofa": define({ roof: "cloth" as "cloth" | "lamellas", colour: "#b07a47", cloth: "#eee6d6", soft: "#e6dfd0", accent: "#6f8f8a" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.colour);
    const deep = Math.min(0.85, d - 0.3);
    const long = w - 0.3;
    const body = boarded(wood);
    const m: Module = { long, deep, high: 0.8, left: "arm", right: "arm", back: true };
    k.within([0, 0, -d / 2 + 0.1 + deep / 2], 0, () => { body.draw(k, m); dress(k, m, body, { seat: s.soft, accent: s.accent }); });
    const [x, z0, z1] = [w / 2 - 0.09, -d / 2 + 0.06, d / 2 - 0.1];
    for (const e of [-1, 1]) {
      k.box([e * x, 0, z0], [0.08, h - 0.1, 0.08], wood);
      k.box([e * x, 0, z1], [0.08, h - 0.22, 0.08], wood);
      k.beam([e * x, h - 0.08, -d / 2 + 0.03], [e * x, h - 0.22, d / 2 - 0.03], [0.05, 0.1], wood);
      k.beam([e * x, h - 0.6, z0], [e * x, h - 0.16, z0 + 0.45], [0.045, 0.06], wood);
      k.box([0, e < 0 ? h - 0.2 : h - 0.29, e < 0 ? z0 : z1], [w - 0.1, 0.08, 0.045], wood);
      k.box([e * x, 0.04, 0], [0.05, 0.06, d - 0.2], wood);
    }
    const top = (v: number) => h - 0.03 - 0.14 * v;
    if (s.roof === "cloth") {
      const waves = 4;
      k.sheet((u, v) => [(u - 0.5) * w, top(1 - v) - 0.07 * Math.abs(Math.sin(v * waves * Math.PI)) + 0.028, (0.5 - v) * d], paint.fabric(s.cloth), { parts: [2, 24] });
      for (let i = 0; i <= waves; i++) k.pole([-w / 2 + 0.03, top(1 - i / waves) + 0.012, (0.5 - i / waves) * (d - 0.04)], [w / 2 - 0.03, top(1 - i / waves) + 0.012, (0.5 - i / waves) * (d - 0.04)], 0.014, wood, { sides: 6 });
      k.sheet((u, v) => [(u - 0.5) * w * 0.9, 0.9 + v * (h - 1.12), z0 - 0.045 + 0.012 * Math.sin(u * 40)], paint.fabric(s.cloth), { parts: [28, 1] });
    } else for (let i = 0; i < 12; i++) k.beam([-w / 2, top(i / 11) - 0.006, (i / 11 - 0.5) * (d - 0.09)], [w / 2, top(i / 11) - 0.006, (i / 11 - 0.5) * (d - 0.09)], [0.09, 0.02], wood, 0.45);
  }),

  /** Beds for the day: round with a folding hood, or with posts and curtains, or low. */
  daybed: define({ form: "hood" as "hood" | "curtains" | "low" | "shell", colour: "#7a5f4a", soft: "#ece5d6", cloth: "#d9cdb8", accent: "#6f8f8a" }, (k, { w, d, h }, s) => {
    const soft = paint.fabric(s.soft);
    const accent = paint.fabric(s.accent);
    const pillows = (y: number, z: number, wide: number) => { for (const e of [-1, 1]) { k.cushion([e * wide, y, z], [0.5, 0.4, 0.14], soft, { turn: [-0.5, -e * 0.18, 0], puff: 0.05 }); k.cushion([e * wide * 0.45, y, z + 0.17], [0.38, 0.32, 0.11], accent, { turn: [-0.6, e * 0.12, 0], puff: 0.05 }); } };
    if (s.form === "hood" || s.form === "shell") {
      const weave = paint.rattan(s.colour);
      const [rx, rz] = [w / 2, d / 2];
      k.lathe([0, 0.03, 0], [[0.955, 0], [0.99, 0.12], [0.985, 0.29], [0.93, 0.3], [0, 0.29]], weave, { sides: 28, stretch: [rx, rz] });
      k.around(6, [rx * 0.86, rz * 0.86], (at) => k.box(at, [0.06, 0.04, 0.06], paint.metal()));
      roundMattress(k, 0.32, [rx * 0.9, rz * 0.9], 0.16, soft);
      const arch = (a: number, q = 0.965): At[] => Array.from({ length: 13 }, (_, i): At => { const t = (i / 12) * Math.PI; return [-Math.cos(t) * rx * 0.985 * q, 0.31 + Math.sin(t) * Math.sin(a) * (h - 0.325) * q, -Math.sin(t) * Math.cos(a) * rz * 0.97 * q]; });
      if (s.form === "shell") {
        k.sheet((u, v) => { const t = u * Math.PI; const a = v * 1.28; const y = Math.sin(t) ** 0.7; return [-Math.cos(t) * rx * 0.985, 0.31 + y * Math.sin(a) * (h - 0.33) / Math.sin(1.28), -Math.sin(t) * rz * 0.98 * Math.cos(a * 0.72)]; }, weave, { parts: [18, 8] });
        k.tube(Array.from({ length: 17 }, (_, i): At => { const t = (i / 16) * Math.PI; return [-Math.cos(t) * rx * 0.985, 0.31 + Math.sin(t) ** 0.7 * (h - 0.345), -Math.sin(t) * rz * 0.98 * Math.cos(0.92)]; }), 0.022, weave, { sides: 6 });
      } else {
        const reach = 1.32;
        k.sheet((u, v) => { const t = u * Math.PI; const f = v * 5; const a = v * reach; const sag = 1 - 0.03 * Math.abs(Math.sin(f * Math.PI)); return [-Math.cos(t) * rx * 0.98 * sag, 0.31 + Math.sin(t) * Math.sin(a) * (h - 0.33) * sag / Math.sin(reach), -Math.sin(t) * Math.cos(a) * rz * 0.97 * sag]; }, paint.fabric(s.cloth), { parts: [14, 10] });
        for (let i = 1; i <= 5; i++) k.tube(arch((i / 5) * reach).map(([x, y, z]): At => [x, 0.31 + (y - 0.31) / Math.sin(reach), z]), i === 5 ? 0.015 : 0.008, paint.metal(), { sides: i === 5 ? 6 : 4 });
      }
      pillows(0.47, -rz * 0.3, rx * 0.36);
      return;
    }
    const wood = paint.wood(s.colour);
    if (s.form === "low") {
      k.deck([0, 0.2, 0], [w, d], { board: 0.11, gap: 0.012, thick: 0.035 }, wood);
      k.box([0, 0, 0], [w - 0.4, 0.13, d - 0.4], paint.wood("#5c4433"));
      for (const e of [-1, 1]) { k.box([0, 0.13, e * (d / 2 - 0.12)], [w - 0.1, 0.07, 0.05], wood); k.box([e * (w / 2 - 0.12), 0.13, 0], [0.05, 0.07, d - 0.3], wood); }
      const wide = w * 0.62;
      k.cushion([-w / 2 + wide / 2 + 0.05, 0.236, 0.05], [wide, 0.16, d - 0.2], soft, { puff: 0.03 });
      k.within([-w / 2 + wide / 2 + 0.05, 0.236, -d / 2 + 0.24], [-0.3, 0, 0], () => { for (let i = 0; i < 4; i++) k.box([0, i * ((h - 0.26) / 4), 0], [wide, (h - 0.26) / 4 - 0.012, 0.024], wood); });
      k.lathe([w / 2 - 0.24, 0.236, d / 2 - 0.35], [[0.09, 0], [0.12, 0.08], [0.1, 0.17], [0.085, 0.17], [0.08, 0.02], [0, 0.02]], paint.stone("#d5cbb8"), { sides: 12 });
      k.plant([w / 2 - 0.24, 0.38, d / 2 - 0.35], "grass", { spread: 0.34, height: 0.34 });
      for (const e of [-1, 1]) k.cushion([-w / 2 + wide / 2 + 0.05 + e * wide * 0.24, 0.39, -d / 2 + 0.4], [wide * 0.44, 0.36, 0.13], e < 0 ? soft : accent, { turn: [-0.42, 0, 0], puff: 0.05 });
      return;
    }
    const t = 0.075;
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      k.box([x * (w / 2 - t / 2), 0, z * (d / 2 - t / 2)], [t, h - 0.1, t], wood);
      const [cx, cz] = [x * (w / 2 - t - 0.035), z * (d / 2 - t - 0.035)];
      k.lathe([cx, 0.1, cz], [[0.09, 0], [0.07, 0.6], [0.035, h * 0.5 - 0.1], [0.055, h * 0.5], [0.1, h - 0.25]], paint.fabric(s.cloth), { sides: 9, facets: true });
      k.lathe([cx, h * 0.5 - 0.02, cz], [[0.045, 0], [0.048, 0.05]], accent, { sides: 9 });
    }
    for (const e of [-1, 1]) { k.box([0, h - 0.1, e * (d / 2 - t / 2)], [w, 0.09, t], wood); k.box([e * (w / 2 - t / 2), h - 0.1, 0], [t, 0.09, d - t * 2], wood); k.box([0, 0.16, e * (d / 2 - t / 2)], [w - t * 2, 0.12, 0.04], wood); k.box([e * (w / 2 - t / 2), 0.16, 0], [0.04, 0.12, d - t * 2], wood); }
    k.sheet((u, v) => [(u - 0.5) * (w - 0.02), h - 0.002 - 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), (0.5 - v) * (d - 0.02)], paint.fabric(s.cloth), { parts: [6, 6] });
    k.deck([0, 0.22, 0], [w - t * 2, d - t * 2], { board: 0.12, gap: 0.02, thick: 0.024 }, wood);
    k.cushion([0, 0.245, 0], [w - 0.18, 0.2, d - 0.18], soft, { puff: 0.02 });
    pillows(0.44, -d / 2 + 0.24, w * 0.24);
  }),

  /** Low chairs of wide boards with a fan-shaped back and flat arms. */
  "fan-chairs": define({ seats: 2, table: true as boolean, fire: false as boolean, colour: "#7f9aa3", other: "#7f9aa3" }, (k, { w, d, h }, s) => {
    const chair = (p: Paint, wide: number, deep: number) => {
      const z = (q: number) => (0.5 - q) * deep;
      for (const e of [-1, 1]) {
        k.beam([e * wide * 0.36, 0.33, z(0.04)], [e * wide * 0.36, 0.03, z(0.97)], [0.028, 0.12], p);
        k.box([e * (wide * 0.36 + 0.034), 0, z(0.09)], [0.028, 0.53, 0.09], p);
        k.beam([e * (wide * 0.36 + 0.034), 0, z(0.72)], [e * (wide * 0.36 + 0.034), 0.53, z(0.72)], [0.028, 0.08], p);
        k.slab([[e * (wide * 0.36 - 0.02), 0.555, z(0)], [e * wide * 0.5, 0.555, z(0)], [e * wide * 0.5, 0.555, z(0.35)], [e * wide * 0.44, 0.555, z(0.84)], [e * wide * 0.37, 0.555, z(0.84)]], 0.024, p, { grain: [0, 0, 1] });
      }
      for (let i = 0; i < 6; i++) { const q = 0.03 + i * 0.105; k.box([0, 0.395 - q * 0.32 - (i === 0 ? 0.03 : 0), z(q + 0.03)], [wide * 0.72 + 0.03, 0.02, deep * 0.094], p, { turn: [i === 0 ? 0.9 : -0.3, 0, 0] }); }
      const [low, lean] = [0.16, 0.38];
      const long = (h - low) / Math.cos(lean);
      k.within([0, low, z(1) + long * Math.sin(lean) + 0.02], [-lean, 0, 0], () => {
        for (let i = 0; i < 7; i++) { const u = i - 3; const top = long - u * u * 0.024; const fan = u * wide * 0.018; k.beam([u * wide * 0.088, 0, 0], [u * wide * 0.088 + fan, top, 0], [wide * 0.098, 0.018], p); }
        for (const y of [0.1, 0.45]) k.box([0, y, -0.02], [wide * (y > 0.3 ? 0.78 : 0.68), 0.06, 0.022], p);
      });
    };
    const wide = 0.76;
    if (s.fire) {
      k.stoneRing([0, 0, 0], 0.34, 0.28, [0.17, 0.14, 0.13], paint.stone("#9b968c"));
      k.disc([0, 0.02, 0], 0.3, 0.1, paint.ash(), { sides: 12 });
      k.fire([0, 0.12, 0], 0.22, 0.34, { logs: 5, flames: 6 });
      const deep = 0.86;
      k.around(4, [w / 2 - deep / 2, d / 2 - deep / 2], (at, turn, i) => k.within(at, turn + Math.PI, () => chair(paint.paintedWood(i % 2 ? s.other : s.colour), wide, deep)));
      return;
    }
    const step = (w - wide) / (s.seats - 1);
    for (let i = 0; i < s.seats; i++) k.within([-w / 2 + wide / 2 + i * step, 0, 0], 0, () => chair(paint.paintedWood(i % 2 ? s.other : s.colour), wide, d));
    if (s.table) for (let i = 0; i + 1 < s.seats; i++) k.within([-w / 2 + wide / 2 + (i + 0.5) * step, 0, 0.06], 0, () => { const p = paint.paintedWood(s.colour); const t = Math.max(0.3, step - wide - 0.03); k.deck([0, 0.43, 0], [t, 0.44], { board: 0.085, gap: 0.01, thick: 0.022 }, p); k.legs([0, 0, 0], [t, 0.43, 0.44], [0.028, 0.06], p, { inset: 0.02 }); k.box([0, 0.14, 0], [t - 0.08, 0.02, 0.32], p); });
  }),

  /** Two single chairs with a small table between them, each of its own construction. */
  "easy-chairs": define({ kind: "string" as "string" | "sling" | "rocking" | "dish" | "director" | "peacock" | "metal", colour: "#33383d", cloth: "#d2694a", soft: "#e9e2d3" }, (k, { w, d, h }, s) => {
    const frame = paint.metal(s.colour);
    const wide = Math.min(0.78, w * 0.39);
    const chair = (deep: number) => {
      const [x, z] = [wide / 2, deep / 2];
      if (s.kind === "string") {
        const cord = paint.plastic(s.cloth);
        const n = 26;
        const rim = (i: number): At => { const a = (i / n) * TURN; const up = 0.5 + 0.5 * Math.cos(a); return [Math.sin(a) * (x - 0.012), 0.36 + (h - 0.375) * up ** 1.5, -Math.cos(a) * (z - 0.05) - 0.035]; };
        const low = (i: number): At => { const a = (i / n) * TURN; return [Math.sin(a) * 0.12, 0.23, -Math.cos(a) * 0.1 - 0.02]; };
        k.tube(Array.from({ length: n }, (_, i) => rim(i)), 0.012, frame, { sides: 6, closed: true });
        k.tube(Array.from({ length: 10 }, (_, i) => low((i * n) / 10)), 0.009, frame, { sides: 5, closed: true });
        for (let i = 0; i < n * 2; i++) { const [a, b] = [rim(i / 2), low(i / 2)]; k.tube([a, [(a[0] + b[0]) * 0.54, (a[1] + b[1]) / 2 - 0.09, (a[2] + b[2]) * 0.52], b], 0.0045, cord, { sides: 3 }); }
        for (const e of [-1, 1]) { k.pole([e * x * 0.7, 0, z - 0.02], [e * 0.1, 0.24, 0.06], 0.012, frame, { sides: 6 }); k.pole([e * 0.1, 0.24, 0.06], [e * x * 0.72, 0.42, -z * 0.5], 0.01, frame, { sides: 5 }); }
        k.tube([[0, 0.23, -0.12], [0, 0, -z + 0.03]], 0.012, frame, { sides: 6 }); k.pole([-x * 0.7, 0.012, z - 0.02], [x * 0.7, 0.012, z - 0.02], 0.012, frame, { sides: 6 });
      } else if (s.kind === "sling") {
        const cloth = paint.fabric(s.cloth);
        const corners = { fl: [-x + 0.02, 0.56, z - 0.01], fr: [x - 0.02, 0.56, z - 0.01], bl: [-x + 0.05, h - 0.015, -z + 0.01], br: [x - 0.05, h - 0.015, -z + 0.01] } as const;
        for (const e of [0, 1]) { const f = e ? 1 : -1; k.tube([e ? corners.fr : corners.fl, [f * (x - 0.1), 0.02, -z * 0.6], [-f * (x - 0.1), 0.02, z * 0.55 + e * 0.02], e ? corners.bl : corners.br], 0.011, frame, { sides: 6 }); }
        k.pole([-x + 0.1, 0.02, -z * 0.6], [x - 0.1, 0.02, -z * 0.6], 0.011, frame, { sides: 6 }); k.pole([-x + 0.1, 0.02, z * 0.57], [x - 0.1, 0.02, z * 0.57], 0.011, frame, { sides: 6 });
        k.sheet((u, v) => { const [a, b] = [Math.abs(2 * u - 1), v]; const edge = 0.56 + (h - 0.575) * b ** 1.5; const sag = (1 - a ** 2.2) * (0.52 * Math.sin(Math.min(1, b * 1.25 + 0.18) * Math.PI) ** 0.8) ; return [(u - 0.5) * 2 * (x - 0.02 - 0.03 * b) * (1 - 0.16 * Math.sin(b * Math.PI)), Math.max(0.27, edge - sag * (edge - 0.24) - (1 - a) * 0.05), z - 0.01 - b * (deep - 0.02)]; }, cloth, { parts: [10, 12] });
      } else if (s.kind === "rocking") {
        const wood = paint.wood(s.colour);
        const run = (q: number) => 0.02 + 0.13 * (q / z) ** 2;
        for (const e of [-1, 1]) {
          const a = e * (x - 0.04);
          k.sheet((u, v) => [a + (v - 0.5) * 0.036, run((u - 0.5) * deep * 0.96), (u - 0.5) * deep * 0.96], wood, { parts: [10, 1], thickness: 0.035 });
          k.beam([a, run(z * 0.52), z * 0.52], [a, 0.62, z * 0.46], [0.036, 0.045], wood); k.beam([a, run(-z * 0.4), -z * 0.4], [a, h - 0.02, -z * 0.86], [0.036, 0.045], wood);
          k.beam([a, 0.63, z * 0.6], [a, 0.63, -z * 0.6], [0.065, 0.024], wood); k.beam([a, 0.38, z * 0.48], [a, 0.33, -z * 0.45], [0.026, 0.06], wood);
        }
        for (let i = 0; i < 7; i++) k.box([0, 0.4 - i * 0.008, z * 0.5 - i * z * 0.145], [2 * x - 0.115, 0.018, z * 0.125], wood);
        const at = (y: number) => -z * 0.4 - ((y - 0.12) / (h - 0.14)) * z * 0.46;
        for (const y of [0.46, h - 0.13]) k.box([0, y, at(y)], [2 * x - 0.115, 0.075, 0.024], wood);
        for (let i = 0; i < 6; i++) { const q = (i - 2.5) * ((2 * x - 0.16) / 6); k.beam([q, 0.5, at(0.5)], [q, h - 0.1, at(h - 0.1)], [0.042, 0.014], wood); }
        k.cushion([0, 0.385, 0.02], [2 * x - 0.13, 0.07, z * 1.02], paint.fabric(s.soft), { puff: 0.1 });
      } else if (s.kind === "dish") {
        const weave = paint.rattan(s.colour);
        k.lathe([0, 0, -0.1], [[x * 0.55, 0], [x * 0.5, 0.05], [x * 0.3, 0.16], [x * 0.48, 0.28]], weave, { sides: 14 });
        k.within([0, 0.21, -0.125], [0.42, 0, 0], () => {
          const r = Math.min(x, z / 0.93);
          k.lathe([0, 0, 0], [[r * 0.35, 0.0], [r * 0.7, 0.08], [r * 0.92, 0.21], [r, 0.34], [r * 0.95, 0.35], [r * 0.86, 0.22]], weave, { sides: 18 });
          k.lathe([0, 0.05, 0], [[r * 0.5, 0.03], [r * 0.85, 0.16], [r * 0.93, 0.29], [r * 0.86, 0.36], [r * 0.6, 0.23], [r * 0.3, 0.16], [0, 0.14]], paint.fabric(s.soft), { sides: 18 });
          k.around(8, r * 0.56, ([a, , c]) => k.lathe([a, 0.245, c], [[0.028, 0], [0.02, 0.012], [0, 0.014]], paint.fabric(s.cloth), { sides: 6 }));
        });
      } else if (s.kind === "director") {
        const wood = paint.wood(s.colour);
        for (const f of [-1, 1]) { const q = f * (z - 0.05); k.beam([-x + 0.05, 0.02, q], [x - 0.05, 0.44, q], [0.022, 0.036], wood); k.beam([x - 0.05, 0.02, q - 0.024 * f], [-x + 0.05, 0.44, q - 0.024 * f], [0.022, 0.036], wood); }
        for (const e of [-1, 1]) { const a = e * (x - 0.035); k.box([a, 0, 0], [0.03, 0.026, deep], wood); k.box([a, 0.44, 0], [0.03, 0.03, deep - 0.02], wood); k.box([a, 0.026, z - 0.09], [0.024, 0.62, 0.04], wood); k.box([a, 0.026, -z + 0.1], [0.024, h - 0.03, 0.04], wood); k.box([a, 0.645, 0], [0.065, 0.022, deep - 0.06], wood); }
        const cloth = paint.fabric(s.cloth);
        k.sheet((u, v) => [(u - 0.5) * (2 * x - 0.05), 0.473 - 0.035 * Math.sin(u * Math.PI), (0.5 - v) * (deep - 0.1)], cloth, { parts: [6, 1] });
        k.sheet((u, v) => [(u - 0.5) * (2 * x - 0.036), h - 0.19 + v * 0.19, -z + 0.1 - 0.03 * Math.sin(u * Math.PI) + (0.026 * (Math.abs(u - 0.5) < 0.49 ? -1 : 1)) * 0.5], cloth, { parts: [6, 1] });
      } else if (s.kind === "peacock") {
        const weave = paint.rattan(s.colour);
        k.lathe([0, 0, 0.06], [[x * 0.72, 0], [x * 0.6, 0.1], [x * 0.46, 0.22], [x * 0.68, 0.38], [x * 0.7, 0.4], [0, 0.4]], weave, { sides: 16 });
        const shell = (t: number, q: number): At => { const a = (t - 0.5) * 4.5; const [rx, ry] = [x - 0.02, (h - 0.45) / 2]; const up = 0.42 + ry + Math.cos(a) * ry * q; return [Math.sin(a) * rx * q, up, -z + 0.014 + 0.12 * (1 - q) + 0.22 * Math.abs(Math.sin(a)) ** 3 * q * (1 - (up - 0.42) / (h - 0.4)) + (h - up) * 0.12]; };
        k.sheet((u, v) => shell(u, 1 - v * 0.6), weave, { parts: [16, 4] });
        for (const q of [1, 0.66]) k.tube(Array.from({ length: 17 }, (_, i) => shell(i / 16, q)), q === 1 ? 0.018 : 0.01, weave, { sides: 5 });
        for (let i = 0; i < 9; i++) k.beam([(i - 4) * 0.03, 0.42, -z * 0.35], shell((i + 0.5) / 9, 0.66), [0.014, 0.01], weave);
        for (const e of [-1, 1]) k.tube([[e * x * 0.62, 0.38, z * 0.5], [e * (x - 0.03), 0.62, z * 0.35], [e * (x - 0.02), 0.68, -z * 0.35]], 0.018, weave, { sides: 5, curve: 2 });
        k.cushion([0, 0.39, 0.08], [x * 1.2, 0.09, z * 1.05], paint.fabric(s.soft), { puff: 0.12 });
      } else {
        const p = paint.metal(s.cloth);
        const back = 0.33;
        for (const e of [-1, 1]) k.tube([[e * (x - 0.02), 0.015, -z + 0.12], [e * (x - 0.02), 0.015, z - 0.05], [e * (x - 0.02), 0.32, z - 0.03], [e * (x - 0.02), 0.58, z - 0.09], [e * (x - 0.02), 0.6, -z * 0.5]], 0.017, p, { sides: 7, curve: 3 });
        k.pole([-x + 0.02, 0.015, -z + 0.13], [x - 0.02, 0.015, -z + 0.13], 0.017, p, { sides: 7 });
        k.sheet((u, v) => { const c = Math.abs(2 * u - 1); return [(u - 0.5) * (2 * x - 0.07), 0.38 - 0.06 * v - 0.025 * Math.sin(u * Math.PI) + 0.01 * c, z - 0.1 - v * (deep * 0.62)]; }, p, { parts: [6, 4], thickness: 0.006 });
        for (const [u0, u1] of [[0, 0.32], [0.34, 0.66], [0.68, 1]] as const) k.sheet((u, v) => { const t = u0 + (u1 - u0) * u; const q = Math.abs(2 * t - 1); return [(t - 0.5) * (2 * x - 0.06), back + v * (h - back - 0.09 * q ** 2) , -z * 0.42 - v * (z * 0.56) + 0.05 * q * q]; }, p, { parts: [3, 6], thickness: 0.006 });
        for (const e of [-1, 1]) k.beam([e * (x - 0.02), 0.45, -z * 0.45], [e * (x - 0.05), 0.45, -z * 0.55], [0.02, 0.05], p);
      }
    };
    const turn = s.kind === "director" ? 0.2 : 0;
    const deep = (d - wide * Math.sin(turn)) / Math.cos(turn);
    for (const e of [-1, 1]) k.within([e * (w / 2 - (wide * Math.cos(turn) + deep * Math.sin(turn)) / 2), 0, 0], -e * turn, () => chair(deep));
    const r = Math.min(0.24, (w - wide * 2) / 2 - 0.02);
    const wooden = s.kind === "rocking" || s.kind === "director";
    const p = wooden ? paint.wood(s.colour) : s.kind === "peacock" || s.kind === "dish" ? paint.rattan(s.colour) : s.kind === "metal" ? paint.metal(s.cloth) : frame;
    k.within([0, 0, 0.05], 0, () => { k.lathe([0, 0.42, 0], [[r - 0.01, 0], [r, 0.008], [r, 0.022], [r - 0.01, 0.028], [0, 0.028]], p, { sides: 18 }); k.around(3, r * 0.8, ([x, , z]) => k.pole([x, 0, z], [x * 0.6, 0.42, z * 0.6], 0.012, p, { sides: 5 })); });
  }),

  /** Soft things on the ground around a low table. */
  floor: define({ kind: "beanbags" as "beanbags" | "cushions" | "tyres", colour: "#d08a4a", other: "#5f8f8c", table: "#b98450", rug: "#d9cdb3" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.table);
    if (s.kind !== "tyres") { k.lathe([0, 0, 0], [[1, 0], [1, 0.012], [0, 0.012]], paint.fabric(s.rug), { sides: 28, stretch: [w / 2, d / 2] }); k.lathe([0, 0.012, 0], [[0.86, 0], [0.86, 0.003], [0.78, 0.003]], paint.fabric(s.other), { sides: 28, stretch: [w / 2, d / 2] }); }
    if (s.kind === "beanbags") {
      const r = Math.min(0.46, w * 0.22);
      k.around(3, [w / 2 - r - 0.03, d / 2 - r - 0.03], (at, turn, i) => k.within([at[0], 0.012, at[2]], turn + Math.PI, () => k.sheet((u, v) => {
        const [a, b] = [u * TURN, v * Math.PI];
        const y = (1 - Math.cos(b)) / 2;
        const front = Math.max(0, Math.cos(a));
        const q = Math.sin(b) ** 0.6 * r * (1.04 - 0.5 * y ** 1.5) * (1 + 0.02 * Math.sin(a * 6) * y);
        return [Math.sin(a) * q, y * (h - 0.012) - 0.2 * front * Math.sin(y * Math.PI) ** 2, Math.cos(a) * q - r * 0.42 * y ** 1.6];
      }, paint.fabric(i === 1 ? s.other : s.colour), { parts: [18, 9] })), Math.PI);
      k.lathe([0, 0.012, 0], [[0.19, 0], [0.24, 0.2], [0.27, 0.27], [0, 0.27]], wood, { sides: 16 });
      return;
    }
    if (s.kind === "cushions") {
      const tw = w * 0.36;
      k.box([0, 0.24, 0], [tw, 0.035, d * 0.34], wood);
      for (const e of [-1, 1]) { k.box([e * (tw / 2 - 0.05), 0.012, 0], [0.045, 0.23, d * 0.3], wood); k.box([0, 0.17, e * d * 0.13], [tw - 0.12, 0.06, 0.02], wood); }
      k.lathe([0, 0.275, 0], [[0.05, 0], [0.085, 0.04], [0.07, 0.11], [0.03, 0.14], [0.035, 0.16], [0, 0.18]], paint.metal("#b5893f"), { sides: 12 });
      k.tube([[0.07, 0.36, 0], [0.12, 0.38, 0], [0.13, 0.43, 0]], 0.009, paint.metal("#b5893f"), { sides: 5 });
      for (const e of [-1, 1]) k.lathe([e * 0.17, 0.275, 0.06], [[0.018, 0], [0.03, 0.05], [0.026, 0.05], [0.014, 0.01], [0, 0.01]], paint.glass("#7fb3a8"), { sides: 8 });
      const long = w * 0.62;
      for (const c of [-1, 0, 1]) { k.cushion([c * long * 0.335, 0.014, -d / 2 + 0.38], [long / 3 - 0.01, 0.16, 0.6], paint.fabric(s.colour)); k.cushion([c * long * 0.335, 0.16, -d / 2 + 0.16], [long / 3 - 0.03, h - 0.17, 0.17], paint.fabric(c ? s.colour : s.other), { turn: [-0.1, 0, 0], puff: 0.05 }); }
      for (const e of [-1, 1]) for (const z of [-0.02, 0.27]) k.cushion([e * (w / 2 - 0.36), 0.014, z * d], [0.5, 0.17, 0.48], paint.fabric(z > 0 === e > 0 ? s.other : s.colour), { turn: [0, e * 0.15 * (z > 0 ? 1 : 0), 0], puff: 0.2 });
      return;
    }
    const tyre = (at: At, r: number, high: number, rope: Paint | null) => {
      k.lathe(at, [[r * 0.62, 0], [r * 0.9, 0.012], [r, high * 0.25], [r, high * 0.75], [r * 0.9, high - 0.012], [r * 0.62, high]], rope ?? paint.rubber("#3a3a3c"), { sides: 20 });
      if (!rope) k.around(10, r, ([x, , z], turn) => k.box([at[0] + x * 0.995, at[1] + high * 0.24, at[2] + z * 0.995], [r * 0.2, high * 0.52, 0.02], paint.rubber("#4a4a4c"), { turn: [0, turn, 0] }));
    };
    const r = Math.min(0.32, w * 0.17);
    tyre([0, 0, 0], r, 0.19, null); tyre([0, 0.19, 0], r, 0.19, null);
    k.disc([0, 0.38, 0], r * 1.1, 0.03, wood, { sides: 22 });
    k.around(4, [w / 2 - r, d / 2 - r], (at, turn, i) => {
      tyre(at, r, 0.21, null);
      k.lathe([at[0], 0.21, at[2]], [[r * 0.85, 0], [r * 0.93, 0.05], [r * 0.85, 0.1], [0, 0.12]], paint.fabric(i % 2 ? s.other : s.colour), { sides: 16 });
      k.within([at[0], 0, at[2]], turn + Math.PI, () => k.sheet((u, v) => { const a = (u - 0.5) * 2.2; const q = r * (0.97 - 0.05 * v); return [Math.sin(a) * q, 0.18 + v * (h - 0.18), -Math.cos(a) * q]; }, paint.rubber("#3a3a3c"), { parts: [6, 2], thickness: 0.03 }));
    });
  }),

  /** A sofa in bent and scrolled iron. */
  iron: define({ form: "suite" as Layout, colour: "#3f4a44", soft: "#e9e1cf", accent: "#a5654f" }, (k, room, s) => {
    const iron = paint.metal(s.colour);
    const body: Body = {
      arm: 0.05, back: 0.06, seat: 0.3,
      draw: (kit, m) => {
        const [x, z, seat] = [m.long / 2 - 0.02, m.deep / 2 - 0.02, 0.3];
        const n = Math.max(1, Math.round(m.long / 0.56));
        kit.tube(Array.from({ length: 9 }, (_, i): At => { const u = i / 8; return [-x + u * 2 * x, m.high - 0.014 - 0.12 * (1 - Math.sin(u * Math.PI)), -z]; }), 0.014, iron, { sides: 5 });
        const curl = (cx: number, cy: number, e: number, r: number, zz: number, along: boolean) => kit.tube(Array.from({ length: 7 }, (_, i): At => { const a = i * 0.95 - 0.9; const q = r * (1 - i * 0.11); const [p, y] = [e * Math.cos(a) * q, cy + Math.sin(a) * q]; return along ? [cx + p, y, zz] : [cx, y, zz + p]; }), 0.008, iron, { sides: 3 });
        for (let i = 0; i < n; i++) { const cx = -x + ((i + 0.5) * 2 * x) / n; for (const e of [-1, 1]) curl(cx + e * 0.085, (seat + m.high) / 2 + 0.02, e, 0.078, -z, true); }
        for (let i = 0; i <= n; i++) { const u = i / n; kit.pole([-x + u * 2 * x, seat - 0.02, -z], [-x + u * 2 * x, m.high - 0.014 - 0.12 * (1 - Math.sin(u * Math.PI)), -z], 0.009, iron, { sides: 4, open: true }); }
        for (const f of [-1, 1]) { kit.pole([-x, seat - 0.02, f * z], [x, seat - 0.02, f * z], 0.012, iron, { sides: 5 }); kit.pole([f * x, seat - 0.02, -z], [f * x, seat - 0.02, z], 0.012, iron, { sides: 5 }); }
        kit.slats([-x, seat - 0.014, -z + 0.12], [x, seat - 0.014, -z + 0.12], [0, 0, (2 * z - 0.24) / 3], 4, [0.04, 0.008], iron);
        for (const { e } of sidesOf(m)) { kit.tube([[e * x, m.high - 0.3, -z], [e * x, seat + 0.33, -z * 0.2], [e * x, seat + 0.3, z * 0.8], [e * x, seat + 0.18, z], [e * x, seat - 0.02, z * 0.92], [e * x, 0, z]], 0.013, iron, { sides: 5 }); curl(e * x, seat + 0.15, 1, 0.1, 0.02, false); kit.pole([e * x, 0, -z], [e * x, seat, -z], 0.013, iron, { sides: 5 }); }
      },
    };
    arrange(k, room, s.form, 0.74, body, { seat: s.soft, accent: s.accent, thick: 0.1 }, (kit, [a, b]) => { kit.box([0, 0.4, 0], [a, 0.01, b], paint.glass()); kit.tube([[-a / 2, 0.39, -b / 2], [a / 2, 0.39, -b / 2], [a / 2, 0.39, b / 2], [-a / 2, 0.39, b / 2]], 0.012, iron, { sides: 5, closed: true }); for (const x of [-1, 1]) for (const z of [-1, 1]) kit.tube([[x * (a / 2 - 0.01), 0.39, z * (b / 2 - 0.01)], [x * (a / 2 - 0.09), 0.2, z * (b / 2 - 0.09)], [x * (a / 2 - 0.02), 0, z * (b / 2 - 0.02)]], 0.011, iron, { sides: 5, curve: 2 }); });
  }),
};
