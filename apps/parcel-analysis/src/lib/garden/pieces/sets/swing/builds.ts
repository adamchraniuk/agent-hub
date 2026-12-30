import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";

const SEAT = 0.42;
const SIDES = [-1, 1] as const;

interface Hanging { seat: string; chain?: boolean }

function line(k: Kit, from: At, to: At, chain = false) {
  if (chain) k.chain(from, to, paint.chains()); else k.rope(from, to, paint.ropes(), { radius: 0.012 });
}

function hook(k: Kit, [x, y, z]: At) {
  k.pole([x, y + 0.05, z], [x, y - 0.05, z], 0.011, paint.galvanised(), { sides: 6 });
}

/** A seat of its own frame: `at` is where it hangs from, `long` how far down it is. */
function plankSeat(k: Kit, at: At, long: number, { seat, chain = false }: Hanging) {
  const y = at[1] - long;
  for (const s of SIDES) {
    const [top, low]: [At, At] = [[at[0] + s * 0.25, at[1], at[2]], [at[0] + s * 0.23, y + 0.03, at[2]]];
    line(k, top, low, chain);
    k.lathe([low[0], y - 0.045, low[2]], [[0, 0], [0.022, 0.012], [0.022, 0.03], [0, 0.045]], chain ? paint.galvanised() : paint.ropes(), { sides: 6 });
    hook(k, top);
    k.box([at[0] + s * 0.17, y - 0.028, at[2]], [0.035, 0.028, 0.17], paint.paintedWood(seat));
  }
  for (const s of SIDES) k.beam([at[0] - 0.27, y + 0.014, at[2] + s * 0.051], [at[0] + 0.27, y + 0.014, at[2] + s * 0.051], [0.096, 0.028], paint.paintedWood(seat));
}

/** A strap of rubber that bends under the one who sits. */
function beltSeat(k: Kit, at: At, long: number, { seat, chain = true }: Hanging) {
  const y = at[1] - long;
  for (const s of SIDES) {
    line(k, [at[0] + s * 0.25, at[1], at[2]], [at[0] + s * 0.235, y + 0.13, at[2]], chain);
    hook(k, [at[0] + s * 0.25, at[1], at[2]]);
    k.box([at[0] + s * 0.235, y + 0.085, at[2]], [0.022, 0.05, 0.13], paint.galvanised());
  }
  k.sheet((u, v) => [at[0] + (u - 0.5) * 0.46, y + 0.11 * (2 * u - 1) ** 2, at[2] + (0.5 - v) * 0.15], paint.plastic(seat), { parts: [8, 1], thickness: 0.014 });
}

/** A bucket with a high back and a bar, for the smallest. */
function babySeat(k: Kit, at: At, long: number, { seat, chain = false }: Hanging) {
  const y = at[1] - long;
  const [x, , z] = at;
  const shell = paint.plastic(seat);
  k.cushion([x, y - 0.02, z], [0.34, 0.05, 0.3], shell, { puff: 0 });
  k.cushion([x, y + 0.01, z - 0.14], [0.34, 0.33, 0.04], shell, { turn: [-0.14, 0, 0], puff: 0 });
  for (const s of SIDES) {
    k.cushion([x + s * 0.16, y + 0.01, z], [0.035, 0.17, 0.28], shell, { puff: 0 });
    line(k, [x + s * 0.2, at[1], z], [x + s * 0.18, y + 0.52, z], chain);
    line(k, [x + s * 0.18, y + 0.52, z], [x + s * 0.17, y + 0.15, z + 0.13], chain);
    line(k, [x + s * 0.18, y + 0.52, z], [x + s * 0.15, y + 0.3, z - 0.17], chain);
    hook(k, [x + s * 0.2, at[1], z]);
  }
  k.pole([x - 0.18, y + 0.2, z + 0.13], [x + 0.18, y + 0.2, z + 0.13], 0.022, paint.plastic("#f0ead8"));
  k.pole([x, y, z + 0.13], [x, y + 0.2, z + 0.13], 0.022, paint.plastic("#f0ead8"));
}

function discSeat(k: Kit, at: At, long: number, { seat }: Hanging) {
  const y = at[1] - long;
  hook(k, at);
  k.rope(at, [at[0], y - 0.05, at[2]], paint.ropes(), { radius: 0.017, sides: 7 });
  k.lathe([at[0], y - 0.03, at[2]], [[0, 0], [0.13, 0], [0.155, 0.015], [0.155, 0.035], [0.13, 0.05], [0, 0.045]], paint.paintedWood(seat), { sides: 18 });
  for (const q of [-0.075, 0.03]) k.lathe([at[0], y + q, at[2]], [[0, 0], [0.036, 0.015], [0.036, 0.035], [0, 0.05]], paint.ropes(), { sides: 8 });
}

function rings(k: Kit, at: At, { seat }: Hanging) {
  for (const s of SIDES) {
    const p: At = [at[0] + s * 0.21, at[1], at[2]];
    hook(k, p);
    k.rope(p, [p[0], 1.36, p[2]], paint.ropes(), { radius: 0.011 });
    k.tube(Array.from({ length: 12 }, (_, i): At => { const a = (i / 12) * Math.PI * 2; return [p[0] + Math.sin(a) * 0.085, 1.27 + Math.cos(a) * 0.085, p[2]]; }), 0.014, paint.paintedWood(seat), { closed: true });
  }
}

function trapeze(k: Kit, at: At, { seat }: Hanging) {
  for (const s of SIDES) { hook(k, [at[0] + s * 0.25, at[1], at[2]]); k.rope([at[0] + s * 0.25, at[1], at[2]], [at[0] + s * 0.25, 1.17, at[2]], paint.ropes(), { radius: 0.011 }); }
  k.pole([at[0] - 0.3, 1.18, at[2]], [at[0] + 0.3, 1.18, at[2]], 0.02, paint.paintedWood(seat), { sides: 10 });
}

function climbingRope(k: Kit, at: At) {
  hook(k, at);
  k.rope(at, [at[0], 0.22, at[2]], paint.ropes(), { radius: 0.018, sides: 7 });
  for (let y = 0.2; y < at[1] - 0.35; y += 0.32) k.lathe([at[0], y, at[2]], [[0, 0], [0.04, 0.02], [0.04, 0.05], [0, 0.07]], paint.ropes(), { sides: 8 });
}

function ropeLadder(k: Kit, at: At, { seat }: Hanging) {
  for (const s of SIDES) { hook(k, [at[0] + s * 0.17, at[1], at[2]]); k.rope([at[0] + s * 0.17, at[1], at[2]], [at[0] + s * 0.17, 0.25, at[2]], paint.ropes(), { radius: 0.011 }); }
  for (let y = 0.3; y < at[1] - 0.2; y += 0.3) k.pole([at[0] - 0.21, y, at[2]], [at[0] + 0.21, y, at[2]], 0.017, paint.paintedWood(seat));
}

/** A tyre that lies flat on three chains. */
function tyreSeat(k: Kit, at: At, long: number) {
  const y = at[1] - long;
  const joint: At = [at[0], at[1] - 0.3, at[2]];
  hook(k, at);
  k.chain(at, joint, paint.chains());
  k.lathe([at[0], y - 0.09, at[2]], [[0.17, 0.02], [0.27, 0], [0.33, 0.03], [0.345, 0.09], [0.33, 0.15], [0.27, 0.18], [0.17, 0.16], [0.18, 0.12], [0.24, 0.09], [0.18, 0.06], [0.17, 0.02]], paint.rubber("#3a3b3c"), { sides: 22 });
  k.around(3, 0.27, ([x, , z]) => { k.chain(joint, [at[0] + x, y + 0.085, at[2] + z], paint.chains()); k.pole([at[0] + x, y + 0.07, at[2] + z], [at[0] + x, y + 0.115, at[2] + z], 0.022, paint.galvanised(), { sides: 6 }); });
}

/** Two small seats face to face on one bar. */
function gondola(k: Kit, at: At, { seat }: Hanging) {
  const pipe = paint.metal("#f0ead8");
  const y = 0.3;
  const [x, top] = at;
  k.pole([x, y, -0.52], [x, y, 0.52], 0.02, pipe);
  k.pole([x, y, 0], [x, y + 0.3, 0], 0.018, pipe);
  for (const s of SIDES) {
    k.tube([[x + s * 0.2, top, 0], [x + s * 0.2, y + 0.32, 0], [x + s * 0.12, y + 0.14, 0], [x, y, 0]], 0.016, pipe, { sides: 6, curve: 2 });
    hook(k, [x + s * 0.2, top, 0]);
    k.cushion([x, y + 0.02, s * 0.4], [0.32, 0.04, 0.26], paint.plastic(seat), { puff: 0 });
    k.cushion([x, y + 0.04, s * 0.53], [0.32, 0.26, 0.035], paint.plastic(seat), { turn: [s * 0.18, 0, 0], puff: 0 });
    k.pole([x - 0.16, y + 0.3, s * 0.14], [x + 0.16, y + 0.3, s * 0.14], 0.015, pipe);
    k.pole([x, y, s * 0.17], [x, y + 0.3, s * 0.14], 0.015, pipe);
    k.pole([x - 0.16, y - 0.12, s * 0.16], [x + 0.16, y - 0.12, s * 0.16], 0.015, pipe);
    k.pole([x, y, s * 0.16], [x, y - 0.12, s * 0.16], 0.015, pipe);
  }
}

/** A piece of a trunk that hangs level. */
function logSeat(k: Kit, at: At, long: number, wide = 0.7) {
  const y = at[1] - long;
  for (const s of SIDES) {
    hook(k, [at[0] + s * wide * 0.36, at[1], at[2]]);
    k.rope([at[0] + s * wide * 0.36, at[1], at[2]], [at[0] + s * wide * 0.36, y, at[2]], paint.ropes(), { radius: 0.015 });
    k.tube(Array.from({ length: 10 }, (_, i): At => { const a = (i / 10) * Math.PI * 2; return [at[0] + s * wide * 0.36, y - 0.08 + Math.cos(a) * 0.105, at[2] + Math.sin(a) * 0.105]; }), 0.014, paint.ropes(), { closed: true, sides: 5 });
  }
  k.pole([at[0] - wide / 2, y - 0.08, at[2]], [at[0] + wide / 2, y - 0.08, at[2]], 0.095, paint.bark(), { sides: 12, ends: paint.logEnd() });
}

function nestSeat(k: Kit, at: At, radius: number, { ring, net }: { ring: string; net: string }, hang = 0.72) {
  const [x0, top, z0] = at;
  const y = 0.45;
  const circle = (count: number, r: number, level: number) => Array.from({ length: count }, (_, i): At => { const a = (i / count) * Math.PI * 2; return [x0 + Math.sin(a) * r, level, z0 + Math.cos(a) * r]; });
  k.tube(circle(20, radius, y), 0.042, paint.fabric(ring), { sides: 8, closed: true });
  for (let i = 0; i < 20; i++) {
    const a = ((i + 0.5) / 20) * Math.PI * 2;
    k.within([x0 + Math.sin(a) * radius, y, z0 + Math.cos(a) * radius], a, () => k.box([0, -0.046, 0], [0.018, 0.092, 0.092], paint.ropes(net)));
  }
  const cord = paint.ropes(net);
  for (const q of [0.32, 0.62, 0.86]) k.tube(circle(16, radius * q, y - 0.09 * (1 - q * q)), 0.008, cord, { sides: 4, closed: true });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    k.rope([x0 + Math.sin(a) * radius, y, z0 + Math.cos(a) * radius], [x0 - Math.sin(a) * radius, y, z0 - Math.cos(a) * radius], cord, { radius: 0.008, sag: 0.09, sides: 4, parts: 8 });
  }
  for (const side of SIDES) {
    const from: At = [x0 + side * (radius * hang + (hang ? 0.06 : 0)), top - 0.06, z0];
    if (hang || side > 0) {
      k.pole([from[0], top + 0.03, z0], from, 0.012, paint.galvanised(), { sides: 6 });
      k.lathe([from[0], from[1] - 0.03, z0], [[0, 0], [0.02, 0.012], [0.02, 0.035], [0, 0.045]], paint.galvanised(), { sides: 8 });
    }
    for (const z of SIDES) k.rope(from, [x0 + side * radius * 0.74, y + 0.03, z0 + z * radius * 0.68], cord, { radius: 0.011 });
  }
}

const ROOM: Record<string, number> = { plank: 0.75, belt: 0.75, baby: 0.62, disc: 0.55, rings: 0.65, trapeze: 0.75, rope: 0.42, ladder: 0.6, tyre: 0.95, gondola: 0.75, log: 0.95, nest: 1.35 };

/** Hangs what the words of `items` name side by side between -span / 2 and span / 2. */
function hangAll(k: Kit, items: string, beam: number, span: number, look: Hanging) {
  const all = items.split(" ");
  const need = all.reduce((sum, name) => sum + (ROOM[name] ?? 0.75), 0);
  let x = -span / 2;
  for (const name of all) {
    const own = ((ROOM[name] ?? 0.75) / need) * span;
    const at: At = [x + own / 2, beam, 0];
    x += own;
    const long = Math.max(0.3, beam - SEAT);
    if (name === "belt") beltSeat(k, at, long, look);
    else if (name === "baby") babySeat(k, at, long, look);
    else if (name === "disc") discSeat(k, at, long, look);
    else if (name === "rings") rings(k, at, look);
    else if (name === "trapeze") trapeze(k, at, look);
    else if (name === "rope") climbingRope(k, at);
    else if (name === "ladder") ropeLadder(k, at, look);
    else if (name === "tyre") tyreSeat(k, at, long);
    else if (name === "gondola") gondola(k, at, look);
    else if (name === "log") logSeat(k, at, long, Math.min(0.75, own * 0.85));
    else if (name === "nest") nestSeat(k, at, Math.min(0.5, own * 0.38), { ring: look.seat, net: "#2e3437" });
    else plankSeat(k, at, long, look);
  }
}

interface BenchLook { wide: number; deep: number; seat?: number; back?: number; wood: string; stand?: boolean; cloth?: string; painted?: boolean; heart?: boolean }

/** A wooden bench without legs. The points it hangs from are returned: the ends of its arms and of its back. */
function swingBench(k: Kit, { wide, deep, seat = 0.42, back = 0.5, wood, stand = false, cloth, painted = false, heart = false }: BenchLook): At[] {
  const board = painted ? paint.paintedWood(wood) : paint.wood(wood);
  const x = wide / 2;
  const lean = 0.22;
  for (const s of [-1, 0, 1]) k.beam([s * (x - 0.06), seat - 0.055, -deep / 2 - 0.03], [s * (x - 0.06), seat - 0.055, deep / 2 - 0.02], [0.04, 0.06], board);
  k.deck([0, seat - 0.025, 0.01], [wide, deep], { board: 0.075, gap: 0.012, thick: 0.024 }, board);
  k.within([0, seat, -deep / 2 + 0.01], [-lean, 0, 0], () => {
    for (const s of [-1, 0, 1]) if (!stand || s) k.box([s * (x - 0.06), -0.08, -0.03], [0.045, back + 0.08, 0.035], board);
    if (stand) {
      k.box([0, 0.03, 0], [wide, 0.05, 0.03], board);
      const count = Math.round((wide - 0.1) / 0.105);
      k.slats([-x + 0.1, 0.08, 0], [-x + 0.1, back - 0.05, 0], [(wide - 0.2) / (count - 1), 0, 0], count, [0.055, 0.016], board);
    } else k.wall([-x, 0.04, 0], [x, 0.04, 0], back - 0.1, { board: 0.085, gap: 0.016, thick: 0.02, lie: true }, board);
    if (heart) k.slab([...Array.from({ length: 9 }, (_, i): At => { const t = i / 8; return [-x + wide * t, back - 0.05 + 0.13 * Math.sin(t * Math.PI), 0.004]; }), [x, back - 0.06, 0.004], [-x, back - 0.06, 0.004]], 0.03, board);
    else k.box([0, back - 0.055, 0.003], [wide + 0.02, 0.055, 0.04], board);
  });
  for (const s of SIDES) {
    k.beam([s * (x - 0.03), seat - 0.05, deep / 2 - 0.05], [s * (x - 0.03), seat + 0.22, deep / 2 - 0.05], [0.045, 0.045], board);
    k.beam([s * (x - 0.03), seat + 0.232, deep / 2 + 0.01], [s * (x - 0.03), seat + 0.232, -deep / 2 - 0.05], [0.07, 0.025], board);
  }
  if (cloth) {
    const each = wide - 0.14;
    const n = wide > 1.3 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const c = ((i + 0.5) / n - 0.5) * each;
      k.cushion([c, seat, 0.03], [each / n - 0.01, 0.08, deep - 0.06], paint.fabric(cloth));
      k.cushion([c, seat + 0.08, -deep / 2 + 0.07], [each / n - 0.01, 0.38, 0.08], paint.fabric(cloth), { turn: [-lean - 0.04, 0, 0], puff: 0.03 });
    }
  }
  return SIDES.flatMap((s): At[] => [[s * (x + 0.012), seat + 0.21, deep / 2 - 0.05], [s * (x + 0.012), seat + 0.25, -deep / 2 - 0.06]]);
}

/** Four chains from a bench up to a beam that runs along x at the height `top`. */
function hangBench(k: Kit, ends: At[], top: number, rope = false, spread = 0.03) {
  for (const [x, y, z] of ends) {
    const up: At = [x + Math.sign(x) * 0.02, top, Math.sign(z) * spread];
    if (rope) k.rope([x, y, z], up, paint.ropes(), { radius: 0.012 }); else k.chain([x, y, z], up, paint.chains());
    k.pole([x - Math.sign(x) * 0.03, y, z], [x + Math.sign(x) * 0.02, y, z], 0.012, paint.galvanised(), { sides: 6 });
  }
}

/** Two pairs of leaning legs that take a beam between them, of squared timber. */
function squareLegs(k: Kit, x: number, h: number, d: number, post: number, wood: ReturnType<typeof paint.wood>, bar = 0.32, inner = 0) {
  const foot = d / 2 - post / 2;
  for (const z of SIDES) {
    k.beam([x, 0, z * foot], [x - inner, h - 0.02, z * post * 0.98], [post, post], wood);
    k.beam([x, 0, z * foot], [x, 0.05, z * (foot - 0.015)], [post + 0.012, post + 0.012], paint.galvanised());
  }
  const reach = foot + (post - foot) * bar;
  k.beam([x - Math.sign(x) * (post / 2 + 0.014), h * bar, -reach - 0.05], [x - Math.sign(x) * (post / 2 + 0.014), h * bar, reach + 0.05], [0.028, 0.1], wood);
}

/** Legs of bent pipe under a pipe. Returns the underside of the beam. */
function pipeFrame(k: Kit, { w, d, h }: { w: number; d: number; h: number }, colour: string, r = 0.035, bar = 0.33) {
  const pipe = paint.metal(colour);
  const x = w / 2 - r - 0.03;
  const foot = d / 2 - r;
  const beam = h - r;
  k.pole([-x + 0.12, beam, 0], [x - 0.12, beam, 0], r, pipe, { sides: 10 });
  for (const side of SIDES) {
    k.tube([[side * x, 0, foot], [side * (x - 0.1), h * 0.72, d * 0.17], [side * (x - 0.14), beam - 0.01, 0.05], [side * (x - 0.14), beam - 0.01, -0.05], [side * (x - 0.1), h * 0.72, -d * 0.17], [side * x, 0, -foot]], r * 0.92, pipe, { sides: 9, curve: 4 });
    if (bar) k.tube([[side * (x - 0.045), h * bar, foot * 0.76], [side * (x - 0.045), h * bar, -foot * 0.76]], r * 0.6, pipe, { sides: 7 });
    for (const z of SIDES) k.lathe([side * x, 0, z * foot], [[r * 1.7, 0], [r * 1.7, 0.012], [r * 1.05, 0.03], [r * 1.02, 0.09]], paint.rubber(), { sides: 10 });
  }
  return beam - r;
}

/** A plastic chute from `top` down to the front, with rims at its sides. */
function slide(k: Kit, x: number, top: number, from: number, to: number, colour: string, wide = 0.46) {
  k.sheet((u, v) => {
    const t = v;
    const fall = t < 0.08 ? 0 : (t - 0.08) / 0.92;
    const y = 0.16 + (top - 0.16) * (1 - Math.min(1, 1.12 * fall)) + 0.05 * Math.max(0, fall - 0.8) - 0.03 * Math.sin(fall * Math.PI * 2);
    return [x + (u - 0.5) * wide, y + (u < 0.13 || u > 0.87 ? 0.12 : 0), to + (from - to) * (1 - v)];
  }, paint.plastic(colour), { parts: [8, 9], thickness: 0.018 });
  k.beam([x, 0, to - 0.2], [x, 0.17, to - 0.2], [wide * 0.7, 0.05], paint.plastic(colour));
}

const HOLDS = ["#c9443b", "#e0a63a", "#3f7f9c", "#5f9150"];

export const BUILDS = {
  /** Two pairs of round logs that cross under a long log. */
  "log-frame": define({ items: "plank plank", chain: false as boolean, ladder: false as boolean, wood: "#c69560", seat: "#b3432f" }, (k, { w, d, h }, s) => {
    const r = Math.min(0.06, h * 0.03);
    const log = paint.roughWood(s.wood);
    const ends = paint.logEnd();
    const beam = h - r;
    k.pole([-w / 2, beam, 0], [w / 2, beam, 0], r, log, { sides: 10, ends });
    const x = w / 2 - 0.2;
    for (const side of SIDES) {
      const foot = d / 2 - r;
      for (const z of SIDES) k.pole([side * x, 0, z * foot], [side * (x - 0.02), beam - r * 0.4, z * r * 1.1], r * 0.95, log, { sides: 10, ends });
      const low = 0.3;
      const reach = foot + (r * 1.1 - foot) * (low / beam);
      k.pole([side * x, h * low, -reach - 0.09], [side * x, h * low, reach + 0.09], r * 0.75, log, { sides: 8, ends });
      k.pole([side * (x + 0.075), beam - 0.13, 0], [side * (x - 0.11), beam - 0.13, 0], 0.009, paint.galvanised(), { sides: 6 });
      if (s.ladder && side > 0) for (let i = 1; i < 6; i++) {
        const t = low * 0.4 + i * 0.135;
        const out = foot + (r * 1.1 - foot) * t;
        k.pole([x, beam * t, -out], [x, beam * t, out], 0.024, log, { sides: 7, ends });
      }
      for (const z of SIDES) k.rock([side * x, 0, z * (foot - 0.01)], [r * 3.4, 0.05, r * 3], paint.stone());
    }
    hangAll(k, s.items, beam - r, 2 * x - 0.4, s);
  }),

  /** Squared timber: legs that hold the beam between them, with steel shoes. */
  "square-frame": define({ items: "plank baby plank", chain: true as boolean, painted: false as boolean, wood: "#c79a63", seat: "#2f6f8f" }, (k, { w, d, h }, s) => {
    const post = 0.09;
    const wood = s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
    const x = w / 2 - 0.16;
    k.beam([-w / 2, h - 0.065, 0], [w / 2, h - 0.065, 0], [post * 0.96, 0.13], wood);
    for (const side of SIDES) {
      squareLegs(k, side * x, h, d, post, wood);
      for (const z of SIDES) k.pole([side * x, h - 0.07, z * 0.13], [side * x, h - 0.07, z * 0.145], 0.02, paint.galvanised(), { sides: 6 });
    }
    hangAll(k, s.items, h - 0.13, 2 * x - 0.35, s);
  }),

  /** Legs and beam of one bent steel pipe. */
  "pipe-frame": define({ items: "nest", chain: true as boolean, frame: "#4f7f8c", seat: "#e0a63a" }, (k, { w, d, h }, s) => {
    const beam = pipeFrame(k, { w, d, h }, s.frame);
    hangAll(k, s.items, beam, w - 0.55, s);
  }),

  /** A steel frame with a chute and its ladder at one end. */
  "pipe-slide": define({ items: "belt gondola", frame: "#3f6f9c", seat: "#d8a02e", chute: "#c9443b" }, (k, { w, d, h }, s) => {
    const side = 0.62;
    const pipe = paint.metal(s.frame);
    k.within([-side / 2, 0, 0], 0, () => {
      const beam = pipeFrame(k, { w: w - side, d: d * 0.72, h }, s.frame, 0.03);
      hangAll(k, s.items, beam, w - side - 0.5, { seat: s.seat, chain: true });
    });
    const x = w / 2 - 0.27;
    const top = h * 0.6;
    const back = -d * 0.3;
    slide(k, x, top, back + 0.3, d / 2, s.chute);
    k.box([x, top - 0.03, back + 0.13], [0.5, 0.03, 0.38], paint.plastic(s.chute));
    for (const e of SIDES) {
      k.tube([[x + e * 0.24, 0, -d / 2 + 0.025], [x + e * 0.24, top, back - 0.04], [x + e * 0.24, top + 0.42, back + 0.02], [x + e * 0.24, top + 0.4, back + 0.2], [x + e * 0.24, top, back + 0.3], [x + e * 0.24, 0, back + 0.42]], 0.018, pipe, { sides: 7, curve: 2 });
    }
    for (let i = 1; i < 5; i++) { const t = i / 5; k.beam([x - 0.24, top * t, -d / 2 + (back + d / 2 - 0.04) * t], [x + 0.24, top * t, -d / 2 + (back + d / 2 - 0.04) * t], [0.08, 0.025], pipe); }
    k.pole([w / 2 - side - 0.05, h * 0.33, 0], [x - 0.24, h * 0.33, 0], 0.018, pipe);
  }),

  /** One end of the frame is a slope to climb: boards with holds, a net or rungs. */
  "climbing-frame": define({ items: "plank plank", slope: "holds" as "holds" | "net" | "rungs", wood: "#c38d55", seat: "#4d7f3f" }, (k, { w, d, h }, s) => {
    const post = 0.09;
    const wood = paint.wood(s.wood);
    const wide = 0.95;
    const [left, right] = [-w / 2 + 0.14, w / 2 - 0.08];
    k.beam([-w / 2, h - 0.065, 0], [w / 2, h - 0.065, 0], [post * 0.96, 0.13], wood);
    squareLegs(k, left, h, d, post, wood);
    squareLegs(k, right, h, d, post, wood, 0.16);
    squareLegs(k, right - wide, h, d, post, wood, 0.16);
    const foot = d / 2 - post / 2;
    const at = (t: number, z: 1 | -1, out = 0): [number, number] => [(h - 0.02) * t, z * (foot + (post - foot) * t + out)];
    const [a, b] = [right - wide - post / 2, right + post / 2];
    const rungs = (z: 1 | -1) => { for (let i = 1; i < 7; i++) { const [y, q] = at(i * 0.135, z); k.pole([a + 0.02, y, q], [b - 0.02, y, q], 0.02, paint.wood(s.wood), { sides: 8 }); } };
    if (s.slope === "holds") {
      for (let i = 0; i < 12; i++) { const [y, q] = at(0.05 + i * 0.074, 1, 0.062); const [y2, q2] = at(0.05 + (i + 0.93) * 0.074, 1, 0.062); k.slab([[a, y, q], [b, y, q], [b, y2, q2], [a, y2, q2]], 0.022, wood); }
      for (let i = 0; i < 12; i++) { const [y, q] = at(0.1 + i * 0.07, 1, 0.075); k.rock([a + 0.16 + ((i * 7) % 5) * 0.175, y, q], [0.12, 0.07, 0.09], paint.plastic(HOLDS[i % 4]!)); }
      rungs(-1);
    } else if (s.slope === "net") {
      const cord = paint.ropes("#a8583a");
      for (let i = 0; i < 6; i++) { const p = a + 0.08 + (i / 5) * (b - a - 0.16); const [[y, q], [y2, q2]] = [at(0.04, 1), at(0.94, 1)]; k.rope([p, y, q], [p, y2, q2], cord, { radius: 0.012 }); }
      for (let i = 0; i < 8; i++) { const [y, q] = at(0.1 + i * 0.108, 1); k.rope([a + 0.05, y, q], [b - 0.05, y, q], cord, { radius: 0.012 }); for (let j = 0; j < 6; j++) k.box([a + 0.08 + (j / 5) * (b - a - 0.16), y - 0.02, q], [0.036, 0.04, 0.036], paint.plastic("#33383d")); }
      rungs(-1);
    } else { rungs(1); rungs(-1); k.pole([a + 0.02, h * 0.55, 0], [b - 0.02, h * 0.55, 0], 0.02, wood); }
    hangAll(k, s.items, h - 0.13, w - wide - 0.55, { seat: s.seat, chain: false });
  }),

  /** A little tower with a platform and a chute, and an arm with swings. */
  tower: define({ items: "plank plank", roof: "gable" as "gable" | "tent" | "none", way: "ladder" as "ladder" | "holds", sand: true as boolean, wood: "#c08f58", accent: "#4d7f3f", chute: "#d8a02e" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const colour = paint.paintedWood(s.accent);
    const [post, side] = [0.09, 1.1];
    const cx = -w / 2 + side / 2 + 0.06;
    const cz = -d / 2 + side / 2 + (s.way === "ladder" ? 0.28 : 0.42);
    const floor = Math.min(1.2, h * 0.45);
    const walls = floor + 0.72;
    const tall = s.roof === "none" ? h : h - 0.52;
    const beam = Math.min(tall - 0.12, 2.12);
    for (const x of SIDES) for (const z of SIDES) k.box([cx + x * (side / 2 - post / 2), 0, cz + z * (side / 2 - post / 2)], [post, tall, post], wood);
    k.deck([cx, floor, cz], [side - 0.02, side - 0.02], { board: 0.12, thick: 0.028, along: "z" }, wood);
    for (const z of SIDES) k.beam([cx - side / 2, floor - 0.05, cz + z * (side / 2 + 0.012)], [cx + side / 2, floor - 0.05, cz + z * (side / 2 + 0.012)], [0.026, 0.11], wood);
    k.wall([cx - side / 2 - 0.012, floor + 0.06, cz + side / 2 - 0.02], [cx - side / 2 - 0.012, floor + 0.06, cz - side / 2 + 0.02], 0.66, { board: 0.095, gap: 0.035 }, colour);
    k.beam([cx - side / 2 - 0.012, walls + 0.03, cz - side / 2], [cx - side / 2 - 0.012, walls + 0.03, cz + side / 2], [0.07, 0.035], wood);
    k.wall([cx + side / 2 + 0.012, floor + 0.06, cz - side / 2 + 0.02], [cx + side / 2 + 0.012, floor + 0.06, cz + side / 2 - 0.02], 0.66, { board: 0.095, gap: 0.035 }, colour);
    k.beam([cx + side / 2 + 0.012, walls + 0.03, cz - side / 2], [cx + side / 2 + 0.012, walls + 0.03, cz + side / 2], [0.07, 0.035], wood);
    k.wall([cx + 0.24, floor + 0.06, cz + side / 2 + 0.012], [cx + side / 2 - 0.05, floor + 0.06, cz + side / 2 + 0.012], 0.66, { board: 0.095, gap: 0.035 }, colour);
    slide(k, cx - 0.14, floor + 0.02, cz + side / 2 - 0.02, d / 2, s.chute, 0.5);
    const back = cz - side / 2;
    if (s.way === "ladder") {
      for (const x of SIDES) k.beam([cx + x * 0.26, 0, -d / 2 + 0.04], [cx + x * 0.26, floor + 0.62, back - 0.02 + 0.12], [0.045, 0.08], wood);
      for (let i = 1; i < 6; i++) { const t = i / 5.6; k.beam([cx - 0.26, floor * t, -d / 2 + 0.04 + (back + 0.02 + d / 2) * t * 0.72], [cx + 0.26, floor * t, -d / 2 + 0.04 + (back + 0.02 + d / 2) * t * 0.72], [0.1, 0.03], wood); }
    } else {
      const n = 9;
      for (let i = 0; i < n; i++) { const [t, t2] = [i / n, (i + 0.94) / n]; const z = (q: number) => -d / 2 + 0.01 + (back + d / 2) * q; k.slab([[cx + 0.52, floor * t, z(t)], [cx - 0.52, floor * t, z(t)], [cx - 0.52, floor * t2, z(t2)], [cx + 0.52, floor * t2, z(t2)]], 0.022, wood); }
      for (let i = 0; i < 9; i++) { const t = 0.12 + i * 0.095; k.rock([cx - 0.34 + ((i * 3) % 4) * 0.22, floor * t, -d / 2 + (back + d / 2) * t - 0.02], [0.12, 0.08, 0.09], paint.plastic(HOLDS[i % 4]!)); }
    }
    if (s.roof === "gable") k.roof("gable", { at: [cx, tall - 0.01, cz], size: [side + 0.1, side + 0.24], rise: 0.49, paint: colour, thickness: 0.025, gable: wood, ridge: "x" });
    else if (s.roof === "tent") k.sheet((u, v) => { const q = 2 * v - 1; return [cx + (u - 0.5) * (side + 0.1), tall + 0.51 * (1 - Math.abs(q) ** 1.35) - 0.06 * Math.abs(q), cz - q * (side / 2 + 0.05)]; }, paint.fabric(s.accent), { parts: [2, 10], thickness: 0.006 });
    if (s.sand) {
      for (const z of SIDES) k.box([cx, 0, cz + z * (side / 2 - 0.02)], [side, 0.2, 0.03], wood);
      for (const x of SIDES) k.box([cx + x * (side / 2 - 0.02), 0, cz], [0.03, 0.2, side - 0.08], wood);
      k.sheet((u, v) => [cx + (u - 0.5) * (side - 0.08), 0.13 + 0.03 * Math.sin(u * 7) * Math.sin(v * 6), cz + (0.5 - v) * (side - 0.08)], paint.sand(), { parts: [5, 5] });
    }
    const end = w / 2 - 0.12;
    k.beam([cx + side / 2 - 0.1, beam, cz], [w / 2, beam, cz], [0.085, 0.13], wood);
    k.beam([cx + side / 2 - 0.045, beam - 0.09, cz - side / 2], [cx + side / 2 - 0.045, beam - 0.09, cz + side / 2], [0.045, 0.1], wood);
    k.within([0, 0, cz], 0, () => {
      squareLegs(k, end, beam + 0.06, Math.min(1.7, d * 0.6, 2 * (cz + d / 2)), post, wood);
      const from = cx + side / 2 + 0.05;
      k.within([(from + end) / 2, 0, 0], 0, () => hangAll(k, s.items, beam - 0.065, end - from - 0.3, { seat: s.accent }));
    });
  }),

  /** Two upright posts with a beam across, on cross feet or straight in the ground. */
  gate: define({ items: "disc", make: "log" as "log" | "steel" | "timber", wood: "#a9794c", seat: "#e8dcc4" }, (k, { w, d, h }, s) => {
    const steel = s.make === "steel";
    const post = steel ? 0.08 : s.make === "log" ? 0.13 : 0.11;
    const main = steel ? paint.metal(s.wood) : s.make === "log" ? paint.roughWood(s.wood) : paint.wood(s.wood);
    const x = w / 2 - post / 2 - (steel ? 0.06 : 0.16);
    const beam = h - post;
    if (s.make === "log") {
      k.pole([-w / 2, h - post / 2, 0], [w / 2, h - post / 2, 0], post / 2, main, { sides: 11, ends: paint.logEnd() });
      for (const e of SIDES) {
        k.pole([e * x, 0, 0], [e * x, beam + 0.02, 0], post / 2, main, { sides: 11, ends: paint.logEnd() });
        k.pole([e * x, beam - 0.42, 0], [e * (x - 0.42), beam + 0.02, 0], 0.045, main, { sides: 8 });
        for (const z of SIDES) k.pole([e * x, 0, z * (d / 2 - 0.05)], [e * x, h * 0.42, z * 0.03], 0.048, main, { sides: 8, ends: paint.logEnd() });
      }
    } else {
      k.box([0, beam, 0], [steel ? 2 * x + post : w, post, post], main);
      for (const e of SIDES) {
        k.box([e * x, 0, 0], [post, beam, post], main);
        if (!steel) k.beam([e * x, beam - 0.42, 0], [e * (x - 0.44), beam + 0.03, 0], [0.07, 0.07], main);
        k.box([e * x, 0, 0], [steel ? 0.2 : 0.1, steel ? 0.02 : 0.09, d], main);
        for (const z of SIDES) k.beam([e * x, steel ? 0.02 : 0.05, z * (d / 2 - 0.08)], [e * x, h * 0.3, z * 0.02], steel ? [0.04, 0.04] : [0.06, 0.08], main);
        if (steel) for (const z of SIDES) for (const q of SIDES) k.pole([e * x + q * 0.07, 0.02, z * (d / 2 - 0.04)], [e * x + q * 0.07, 0.032, z * (d / 2 - 0.04)], 0.012, paint.galvanised(), { sides: 6 });
      }
    }
    hangAll(k, s.items, beam, 2 * x - 0.45, { seat: s.seat, chain: false });
  }),

  /** Four poles that cross at the top like those of a tepee. */
  tepee: define({ items: "nest", canvas: false as boolean, wood: "#b98a55", seat: "#4d8a8f" }, (k, { w, d, h }, s) => {
    const r = 0.05;
    const pole = paint.roughWood(s.wood);
    const cross = h - 0.34;
    for (const x of SIDES) for (const z of SIDES) {
      const foot: At = [x * (w / 2 - r * 1.1), 0, z * (d / 2 - r * 1.1)];
      const over = (h - 0.03) / cross;
      const twist = 0.07;
      const mid: At = [x * twist * z, cross, z * twist * -x * 0.4 + z * 0.05];
      k.pole(foot, [foot[0] + (mid[0] - foot[0]) * over, h - 0.03, foot[2] + (mid[2] - foot[2]) * over], [r, r * 0.8], pole, { sides: 9, ends: paint.logEnd() });
    }
    for (let i = 0; i < 4; i++) k.tube(Array.from({ length: 10 }, (_, j): At => { const a = (j / 10) * Math.PI * 2; return [Math.sin(a) * 0.15, cross - 0.05 + i * 0.03, Math.cos(a) * 0.13]; }), 0.016, paint.ropes(), { closed: true, sides: 5 });
    if (!s.canvas) for (const x of SIDES) k.pole([x * w * 0.36, h * 0.24, -d * 0.4], [x * w * 0.36, h * 0.24, d * 0.4], 0.032, pole, { sides: 7, ends: paint.logEnd() });
    if (s.canvas) for (const [turn, from] of [[Math.PI, 0.06], [Math.PI / 2, 0.06], [-Math.PI / 2, 0.06]] as const) k.within([0, 0, 0], turn, () => k.sheet((u, v) => {
      const y = h * from + (cross - h * from) * v;
      const wide = (1 - y / cross) * (turn === Math.PI ? w : d) / 2 + 0.05;
      return [(u - 0.5) * 2 * wide, y, (1 - y / cross) * (turn === Math.PI ? d : w) / 2 + 0.1 - 0.04 * Math.sin(u * Math.PI)];
    }, paint.fabric("#efe6d2"), { parts: [4, 4] }));
    if (s.items === "nest") nestSeat(k, [0, cross - 0.02, 0], Math.min(0.5, w * 0.23), { ring: s.seat, net: "#2e3437" }, 0);
    else hangAll(k, s.items, cross - 0.05, 0.9, { seat: s.seat });
  }),

  /** Two bows of one bent pipe that lean on each other. */
  arch: define({ bench: true as boolean, frame: "#3d4245", wood: "#b07a45", ring: "#7c8f76" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const r = 0.03;
    const bow = (z: number) => Array.from({ length: 17 }, (_, i): At => { const a = (i / 16) * Math.PI; const y = Math.sin(a) ** 0.8 * (h - r); return [-Math.cos(a) * (w / 2 - r), y, z * (d / 2 - r) * (1 - 0.86 * (y / h) ** 1.3)]; });
    const [a, b] = [bow(1), bow(-1)];
    for (const p of [a, b]) k.tube(p, r, pipe, { sides: 8, curve: s.bench ? 2 : 1 });
    for (const i of [2, 3, 4, 5, 11, 12, 13, 14]) k.pole(a[i]!, b[i]!, 0.017, pipe, { sides: 7 });
    for (const x of SIDES) { k.pole([x * (w / 2 - r), 0.03, d / 2], [x * (w / 2 - r), 0.03, -d / 2], r, pipe, { sides: 8 }); }
    const top = h - 0.12;
    if (s.bench) {
      const ends = swingBench(k, { wide: Math.min(1.4, w * 0.55), deep: 0.5, wood: s.wood, back: 0.46 });
      const level = a[6]![1];
      for (const e of ends) k.chain(e, [Math.sign(e[0]) * Math.abs(a[6]![0]), level - 0.02, Math.sign(e[2]) * Math.abs(a[6]![2])], paint.chains());
    } else nestSeat(k, [0, top, 0], Math.min(0.55, w * 0.22), { ring: s.ring, net: "#2e3437" }, 0.5);
    if (!s.bench) k.pole([-0.4, top - 0.01, 0], [0.4, top - 0.01, 0], 0.02, pipe);
  }),

  /** A bench of slats on chains in an open wooden frame. */
  "bench-frame": define({ make: "timber" as "timber" | "log", stand: false as boolean, heart: false as boolean, painted: false as boolean, cushions: false as boolean, wood: "#b07a45", cloth: "#e4dccb" }, (k, { w, d, h }, s) => {
    const wide = Math.min(1.5, w - 0.7);
    const log = s.make === "log";
    if (log) {
      const [pole, ends] = [paint.roughWood(s.wood), paint.logEnd()];
      const x = w / 2 - 0.16;
      k.pole([-w / 2, h - 0.065, 0], [w / 2, h - 0.065, 0], 0.065, pole, { sides: 11, ends });
      for (const e of SIDES) {
        for (const z of SIDES) k.pole([e * x, 0, z * (d / 2 - 0.06)], [e * x, h - 0.07, z * 0.07], 0.058, pole, { sides: 10, ends });
        k.pole([e * x, h * 0.2, -d * 0.45], [e * x, h * 0.2, d * 0.45], 0.045, pole, { sides: 8, ends });
        k.pole([e * x, h * 0.62, 0], [e * (x - 0.36), h - 0.08, 0], 0.035, pole, { sides: 7, ends });
        k.pole([e * x, h * 0.62, -d * 0.18], [e * x, h * 0.62, d * 0.18], 0.04, pole, { sides: 8, ends });
      }
      k.pole([-x, h * 0.2, -d * 0.4], [x, h * 0.2, -d * 0.4], 0.045, pole, { sides: 8, ends });
    } else {
      const wood = s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
      const x = w / 2 - 0.12;
      k.beam([-w / 2, h - 0.06, 0], [w / 2, h - 0.06, 0], [0.07, 0.12], wood);
      for (const e of SIDES) { squareLegs(k, e * x, h, d, 0.075, wood, 0.24); k.beam([e * x, h - 0.4, 0], [e * (x - 0.36), h - 0.1, 0], [0.05, 0.06], wood); k.box([e * x, h - 0.45, 0], [0.045, 0.1, d * 0.28], wood); }
    }
    hangBench(k, swingBench(k, { wide, deep: 0.5, wood: s.wood, stand: s.stand, heart: s.heart, painted: s.painted, cloth: s.cushions ? s.cloth : undefined }), h - 0.12, log);
  }),

  /** A bench on chains under a roof of its own. */
  "roofed-bench": define({ cover: "shakes" as "shakes" | "boards" | "shingles" | "cloth", sides: "open" as "open" | "lattice", cushions: false as boolean, wood: "#a8713f", roof: "#8a6a4c", cloth: "#7c8f76" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const over = 0.18;
    const x = w / 2 - over - 0.05;
    const rise = s.cover === "cloth" ? 0.22 : Math.min(0.5, d * 0.32);
    const eaves = h - rise - 0.05;
    const foot = d / 2 - 0.1;
    const head = foot * 0.62;
    for (const e of SIDES) {
      for (const z of SIDES) k.beam([e * x, 0, z * foot], [e * x, eaves, z * head], [0.08, 0.08], wood);
      k.beam([e * x, eaves - 0.04, -head - 0.1], [e * x, eaves - 0.04, head + 0.1], [0.05, 0.1], wood);
      k.beam([e * x, 0.2, -foot + 0.01], [e * x, 0.2, foot - 0.01], [0.05, 0.1], wood);
      if (s.sides === "lattice") for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const z = -head + 2 * head * t;
        k.box([e * (x + 0.012), 0.25, z], [0.014, eaves - 0.32, 0.03], wood);
        k.beam([e * (x + 0.026), 0.35 + t * (eaves - 0.55), -head - 0.02 - (1 - t) * 0.12], [e * (x + 0.026), 0.35 + t * (eaves - 0.55), head + 0.02 + (1 - t) * 0.12], [0.014, 0.03], wood);
      } else k.beam([e * x, eaves * 0.55, -(foot + head) / 2], [e * x, eaves * 0.55, (foot + head) / 2], [0.045, 0.08], wood);
      k.beam([e * x, eaves - 0.42, 0], [e * (x - 0.36), eaves + 0.02, 0], [0.045, 0.05], wood);
      k.box([e * x, eaves * 0.55, 0], [0.05, eaves * 0.45, 0.06], wood);
    }
    k.beam([-x - 0.1, eaves + 0.03, 0], [x + 0.1, eaves + 0.03, 0], [0.08, 0.12], wood);
    k.beam([-x, 0.2, -foot + 0.05], [x, 0.2, -foot + 0.05], [0.05, 0.09], wood);
    const size: [number, number] = [w - 0.04, d - 0.07];
    if (s.cover === "cloth") {
      k.sheet((u, v) => [(u - 0.5) * w, eaves + 0.06 + 0.2 * (1 - (2 * v - 1) ** 2), (0.5 - v) * d], paint.fabric(s.roof), { parts: [8, 8], thickness: 0.006 });
      for (const z of SIDES) k.sheet((u, v) => [(u - 0.5) * w * z, eaves + 0.063 - (1 - v) * (0.09 + 0.03 * Math.abs(Math.sin(u * 8 * Math.PI))), z * d / 2], paint.fabric(s.roof), { parts: [24, 1] });
      for (const e of SIDES) k.beam([e * x, eaves + 0.05, 0], [e * x, h - 0.03, 0], [0.04, 0.04], wood);
    } else if (s.cover === "boards") {
      for (const z of SIDES) for (let i = 0; i < 6; i++) {
        const [t, t2] = [i / 6, Math.min(1, (i + 1.18) / 6)];
        const p = (q: number, up: number): [number, number] => [eaves + 0.035 + rise * q + up, z * (d / 2) * (1 - q)];
        const [[y, a], [y2, b]] = [p(t, 0.018), p(t2, 0)];
        k.slab([[-w / 2, y, a], [w / 2, y, a], [w / 2, y2, b], [-w / 2, y2, b]], 0.02, wood);
      }
    } else k.roof("gable", { at: [0, eaves + 0.01, 0], size, rise, paint: s.cover === "shakes" ? paint.shakes(s.roof) : paint.shingles(s.roof), gable: wood, ridge: "x", trim: wood });
    hangBench(k, swingBench(k, { wide: Math.min(1.6, 2 * x - 0.32), deep: 0.52, wood: s.wood, stand: s.cover === "shingles", cloth: s.cushions ? s.cloth : undefined }), eaves - 0.02);
  }),

  /** A bench between the four posts of a small pergola. */
  "pergola-bench": define({ trellis: false as boolean, green: false as boolean, painted: false as boolean, metal: false as boolean, cushions: true as boolean, wood: "#a8713f", cloth: "#e8dfcd" }, (k, { w, d, h }, s) => {
    const wood = s.metal ? paint.metal(s.wood) : s.painted ? paint.paintedWood(s.wood) : paint.wood(s.wood);
    const post = s.metal ? 0.08 : 0.1;
    const [x, z] = [w / 2 - 0.24, d / 2 - 0.2];
    for (const a of SIDES) for (const b of SIDES) {
      k.box([a * x, 0, b * z], [post, h - 0.12, post], wood);
      k.box([a * x, 0, b * z], [post + 0.06, 0.02, post + 0.06], paint.galvanised());
      if (!s.metal) k.beam([a * x, h - 0.55, b * z], [a * (x - 0.36), h - 0.2, b * z], [0.05, 0.07], wood);
    }
    for (const b of SIDES) k.box([0, h - 0.24, b * z], [w - 0.08, 0.13, 0.055], wood);
    k.box([0, h - 0.24, 0], [2 * x, 0.12, 0.08], wood);
    for (const a of SIDES) k.box([a * x, h - 0.24, 0], [0.05, 0.12, 2 * z], wood);
    const count = Math.max(6, Math.round(w / 0.27));
    k.slats([-w / 2 + 0.025, h - 0.055, -d / 2], [-w / 2 + 0.025, h - 0.055, d / 2], [(w - 0.05) / (count - 1), 0, 0], count, [0.045, 0.11], wood);
    if (s.trellis) for (const a of SIDES) {
      for (let i = 0; i < 7; i++) k.box([a * x, 0.12, -z + 0.12 + (i / 6) * (2 * z - 0.24)], [0.016, h - 0.42, 0.028], wood);
      for (let i = 0; i < 8; i++) k.beam([a * (x + 0.016), 0.2 + (i / 7) * (h - 0.62), -z], [a * (x + 0.016), 0.2 + (i / 7) * (h - 0.62), z], [0.016, 0.028], wood);
    }
    if (s.green) for (const [px, py, pz, spread, tall] of [[-x, 0, 0.05, 0.62, 1.5], [-x + 0.12, h - 0.42, z * 0.6, 0.7, 0.34], [-x * 0.35, h - 0.4, z * 0.8, 0.6, 0.32]] as const) k.plant([px, py, pz], "trailing", { spread, height: tall, flower: "#f2eef4" });
    hangBench(k, swingBench(k, { wide: Math.min(1.6, 2 * x - 0.35), deep: 0.54, wood: s.metal ? "#a8713f" : s.wood, painted: s.painted, stand: s.painted, cloth: s.cushions ? s.cloth : undefined }), h - 0.23);
  }),

  /** A hanging bed in a cube of square pipe. */
  daybed: define({ top: "slats" as "slats" | "curtains", frame: "#383c3f", cloth: "#e9e3d6", accent: "#b7774a" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const post = 0.07;
    const [x, z] = [w / 2 - post / 2, d / 2 - post / 2];
    for (const a of SIDES) for (const b of SIDES) k.box([a * x, 0, b * z], [post, h - post, post], pipe);
    for (const b of SIDES) { k.box([0, h - post, b * z], [w, post, post], pipe); k.box([0, 0, b * z], [w - 2 * post, 0.03, post * 0.8], pipe); }
    for (const a of SIDES) k.box([a * x, h - post, 0], [post, post, d - 2 * post], pipe);
    if (s.top === "slats") { const n = Math.round(w / 0.16); k.slats([-x + 0.12, h - 0.045, -z], [-x + 0.12, h - 0.045, z], [(2 * x - 0.24) / (n - 1), 0, 0], n, [0.028, 0.07], paint.wood(s.accent)); }
    else {
      k.sheet((u, v) => [(u - 0.5) * (w - 0.1), h - 0.02 - 0.05 * Math.sin(u * Math.PI * 3) ** 2, (0.5 - v) * (d - 0.1)], paint.fabric(s.cloth), { parts: [18, 1] });
      for (const a of SIDES) for (const b of SIDES) k.sheet((u, v) => { const pinch = 1 - 0.55 * Math.exp(-(((v - 0.45) / 0.16) ** 2)); return [a * (x - 0.06 - (u * 0.42 * pinch)), 0.05 + v * (h - 0.12), b * (z - 0.05) + 0.035 * Math.sin(u * 22)]; }, paint.fabric(s.cloth), { parts: [12, 7] });
    }
    const [bw, bd, y] = [w - 0.55, d - 0.4, 0.34];
    const wood = paint.wood(s.accent);
    for (const b of SIDES) k.box([0, y, b * (bd / 2 - 0.02)], [bw, 0.11, 0.04], wood);
    for (const a of SIDES) k.box([a * (bw / 2 - 0.02), y, 0], [0.04, 0.11, bd - 0.08], wood);
    k.slats([-bw / 2, y + 0.03, -bd / 2 + 0.1], [bw / 2, y + 0.03, -bd / 2 + 0.1], [0, 0, (bd - 0.2) / 4], 5, [0.07, 0.02], wood);
    k.cushion([0, y + 0.06, 0], [bw - 0.09, 0.15, bd - 0.09], paint.fabric(s.cloth), { puff: 0.03 });
    k.wall([-bw / 2, y + 0.11, -bd / 2 + 0.02], [bw / 2, y + 0.11, -bd / 2 + 0.02], 0.36, { lie: true, board: 0.1, gap: 0.03 }, wood);
    for (const [px, colour] of [[-0.33, s.cloth], [0, s.accent], [0.33, s.cloth]] as const) k.cushion([px * bw * 0.85, y + 0.2, -bd / 2 + 0.17], [bw * 0.27, 0.36, 0.13], paint.fabric(colour), { turn: [-0.25, 0, 0], puff: 0.05 });
    for (const a of SIDES) for (const b of SIDES) { k.rope([a * (bw / 2 - 0.02), y + 0.08, b * (bd / 2 - 0.06)], [a * (bw / 2 - 0.02), h - post, b * (z - 0.01)], paint.ropes(), { radius: 0.014 }); k.lathe([a * (bw / 2 - 0.02), y + 0.1, b * (bd / 2 - 0.05)], [[0, 0], [0.03, 0.015], [0.03, 0.05], [0, 0.065]], paint.ropes(), { sides: 7 }); }
  }),

  /** A sofa for two or three under a cloth roof, in a frame of bent pipe. */
  "canopy-sofa": define({ places: 3, frame: "#3b4043", cloth: "#7c8f76", trim: "#efe8d8", cushion: "#e8dabb" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const r = 0.021;
    const x = w / 2 - 0.13;
    const top = h - 0.2;
    const foot = d / 2 - r;
    for (const side of [-1, 1]) {
      k.tube([[side * x, r, foot], [side * x, top * 0.5, d * 0.27], [side * x, top - 0.05, 0.05], [side * x, top - 0.05, -0.05], [side * x, top * 0.5, -d * 0.27], [side * x, r, -foot]], r, pipe, { sides: 7, curve: 2 });
      k.pole([side * x, r, -foot], [side * x, r, foot], r, pipe, { sides: 6 });
      for (const z of [-1, 1]) k.lathe([side * x, 0, z * (foot - 0.02)], [[0.034, 0], [0.034, 0.05], [0, 0.056]], paint.rubber(), { sides: 8 });
      k.pole([side * x, top - 0.03, 0], [side * x, top + 0.09, 0], r * 0.8, pipe);
      k.tube([[side * x, top + 0.05, -d * 0.44], [side * x, top + 0.105, 0], [side * x, top + 0.05, d * 0.44]], r * 0.6, pipe, { sides: 6, curve: 3 });
    }
    k.pole([-x, top - 0.03, 0], [x, top - 0.03, 0], r, pipe);
    k.pole([-x, h * 0.15, -d * 0.4], [x, h * 0.15, -d * 0.4], r * 0.9, pipe);

    const roof = d - 0.02;
    k.sheet((u, v) => [(u - 0.5) * w, top + 0.075 + (h - top - 0.081) * (1 - (2 * v - 1) ** 2) - 0.012 * Math.sin(u * Math.PI), (0.5 - v) * roof], paint.fabric(s.cloth), { parts: [6, 8], thickness: 0.006 });
    const arch = h - top - 0.081;
    const flounce = (from: At, to: At, waves: number, rise = 0) => {
      const hang = (u: number, v: number): At => { const drop = 0.1 + 0.035 * Math.abs(Math.sin(u * waves * Math.PI)); const up = rise * (1 - (2 * u - 1) ** 2); return [from[0] + (to[0] - from[0]) * u, from[1] - (1 - v) * drop + v * up, from[2] + (to[2] - from[2]) * u]; };
      k.sheet(hang, paint.fabric(s.cloth), { parts: [waves * 4, 1] });
      const edge = (u: number, v: number): At => { const p = hang(u, v * (rise ? 0.1 : 0.16)); return [p[0] + (from[0] === to[0] ? Math.sign(from[0]) * 0.003 : 0), p[1], p[2] + (from[2] === to[2] ? Math.sign(from[2]) * 0.003 : 0)]; };
      k.sheet(edge, paint.fabric(s.trim), { parts: [waves * 4, 1] });
    };
    const y = top + 0.078;
    for (const z of [-1, 1]) flounce([-z * -w / 2, y, (z * roof) / 2], [-z * w / 2, y, (z * roof) / 2], 7);
    for (const e of [-1, 1]) flounce([e * w / 2, y, -e * -roof / 2], [e * w / 2, y, -e * roof / 2], 5, arch);

    const wide = 2 * x - 0.24;
    const [seat, deep] = [0.4, Math.min(0.54, d * 0.42)];
    const lean = 0.24;
    const back = -deep / 2 + 0.02;
    for (const side of [-1, 1]) {
      const a = side * (wide / 2 + 0.02);
      k.tube([[a, seat, deep / 2], [a, seat, back], [a, seat + 0.3, back - lean * 0.45], [a, seat + 0.56, back - lean * 0.8]], 0.016, pipe, { sides: 6, curve: 2 });
      k.tube([[a, seat, deep / 2 - 0.03], [a, seat + 0.23, deep / 2 - 0.03], [a, seat + 0.25, deep / 2 - 0.1], [a, seat + 0.25, back - lean * 0.35]], 0.014, pipe, { sides: 6, curve: 2 });
      k.beam([a, seat + 0.272, deep / 2 - 0.02], [a, seat + 0.272, back + 0.02], [0.05, 0.022], paint.wood(paint.WOOD.teak));
      k.chain([a, seat + 0.25, deep / 2 - 0.07], [side * (x - 0.02), top - 0.05, 0.02], paint.chains());
      k.chain([a, seat + 0.25, back - 0.02], [side * (x - 0.02), top - 0.05, -0.02], paint.chains());
    }
    for (const [py, pz] of [[seat, deep / 2], [seat, back], [seat + 0.56, back - lean * 0.8]] as const) k.pole([-wide / 2 - 0.02, py, pz], [wide / 2 + 0.02, py, pz], 0.016, pipe);
    k.slats([-wide / 2, seat, back + 0.08], [wide / 2, seat, back + 0.08], [0, 0, (deep - 0.12) / 4], 5, [0.05, 0.006], pipe);
    const each = wide / s.places;
    for (let i = 0; i < s.places; i++) {
      const c = (i + 0.5) * each - wide / 2;
      k.cushion([c, seat + 0.012, 0.02], [each - 0.012, 0.1, deep], paint.fabric(s.cushion));
      k.cushion([c, seat + 0.1, back + 0.05], [each - 0.012, 0.48, 0.1], paint.fabric(s.cushion), { turn: [-0.36, 0, 0], puff: 0.03 });
    }
    for (const side of [-1, 1]) k.cushion([side * (wide / 2 - 0.2), seat + 0.13, back + 0.17], [0.34, 0.32, 0.1], paint.fabric(s.cloth), { turn: [-0.45, side * -0.25, 0], puff: 0.05 });
  }),

  /** A sofa in a square frame of aluminium under a flat roof. */
  "cube-sofa": define({ roof: "louvre" as "louvre" | "sail", weave: false as boolean, frame: "#3a3f42", cushion: "#d8d4ca", accent: "#c27a4a" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const post = 0.06;
    const [x, z] = [w / 2 - post / 2, d / 2 - post / 2];
    for (const a of SIDES) {
      k.box([a * x, 0, -z], [post, h - 0.09, post], pipe);
      k.box([a * x, 0, 0], [post, 0.045, d], pipe);
      k.box([a * x, h - 0.09, 0], [post, 0.09, d], pipe);
      k.beam([a * x, h - 0.55, -z], [a * x, h - 0.08, -z + 0.5], [0.04, 0.04], pipe);
    }
    for (const b of SIDES) k.box([0, h - 0.09, b * z], [w - 2 * post, 0.09, post], pipe);
    k.box([0, 0, -z], [w - 2 * post, 0.045, post], pipe);
    if (s.roof === "louvre") { const n = Math.round(d / 0.15); k.slats([-x, h - 0.045, -z + 0.1], [x, h - 0.045, -z + 0.1], [0, 0, (2 * z - 0.2) / (n - 1)], n, [0.09, 0.012], pipe, 0.5); }
    else k.sheet((u, v) => [(u - 0.5) * (w - 0.1), h - 0.02 - 0.035 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI), (0.5 - v) * (d - 0.1)], paint.fabric(s.accent), { parts: [8, 8] });
    const wide = 2 * x - 0.3;
    const [deep, seat] = [Math.min(0.62, d * 0.5), 0.3];
    const body = s.weave ? paint.rattan("#8b7259") : pipe;
    k.box([0, seat, 0], [wide, 0.1, deep], body);
    k.within([0, seat + 0.1, -deep / 2 + 0.03], [-0.16, 0, 0], () => k.box([0, 0, 0], [wide, 0.52, 0.04], body));
    for (const a of SIDES) k.box([a * (wide / 2 + 0.03), seat, 0], [0.07, 0.3, deep], body);
    for (let i = 0; i < 2; i++) {
      const c = (i - 0.5) * (wide / 2);
      k.cushion([c, seat + 0.1, 0.03], [wide / 2 - 0.02, 0.13, deep - 0.05], paint.fabric(s.cushion), { puff: 0.06 });
      k.cushion([c, seat + 0.22, -deep / 2 + 0.12], [wide / 2 - 0.03, 0.42, 0.13], paint.fabric(s.cushion), { turn: [-0.2, 0, 0], puff: 0.04 });
      k.cushion([Math.sign(c) * (wide / 2 - 0.22), seat + 0.24, -deep / 2 + 0.25], [0.34, 0.32, 0.1], paint.fabric(s.accent), { turn: [-0.4, -Math.sign(c) * 0.2, 0], puff: 0.05 });
    }
    for (const a of SIDES) for (const b of SIDES) k.pole([a * (wide / 2 + 0.03), seat + 0.28, b * (deep / 2 - 0.05)], [a * (wide / 2 + 0.03), h - 0.06, b * (deep / 2 - 0.05) * 0.8 - 0.02], 0.01, paint.steel(), { sides: 6 });
    for (const b of SIDES) k.box([0, h - 0.125, b * (deep / 2 - 0.05) * 0.8 - 0.02], [w - 0.1, 0.05, 0.03], pipe);
  }),

  /** A deep shell to sit in, on the hook of a bent pole. */
  "egg-chair": define({ shell: "closed" as "closed" | "basket" | "bubble", places: 1, frame: "#3a3e41", weave: "#8a6a4c", cushion: "#e6ddca" }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const base = Math.min(w, d) / 2 - 0.03;
    const [bx, bz] = [w / 2 - 0.03, d / 2 - 0.03];
    k.tube(Array.from({ length: 24 }, (_, i): At => { const a = (i / 24) * Math.PI * 2; return [Math.sin(a) * bx, 0.022, Math.cos(a) * bz]; }), 0.028, pipe, { closed: true, sides: 7 });
    k.pole([-bx, 0.03, 0], [bx, 0.03, 0], 0.02, pipe);
    const poles = s.places > 1 ? [-0.32, 0.32] : [0];
    for (const p of poles) k.tube([[p * w * 0.6, 0.03, -bz], [p * w * 0.6, h * 0.35, -bz + 0.01], [p * w * 0.5, h * 0.75, -bz * 0.86], [p * w * 0.28, h - 0.035, -bz * 0.45], [p * w * 0.12, h - 0.04, 0], [p * w * 0.1, h - 0.13, 0.05]], 0.03, pipe, { sides: 9, curve: 4 });
    k.pole([-bx * 0.7, 0.03, -bz * 0.7], [bx * 0.7, 0.03, -bz * 0.7], 0.02, pipe);
    const low = 0.36;
    const top = h - 0.27;
    const [rx, rz] = [Math.min(s.places > 1 ? 0.68 : 0.47, w / 2 - 0.08), Math.min(0.42, base * 0.8)];
    k.chain([0, h - 0.06, 0], [0, top, 0], paint.chains(), 0.035);
    const tall = top - low;
    const open = s.shell === "closed" ? 1.0 : s.shell === "bubble" ? 0.85 : 1.15;
    const at = (a: number, t: number): At => {
      const wide = Math.sin(Math.PI * Math.min(1, t ** (s.shell === "basket" ? 0.72 : 0.86))) ** (s.shell === "bubble" ? 0.72 : 0.62);
      return [Math.sin(a) * rx * wide, low + tall * t, Math.cos(a) * rz * wide];
    };
    const rim = (v: number) => open * Math.sin(Math.PI * Math.min(1, Math.max(0, (v - 0.16) / 0.74))) ** 0.6;
    const shell = (u: number, v: number) => { const half = rim(v); return at(half + u * (2 * Math.PI - 2 * half), 0.012 + v * 0.976); };
    if (s.shell === "basket") {
      const cane = paint.rattan(s.weave);
      for (let i = 0; i <= 12; i++) k.tube(Array.from({ length: 9 }, (_, j) => shell(i / 12, 0.02 + (j / 8) * 0.96)), 0.009, cane, { sides: 4 });
      for (const v of [0.12, 0.2, 0.28, 0.38, 0.52, 0.68, 0.86]) k.tube(Array.from({ length: 11 }, (_, j) => shell(j / 10, v)), v < 0.3 ? 0.012 : 0.008, cane, { sides: 4 });
      k.sheet((u, v) => shell(u, 0.02 + v * 0.3), cane, { parts: [16, 3] });
    } else k.sheet(shell, s.shell === "bubble" ? paint.glass("#d6e6ea") : paint.rattan(s.weave), { parts: [20, 14] });
    const edge = s.shell === "bubble" ? paint.steel() : paint.rattan(s.weave);
    for (const e of [0, 1]) k.tube(Array.from({ length: 15 }, (_, j) => shell(e, 0.14 + (j / 14) * 0.78)), 0.016, edge, { sides: 6 });
    const cloth = paint.fabric(s.cushion);
    k.lathe([0, low + tall * 0.15, 0], [[0, 0], [0.62, 0], [0.7, 0.04], [0.68, 0.1], [0.55, 0.13], [0, 0.145]], cloth, { sides: 20, stretch: [rx, rz] });
    for (const p of poles) {
      const c = s.places > 1 ? Math.sign(p) * rx * 0.42 : 0;
      const own = s.places > 1 ? rx * 0.8 : rx * 1.3;

      k.cushion([c * 0.8, low + tall * 0.23, -rz * 0.36], [own * 0.8, tall * 0.4, 0.11], cloth, { turn: [-0.1, 0, 0], puff: 0.05 });
    }
  }),

  /** A large upright hoop with a net to sit in. */
  "ring-chair": define({ make: "net" as "net" | "wood", frame: "#c2a35a", cloth: "#d9d2c3", accent: "#4f6f63" }, (k, { w, d, h }, s) => {
    const wooden = s.make === "wood";
    const body = wooden ? paint.wood(s.frame) : paint.metal(s.frame);
    const r = Math.min(w / 2 - 0.05, h / 2 - 0.03);
    const cy = h - r - 0.03;
    const circle = (z: number, n = 28) => Array.from({ length: n }, (_, i): At => { const a = (i / n) * Math.PI * 2; return [Math.sin(a) * r, cy + Math.cos(a) * r, z]; });
    const rail = d / 2 - 0.04;
    for (const e of SIDES) {
      k.beam([e * w * 0.3, 0.03, -rail - 0.04], [e * w * 0.3, 0.03, rail + 0.04], [0.06, 0.06], body);
      for (const z of SIDES) k.pole([e * w * 0.3, 0.04, z * rail * 0.85], [e * r * 0.94, cy - r * 0.3, z * 0.05], 0.022, body, { sides: 7 });
    }
    k.beam([-w / 2, 0.03, 0], [w / 2, 0.03, 0], [0.06, 0.05], body);
    if (wooden) for (let i = 0; i < 28; i++) { const [a, b] = [i, i + 1].map((j) => (j / 28) * Math.PI * 2) as [number, number]; const p = (t: number, q: number): At => [Math.sin(t) * q, cy + Math.cos(t) * q, 0]; k.slab([p(a, r + 0.03), p(b, r + 0.03), p(b, r - 0.04), p(a, r - 0.04)], 0.09, body, { grain: [Math.cos(a), -Math.sin(a), 0] }); }
    else k.tube(circle(0), 0.03, body, { sides: 9, closed: true });
    const cord = paint.ropes(wooden ? "#efe6d2" : "#f0ead8");
    const y = Math.max(0.42, cy - r * 0.62);
    const half = Math.sqrt(r * r - (cy - y) ** 2);
    for (const e of SIDES) for (const z of SIDES) k.rope([e * half * 0.92, y, z * rail * 0.7], [e * r * 0.45, cy + r * 0.86, 0], cord, { radius: 0.012 });
    for (let i = 0; i < 9; i++) { const t = -1 + i / 4; k.rope([-half * 0.9, y + 0.03, t * rail * 0.66], [half * 0.9, y + 0.03, t * rail * 0.66], cord, { radius: 0.007, sag: 0.09, sides: 4, parts: 6 }); }
    for (const z of SIDES) k.pole([-half * 0.93, y + 0.02, z * rail * 0.72], [half * 0.93, y + 0.02, z * rail * 0.72], 0.018, body, { sides: 7 });
    k.cushion([0, y + 0.0, 0], [half * 1.7, 0.12, rail * 1.3], paint.fabric(s.cloth), { puff: 0.05 });
    for (const e of SIDES) k.cushion([e * half * 0.5, y + 0.11, -rail * 0.45], [0.42, 0.4, 0.13], paint.fabric(e > 0 ? s.accent : s.cloth), { turn: [-0.3, -e * 0.25, 0], puff: 0.06 });
  }),

  /** Two benches face to face on one floor that swings as a whole. */
  "face-to-face": define({ cover: "shingles" as "shingles" | "cloth" | "none", make: "wood" as "wood" | "steel", frame: "#a8713f", wood: "#a8713f", roof: "#7a4a3c" }, (k, { w, d, h }, s) => {
    const steel = s.make === "steel";
    const body = steel ? paint.metal(s.frame) : paint.wood(s.frame);
    const over = s.cover === "none" ? 0 : 0.12;
    const [x, z] = [w / 2 - over - 0.05, d / 2 - over - 0.05];
    const rise = s.cover === "shingles" ? 0.36 : s.cover === "cloth" ? 0.24 : 0;
    const eaves = h - rise - (s.cover === "none" ? 0 : 0.05);
    const post = steel ? 0.045 : 0.08;
    const lean = s.cover === "none" ? 0.3 : 0.12;
    const post2 = (a: number, b: number) => { if (steel) k.pole([a * x, 0, b * z], [a * (x - lean), eaves, b * z], 0.024, body); else k.beam([a * x, 0, b * z], [a * (x - lean), eaves - 0.02, b * z], [post, post], body); };
    for (const a of SIDES) for (const b of SIDES) post2(a, b);
    for (const b of SIDES) { k.beam([-x, 0.05, b * z], [x, 0.05, b * z], [post * 0.7, post], body); k.beam([-x + lean - 0.06, eaves - 0.06, b * z], [x - lean + 0.06, eaves - 0.06, b * z], [post * 0.8, 0.09], body); }
    for (const a of SIDES) { k.beam([a * (x - lean), eaves - 0.06, -z], [a * (x - lean), eaves - 0.06, z], [post * 0.8, 0.09], body); k.beam([a * x, 0.05, -z], [a * x, 0.05, z], [post * 0.7, post], body); }
    if (s.cover === "shingles") k.roof("gable", { at: [0, eaves, 0], size: [w - 0.03, d - 0.06], rise, paint: paint.shingles(s.roof), gable: paint.wood(s.wood), ridge: "x", trim: paint.wood(s.wood) });
    else if (s.cover === "cloth") {
      k.sheet((u, v) => [(u - 0.5) * w, eaves + 0.05 + (rise - 0.01) * (1 - (2 * u - 1) ** 2), (0.5 - v) * d], paint.fabric(s.roof), { parts: [10, 4], thickness: 0.006 });
      for (const e of SIDES) k.sheet((u, v) => [e * w / 2, eaves + 0.053 - (1 - v) * (0.09 + 0.03 * Math.abs(Math.sin(u * 5 * Math.PI))), (0.5 - u) * d * e], paint.fabric(s.roof), { parts: [20, 1] });
    }
    const wide = 2 * z - 0.26;
    const reach = Math.min(0.92, x - lean + 0.02);
    k.deck([0, 0.16, 0], [reach * 1.35, wide], { board: 0.085, gap: 0.014, thick: 0.022, along: "z" }, paint.wood(s.wood));
    for (const b of SIDES) k.beam([-reach, 0.14, b * (wide / 2 - 0.03)], [reach, 0.14, b * (wide / 2 - 0.03)], [0.04, 0.05], body);
    for (const a of SIDES) {
      k.within([a * (reach - 0.24), 0.02, 0], -a * Math.PI / 2, () => swingBench(k, { wide, deep: 0.42, wood: s.wood, back: 0.48 }));
      for (const b of SIDES) { k.beam([a * (reach - 0.03), 0.14, b * (z - 0.075)], [a * (x - lean - 0.12), eaves - 0.08, b * (z - 0.075)], [0.022, 0.045], body); k.pole([a * (x - lean - 0.12), eaves - 0.1, b * (z - 0.1)], [a * (x - lean - 0.12), eaves - 0.1, b * (z + 0.03)], 0.014, paint.galvanised(), { sides: 6 }); }
    }
    if (s.cover !== "none" && !steel) { for (const a of SIDES) k.pole([a * 0.1, 0.62, 0], [a * 0.1, 0.62, 0.001], 0.01, body); }
  }),

  /** A bench that glides on short links over a low base. */
  "glider-bench": define({ stand: false as boolean, wood: "#a8713f", cushions: true as boolean, cloth: "#6f8794" }, (k, { w, d, h }, s) => {
    const wood = paint.wood(s.wood);
    const x = w / 2 - 0.05;
    for (const a of SIDES) {
      k.beam([a * x, 0.05, -d / 2], [a * x, 0.05, d / 2], [0.06, 0.1], wood);
      for (const b of SIDES) {
        k.beam([a * x, 0.08, b * d * 0.36], [a * x, 0.44, b * d * 0.3], [0.05, 0.08], wood);
        k.beam([a * (x - 0.045), 0.4, b * d * 0.29], [a * (x - 0.045), 0.17, b * d * 0.23], [0.012, 0.035], paint.galvanised());
        for (const y of [0.4, 0.17]) k.pole([a * (x - 0.07), y, b * d * (y > 0.3 ? 0.29 : 0.23)], [a * (x + 0.03), y, b * d * (y > 0.3 ? 0.29 : 0.23)], 0.013, paint.galvanised(), { sides: 6 });
      }
      k.beam([a * x, 0.45, -d * 0.36], [a * x, 0.45, d * 0.36], [0.055, 0.05], wood);
    }
    k.beam([-x, 0.06, -d * 0.2], [x, 0.06, -d * 0.2], [0.05, 0.09], wood);
    k.beam([-x, 0.06, d * 0.2], [x, 0.06, d * 0.2], [0.05, 0.09], wood);
    const wide = 2 * x - 0.16;
    const deep = Math.min(0.54, d * 0.7);
    swingBench(k, { wide, deep, seat: 0.45, back: h - 0.46, wood: s.wood, stand: s.stand, cloth: s.cushions ? s.cloth : undefined });
    for (const a of SIDES) { k.beam([a * (wide / 2 - 0.05), 0.16, -deep / 2], [a * (wide / 2 - 0.05), 0.16, deep / 2], [0.045, 0.06], wood); for (const b of SIDES) k.beam([a * (wide / 2 - 0.05), 0.16, b * deep * 0.4], [a * (wide / 2 - 0.05), 0.42, b * deep * 0.4], [0.045, 0.045], wood); }
  }),

  /** A beam over a stand in the middle: one goes up when the other goes down. */
  seesaw: define({ make: "log" as "log" | "steel", places: 2, wood: "#b98a55", seat: "#b3432f" }, (k, { w, d, h }, s) => {
    const steel = s.make === "steel";
    const body = steel ? paint.metal(s.wood) : paint.roughWood(s.wood);
    const y = steel ? 0.5 : 0.48;
    const tilt = Math.asin(Math.max(0, Math.min(0.5, (h - y - 0.33) / (w / 2 - 0.5))));
    const long = (w / 2) / Math.cos(tilt) - 0.02;
    for (const e of SIDES) {
      if (steel) { k.tube([[e * 0.32, 0.02, d / 2 - 0.03], [0, y - 0.03, d * 0.16], [0, y - 0.03, -d * 0.16], [e * 0.32, 0.02, -d / 2 + 0.03]], 0.025, body, { sides: 8, curve: 3 }); }
      else { k.pole([e * 0.02, 0, e * (d / 2 - 0.06)], [0, y + 0.1, e * 0.13], 0.06, body, { sides: 10, ends: paint.logEnd() }); k.pole([e * 0.36, 0, e * 0.2], [0, y, e * 0.14], 0.045, body, { sides: 8, ends: paint.logEnd() }); k.pole([-e * 0.36, 0, e * 0.2], [0, y, e * 0.14], 0.045, body, { sides: 8, ends: paint.logEnd() }); }
      if (!steel) k.tube(Array.from({ length: 9 }, (_, i): At => { const a = (i / 8) * Math.PI; return [e * (w / 2 - 0.24), Math.sin(a) * 0.13 - 0.02, Math.cos(a) * 0.25]; }), 0.07, paint.rubber("#3a3b3c"), { sides: 10 });
    }
    k.pole([0, y, -0.2], [0, y, 0.2], 0.018, paint.galvanised());
    k.within([0, y + 0.02, 0], [0, 0, tilt], () => {
      if (steel) k.box([0, -0.04, 0], [2 * long, 0.08, 0.06], body);
      else k.pole([-long, 0.02, 0], [long, 0.02, 0], 0.07, body, { sides: 11, ends: paint.logEnd() });
      for (const e of SIDES) for (let i = 0; i < s.places / 2; i++) {
        const c = e * (long - 0.2 - i * 0.55);
        k.box([c, steel ? 0.04 : 0.08, 0], [0.32, 0.035, 0.24], paint.paintedWood(s.seat));
        k.cushion([c + e * 0.03, steel ? 0.075 : 0.115, 0], [0.24, 0.03, 0.22], paint.paintedWood(s.seat), { puff: 0.05 });
        const g = c - e * 0.27;
        k.tube([[g, 0.03, -0.05], [g, 0.27, -0.14], [g, 0.3, 0], [g, 0.27, 0.14], [g, 0.03, 0.05]], 0.014, steel ? body : paint.galvanised(), { sides: 7, curve: 3 });
      }
    });
  }),

  /** A low frame of thick plastic pipe for the smallest. */
  toddler: define({ make: "plastic" as "plastic" | "wood", frame: "#5b9a8b", joint: "#e8c35a", seat: "#d9694a" }, (k, { w, d, h }, s) => {
    const wooden = s.make === "wood";
    const body = wooden ? paint.wood(s.frame) : paint.plastic(s.frame);
    const joint = paint.plastic(s.joint);
    const r = wooden ? 0.03 : 0.045;
    const x = w / 2 - (wooden ? 0.05 : 0.09);
    k.pole([-x, h - r * 1.25, 0], [x, h - r * 1.25, 0], r, body, { sides: 12 });
    for (const e of SIDES) {
      if (wooden) k.slab([[e * x, h, 0.1], [e * x, h, -0.1], [e * x, 0, -d / 2], [e * x, 0, -d / 2 + 0.14], [e * x, h * 0.32, -d / 2 + 0.26], [e * x, h * 0.62, -0.06], [e * x, h * 0.62, 0.06], [e * x, h * 0.32, d / 2 - 0.26], [e * x, 0, d / 2 - 0.14], [e * x, 0, d / 2]], 0.035, body, { grain: [0, 1, 0] });
      else {
        for (const z of SIDES) k.pole([e * x, 0.03, z * (d / 2 - r)], [e * x, h - r, z * 0.02], r, body, { sides: 12 });
        k.lathe([e * x, h - 0.15, 0], [[0.09, 0], [0.085, 0.09], [0.06, 0.15], [0, 0.15]], joint, { sides: 14 });
        k.pole([e * x, 0.05, -d / 2 + 0.02], [e * x, 0.05, d / 2 - 0.02], r, joint, { sides: 12 });
      }
      for (const z of SIDES) k.lathe([e * x, 0, z * (d / 2 - r - 0.01)], [[r + 0.012, 0], [r + 0.012, 0.05], [r, 0.07]], paint.rubber(), { sides: 12 });
    }
    k.pole([-x, 0.09, -d * 0.42], [x, 0.09, -d * 0.42], r * 0.8, wooden ? body : joint, { sides: 10 });
    babySeat(k, [0, h - r * 2.2, 0], h - r * 2.2 - 0.32, { seat: s.seat });
  }),

  /** Trunks as they grew, with forks that carry a crooked beam. */
  branches: define({ items: "log", wood: "#8b7258" }, (k, { w, d, h }, s) => {
    const bark = paint.bark(s.wood);
    const x = w / 2 - 0.3;
    const bend = (t: number) => 0.05 * Math.sin(t * 7) ;
    k.tube(Array.from({ length: 9 }, (_, i): At => { const t = i / 8; return [(t - 0.5) * w, h - 0.17 + bend(t), 0.04 * Math.sin(t * 9)]; }), 0.075, bark, { sides: 9, curve: 2 });
    for (const e of SIDES) {
      k.tube([[e * (x + 0.05), 0, d * 0.12], [e * (x + 0.02), h * 0.3, d * 0.06], [e * x, h * 0.62, -0.03], [e * x, h * 0.8, 0]], 0.085, bark, { sides: 9, curve: 3 });
      for (const z of SIDES) k.tube([[e * x, h * 0.68, 0], [e * (x + 0.02), h * 0.8, z * 0.09], [e * (x + 0.04), h - 0.02, z * 0.13]], 0.05, bark, { sides: 8, curve: 3 });
      k.tube([[e * (x + 0.02), 0, -d / 2 + 0.06], [e * x, h * 0.32, -d * 0.3], [e * x, h * 0.66, -0.05]], 0.06, bark, { sides: 8, curve: 2 });
      k.tube([[e * (x - 0.04), 0, d / 2 - 0.05], [e * x, h * 0.22, d * 0.3], [e * x, h * 0.5, 0.04]], 0.045, bark, { sides: 7, curve: 2 });
      k.tube([[e * (x + 0.02), h * 0.5, 0], [e * (x + 0.12), h * 0.6, 0.06], [e * (x + 0.2), h * 0.66, 0.05]], 0.022, bark, { sides: 6, curve: 2 });
      k.around(5, 0.2, ([a, , c]) => k.rock([e * (x + 0.05) + a, 0, d * 0.12 + c], [0.2, 0.13, 0.17], paint.stone()));
      k.tube(Array.from({ length: 10 }, (_, i): At => { const a = (i / 10) * Math.PI * 2; return [e * x + Math.cos(a) * 0.1, h - 0.21 + Math.cos(a) * 0.05, Math.sin(a) * 0.15]; }), 0.014, paint.ropes(), { closed: true, sides: 5 });
    }
    hangAll(k, s.items, h - 0.22, 2 * x - 0.4, { seat: "#b08a5a" });
  }),
};
