import { define } from "../../define";
import type { At, Kit } from "../../kit";
import * as paint from "../../paints";

const SEAT = 0.42;

/** A seat of its own frame: `at` is where it hangs from, `long` how far down it is. */
function plankSeat(k: Kit, at: At, long: number, { seat, chain }: { seat: string; chain: boolean }) {
  const hang = chain ? paint.chains() : paint.ropes();
  const y = at[1] - long;
  for (const s of [-1, 1]) {
    const [top, low]: [At, At] = [[at[0] + s * 0.25, at[1], at[2]], [at[0] + s * 0.23, y + 0.03, at[2]]];
    if (chain) k.chain(top, low, hang); else k.rope(top, low, hang, { radius: 0.012 });
    k.lathe([low[0], y - 0.045, low[2]], [[0, 0], [0.022, 0.012], [0.022, 0.03], [0, 0.045]], hang, { sides: 6 });
    k.pole([top[0], at[1] + 0.05, top[2]], [top[0], at[1] - 0.05, top[2]], 0.011, paint.galvanised(), { sides: 6 });
    k.box([at[0] + s * 0.17, y - 0.028, at[2]], [0.035, 0.028, 0.17], paint.wood(seat));
  }
  k.beam([at[0] - 0.27, y + 0.014, at[2] - 0.051], [at[0] + 0.27, y + 0.014, at[2] - 0.051], [0.096, 0.028], paint.paintedWood(seat));
  k.beam([at[0] - 0.27, y + 0.014, at[2] + 0.051], [at[0] + 0.27, y + 0.014, at[2] + 0.051], [0.096, 0.028], paint.paintedWood(seat));
}

export const BUILDS = {
  /** Two pairs of round logs that cross under a long log. */
  "log-frame": define({ seats: 2, chain: false, ladder: false, wood: "#c69560", seat: "#b3432f" }, (k, { w, d, h }, s) => {
    const r = Math.min(0.06, h * 0.03);
    const log = paint.roughWood(s.wood);
    const ends = paint.logEnd();
    const beam = h - r;
    k.pole([-w / 2, beam, 0], [w / 2, beam, 0], r, log, { sides: 10, ends });
    const x = w / 2 - 0.2;
    for (const side of [-1, 1]) {
      const foot = d / 2 - r;
      for (const z of [-1, 1]) k.pole([side * x, 0, z * foot], [side * (x - 0.02), beam - r * 0.4, z * r * 1.1], r * 0.95, log, { sides: 10, ends });
      const low = 0.3;
      const reach = foot + (r * 1.1 - foot) * (low / beam);
      k.pole([side * x, h * low, -reach - 0.09], [side * x, h * low, reach + 0.09], r * 0.75, log, { sides: 8, ends });
      k.pole([side * (x + 0.075), beam - 0.13, 0], [side * (x - 0.11), beam - 0.13, 0], 0.009, paint.galvanised(), { sides: 6 });
      if (s.ladder && side > 0) for (let i = 1; i < 5; i++) {
        const t = low + i * 0.14;
        const out = foot + (r * 1.1 - foot) * t;
        k.pole([x, beam * t, -out], [x, beam * t, out], 0.018, paint.wood(s.wood), { sides: 6, ends });
      }
      for (const z of [-1, 1]) k.rock([side * x, 0, z * (foot - 0.01)], [r * 3.4, 0.05, r * 3], paint.stone());
    }
    const free = 2 * x - 0.5;
    for (let i = 0; i < s.seats; i++) plankSeat(k, [((i + 0.5) / s.seats - 0.5) * free, beam - r, 0], beam - r - SEAT, s);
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

  /** A round nest of rope for several children, on four long ropes. */
  "nest-swing": define({ frame: "#4f7f8c", ring: "#e0a63a", net: "#2e3437", nest: 1 }, (k, { w, d, h }, s) => {
    const pipe = paint.metal(s.frame);
    const r = 0.035;
    const x = w / 2 - r - 0.03;
    const foot = d / 2 - r;
    const beam = h - r;
    k.pole([-x + 0.12, beam, 0], [x - 0.12, beam, 0], r, pipe, { sides: 10 });
    for (const side of [-1, 1]) {
      k.tube([[side * x, 0, foot], [side * (x - 0.1), h * 0.72, d * 0.17], [side * (x - 0.14), beam - 0.01, 0.05], [side * (x - 0.14), beam - 0.01, -0.05], [side * (x - 0.1), h * 0.72, -d * 0.17], [side * x, 0, -foot]], r * 0.92, pipe, { sides: 9, curve: 4 });
      k.tube([[side * (x - 0.045), h * 0.33, foot * 0.76], [side * (x - 0.045), h * 0.33, -foot * 0.76]], r * 0.6, pipe, { sides: 7 });
      for (const z of [-1, 1]) k.lathe([side * x, 0, z * foot], [[r * 1.7, 0], [r * 1.7, 0.012], [r * 1.05, 0.03], [r * 1.02, 0.09]], paint.rubber(), { sides: 10 });
    }
    const radius = Math.min(s.nest / 2, w * 0.3, d * 0.42);
    const y = 0.45;
    const ring = Array.from({ length: 20 }, (_, i): At => { const a = (i / 20) * Math.PI * 2; return [Math.sin(a) * radius, y, Math.cos(a) * radius]; });
    k.tube(ring, 0.042, paint.fabric(s.ring), { sides: 8, closed: true });
    for (let i = 0; i < 20; i++) {
      const a = ((i + 0.5) / 20) * Math.PI * 2;
      k.within([Math.sin(a) * radius, y, Math.cos(a) * radius], a, () => k.box([0, -0.046, 0], [0.018, 0.092, 0.092], paint.ropes(s.net)));
    }
    const cord = paint.ropes(s.net);
    for (const q of [0.32, 0.62, 0.86]) k.tube(Array.from({ length: 16 }, (_, i): At => { const a = (i / 16) * Math.PI * 2; return [Math.sin(a) * radius * q, y - 0.09 * (1 - q * q), Math.cos(a) * radius * q]; }), 0.008, cord, { sides: 4, closed: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      k.rope([Math.sin(a) * radius, y, Math.cos(a) * radius], [-Math.sin(a) * radius, y, -Math.cos(a) * radius], cord, { radius: 0.008, sag: 0.09, sides: 4, parts: 8 });
    }
    for (const side of [-1, 1]) {
      const hook: At = [side * (radius * 0.72 + 0.06), beam - r - 0.06, 0];
      k.pole([hook[0], beam, 0], hook, 0.012, paint.galvanised(), { sides: 6 });
      k.lathe([hook[0], hook[1] - 0.03, 0], [[0, 0], [0.02, 0.012], [0.02, 0.035], [0, 0.045]], paint.galvanised(), { sides: 8 });
      for (const z of [-1, 1]) k.rope(hook, [side * radius * 0.74, y + 0.03, z * radius * 0.68], paint.ropes(s.net), { radius: 0.011 });
    }
  }),
};
