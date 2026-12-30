import type { Material } from "./piece";

/** Colour (0 to 1, multiplied by the colour of the part), height of the relief (0 to 1) and how much covers (0 to 1). */
export type Texel = [r: number, g: number, b: number, height: number, cover: number];
export interface SurfaceKind {
  /** Metres that one copy of the picture takes: along the grain, across it. */
  size: [number, number];
  roughness: number;
  metalness?: number;
  /** Depth of the relief in metres. */
  relief?: number;
  /** Holes: what covers less than half is left out. */
  cut?: true;
  /** Thin threads that would flicker as holes, so they are blended. They throw no shadow. */
  veil?: true;
  /** Seen through. */
  clear?: number;
  /** Thin, so it is seen from both sides. */
  twoSided?: true;
  /** Shows the sky. */
  mirrors?: true;
  glows?: number;
  /** How much one board or stone differs from the next in brightness. */
  varies?: number;
  /** Has a top and a bottom, as rows of bricks do, so it never lies on its side. */
  laid?: true;
  /** The picture fits the part once and is not repeated. */
  whole?: true;
  at: (u: number, v: number) => Texel;
}

const TURN = Math.PI * 2;
const mod = (a: number, n: number) => ((a % n) + n) % n;
const part = (x: number) => x - Math.floor(x);
const dot = (x: number, y: number, seed: number) => part(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453);
const ease = (t: number) => t * t * (3 - 2 * t);
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const step = (from: number, to: number, x: number) => ease(clamp((x - from) / (to - from)));

/** Soft noise that repeats after `nx` and `ny` waves. */
function noise(u: number, v: number, nx: number, ny: number, seed = 0): number {
  const [x, y] = [u * nx, v * ny];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [s, t] = [ease(x - i), ease(y - j)];
  const at = (a: number, b: number) => dot(mod(a, nx), mod(b, ny), seed);
  return blend(blend(at(i, j), at(i + 1, j), s), blend(at(i, j + 1), at(i + 1, j + 1), s), t);
}
const rough = (u: number, v: number, nx: number, ny: number, seed = 0) => noise(u, v, nx, ny, seed) * 0.55 + noise(u, v, nx * 2, ny * 2, seed + 1) * 0.3 + noise(u, v, nx * 4, ny * 4, seed + 2) * 0.15;

/** Cells around scattered points: distance to the nearest edge, a number of the cell. */
function cells(u: number, v: number, nx: number, ny: number, seed = 0): { edge: number; id: number; middle: number } {
  const [x, y] = [u * nx, v * ny];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let [near, next, id] = [9, 9, 0];
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const [p, q] = [mod(a, nx), mod(b, ny)];
    const away = Math.hypot(a + 0.15 + 0.7 * dot(p, q, seed) - x, b + 0.15 + 0.7 * dot(p, q, seed + 5) - y);
    if (away < near) [near, next, id] = [away, near, dot(p, q, seed + 9)];
    else if (away < next) next = away;
  }
  return { edge: next - near, id, middle: near };
}

const grey = (k: number, height = 0.5, cover = 1): Texel => [k, k, k, height, cover];
const tinted = ([r, g, b]: readonly number[], k: number, height = 0.5, cover = 1): Texel => [r! * k, g! * k, b! * k, height, cover];

function wood(u: number, v: number, dry = 0): Texel {
  const drift = noise(u, v, 2, 3, 3);
  const rings = 0.5 + 0.5 * Math.sin((v * 9 + drift * 2.2 + noise(u, v, 4, 6, 4) * 0.35) * TURN);
  const fibre = noise(u, v, 9, 110, 7) * 0.6 + noise(u, v, 20, 200, 8) * 0.4;
  const crack = step(0.74, 0.9, noise(u, v, 5, 70, 11)) * dry;
  const k = 1.02 - rings ** 3 * (0.17 - dry * 0.05) - (1 - fibre) * (0.13 + dry * 0.1) - crack * 0.26 - drift * 0.06;
  return [k, k * (0.985 - rings ** 3 * 0.03), k * (0.965 - rings ** 3 * 0.07), 0.6 + fibre * 0.4 - crack * 0.6 - rings * 0.1, 1];
}

/** Rows of bricks with mortar. `across` and `up` are how many there are in the picture. */
function brick(u: number, v: number, clay: readonly number[], mortar: readonly number[], across = 4, up = 8): Texel {
  const row = Math.floor(v * up);
  const x = u * across + (row % 2) * 0.5;
  const [fx, fy] = [part(x), part(v * up)];
  const [gx, gy] = [0.045, 0.14];
  const inside = Math.min(step(0, gx, fx) * step(0, gx, 1 - fx), step(0, gy, fy) * step(0, gy, 1 - fy));
  const id = dot(mod(Math.floor(x), across), mod(row, up), 21);
  const grain = rough(u, v, 40, 30, 23);
  if (inside < 0.5) return tinted(mortar, 0.86 + grain * 0.2, 0.1 + grain * 0.1);
  return tinted(clay, 0.72 + id * 0.36 + grain * 0.14 - 0.07, 0.75 + grain * 0.25);
}

/** Stones of different sizes in light mortar. */
function masonry(u: number, v: number): Texel {
  const [a, b] = [part(u + (noise(u, v, 6, 6, 31) - 0.5) * 0.03), part(v + (noise(u, v, 6, 6, 32) - 0.5) * 0.03)];
  const { edge, id } = cells(a, b, 4, 5, 33);
  const grain = rough(u, v, 24, 24, 35);
  const stone = step(0.05, 0.11, edge);
  const k = blend(0.93, 0.5 + id * 0.38 + grain * 0.22, stone);
  return [k, k * (0.985 - id * 0.03 * stone), k * (0.96 - id * 0.06 * stone), stone * (0.55 + 0.25 * step(0.05, 0.4, edge) + grain * 0.2), 1];
}

/** Overlapping rows. `v` runs up the slope, so the lower end of a row lies on the row below. */
function shingles(u: number, v: number, across: number, up: number, slit: number, streaks: number): Texel {
  const row = Math.floor(mod(v, 1) * up);
  const shift = dot(row, 3, 41);
  const x = u * across + Math.round(shift * across) + (row % 2) * 0.5;
  const fy = part(v * up);
  const id = dot(mod(Math.floor(x), across), row, 43);
  const gap = 1 - step(0, slit, Math.min(part(x), 1 - part(x)));
  const low = 0.04 + dot(mod(Math.floor(x), across), row, 47) * 0.05 * (streaks ? 1 : 0);
  const lip = step(0, low, fy);
  const grain = streaks ? noise(u, v, 130, 6, 45) : rough(u, v, 70, 70, 45);
  const k = (0.66 + id * 0.26 + grain * 0.2) * (1 - gap * 0.5) * (0.5 + 0.5 * lip) * (1 - 0.22 * step(0.75, 1, fy));
  return grey(k, clamp((1 - fy) * 0.8 + 0.2) * (1 - gap * 0.7) * lip + grain * 0.06);
}

function tiles(u: number, v: number): Texel {
  const [across, up] = [4, 3];
  const fy = part(v * up);
  const fx = part(u * across);
  const id = dot(Math.floor(mod(u * across, across)), Math.floor(mod(v * up, up)), 51);
  const wave = fx < 0.68 ? Math.sin((fx / 0.68) * Math.PI) : -0.35 * Math.sin(((fx - 0.68) / 0.32) * Math.PI);
  const lip = step(0, 0.05, fy);
  return grey((0.72 + wave * 0.16 + id * 0.14 + rough(u, v, 20, 20, 52) * 0.1) * (0.5 + 0.5 * lip) * (1 - 0.25 * step(0.86, 1, fy)), clamp(0.3 + wave * 0.5 + (1 - fy) * 0.2) * lip);
}

function weave(u: number, v: number, n: number, gap: number): Texel {
  const [x, y] = [u * n, v * n];
  const over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
  const [along, across] = over ? [part(x), part(y)] : [part(y), part(x)];
  const strand = Math.sin(across * Math.PI);
  const hill = Math.sin(along * Math.PI);
  const id = over ? dot(Math.floor(mod(y, n)), 1, 61) : dot(Math.floor(mod(x, n)), 2, 61);
  const height = strand ** 0.6 * (0.45 + 0.55 * hill);
  const hole = strand < gap && hill < 0.6;
  return grey(hole ? 0.22 : (0.52 + 0.4 * height + id * 0.12) * (0.94 + 0.06 * Math.sin(across * TURN * 3)), hole ? 0 : height);
}

const threads = (u: number, v: number, n: number): Texel => {
  const k = Math.abs(Math.sin(u * n * Math.PI)) * 0.5 + Math.abs(Math.sin(v * n * Math.PI)) * 0.5;
  return grey(0.86 + k * 0.1 + rough(u, v, 6, 6, 71) * 0.06, k);
};

/** Fine grains, such as those of concrete, sand or roofing felt. */
const grains = (u: number, v: number, n: number, contrast: number, clouds = 0.12): Texel => {
  const fine = noise(u, v, n, n, 81) * 0.5 + noise(u, v, n * 2, n * 2, 82) * 0.5;
  return grey(1 - contrast * (1 - fine) - clouds * rough(u, v, 4, 4, 83), fine);
};

const pebbles = (u: number, v: number, n: number): Texel => {
  const { edge, id, middle } = cells(u, v, n, n, 91);
  const k = step(0.02, 0.2, edge);
  return grey((0.42 + 0.5 * id) * (0.35 + 0.65 * k) + 0.08 * (1 - middle), k * (1 - middle * 0.7));
};

const line = (x: number, n: number, width: number) => { const f = part(x * n); return Math.min(f, 1 - f) < width; };

/** The clay in real colours, because one colour over the whole wall would also dye the mortar. */
const MORTAR = [0.8, 0.77, 0.72] as const;

export const SURFACES = {
  /** Planed and oiled. The grain runs along the longest side of a part. */
  wood: { size: [1.3, 0.34], roughness: 0.72, relief: 0.0012, varies: 0.2, at: (u, v) => wood(u, v) },
  /** Old or rough-sawn wood with cracks. */
  "rough-wood": { size: [1.3, 0.34], roughness: 0.92, relief: 0.003, varies: 0.3, at: (u, v) => wood(u, v, 1) },
  "painted-wood": { size: [1.3, 0.34], roughness: 0.6, relief: 0.0008, varies: 0.05, at: (u, v) => { const t = wood(u, v); return grey(0.93 + t[1] * 0.07, t[3]); } },
  bark: {
    size: [0.7, 0.5], roughness: 1, relief: 0.02, varies: 0.2,
    at: (u, v) => { const { edge, id } = cells(part(u + noise(u, v, 4, 6, 14) * 0.06), v, 4, 14, 12); const k = step(0.04, 0.35, edge); return grey(0.42 + 0.4 * k + id * 0.14 + rough(u, v, 30, 30, 13) * 0.1, k * 0.8 + 0.1); },
  },
  /** The sawn end of a log. It fits the end once. */
  "log-end": {
    size: [1, 1], roughness: 0.9, relief: 0.002, varies: 0.15, whole: true,
    at: (u, v) => {
      const [x, y] = [u - 0.5, v - 0.5];
      const [r, a] = [Math.hypot(x, y) * 2, Math.atan2(y, x)];
      const wobble = 0.03 * Math.sin(a * 3 + 1) + 0.015 * Math.sin(a * 7);
      const ring = 0.5 + 0.5 * Math.sin((r + wobble) * 11 * TURN);
      const crack = Math.abs(Math.sin(a * 2.5 + 0.7)) < 0.03 && r < 0.75 ? 0.45 : 0;
      const k = (r > 0.93 ? 0.45 : 0.96 - ring * 0.2 - r * 0.08) - crack * (r > 0.93 ? 0 : 1);
      return Math.abs(x) > 0.49 || Math.abs(y) > 0.49 ? grey(0.45) : grey(k, ring * 0.5);
    },
  },
  /** Flat strands over and under each other, wicker and plastic rattan. */
  rattan: { size: [0.16, 0.16], roughness: 0.65, relief: 0.008, twoSided: true, at: (u, v) => weave(u, v, 8, 0.25) },
  fabric: { size: [0.12, 0.12], roughness: 0.95, relief: 0.0006, twoSided: true, at: (u, v) => threads(u, v, 24) },
  /** Twisted: the grain runs along the rope. */
  rope: { size: [0.06, 0.06], roughness: 0.95, relief: 0.004, at: (u, v) => { const k = Math.abs(Math.sin((u * 3 + v * 2) * Math.PI)); return grey(0.6 + 0.4 * k ** 0.7, k); } },
  /** Painted or powder-coated. */
  metal: { size: [0.4, 0.4], roughness: 0.42, metalness: 0.35, relief: 0.0002, mirrors: true, at: (u, v) => grains(u, v, 90, 0.05, 0.04) },
  steel: { size: [0.5, 0.25], roughness: 0.28, metalness: 0.95, mirrors: true, at: (u, v) => grey(0.9 + noise(u, v, 4, 128, 101) * 0.1) },
  galvanised: { size: [0.35, 0.35], roughness: 0.46, metalness: 0.75, mirrors: true, at: (u, v) => { const { id, edge } = cells(u, v, 9, 9, 103); return grey(0.74 + id * 0.24 - (edge < 0.04 ? 0.05 : 0)); } },
  /** Waves run across, so the sheets go up a wall or down a roof. */
  corrugated: { size: [0.456, 0.6], laid: true, roughness: 0.48, metalness: 0.6, relief: 0.02, mirrors: true, at: (u, v) => { const k = 0.5 + 0.5 * Math.sin(u * 6 * TURN); return grey(0.6 + k * 0.32 + rough(u, v, 6, 3, 105) * 0.08, k); } },
  "cast-iron": { size: [0.3, 0.3], roughness: 0.78, metalness: 0.4, relief: 0.001, mirrors: true, at: (u, v) => grains(u, v, 60, 0.25) },
  "rusted-steel": {
    size: [0.8, 0.8], roughness: 0.95, metalness: 0.1, relief: 0.001,
    at: (u, v) => { const [k, m] = [rough(u, v, 7, 5, 107), noise(u, v, 60, 60, 108)]; return [0.72 + k * 0.28 + m * 0.06 - 0.06, 0.66 + k * 0.3 + m * 0.06 - 0.06, 0.58 + k * 0.3 + m * 0.06 - 0.06, m, 1]; },
  },
  /** One stone: a slab, a step, a boulder. */
  stone: { size: [0.9, 0.9], roughness: 0.94, relief: 0.006, varies: 0.3, at: (u, v) => { const k = rough(u, v, 6, 6, 111); const m = rough(u, v, 40, 40, 112); return grey(0.62 + k * 0.24 + m * 0.18, k * 0.5 + m * 0.5); } },
  /** A wall of many stones. */
  masonry: { size: [1.1, 0.9], laid: true, roughness: 0.96, relief: 0.03, at: masonry },
  "red-brick": { size: [1, 0.6], laid: true, roughness: 0.93, relief: 0.008, at: (u, v) => brick(u, v, [0.68, 0.31, 0.22], MORTAR) },
  "yellow-brick": { size: [1, 0.6], laid: true, roughness: 0.93, relief: 0.008, at: (u, v) => brick(u, v, [0.84, 0.72, 0.52], MORTAR) },
  "dark-brick": { size: [1, 0.6], laid: true, roughness: 0.85, relief: 0.008, at: (u, v) => brick(u, v, [0.3, 0.27, 0.27], [0.55, 0.54, 0.52]) },
  concrete: { size: [0.8, 0.8], roughness: 0.92, relief: 0.001, varies: 0.08, at: (u, v) => { const t = grains(u, v, 90, 0.1, 0.16); const hole = cells(u, v, 14, 14, 113).middle < 0.07; return hole ? grey(0.62, 0) : t; } },
  plastic: { size: [0.3, 0.3], roughness: 0.64, relief: 0.0003, varies: 0.02, at: (u, v) => grains(u, v, 70, 0.05, 0.03) },
  rubber: { size: [0.2, 0.2], roughness: 0.95, relief: 0.001, at: (u, v) => grains(u, v, 60, 0.3) },
  /** Rounded or square felt tabs. Lay it so that the grain follows the ridge. */
  shingles: { size: [1.32, 1.2], laid: true, roughness: 0.97, relief: 0.006, at: (u, v) => shingles(u, v, 6, 8, 0.03, 0) },
  /** Split wooden shakes. */
  shakes: { size: [1, 1.26], laid: true, roughness: 0.95, relief: 0.018, at: (u, v) => shingles(u, v, 9, 6, 0.05, 1) },
  /** Clay or concrete roof tiles. */
  tiles: { size: [1.2, 1.02], laid: true, roughness: 0.78, relief: 0.045, at: tiles },
  felt: { size: [0.6, 0.6], roughness: 1, relief: 0.001, at: (u, v) => grains(u, v, 100, 0.35) },
  /** Reed or straw, laid down the slope. */
  thatch: { size: [0.6, 0.9], laid: true, roughness: 1, relief: 0.02, twoSided: true, at: (u, v) => { const k = noise(u, v, 90, 5, 121) * 0.6 + noise(u, v, 45, 9, 122) * 0.4; return grey(0.4 + k * 0.58, k); } },
  glass: { size: [1, 1], roughness: 0.06, metalness: 0.1, clear: 0.28, mirrors: true, twoSided: true, at: (u, v) => grey(0.96 + noise(u, v, 3, 3, 123) * 0.04) },
  /** Clear or milky roof sheets. */
  polycarbonate: { size: [0.3, 0.3], roughness: 0.25, clear: 0.55, mirrors: true, twoSided: true, at: (u) => grey(line(u, 12, 0.08) ? 0.8 : 1) },
  sand: { size: [0.7, 0.7], roughness: 1, relief: 0.012, at: (u, v) => { const t = grains(u, v, 110, 0.16, 0.1); t[3] = rough(u, v, 7, 7, 125); return t; } },
  soil: { size: [0.4, 0.4], roughness: 1, relief: 0.02, at: (u, v) => pebbles(u, v, 18) },
  gravel: { size: [0.35, 0.35], roughness: 0.95, relief: 0.02, at: (u, v) => pebbles(u, v, 11) },
  /** Leaves, peels, straw and twigs, half rotten. */
  compost: {
    size: [0.5, 0.5], roughness: 1, relief: 0.03,
    at: (u, v) => {
      const { id, edge } = cells(part(u + noise(u, v, 5, 5, 127) * 0.05), v, 15, 11, 128);
      const straw = noise(u, v, 8, 90, 129) > 0.8 && noise(u, v, 4, 4, 130) > 0.5;
      const k = (0.5 + 0.5 * step(0.02, 0.2, edge)) * (0.75 + rough(u, v, 40, 40, 131) * 0.4);
      return tinted(straw ? [0.86, 0.72, 0.42] : id < 0.16 ? [0.5, 0.58, 0.25] : id < 0.3 ? [0.8, 0.5, 0.22] : id < 0.36 ? [0.85, 0.75, 0.5] : [0.42 + id * 0.16, 0.3 + id * 0.1, 0.2 + id * 0.05], k, straw ? 1 : id * 0.7 * step(0, 0.2, edge));
    },
  },
  water: { size: [1.2, 1.2], roughness: 0.08, clear: 0.82, relief: 0.012, mirrors: true, at: (u, v) => grey(0.92 + rough(u, v, 5, 5, 133) * 0.08, rough(u, v, 6, 5, 134)) },
  ash: { size: [0.3, 0.3], roughness: 1, relief: 0.015, at: (u, v) => { const { id, edge } = cells(u, v, 14, 14, 135); const k = rough(u, v, 12, 12, 136); return grey(0.62 + k * 0.3 - (id > 0.9 ? 0.34 * step(0.05, 0.25, edge) : 0), id * 0.5 + k * 0.5); } },
  /** Charcoal that still burns. */
  embers: { size: [0.3, 0.3], roughness: 1, relief: 0.03, glows: 0.9, at: (u, v) => { const { edge, id } = cells(u, v, 9, 9, 137); const hot = (1 - step(0.02, 0.24, edge)) * (0.4 + id * 0.6); return [0.12 + hot * 0.88, 0.1 + hot * 0.34, 0.09 + hot * 0.06, 1 - hot, 1]; } },
  flame: {
    size: [1, 1], roughness: 1, glows: 1, cut: true, twoSided: true, whole: true,
    at: (u, v) => { const x = Math.abs(u - 0.5 + Math.sin(v * 7) * 0.05 * v) * 2; const wide = 0.75 * Math.sin(Math.min(1, v * 1.02 + 0.16) * Math.PI) ** 0.8 * (1 - v * 0.45); const hot = clamp((wide - x) * 2.4); return [1, 0.42 + hot * 0.5, 0.06 + hot * 0.42, 0.5, x < wide && v > 0.01 && v < 0.985 && u > 0.01 && u < 0.99 ? 1 : 0]; },
  },
  /** Steel chain on a narrow strip. `k.chain` uses it. */
  chain: {
    size: [0.075, 0.03], roughness: 0.4, metalness: 0.6, cut: true, twoSided: true, mirrors: true,
    at: (u, v) => { const flat = (at: number) => { const x = (part(u + at) - 0.5) / 0.34; const y = (v - 0.5) / 0.4; const r = Math.hypot(x, y); return r < 1 && r > 0.5; }; const edge = Math.abs(v - 0.5) < 0.1 && Math.abs(part(u + 0.5) - 0.5) < 0.3; return grey(edge ? 0.65 : 0.95, 0.5, flat(0) || edge ? 1 : 0); },
  },
  /** Knotted cords, as in a safety net, a climbing net or a goal. */
  net: { size: [0.3, 0.3], roughness: 0.9, veil: true, twoSided: true, at: (u, v) => grey(1, 0.5, line(u + v, 7, 0.07) || line(u - v + 1, 7, 0.07) ? 0.85 : 0.04) },
  /** Welded or woven wire with square holes. */
  wire: { size: [0.25, 0.25], roughness: 0.5, metalness: 0.5, veil: true, twoSided: true, mirrors: true, at: (u, v) => grey(1, 0.5, line(u, 5, 0.05) || line(v, 5, 0.05) ? 1 : 0.03) },
  /** Real leaves and flowers. Only `k.plant` uses it. */
  foliage: { size: [1, 1], roughness: 0.85, cut: true, twoSided: true, at: () => grey(1) },
} satisfies Record<string, SurfaceKind>;

export type Surface = keyof typeof SURFACES;
export const surfaceKind = (s: Surface): SurfaceKind => SURFACES[s];

/** The material of a filter that a surface belongs to. The others, such as sand, soil and leaves, are contents and not materials. */
export const TAG_OF: Partial<Record<Surface, Material>> = {
  wood: "wood", "rough-wood": "wood", "painted-wood": "wood", bark: "wood", "log-end": "wood", shakes: "wood", rattan: "rattan", fabric: "fabric",
  metal: "metal", steel: "metal", galvanised: "metal", corrugated: "metal", "cast-iron": "metal", "rusted-steel": "metal", chain: "metal", wire: "metal",
  stone: "stone", masonry: "stone", gravel: "stone", "red-brick": "brick", "yellow-brick": "brick", "dark-brick": "brick", concrete: "concrete", plastic: "plastic", polycarbonate: "plastic", glass: "glass",
};

export const PIXELS = 256;
/** The picture of a surface and its relief as a normal map, both without a browser. */
export function drawSurface(kind: SurfaceKind): { colour: Uint8Array; normal: Uint8Array | null } {
  const n = PIXELS;
  const colour = new Uint8Array(n * n * 4);
  const height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [r, g, b, h, cover] = kind.at((i + 0.5) / n, (j + 0.5) / n);
    const p = j * n + i;
    colour.set([r, g, b, cover].map((x) => Math.round(clamp(x) * 255)), p * 4);
    height[p] = h;
  }
  if (!kind.relief) return { colour, normal: null };
  const normal = new Uint8Array(n * n * 4);
  const [kx, ky] = kind.size.map((s) => (kind.relief! * n) / s / 2) as [number, number];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = (a: number, b: number) => height[mod(b, n) * n + mod(a, n)]!;
    const [x, y] = [(at(i - 1, j) - at(i + 1, j)) * kx, (at(i, j - 1) - at(i, j + 1)) * ky];
    const long = Math.hypot(x, y, 1);
    normal.set([x / long, y / long, 1 / long].map((c) => Math.round((c * 0.5 + 0.5) * 255)).concat(255), (j * n + i) * 4);
  }
  return { colour, normal };
}
