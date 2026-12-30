import { define } from "../../define";
import type { Kit } from "../../kit";
import * as paint from "../../paints";

/** A heap between walls. `full` is the height of its middle. */
function heap(k: Kit, x: number, [w, d]: [number, number], full: number, colour: string) {
  const bumps = [k.random(0, 6), k.random(0, 6)] as const;
  k.sheet((u, v) => { const hill = Math.sin(Math.PI * (0.12 + u * 0.76)) * Math.sin(Math.PI * (0.16 + v * 0.7)); return [x + (u - 0.5) * w, full * (0.62 + 0.38 * hill) + 0.025 * Math.sin(u * 9 + bumps[0]) * Math.sin(v * 8 + bumps[1]), (0.5 - v) * d]; }, paint.compost(colour), { parts: [7, 7] });
}

export const BUILDS = {
  /** Bays side by side between walls of boards with gaps. The boards of the front slide out from above. */
  "slatted-bays": define({ bays: 3, wood: "#b98a5a", posts: "#94683f", lid: false }, (k, { w, d, h }, s) => {
    const post = 0.07;
    const board = paint.roughWood(s.wood);
    const upright = paint.roughWood(s.posts);
    const step = (w - post) / s.bays;
    const rows = Math.max(4, Math.round((h - 0.08) / 0.128));
    const lift = (h - 0.08) / rows;
    for (let i = 0; i <= s.bays; i++) {
      const x = -w / 2 + post / 2 + i * step;
      for (const z of [-1, 1]) k.box([x, 0, z * (d / 2 - post / 2)], [post, h, post], upright);
      for (let r = 0; r < rows; r++) k.beam([x, 0.05 + (r + 0.42) * lift, -d / 2 + post], [x, 0.05 + (r + 0.42) * lift, d / 2 - post], [0.022, 0.095], board);
      for (const side of [-1, 1]) if (x * side < w / 2 - post) k.box([x + side * (post / 2 + 0.034), 0, d / 2 - post - 0.012], [0.026, h - 0.04, 0.024], upright);
    }
    for (let i = 0; i < s.bays; i++) {
      const x = -w / 2 + post / 2 + (i + 0.5) * step;
      const inside = step - post;
      for (let r = 0; r < rows; r++) k.beam([x - step / 2, 0.05 + (r + 0.42) * lift, -d / 2 + 0.011], [x + step / 2, 0.05 + (r + 0.42) * lift, -d / 2 + 0.011], [0.022, 0.095], board);
      const open = [rows, Math.ceil(rows * 0.6), Math.ceil(rows * 0.3)][i % 3]!;
      for (let r = 0; r < open; r++) k.beam([x - inside / 2 + 0.006, 0.05 + (r + 0.42) * lift, d / 2 - post / 2], [x + inside / 2 - 0.006, 0.05 + (r + 0.42) * lift, d / 2 - post / 2], [0.022, 0.095], board);
      heap(k, x, [step - 0.03, d - post - 0.03], h * [0.8, 0.62, 0.36][i % 3]!, ["#ffffff", "#c9b8a4", "#8d7762"][i % 3]!);
      if (s.lid && i === 0) k.deck([x, h - 0.022, 0], [step, d - 0.02], { board: 0.13, thick: 0.022 }, board);
    }
    const straw = paint.wood("#c9b27a");
    for (let i = 0; i < 14; i++) {
      const [x, z, a] = [-w / 2 + step * k.random(0.3, 0.75), k.random(-0.25, 0.2) * d, k.random(0, 6)];
      k.beam([x, h * 0.78, z], [x + Math.sin(a) * 0.17, h * 0.78 + k.random(0.02, 0.07), z + Math.cos(a) * 0.17], [0.006, 0.006], straw);
    }
  }),

  /** A closed plastic bin, narrower at the top, with a round lid and a hatch at the bottom. */
  "thermo-bin": define({ body: "#33483a", lid: "#25352b", ribs: 5 }, (k, { w, d, h }, s) => {
    const [body, lid] = [paint.plastic(s.body), paint.plastic(s.lid)];
    const top = h * 0.86;
    const narrow = 0.74;
    const wide = (y: number) => 1 - (1 - narrow) * (y / top);
    const [x, z] = [w / 2 - 0.004, d / 2 - 0.004];
    const cut = 0.14;
    const ring = (y: number, more = 0) => {
      const [a, b] = [x * wide(y) + more, z * wide(y) + more];
      const [p, q] = [a - x * cut, b - z * cut];
      return [[p, b], [a, q], [a, -q], [p, -b], [-p, -b], [-a, -q], [-a, q], [-p, b]].map(([u, v]) => [u!, y, v!] as const);
    };
    const levels = Array.from({ length: s.ribs + 1 }, (_, i) => (i / s.ribs) * top);
    levels.slice(1).forEach((y, i) => {
      const low = levels[i]!;
      const [a, b] = [ring(low), ring(y)];
      a.forEach((p, m) => { const n = (m + 1) % 8; k.slab([a[n]!, p, b[m]!, b[n]!], 0.006, body); });
      k.tube(ring(y - 0.012), 0.012, body, { sides: 6, closed: true });
    });
    k.slab([...ring(top, 0.012)], 0.02, body);
    const over = Math.min(x, z) * narrow * 0.9;
    const oval: [number, number] = [x / Math.min(x, z), z / Math.min(x, z)];
    k.lathe([0, top, 0], [[over, 0], [over, 0.03], [over * 0.94, 0.045], [over * 0.86, (h - top) * 0.62], [over * 0.3, (h - top) * 0.8], [0, (h - top) * 0.8]], lid, { sides: 20, stretch: oval });
    k.tube([[-0.085, top + (h - top) * 0.72, 0], [-0.07, h - 0.011, 0], [0.07, h - 0.011, 0], [0.085, top + (h - top) * 0.72, 0]], 0.011, lid, { sides: 6, curve: 3 });
    for (const side of [-1, 1]) k.box([side * over * 0.8 * oval[0], top + 0.012, 0], [0.05, 0.035, 0.09], body);
    const lean = Math.atan2(z * (1 - narrow), top);
    k.within([0, 0.03, z * wide(0.03) + 0.002], [-lean, 0, 0], () => {
      const [hw, hh] = [w * 0.44, h * 0.29];
      k.box([0, 0, 0.006], [hw, hh, 0.02], lid);
      k.box([0, hh * 0.1, 0.018], [hw * 0.84, hh * 0.62, 0.008], body);
      k.box([0, hh - 0.036, 0.024], [hw * 0.4, 0.022, 0.03], lid);
      for (const e of [-1, 1]) k.box([e * hw * 0.47, hh * 0.35, 0.02], [0.02, hh * 0.3, 0.016], body);
    });
    for (const face of [1, 2, 3]) k.within([0, 0, 0], (face * Math.PI) / 2, () => {
      const [half, out] = face === 2 ? [x, z] : [z, x];
      for (let r = 0; r < 3; r++) for (const c of [-1, 0, 1]) { const y = top * (0.29 + r * 0.2); k.box([c * half * 0.36, y, out * wide(y + 0.01) + 0.001], [half * 0.22, 0.018, 0.012], paint.rubber()); }
    });
  }),

  /** A drum on an axle that is turned by hand, in a frame of pipe. */
  tumbler: define({ drum: "#2f3335", hatch: "#6d9a3c", frame: "#8d9498", panels: 8 }, (k, { w, d, h }, s) => {
    const [drum, hatch, pipe] = [paint.plastic(s.drum), paint.plastic(s.hatch), paint.metal(s.frame)];
    const r = Math.min(d / 2 - 0.03, h * 0.36);
    const y = h - r - 0.012;
    const long = w - 0.2;
    k.within([0, y, 0], [0, 0, Math.PI / 2], () => {
      const l = long / 2;
      k.lathe([0, 0, 0], [[0, -l], [r * 0.5, -l], [r * 0.92, -l + 0.03], [r, -l + 0.06], [r, -0.022], [r * 0.95, -0.02], [r * 0.95, 0.02], [r, 0.022], [r, l - 0.06], [r * 0.92, l - 0.03], [r * 0.5, l], [0, l]], drum, { sides: s.panels, turn: Math.PI / s.panels, facets: true });
      k.around(s.panels, r, ([a, , c], turn) => { for (const e of [-1, 1]) k.within([a, e * (l * 0.52 + 0.005), c], turn, () => k.box([0, -l * 0.38, -0.004], [0.026, l * 0.76, 0.028], drum)); }, Math.PI / s.panels);
      k.around(s.panels, r * 0.62, ([a, , c]) => { for (const e of [-1, 1]) k.pole([a, e * (l - 0.014), c], [a, e * (l + 0.004), c], 0.024, paint.rubber(), { sides: 8 }); });
    });
    const flat = r * Math.cos(Math.PI / s.panels);
    k.within([-long * 0.24, y, 0], [(-2 * Math.PI) / s.panels, 0, 0], () => {
      const wide = 2 * r * Math.sin(Math.PI / s.panels) * 0.82;
      k.box([0, -wide / 2, flat], [long * 0.38, wide, 0.02], hatch);
      k.box([0, -wide / 2 + 0.03, flat + 0.012], [long * 0.32, wide - 0.06, 0.014], hatch);
      k.tube([[-0.06, 0, flat + 0.02], [-0.05, 0, flat + 0.055], [0.05, 0, flat + 0.055], [0.06, 0, flat + 0.02]], 0.009, drum, { sides: 6, curve: 2 });
    });
    const x = w / 2 - 0.022;
    k.pole([-w / 2, y, 0], [w / 2, y, 0], 0.016, paint.galvanised(), { sides: 8 });
    for (const side of [-1, 1]) {
      const foot = d / 2 - 0.02;
      k.tube([[side * (x - 0.02), 0, foot], [side * (x - 0.02), y - 0.05, 0.04], [side * (x - 0.02), y + 0.02, 0], [side * (x - 0.02), y - 0.05, -0.04], [side * (x - 0.02), 0, -foot]], 0.018, pipe, { sides: 8, curve: 2 });
      k.pole([side * (x - 0.02), y * 0.32, -foot * 0.7], [side * (x - 0.02), y * 0.32, foot * 0.7], 0.014, pipe);
      for (const z of [-1, 1]) k.lathe([side * (x - 0.02), 0, z * (foot - 0.006)], [[0.026, 0], [0.026, 0.05], [0.018, 0.055]], paint.rubber(), { sides: 8 });
    }
    for (const z of [-1, 1]) k.pole([-x + 0.02, y * 0.32, z * (d / 2) * 0.67], [x - 0.02, y * 0.32, z * (d / 2) * 0.67], 0.014, pipe);
  }),
};
